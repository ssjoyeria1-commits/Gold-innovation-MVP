import "server-only";
import Decimal from "decimal.js";
import { z } from "zod";
import { db } from "@/lib/db";
import { STORED_DECIMALS } from "@/domain/grams";
import { computeDelivery, deliveryNumber, type DeliveryContext, type RawDeliveryLine } from "@/domain/deliveries";
import { receiptDate } from "@/domain/receipts";
import { ledgerBalance } from "./ledger";
import { currentRates } from "./labor";
import { pendingOrderItems, recomputeOrderStatuses } from "./orders";
import { issueDocumentInTx } from "./documents";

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
}

const headerSchema = z.object({
  clientId: z.string().min(1, "Elija el cliente"),
  deliveredAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida"),
  responsibleId: z.string().min(1, "Elija el responsable"),
  notes: z.string().trim().max(1000).optional().nullable().transform((v) => v || null),
});

/** Todo lo que necesita la vista previa y la confirmación: tarifas, saldo e ítems pendientes. */
export async function deliveryContext(clientId: string, tx: Tx | typeof db = db) {
  const [rates, balance, items] = await Promise.all([currentRates(tx), ledgerBalance(clientId, tx), pendingOrderItems(clientId, tx)]);
  const ctx: DeliveryContext = {
    rates,
    balance: balance.toString(),
    orderItems: Object.fromEntries(items.map((i) => [i.id, { id: i.id, categoryId: i.categoryId, pendingQty: i.pendingQty, label: i.label }])),
  };
  return { ctx, items };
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
      const orderIds = r.computed.filter((l) => l.orderItemId).map((l) => l.orderItemId!);
      if (orderIds.length) {
        const items = await tx.orderItem.findMany({ where: { id: { in: orderIds } }, select: { orderId: true } });
        await recomputeOrderStatuses(tx, items.map((i) => i.orderId));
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
    throw e;
  }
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
    if (orderIds.length) await recomputeOrderStatuses(tx, orderIds);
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
