import "server-only";
import Decimal from "decimal.js";
import { z } from "zod";
import { db } from "@/lib/db";
import { parseDecimalInput, receiptDate } from "@/domain/receipts";
import { STORED_DECIMALS } from "@/domain/grams";
import {
  computeSale,
  dispatchNumber,
  dispatchStatusFrom,
  parseCOP,
  paymentNumber,
  paymentStatusFrom,
  PAYMENT_METHODS,
  productCode,
  saleBalance,
  saleNumber,
  validateDispatch,
  validatePayment,
  type CatalogProduct,
  type RawSaleLine,
} from "@/domain/wholesale";

type Tx = Parameters<Parameters<typeof db.$transaction>[0]>[0];
const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida");
const optText = (max = 1000) => z.string().trim().max(max).optional().nullable().transform((v) => v || null);

export class WholesaleError extends Error {
  constructor(
    message: string,
    public fieldErrors?: Record<string, string>,
    public lineErrors?: Record<string | number, Record<string, string> | string>,
  ) {
    super(message);
    this.name = "WholesaleError";
  }
}

const isUnique = (e: unknown) => e instanceof Error && /Unique constraint/i.test(e.message);

// ───────────── Catálogo ─────────────

export interface ProductInput {
  reference: string;
  name: string;
  category: string;
  fineness?: string | null;
  weightGrams?: string | null;
  price: string;
  notes?: string | null;
}

function parseProduct(input: ProductInput) {
  const fe: Record<string, string> = {};
  const reference = String(input.reference ?? "").trim().toUpperCase();
  const name = String(input.name ?? "").trim();
  const category = String(input.category ?? "").trim();
  if (!reference) fe.reference = "Escriba la referencia";
  else if (reference.length > 40) fe.reference = "Máximo 40 caracteres";
  if (name.length < 2) fe.name = "Escriba el nombre";
  if (!category) fe.category = "Escriba la categoría";
  const price = parseCOP(input.price);
  if (!price || price.lte(0)) fe.price = "Precio por pieza en pesos, sin decimales";
  let weight: string | null = null;
  if (input.weightGrams && String(input.weightGrams).trim()) {
    const g = parseDecimalInput(String(input.weightGrams));
    if (!g || g.lte(0)) fe.weightGrams = "Peso mayor que 0";
    else if (g.decimalPlaces() > STORED_DECIMALS) fe.weightGrams = `Máximo ${STORED_DECIMALS} decimales`;
    else weight = g.toString();
  }
  if (Object.keys(fe).length) throw new WholesaleError("Revise los datos del producto", fe);
  return {
    reference,
    name,
    category,
    fineness: String(input.fineness ?? "").trim() || null,
    weightGrams: weight,
    price: price!.toString(),
    notes: String(input.notes ?? "").trim() || null,
  };
}

export async function listProducts({ includeInactive = false, q }: { includeInactive?: boolean; q?: string } = {}) {
  const term = q?.trim();
  return db.product.findMany({
    where: {
      ...(includeInactive ? {} : { active: true }),
      ...(term ? { OR: [{ name: { contains: term } }, { reference: { contains: term.toUpperCase() } }, { category: { contains: term } }] } : {}),
    },
    orderBy: [{ active: "desc" }, { category: "asc" }, { name: "asc" }],
    include: { _count: { select: { saleItems: true } } },
  });
}

export async function getProduct(id: string) {
  return db.product.findUnique({ where: { id } });
}

export async function createProduct(input: ProductInput, userId?: string | null) {
  const data = parseProduct(input);
  try {
    return await db.$transaction(async (tx) => {
      const count = await tx.product.count();
      const p = await tx.product.create({ data: { ...data, code: productCode(count + 1) } });
      await tx.auditLog.create({ data: { entity: "Product", entityId: p.id, action: "CREAR", userId: userId ?? null } });
      return p;
    });
  } catch (e) {
    if (isUnique(e)) throw new WholesaleError("Ya existe un producto con esa referencia", { reference: "Referencia repetida" });
    throw e;
  }
}

/** Editar un producto no cambia las ventas ya registradas: guardan su propia copia de nombre y precio. */
export async function updateProduct(id: string, input: ProductInput, userId?: string | null) {
  const data = parseProduct(input);
  try {
    return await db.$transaction(async (tx) => {
      const before = await tx.product.findUniqueOrThrow({ where: { id } });
      const p = await tx.product.update({ where: { id }, data });
      await tx.auditLog.create({
        data: {
          entity: "Product",
          entityId: id,
          action: "EDITAR",
          userId: userId ?? null,
          detail: JSON.stringify({ precioAntes: before.price.toString(), precio: data.price }),
        },
      });
      return p;
    });
  } catch (e) {
    if (isUnique(e)) throw new WholesaleError("Ya existe un producto con esa referencia", { reference: "Referencia repetida" });
    throw e;
  }
}

