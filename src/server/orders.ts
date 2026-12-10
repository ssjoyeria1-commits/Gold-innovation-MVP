import "server-only";
import Decimal from "decimal.js";
import { z } from "zod";
import { db } from "@/lib/db";
import { STORED_DECIMALS } from "@/domain/grams";
import { ORDER_STAGES, orderNumber, orderStatusFrom } from "@/domain/deliveries";
import { parseDecimalInput, receiptDate } from "@/domain/receipts";

type Tx = Parameters<Parameters<typeof db.$transaction>[0]>[0];
const D = (v: { toString(): string } | null | undefined) => new Decimal(v ? v.toString() : 0);
const fix = (d: Decimal) => d.toDecimalPlaces(STORED_DECIMALS, Decimal.ROUND_HALF_UP).toString();

export class OrderError extends Error {
  constructor(
    message: string,
    public fieldErrors?: Record<string, string>,
    public lineErrors?: Record<number, Record<string, string>>,
  ) {
    super(message);
    this.name = "OrderError";
  }
}

export interface RawOrderItem {
  categoryId: string;
  reference?: string | null;
  description?: string | null;
  quantity: string;
  size?: string | null;
  fineness?: string | null;
  estimatedGrams: string;
  notes?: string | null;
}

export interface OrderInput {
  clientId: string;
  dueDate?: string | null;
  notes?: string | null;
  items: RawOrderItem[];
  idempotencyKey?: string | null;
  userId?: string | null;
}

const headerSchema = z.object({
  clientId: z.string().min(1, "Elija el cliente"),
  dueDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida")
    .optional()
    .nullable()
    .or(z.literal("").transform(() => null)),
  notes: z.string().trim().max(1000).optional().nullable().transform((v) => v || null),
});

const OPEN = ["PENDIENTE", "EN_PRODUCCION", "LISTO", "ENTREGADO_PARCIAL"];

/** Piezas y gramos entregados por ítem de pedido (solo entregas vigentes). */
export async function deliveredByItem(itemIds: string[], tx: Tx | typeof db = db) {
  if (itemIds.length === 0) return new Map<string, { qty: number; grams: Decimal }>();
  const rows = await tx.deliveryItem.findMany({
    where: { orderItemId: { in: itemIds }, delivery: { status: "CONFIRMADA" } },
    select: { orderItemId: true, quantity: true, totalGrams: true },
  });
  const map = new Map<string, { qty: number; grams: Decimal }>();
  for (const r of rows) {
    const cur = map.get(r.orderItemId!) ?? { qty: 0, grams: new Decimal(0) };
    map.set(r.orderItemId!, { qty: cur.qty + r.quantity, grams: cur.grams.add(D(r.totalGrams)) });
  }
  return map;
}

/** Recalcula el estado de los pedidos a partir de lo entregado. Se llama dentro de la transacción de la entrega. */
export async function recomputeOrderStatuses(tx: Tx, orderIds: string[]) {
  for (const id of new Set(orderIds)) {
    const o = await tx.order.findUniqueOrThrow({ where: { id }, include: { items: true } });
    const delivered = await deliveredByItem(o.items.map((i) => i.id), tx);
    const status = orderStatusFrom(
      o.stage,
      !!o.cancelledAt,
      o.items.map((i) => ({ quantity: i.quantity, deliveredQty: delivered.get(i.id)?.qty ?? 0 })),
    );
    if (status !== o.status) await tx.order.update({ where: { id }, data: { status } });
  }
}

