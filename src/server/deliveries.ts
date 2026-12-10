import "server-only";
import Decimal from "decimal.js";
import { z } from "zod";
import { db } from "@/lib/db";
import { STORED_DECIMALS } from "@/domain/grams";
import { computeDelivery, deliveryNumber, sourceReceipt, type DeliveryContext, type RawDeliveryLine } from "@/domain/deliveries";
import { receiptDate } from "@/domain/receipts";
import { ledgerBalance } from "./ledger";
import { currentRates } from "./labor";
import { pendingOrderItems } from "./orders";
import { issueDocumentInTx } from "./documents";
import { consumePreps, orderPrep, PrepError, restorePreps, syncReady } from "./prep";
import { prepChanges, prepLabel, type DeliveringLine, type PrepChange } from "@/domain/prep";

type Tx = Parameters<Parameters<typeof db.$transaction>[0]>[0];
const fix = (d: Decimal) => d.toDecimalPlaces(STORED_DECIMALS, Decimal.ROUND_HALF_UP).toString();

export class DeliveryError extends Error {
  constructor(
    message: string,
    public fieldErrors?: Record<string, string>,
    public lineErrors?: Record<number, Record<string, string>>,
    public globalErrors?: string[],
  ) {
    super(message);
    this.name = "DeliveryError";
  }
}

export interface DeliveryInput {
  clientId: string;
  deliveredAt: string;
  responsibleId: string;
  notes?: string | null;
  lines: RawDeliveryLine[];
  idempotencyKey?: string | null;
  /** Entrega hecha desde lo preparado de un pedido, con las diferencias aprobadas. */
  fromOrderId?: string | null;
  prepChanges?: PrepChange[];
}

const headerSchema = z.object({
  clientId: z.string().min(1, "Elija el cliente"),
  deliveredAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida"),
  responsibleId: z.string().min(1, "Elija el responsable"),
  notes: z.string().trim().max(1000).optional().nullable().transform((v) => v || null),
});

/** Todo lo que necesita la vista previa y la confirmación: tarifas, saldo e ítems pendientes. */
export async function deliveryContext(clientId: string, tx: Tx | typeof db = db) {
  const [rates, balance, items, source] = await Promise.all([currentRates(tx), ledgerBalance(clientId, tx), pendingOrderItems(clientId, tx), receiptSource(clientId, tx)]);
  const ctx: DeliveryContext = {
    rates,
    rangeBasis: source ? { receiptNumber: source.number, pureGrams: source.pureGrams.toString() } : null,
    balance: balance.toString(),
    orderItems: Object.fromEntries(items.map((i) => [i.id, { id: i.id, categoryId: i.categoryId, pendingQty: i.pendingQty, label: i.label }])),
  };
  return { ctx, items, source };
}

/** Recepción de donde sale el oro de la próxima entrega (orden de llegada), con lo que le queda. */
export async function receiptSource(clientId: string, tx: Tx | typeof db = db) {
  const [receipts, deliveries] = await Promise.all([
    tx.goldReceipt.findMany({ where: { clientId, status: "CONFIRMADA" }, orderBy: [{ receivedAt: "asc" }, { confirmedAt: "asc" }], select: { number: true, pureGrams: true, committedGrams: true } }),
    tx.gramLedger.findMany({ where: { clientId, sourceType: "ENTREGA" }, select: { amount: true } }),
  ]);
  const delivered = deliveries.reduce((s, e) => s.sub(e.amount.toString()), new Decimal(0));
  return sourceReceipt(receipts.map((r) => ({ number: r.number ?? "", pureGrams: r.pureGrams.toString(), committedGrams: r.committedGrams.toString() })), delivered);
}

/**
 * Confirma una entrega en UNA transacción: valida contra el saldo del momento, guarda la entrega y sus
 * líneas con la tarifa usada, descuenta el saldo con un movimiento ENTREGA y actualiza los pedidos.
 * Un reintento con la misma clave devuelve la misma entrega (no descuenta dos veces).
 */