export async function setProductActive(id: string, active: boolean, userId?: string | null) {
  return db.$transaction(async (tx) => {
    const p = await tx.product.update({ where: { id }, data: { active } });
    await tx.auditLog.create({ data: { entity: "Product", entityId: id, action: active ? "RESTAURAR" : "ARCHIVAR", userId: userId ?? null } });
    return p;
  });
}

export async function catalogForSale(tx: Tx | typeof db = db): Promise<Record<string, CatalogProduct>> {
  const ps = await tx.product.findMany({ where: { active: true }, orderBy: { name: "asc" } });
  return Object.fromEntries(ps.map((p) => [p.id, { id: p.id, reference: p.reference, name: p.name, price: p.price.toString(), active: p.active }]));
}

/** Clientes activos de la línea mayorista (mayorista o ambas). */
export async function wholesaleClientOptions() {
  const cs = await db.client.findMany({
    where: { status: "ACTIVO", businessLine: { in: ["MAYORISTA", "AMBOS"] } },
    orderBy: { name: "asc" },
    select: { id: true, name: true, code: true },
  });
  return cs.map((c) => ({ id: c.id, label: `${c.name} (${c.code})` }));
}

// ───────────── Ventas ─────────────

export interface SaleInput {
  clientId: string;
  soldAt: string;
  responsibleId?: string | null;
  notes?: string | null;
  lines: RawSaleLine[];
  idempotencyKey?: string | null;
}

const saleHeader = z.object({ clientId: z.string().min(1, "Elija el cliente"), soldAt: ymd, notes: optText() });

export async function createSale(input: SaleInput) {
  if (input.idempotencyKey) {
    const existing = await db.wholesaleSale.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
    if (existing) return existing;
  }
  const h = saleHeader.safeParse(input);
  const fe: Record<string, string> = {};
  if (!h.success) for (const i of h.error.issues) fe[String(i.path[0])] ??= i.message;
  if (h.success) {
    const c = await db.client.findUnique({ where: { id: h.data.clientId } });
    if (!c) fe.clientId = "Cliente no encontrado";
    else if (c.status !== "ACTIVO") fe.clientId = "El cliente está archivado";
    else if (c.businessLine === "MANO_DE_OBRA") fe.clientId = "El cliente no es mayorista. Cambie su línea a «Mayorista» o «Ambas»";
  }
  const r = computeSale(input.lines ?? [], await catalogForSale());
  if (!r.valid) fe.lines ??= r.globalErrors[0] ?? "";
  if (!h.success || Object.keys(fe).filter((k) => fe[k]).length || !r.valid) {
    throw new WholesaleError("Revise los datos de la venta", Object.fromEntries(Object.entries(fe).filter(([, v]) => v)), r.errors as Record<number, Record<string, string>>);
  }
  try {
    return await db.$transaction(async (tx) => {
      const count = await tx.wholesaleSale.count();
      const s = await tx.wholesaleSale.create({
        data: {
          number: saleNumber(count + 1),
          clientId: h.data.clientId,
          soldAt: receiptDate(h.data.soldAt),
          notes: h.data.notes,
          total: r.total.toString(),
          responsibleId: input.responsibleId || null,
          idempotencyKey: input.idempotencyKey || null,
          items: {
            create: r.computed.map((l) => ({
              line: l.line,
              productId: l.productId,
              reference: l.reference,
              name: l.name,
              quantity: l.quantity,
              catalogPrice: l.catalogPrice.toString(),
              unitPrice: l.unitPrice.toString(),
              subtotal: l.subtotal.toString(),
            })),
          },
        },
      });
      await tx.auditLog.create({
        data: { entity: "WholesaleSale", entityId: s.id, action: "CREAR", userId: input.responsibleId || null, detail: JSON.stringify({ total: r.total.toString(), piezas: r.pieces }) },
      });
      return s;
    });
  } catch (e) {
    if (input.idempotencyKey && isUnique(e)) {
      const existing = await db.wholesaleSale.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
      if (existing) return existing;
    }
    throw e;
  }
}