export async function createOrder(input: OrderInput) {
  if (input.idempotencyKey) {
    const existing = await db.order.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
    if (existing) return existing;
  }
  const h = headerSchema.safeParse(input);
  const fieldErrors: Record<string, string> = {};
  const lineErrors: Record<number, Record<string, string>> = {};
  if (!h.success) for (const i of h.error.issues) fieldErrors[String(i.path[0])] ??= i.message;
  if (h.success) {
    const client = await db.client.findUnique({ where: { id: h.data.clientId } });
    if (!client) fieldErrors.clientId = "Cliente no encontrado";
    else if (client.status !== "ACTIVO") fieldErrors.clientId = "El cliente está archivado";
    else if (client.businessLine === "MAYORISTA") fieldErrors.clientId = "El cliente no es de mano de obra";
  }
  const cats = new Set((await db.laborCategory.findMany({ where: { active: true }, select: { id: true } })).map((c) => c.id));
  const items = (input.items ?? []).map((raw, i) => {
    const e: Record<string, string> = {};
    if (!cats.has(raw.categoryId)) e.categoryId = "Elija la categoría";
    const q = parseDecimalInput(raw.quantity);
    if (!q || !q.isInteger() || q.lte(0)) e.quantity = "Cantidad entera mayor que 0";
    const g = parseDecimalInput(raw.estimatedGrams);
    if (!g || g.lte(0)) e.estimatedGrams = "Peso estimado mayor que 0";
    else if (g.decimalPlaces() > STORED_DECIMALS) e.estimatedGrams = `Máximo ${STORED_DECIMALS} decimales`;
    if (Object.keys(e).length) lineErrors[i] = e;
    return {
      line: i + 1,
      categoryId: raw.categoryId,
      reference: raw.reference?.trim() || null,
      description: raw.description?.trim() || null,
      quantity: q?.toNumber() ?? 0,
      size: raw.size?.trim() || null,
      fineness: raw.fineness?.trim() || null,
      estimatedGrams: g ? fix(g) : "0",
      notes: raw.notes?.trim() || null,
    };
  });
  if (items.length === 0) fieldErrors.items = "Agregue al menos una pieza";
  if (!h.success || Object.keys(fieldErrors).length || Object.keys(lineErrors).length) {
    throw new OrderError("Revise los datos del pedido", fieldErrors, lineErrors);
  }
  return db.$transaction(async (tx) => {
    const count = await tx.order.count();
    const o = await tx.order.create({
      data: {
        number: orderNumber(count + 1),
        clientId: h.data.clientId,
        dueDate: h.data.dueDate ? receiptDate(h.data.dueDate) : null,
        notes: h.data.notes,
        idempotencyKey: input.idempotencyKey || null,
        items: { create: items },
      },
    });
    await tx.auditLog.create({ data: { entity: "Order", entityId: o.id, action: "CREAR", userId: input.userId ?? null } });
    return o;
  });
}

/** Cambia la etapa manual (pendiente, en producción, listo). El estado final lo dan las entregas. */
export async function setOrderStage(id: string, stage: string, userId: string | null) {
  if (!(ORDER_STAGES as readonly string[]).includes(stage)) throw new OrderError("Etapa no válida");
  return db.$transaction(async (tx) => {
    const o = await tx.order.findUniqueOrThrow({ where: { id } });
    if (o.cancelledAt) throw new OrderError("El pedido está cancelado");
    // Un cambio manual de etapa manda sobre el «Listo» automático del alistamiento.
    await tx.order.update({ where: { id }, data: { stage, stageBeforeReady: null } });
    await recomputeOrderStatuses(tx, [id]);
    await tx.auditLog.create({ data: { entity: "Order", entityId: id, action: "EDITAR", userId, detail: JSON.stringify({ etapa: stage }) } });
    return tx.order.findUniqueOrThrow({ where: { id } });
  });
}

/** Solo se cancela un pedido sin piezas entregadas. */
export async function cancelOrder(id: string, reason: string, userId: string | null) {
  const motivo = reason.trim();
  if (motivo.length < 5) throw new OrderError("Escriba el motivo", { reason: "Escriba el motivo (mínimo 5 caracteres)" });
  return db.$transaction(async (tx) => {
    const o = await tx.order.findUniqueOrThrow({ where: { id }, include: { items: true } });
    if (o.cancelledAt) return o;
    const delivered = await deliveredByItem(o.items.map((i) => i.id), tx);
    if ([...delivered.values()].some((d) => d.qty > 0)) {
      throw new OrderError("No se puede cancelar: el pedido ya tiene piezas entregadas");
    }
    await tx.auditLog.create({ data: { entity: "Order", entityId: id, action: "CANCELAR", userId, detail: JSON.stringify({ motivo }) } });
    return tx.order.update({ where: { id }, data: { cancelledAt: new Date(), cancelReason: motivo, status: "CANCELADO" } });
  });
}