export async function confirmDelivery(input: DeliveryInput) {
  if (input.idempotencyKey) {
    const existing = await db.delivery.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
    if (existing) return existing;
  }
  const h = headerSchema.safeParse(input);
  const fieldErrors: Record<string, string> = {};
  if (!h.success) for (const i of h.error.issues) fieldErrors[String(i.path[0])] ??= i.message;
  if (h.success) {
    const client = await db.client.findUnique({ where: { id: h.data.clientId } });
    if (!client) fieldErrors.clientId = "Cliente no encontrado";
    else if (client.status !== "ACTIVO") fieldErrors.clientId = "El cliente está archivado";
    else if (client.businessLine === "MAYORISTA") fieldErrors.clientId = "El cliente no es de mano de obra";
  }
  if (!h.success || Object.keys(fieldErrors).length) throw new DeliveryError("Revise los datos de la entrega", fieldErrors);
  const header = h.data;

  try {
    return await db.$transaction(async (tx) => {
      const { ctx } = await deliveryContext(header.clientId, tx);
      const r = computeDelivery(input.lines ?? [], ctx);
      if (!r.valid) {
        throw new DeliveryError(r.globalErrors[0] ?? "Revise las piezas de la entrega", {}, r.errors as Record<number, Record<string, string>>, r.globalErrors);
      }
      const count = await tx.delivery.count();
      const deliveredAt = receiptDate(header.deliveredAt);
      const d = await tx.delivery.create({
        data: {
          number: deliveryNumber(count + 1),
          clientId: header.clientId,
          deliveredAt,
          responsibleId: header.responsibleId,
          notes: header.notes,
          totalGrams: fix(r.totalGrams),
          totalPieces: r.totalPieces,
          laborTotal: r.laborTotal.toString(),
          balanceBefore: fix(r.balanceBefore),
          balanceAfter: fix(r.balanceAfter),
          rateInRange: !r.outOfRange,
          rangeReceipt: ctx.rangeBasis?.receiptNumber ?? null,
          rangePureGrams: ctx.rangeBasis ? fix(new Decimal(ctx.rangeBasis.pureGrams)) : null,
          fromOrderId: input.fromOrderId || null,
          prepChanges: input.fromOrderId ? JSON.stringify(input.prepChanges ?? []) : null,
          idempotencyKey: input.idempotencyKey || null,
          items: {
            create: r.computed.map((l) => ({
              line: l.line,
              categoryId: l.categoryId,
              categoryName: l.categoryName,
              reference: l.reference,
              description: l.description,
              quantity: l.quantity,
              weighMode: l.weighMode,
              unitGrams: l.unitGrams ? fix(l.unitGrams) : null,
              totalGrams: fix(l.totalGrams),
              fineness: l.fineness,
              rateApplied: l.rateApplied.toString(),
              rateSource: l.rateSource,
              rateVersion: l.rateVersion,
              laborAmount: l.laborAmount.toString(),
              orderItemId: l.orderItemId,
            })),
          },
        },
      });
      await tx.gramLedger.create({
        data: {
          clientId: header.clientId,
          type: "ENTREGA",
          amount: fix(r.totalGrams.neg()),
          sourceType: "ENTREGA",
          sourceId: d.id,
          occurredAt: deliveredAt,
          userId: header.responsibleId,
        },
      });
      // Las piezas separadas que salen en esta entrega dejan de estar separadas; el pedido recalcula Listo y su estado.
      const touched = await consumePreps(
        tx,
        d.id,
        r.computed.map((l) => ({ line: l.line, orderItemId: l.orderItemId, prepId: input.lines[l.line - 1]?.prepId || null })),
      );
      if (touched.length) await syncReady(tx, touched);
      if (input.fromOrderId) {
        await tx.auditLog.create({
          data: { entity: "Order", entityId: input.fromOrderId, action: "ENTREGA_PREPARADO", userId: header.responsibleId, detail: JSON.stringify({ entregaId: d.id, entrega: d.number, cambios: input.prepChanges ?? [] }) },
        });
      }
      await tx.auditLog.create({
        data: {
          entity: "Delivery",
          entityId: d.id,
          action: "CONFIRMAR",
          userId: header.responsibleId,
          detail: JSON.stringify({ gramos: fix(r.totalGrams), manoDeObra: r.laborTotal.toString(), enRango: !r.outOfRange }),
        },
      });
      // El comprobante se emite en la misma transacción: toda entrega confirmada tiene su documento.
      await issueDocumentInTx(tx, d.id);
      return d;
    });
  } catch (e) {
    // Doble clic simultáneo: la segunda transacción choca con la clave única y devuelve la primera.
    if (input.idempotencyKey && e instanceof Error && /Unique constraint/i.test(e.message)) {
      const existing = await db.delivery.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
      if (existing) return existing;
    }
    if (e instanceof PrepError) throw new DeliveryError(e.message, {}, {}, [e.message]);
    throw e;
  }
}