async function dispatchedBySaleItem(saleItemIds: string[], tx: Tx | typeof db = db) {
  const rows = saleItemIds.length
    ? await tx.wholesaleDispatchItem.findMany({ where: { saleItemId: { in: saleItemIds }, dispatch: { status: "CONFIRMADO" } }, select: { saleItemId: true, quantity: true } })
    : [];
  const map = new Map<string, number>();
  for (const r of rows) map.set(r.saleItemId, (map.get(r.saleItemId) ?? 0) + r.quantity);
  return map;
}

/** Venta con sus líneas (despachado y pendiente), abonos, despachos, saldo y estados. */
export async function getSale(id: string, tx: Tx | typeof db = db) {
  const s = await tx.wholesaleSale.findUnique({
    where: { id },
    include: {
      client: true,
      responsible: true,
      items: { orderBy: { line: "asc" } },
      payments: { orderBy: { createdAt: "asc" }, include: { responsible: true } },
      dispatches: { orderBy: { createdAt: "asc" }, include: { responsible: true, items: { include: { saleItem: true } } } },
    },
  });
  if (!s) return null;
  const sent = await dispatchedBySaleItem(s.items.map((i) => i.id), tx);
  const items = s.items.map((i) => {
    const dispatchedQty = sent.get(i.id) ?? 0;
    return { ...i, dispatchedQty, pendingQty: Math.max(i.quantity - dispatchedQty, 0) };
  });
  const { total, paid, balance } = saleBalance(s.total.toString(), s.payments.map((p) => ({ amount: p.amount.toString(), status: p.status })));
  return {
    ...s,
    items,
    paid,
    balance: s.status === "ANULADA" ? new Decimal(0) : balance,
    totalDec: total,
    paymentStatus: paymentStatusFrom(s.status, total, paid),
    dispatchStatus: dispatchStatusFrom(s.status, items),
    pieces: items.reduce((n, i) => n + i.quantity, 0),
    dispatchedPieces: items.reduce((n, i) => n + Math.min(i.dispatchedQty, i.quantity), 0),
  };
}
export type SaleDetail = NonNullable<Awaited<ReturnType<typeof getSale>>>;

export type SaleFilter = "POR_COBRAR" | "PAGADAS" | "ANULADAS" | "TODAS";

export async function listSales({ status = "TODAS", clientId }: { status?: SaleFilter | string; clientId?: string } = {}) {
  const sales = await db.wholesaleSale.findMany({
    where: { ...(clientId ? { clientId } : {}), ...(status === "ANULADAS" ? { status: "ANULADA" } : status === "TODAS" ? {} : { status: "ACTIVA" }) },
    orderBy: [{ soldAt: "desc" }, { createdAt: "desc" }],
    include: {
      client: { select: { id: true, name: true } },
      items: { select: { id: true, quantity: true } },
      payments: { select: { amount: true, status: true } },
    },
  });
  const sent = await dispatchedBySaleItem(sales.flatMap((s) => s.items.map((i) => i.id)));
  const rows = sales.map((s) => {
    const { total, paid, balance } = saleBalance(s.total.toString(), s.payments.map((p) => ({ amount: p.amount.toString(), status: p.status })));
    const items = s.items.map((i) => ({ quantity: i.quantity, dispatchedQty: sent.get(i.id) ?? 0 }));
    return {
      id: s.id,
      number: s.number,
      soldAt: s.soldAt,
      client: s.client,
      status: s.status,
      total,
      paid,
      balance: s.status === "ANULADA" ? new Decimal(0) : balance,
      pieces: items.reduce((n, i) => n + i.quantity, 0),
      dispatchedPieces: items.reduce((n, i) => n + Math.min(i.dispatchedQty, i.quantity), 0),
      paymentStatus: paymentStatusFrom(s.status, total, paid),
      dispatchStatus: dispatchStatusFrom(s.status, items),
    };
  });
  if (status === "POR_COBRAR") return rows.filter((r) => r.balance.gt(0));
  if (status === "PAGADAS") return rows.filter((r) => r.paymentStatus === "PAGADA");
  return rows;
}