/** Pedido con el avance de cada ítem. */
export async function getOrder(id: string) {
  const o = await db.order.findUnique({
    where: { id },
    include: {
      client: true,
      items: {
        orderBy: { line: "asc" },
        include: {
          category: true,
          deliveryItems: { include: { delivery: { select: { id: true, number: true, status: true, deliveredAt: true } } } },
        },
      },
    },
  });
  if (!o) return null;
  const delivered = await deliveredByItem(o.items.map((i) => i.id));
  const items = o.items.map((i) => {
    const d = delivered.get(i.id) ?? { qty: 0, grams: new Decimal(0) };
    return { ...i, deliveredQty: d.qty, deliveredGrams: d.grams, pendingQty: Math.max(0, i.quantity - d.qty) };
  });
  return { ...o, items, reserved: reservedFor(items, o.status) };
}

function reservedFor(items: { quantity: number; estimatedGrams: { toString(): string }; deliveredQty: number; deliveredGrams: Decimal }[], status: string) {
  if (!OPEN.includes(status)) return new Decimal(0);
  return items.reduce((s, i) => {
    if (i.deliveredQty >= i.quantity) return s;
    const left = D(i.estimatedGrams).sub(i.deliveredGrams);
    return left.isPositive() ? s.add(left) : s;
  }, new Decimal(0));
}

export async function listOrders(filter: { status?: string; clientId?: string } = {}) {
  const where = {
    ...(filter.status === "ABIERTOS" ? { status: { in: OPEN } } : filter.status && filter.status !== "TODOS" ? { status: filter.status } : {}),
    ...(filter.clientId ? { clientId: filter.clientId } : {}),
  };
  const orders = await db.order.findMany({
    where,
    include: { client: { select: { id: true, name: true, code: true } }, items: true },
    orderBy: [{ createdAt: "desc" }],
  });
  const delivered = await deliveredByItem(orders.flatMap((o) => o.items.map((i) => i.id)));
  return orders.map((o) => {
    const items = o.items.map((i) => {
      const d = delivered.get(i.id) ?? { qty: 0, grams: new Decimal(0) };
      return { ...i, deliveredQty: d.qty, deliveredGrams: d.grams };
    });
    return {
      ...o,
      pieces: items.reduce((s, i) => s + i.quantity, 0),
      deliveredPieces: items.reduce((s, i) => s + Math.min(i.deliveredQty, i.quantity), 0),
      estimatedGrams: items.reduce((s, i) => s.add(D(i.estimatedGrams)), new Decimal(0)),
      reserved: reservedFor(items, o.status),
    };
  });
}

/** Gramos reservados por pedidos abiertos, por cliente: peso estimado de lo que falta por entregar. */
export async function reservedByClient(clientId?: string): Promise<Map<string, Decimal>> {
  const orders = await listOrders({ status: "ABIERTOS", clientId });
  const map = new Map<string, Decimal>();
  for (const o of orders) map.set(o.clientId, (map.get(o.clientId) ?? new Decimal(0)).add(o.reserved));
  return map;
}

/** Ítems de pedidos abiertos de un cliente con piezas pendientes (para asignar en una entrega). */
export async function pendingOrderItems(clientId: string, tx: Tx | typeof db = db) {
  const orders = await tx.order.findMany({
    where: { clientId, status: { in: OPEN } },
    include: { items: { include: { category: true }, orderBy: { line: "asc" } } },
    orderBy: { createdAt: "asc" },
  });
  const delivered = await deliveredByItem(orders.flatMap((o) => o.items.map((i) => i.id)), tx);
  return orders.flatMap((o) =>
    o.items
      .map((i) => ({
        id: i.id,
        orderId: o.id,
        orderNumber: o.number,
        categoryId: i.categoryId,
        categoryName: i.category.name,
        reference: i.reference,
        description: i.description,
        fineness: i.fineness,
        quantity: i.quantity,
        pendingQty: Math.max(0, i.quantity - (delivered.get(i.id)?.qty ?? 0)),
        estimatedGrams: D(i.estimatedGrams),
        label: `${o.number} · ${i.category.name}${i.reference ? ` · ${i.reference}` : ""}`,
      }))
      .filter((i) => i.pendingQty > 0),
  );
}