export interface PrepDeliveryLine extends DeliveringLine {
  manualRate?: string | null;
}

export interface PrepDeliveryInput {
  orderId: string;
  deliveredAt: string;
  responsibleId: string;
  notes?: string | null;
  lines: PrepDeliveryLine[];
  /** Quien entrega aprobó las diferencias frente a lo preparado. */
  confirmChanges: boolean;
  idempotencyKey?: string | null;
}

/**
 * «Entregar lo preparado»: arma la entrega con las piezas separadas del pedido (sin volver a escribirlas).
 * Si hay diferencias (peso, cantidad, piezas quitadas o agregadas) exige que se aprueben, y las guarda en la
 * entrega y en el historial del pedido. Después sigue el camino normal: saldo, tarifa y comprobante.
 */
export async function confirmDeliveryFromPrep(input: PrepDeliveryInput) {
  if (input.idempotencyKey) {
    const existing = await db.delivery.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
    if (existing) return existing;
  }
  const prep = await orderPrep(input.orderId);
  if (!prep) throw new DeliveryError("El pedido no existe");
  if (prep.preps.length === 0) throw new DeliveryError("El pedido no tiene piezas separadas");
  const prepared = prep.preps.map((p) => ({ prepId: p.id, orderItemId: p.orderItemId, label: prepLabel(p), quantity: p.quantity, grams: p.grams }));
  // Las piezas agregadas se nombran desde la base (no desde el formulario), con su pedido si es otro.
  const allItems = await db.orderItem.findMany({ where: { id: { in: input.lines.map((l) => l.orderItemId) } }, include: { category: true, order: { select: { id: true, number: true } } } });
  const itemById = new Map(allItems.map((i) => [i.id, i]));
  const named = input.lines.map((l) => {
    const it = itemById.get(l.orderItemId);
    if (l.prepId || !it) return l;
    const base = prepLabel({ line: it.line, categoryName: it.category.name, reference: it.reference });
    return { ...l, label: it.order.id === input.orderId ? base : `${base}, pedido ${it.order.number}` };
  });
  const changes = prepChanges(prepared, named);
  if (changes.length && !input.confirmChanges) {
    throw new DeliveryError(`Hay ${changes.length} ${changes.length === 1 ? "cambio" : "cambios"} frente a lo preparado: revíselos y confírmelos`, { confirmChanges: "Confirme los cambios" });
  }
  const known = new Set(prep.preps.map((p) => p.id));
  if (input.lines.some((l) => l.prepId && !known.has(l.prepId))) throw new DeliveryError("Una pieza separada cambió mientras se entregaba. Vuelva a abrir la entrega.");
  const kept = input.lines.filter((l) => !l.excluded);
  if (kept.length === 0) throw new DeliveryError("No hay piezas para entregar", {}, {}, ["No hay piezas para entregar"]);
  const byId = itemById;
  const lines: RawDeliveryLine[] = kept.map((l) => {
    const it = byId.get(l.orderItemId);
    return {
      categoryId: it?.categoryId ?? "",
      orderItemId: l.orderItemId,
      reference: it?.reference ?? "",
      description: it?.description ?? "",
      fineness: it?.fineness ?? "",
      quantity: l.quantity,
      weighMode: "TOTAL",
      grams: l.grams,
      manualRate: l.manualRate ?? "",
      prepId: l.prepId || null,
    };
  });
  const describedNotes = [input.notes?.trim(), `Entregado desde lo preparado del pedido ${prep.order.number}${changes.length ? ` con ${changes.length} ${changes.length === 1 ? "cambio aprobado" : "cambios aprobados"}` : ""}.`].filter(Boolean).join(" ");
  return confirmDelivery({
    clientId: prep.order.clientId,
    deliveredAt: input.deliveredAt,
    responsibleId: input.responsibleId,
    notes: describedNotes,
    lines,
    idempotencyKey: input.idempotencyKey,
    fromOrderId: input.orderId,
    prepChanges: changes,
  });
}