/** Anula una venta sin abonos ni despachos vigentes. No se borra: queda con motivo. */
export async function cancelSale(id: string, reason: string, userId: string | null) {
  const motivo = reason.trim();
  if (motivo.length < 5) throw new WholesaleError("Escriba el motivo", { reason: "Escriba el motivo (mínimo 5 caracteres)" });
  return db.$transaction(async (tx) => {
    const s = await tx.wholesaleSale.findUniqueOrThrow({ where: { id } });
    if (s.status === "ANULADA") return s;
    const [pays, disp] = await Promise.all([
      tx.wholesalePayment.count({ where: { saleId: id, status: "VIGENTE" } }),
      tx.wholesaleDispatch.count({ where: { saleId: id, status: "CONFIRMADO" } }),
    ]);
    if (pays || disp) throw new WholesaleError("La venta tiene abonos o despachos vigentes. Anúlelos primero.");
    const u = await tx.wholesaleSale.update({ where: { id }, data: { status: "ANULADA", cancelledAt: new Date(), cancelReason: motivo } });
    await tx.auditLog.create({ data: { entity: "WholesaleSale", entityId: id, action: "ANULAR", userId, detail: JSON.stringify({ motivo }) } });
    return u;
  });
}

// ───────────── Abonos ─────────────

export interface PaymentInput {
  amount: string;
  method: string;
  paidAt: string;
  reference?: string | null;
  notes?: string | null;
  responsibleId?: string | null;
  idempotencyKey?: string | null;
}

/**
 * Registra un abono en UNA transacción, validando contra el saldo del momento (sin saldos a favor).
 * Un reintento con la misma clave devuelve el mismo abono.
 */
export async function addPayment(saleId: string, input: PaymentInput) {
  if (input.idempotencyKey) {
    const existing = await db.wholesalePayment.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
    if (existing) return existing;
  }
  const fe: Record<string, string> = {};
  if (!(input.method in PAYMENT_METHODS)) fe.method = "Elija el medio de pago";
  if (!ymd.safeParse(input.paidAt).success) fe.paidAt = "Fecha inválida";
  if (Object.keys(fe).length) throw new WholesaleError("Revise los datos del abono", fe);
  try {
    return await db.$transaction(async (tx) => {
      const s = await getSale(saleId, tx);
      if (!s) throw new WholesaleError("Venta no encontrada");
      if (s.status === "ANULADA") throw new WholesaleError("La venta está anulada");
      const v = validatePayment(input.amount, s.balance);
      if ("error" in v) throw new WholesaleError(v.error, { amount: v.error });
      const count = await tx.wholesalePayment.count();
      const p = await tx.wholesalePayment.create({
        data: {
          number: paymentNumber(count + 1),
          saleId,
          amount: v.amount.toString(),
          method: input.method,
          paidAt: receiptDate(input.paidAt),
          reference: input.reference?.trim() || null,
          notes: input.notes?.trim() || null,
          responsibleId: input.responsibleId || null,
          idempotencyKey: input.idempotencyKey || null,
        },
      });
      await tx.auditLog.create({
        data: {
          entity: "WholesalePayment",
          entityId: p.id,
          action: "REGISTRAR",
          userId: input.responsibleId || null,
          detail: JSON.stringify({ venta: s.number, valor: v.amount.toString(), saldoAntes: s.balance.toString(), saldoDespues: s.balance.sub(v.amount).toString() }),
        },
      });
      return p;
    });
  } catch (e) {
    if (input.idempotencyKey && isUnique(e)) {
      const existing = await db.wholesalePayment.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
      if (existing) return existing;
    }
    throw e;
  }
}

/** Anula un abono con motivo: deja de contar y el saldo por cobrar vuelve a subir. */
export async function reversePayment(id: string, reason: string, userId: string | null) {
  const motivo = reason.trim();
  if (motivo.length < 5) throw new WholesaleError("Escriba el motivo", { reason: "Escriba el motivo (mínimo 5 caracteres)" });
  if (!userId) throw new WholesaleError("Elija quién autoriza", { userId: "Elija quién autoriza" });
  return db.$transaction(async (tx) => {
    const p = await tx.wholesalePayment.findUniqueOrThrow({ where: { id } });
    if (p.status === "ANULADO") return p;
    const u = await tx.wholesalePayment.update({ where: { id }, data: { status: "ANULADO", reversedAt: new Date(), reversalReason: motivo } });
    await tx.auditLog.create({ data: { entity: "WholesalePayment", entityId: id, action: "ANULAR", userId, detail: JSON.stringify({ motivo }) } });
    return u;
  });
}

// ───────────── Despachos ─────────────

export interface DispatchInput {
  dispatchedAt: string;
  quantities: Record<string, string>;
  notes?: string | null;
  responsibleId?: string | null;
  idempotencyKey?: string | null;
}

export async function createDispatch(saleId: string, input: DispatchInput) {
  if (input.idempotencyKey) {
    const existing = await db.wholesaleDispatch.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
    if (existing) return existing;
  }
  if (!ymd.safeParse(input.dispatchedAt).success) throw new WholesaleError("Revise la fecha", { dispatchedAt: "Fecha inválida" });
  try {
    return await db.$transaction(async (tx) => {
      const s = await getSale(saleId, tx);
      if (!s) throw new WholesaleError("Venta no encontrada");
      if (s.status === "ANULADA") throw new WholesaleError("La venta está anulada");
      const v = validateDispatch(input.quantities ?? {}, Object.fromEntries(s.items.map((i) => [i.id, i.pendingQty])));
      if (v.error) throw new WholesaleError(v.error, {}, v.errors);
      const count = await tx.wholesaleDispatch.count();
      const d = await tx.wholesaleDispatch.create({
        data: {
          number: dispatchNumber(count + 1),
          saleId,
          dispatchedAt: receiptDate(input.dispatchedAt),
          notes: input.notes?.trim() || null,
          responsibleId: input.responsibleId || null,
          idempotencyKey: input.idempotencyKey || null,
          items: { create: v.lines },
        },
      });
      await tx.auditLog.create({
        data: { entity: "WholesaleDispatch", entityId: d.id, action: "CONFIRMAR", userId: input.responsibleId || null, detail: JSON.stringify({ venta: s.number, piezas: v.lines.reduce((n, l) => n + l.quantity, 0) }) },
      });
      return d;
    });
  } catch (e) {
    if (input.idempotencyKey && isUnique(e)) {
      const existing = await db.wholesaleDispatch.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
      if (existing) return existing;
    }
    throw e;
  }
}

export async function reverseDispatch(id: string, reason: string, userId: string | null) {
  const motivo = reason.trim();
  if (motivo.length < 5) throw new WholesaleError("Escriba el motivo", { reason: "Escriba el motivo (mínimo 5 caracteres)" });
  if (!userId) throw new WholesaleError("Elija quién autoriza", { userId: "Elija quién autoriza" });
  return db.$transaction(async (tx) => {
    const d = await tx.wholesaleDispatch.findUniqueOrThrow({ where: { id } });
    if (d.status === "REVERTIDO") return d;
    const u = await tx.wholesaleDispatch.update({ where: { id }, data: { status: "REVERTIDO", reversedAt: new Date(), reversalReason: motivo } });
    await tx.auditLog.create({ data: { entity: "WholesaleDispatch", entityId: id, action: "REVERTIR", userId, detail: JSON.stringify({ motivo }) } });
    return u;
  });
}

// ───────────── Cartera ─────────────

/** Vendido, pagado y por cobrar por cliente (solo ventas activas). Calculado siempre desde ventas y abonos. */
export async function receivables(clientId?: string) {
  const sales = await db.wholesaleSale.findMany({
    where: { status: "ACTIVA", ...(clientId ? { clientId } : {}) },
    include: { client: { select: { id: true, name: true, code: true } }, payments: { where: { status: "VIGENTE" }, select: { amount: true, status: true } } },
  });
  const byClient = new Map<string, { client: { id: string; name: string; code: string }; sold: Decimal; paid: Decimal; balance: Decimal; sales: number; open: number }>();
  for (const s of sales) {
    const b = saleBalance(s.total.toString(), s.payments.map((p) => ({ amount: p.amount.toString(), status: p.status })));
    const cur = byClient.get(s.clientId) ?? { client: s.client, sold: new Decimal(0), paid: new Decimal(0), balance: new Decimal(0), sales: 0, open: 0 };
    cur.sold = cur.sold.add(b.total);
    cur.paid = cur.paid.add(b.paid);
    cur.balance = cur.balance.add(b.balance);
    cur.sales += 1;
    if (b.balance.gt(0)) cur.open += 1;
    byClient.set(s.clientId, cur);
  }
  const rows = [...byClient.values()].sort((a, b) => b.balance.comparedTo(a.balance) || a.client.name.localeCompare(b.client.name));
  const totals = rows.reduce(
    (t, r) => ({ sold: t.sold.add(r.sold), paid: t.paid.add(r.paid), balance: t.balance.add(r.balance), sales: t.sales + r.sales }),
    { sold: new Decimal(0), paid: new Decimal(0), balance: new Decimal(0), sales: 0 },
  );
  return { rows, totals };
}

export async function recentPayments(take = 6) {
  return db.wholesalePayment.findMany({
    orderBy: { createdAt: "desc" },
    take,
    include: { sale: { select: { id: true, number: true, client: { select: { id: true, name: true } } } } },
  });
}