/** Reversión autorizada: no borra la entrega; devuelve los gramos al saldo con un movimiento REVERSION. */
export async function reverseDelivery(id: string, reason: string, userId: string | null) {
  const motivo = reason.trim();
  if (motivo.length < 5) throw new DeliveryError("Escriba el motivo de la reversión", { reason: "Escriba el motivo (mínimo 5 caracteres)" });
  if (!userId) throw new DeliveryError("Elija quién autoriza", { userId: "Elija quién autoriza" });
  return db.$transaction(async (tx) => {
    const d = await tx.delivery.findUniqueOrThrow({ where: { id }, include: { items: { include: { orderItem: true } } } });
    if (d.status === "REVERTIDA") return d;
    const original = await tx.gramLedger.findUniqueOrThrow({
      where: { sourceType_sourceId_type: { sourceType: "ENTREGA", sourceId: id, type: "ENTREGA" } },
    });
    await tx.gramLedger.create({
      data: {
        clientId: d.clientId,
        type: "REVERSION",
        amount: new Decimal(original.amount.toString()).neg().toString(),
        sourceType: "ENTREGA",
        sourceId: id,
        reversesId: original.id,
        reason: motivo,
        occurredAt: new Date(),
        userId,
      },
    });
    const updated = await tx.delivery.update({ where: { id }, data: { status: "REVERTIDA", reversedAt: new Date(), reversalReason: motivo } });
    const orderIds = d.items.filter((i) => i.orderItem).map((i) => i.orderItem!.orderId);
    const restored = await restorePreps(tx, id);
    if (orderIds.length || restored.length) await syncReady(tx, [...orderIds, ...restored]);
    await tx.auditLog.create({ data: { entity: "Delivery", entityId: id, action: "REVERTIR", userId, detail: JSON.stringify({ motivo }) } });
    return updated;
  });
}

export async function getDelivery(id: string) {
  return db.delivery.findUnique({
    where: { id },
    include: {
      client: true,
      responsible: true,
      document: { select: { id: true, number: true } },
      items: { orderBy: { line: "asc" }, include: { orderItem: { include: { order: { select: { id: true, number: true } } } } } },
    },
  });
}

export async function deliveryLedger(id: string) {
  return db.gramLedger.findMany({ where: { sourceType: "ENTREGA", sourceId: id }, orderBy: { createdAt: "asc" }, include: { user: true } });
}

export async function listDeliveries(filter: { status?: string; clientId?: string } = {}) {
  return db.delivery.findMany({
    where: {
      ...(filter.status && filter.status !== "TODAS" ? { status: filter.status } : {}),
      ...(filter.clientId ? { clientId: filter.clientId } : {}),
    },
    include: { client: { select: { id: true, name: true, code: true } }, _count: { select: { items: true } } },
    orderBy: [{ deliveredAt: "desc" }, { createdAt: "desc" }],
  });
}
