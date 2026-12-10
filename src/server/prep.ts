import "server-only";
import Decimal from "decimal.js";
import { db } from "@/lib/db";
import { STORED_DECIMALS } from "@/domain/grams";
import { readiness, stageAfterPrep, validatePrep } from "@/domain/prep";
import { deliveredByItem, recomputeOrderStatuses } from "./orders";

type Tx = Parameters<Parameters<typeof db.$transaction>[0]>[0];
const D = (v: { toString(): string } | null | undefined) => new Decimal(v ? v.toString() : 0);
const fix = (d: Decimal) => d.toDecimalPlaces(STORED_DECIMALS, Decimal.ROUND_HALF_UP).toString();
const OPEN = ["PENDIENTE", "EN_PRODUCCION", "LISTO", "ENTREGADO_PARCIAL"];

export class PrepError extends Error {
  constructor(message: string, public fieldErrors?: Record<string, string>) {
    super(message);
    this.name = "PrepError";
  }
}

/** Piezas y gramos separados (sin entregar) por ítem de pedido. */
export async function preparedByItem(itemIds: string[], tx: Tx | typeof db = db) {
  const map = new Map<string, { qty: number; grams: Decimal }>();
  if (itemIds.length === 0) return map;
  const rows = await tx.orderItemPrep.findMany({ where: { orderItemId: { in: itemIds }, status: "SEPARADA" }, select: { orderItemId: true, quantity: true, grams: true } });
  for (const r of rows) {
    const cur = map.get(r.orderItemId) ?? { qty: 0, grams: new Decimal(0) };
    map.set(r.orderItemId, { qty: cur.qty + r.quantity, grams: cur.grams.add(D(r.grams)) });
  }
  return map;
}

/** Pasa el pedido a LISTO cuando todo lo pendiente está separado, y lo devuelve a su etapa anterior si deja de estarlo. */
export async function syncReady(tx: Tx, orderIds: string[]) {
  for (const id of new Set(orderIds)) {
    const o = await tx.order.findUniqueOrThrow({ where: { id }, include: { items: true } });
    if (o.cancelledAt) continue;
    const ids = o.items.map((i) => i.id);
    const [delivered, prepared] = await Promise.all([deliveredByItem(ids, tx), preparedByItem(ids, tx)]);
    const r = readiness(o.items.map((i) => ({ pendingQty: Math.max(0, i.quantity - (delivered.get(i.id)?.qty ?? 0)), preparedQty: prepared.get(i.id)?.qty ?? 0 })));
    const next = stageAfterPrep(o, r.ready);
    if (next.stage !== o.stage || next.stageBeforeReady !== o.stageBeforeReady) {
      await tx.order.update({ where: { id }, data: next });
    }
  }
  await recomputeOrderStatuses(tx, orderIds);
}

/**
 * Tras confirmar una entrega: las separaciones elegidas pasan a ENTREGADA y, si se entregaron piezas de un ítem
 * por la vía normal, se consumen las separaciones más antiguas que ya no tengan piezas pendientes que cubrir.
 */
export async function consumePreps(tx: Tx, deliveryId: string, lines: { prepId?: string | null; orderItemId?: string | null; line: number }[]) {
  const dItems = await tx.deliveryItem.findMany({ where: { deliveryId }, select: { id: true, line: true, orderItemId: true } });
  const byLine = new Map(dItems.map((d) => [d.line, d]));
  for (const l of lines) {
    if (!l.prepId) continue;
    const p = await tx.orderItemPrep.findUnique({ where: { id: l.prepId } });
    if (!p || p.status !== "SEPARADA" || p.orderItemId !== l.orderItemId) throw new PrepError("Una pieza separada cambió mientras se entregaba. Vuelva a abrir la entrega.");
    await tx.orderItemPrep.update({ where: { id: p.id }, data: { status: "ENTREGADA", deliveryItemId: byLine.get(l.line)?.id ?? null } });
  }
  const itemIds = [...new Set(dItems.filter((d) => d.orderItemId).map((d) => d.orderItemId!))];
  if (itemIds.length === 0) return [];
  const items = await tx.orderItem.findMany({ where: { id: { in: itemIds } } });
  const delivered = await deliveredByItem(itemIds, tx);
  for (const it of items) {
    const pending = Math.max(0, it.quantity - (delivered.get(it.id)?.qty ?? 0));
    const preps = await tx.orderItemPrep.findMany({ where: { orderItemId: it.id, status: "SEPARADA" }, orderBy: { preparedAt: "asc" } });
    let sum = preps.reduce((s, p) => s + p.quantity, 0);
    const di = dItems.find((d) => d.orderItemId === it.id);
    for (const p of preps) {
      if (sum <= pending) break;
      await tx.orderItemPrep.update({ where: { id: p.id }, data: { status: "ENTREGADA", deliveryItemId: di?.id ?? null } });
      sum -= p.quantity;
    }
  }
  return [...new Set(items.map((i) => i.orderId))];
}

/** Al revertir una entrega, sus piezas separadas vuelven a quedar separadas (siguen físicamente en la tienda). */
export async function restorePreps(tx: Tx, deliveryId: string) {
  const preps = await tx.orderItemPrep.findMany({ where: { deliveryItem: { deliveryId } }, include: { orderItem: { select: { orderId: true } } } });
  for (const p of preps) await tx.orderItemPrep.update({ where: { id: p.id }, data: { status: "SEPARADA", deliveryItemId: null } });
  return [...new Set(preps.map((p) => p.orderItem.orderId))];
}

export interface QueueRow {
  orderItemId: string;
  orderId: string;
  orderNumber: string;
  orderCreatedAt: Date;
  dueDate: Date | null;
  clientId: string;
  clientName: string;
  categoryId: string;
  categoryName: string;
  categoryOrder: number;
  reference: string | null;
  description: string | null;
  size: string | null;
  fineness: string | null;
  quantity: number;
  pendingQty: number;
  preparedQty: number;
  toPrepare: number;
  estimatedGrams: string; // estimado de lo que falta por entregar
  preps: { id: string; quantity: number; grams: string; preparedAt: Date; preparedBy: string | null }[];
}

export interface ReadyOrder {
  id: string;
  number: string;
  clientId: string;
  clientName: string;
  createdAt: Date;
  pieces: number;
  grams: string;
  ready: boolean;
  missing: number;
}

/**
 * Cola de alistamiento: piezas pendientes de pedidos abiertos de mano de obra, del pedido más antiguo al más nuevo,
 * y los pedidos con algo separado (los listos primero).
 */
export async function prepQueue() {
  const orders = await db.order.findMany({
    where: { status: { in: OPEN }, businessLine: "MANO_DE_OBRA" },
    include: {
      client: { select: { id: true, name: true } },
      items: {
        orderBy: { line: "asc" },
        include: { category: true, preps: { where: { status: "SEPARADA" }, orderBy: { preparedAt: "asc" }, include: { preparedBy: { select: { name: true } } } } },
      },
    },
    orderBy: [{ createdAt: "asc" }, { number: "asc" }],
  });
  const delivered = await deliveredByItem(orders.flatMap((o) => o.items.map((i) => i.id)));
  const rows: QueueRow[] = [];
  const withPrep: ReadyOrder[] = [];
  for (const o of orders) {
    const its = o.items.map((i) => {
      const d = delivered.get(i.id) ?? { qty: 0, grams: new Decimal(0) };
      const pendingQty = Math.max(0, i.quantity - d.qty);
      const preparedQty = i.preps.reduce((s, p) => s + p.quantity, 0);
      const left = D(i.estimatedGrams).sub(d.grams);
      return { i, pendingQty, preparedQty, left: left.isPositive() ? left : new Decimal(0) };
    });
    for (const x of its) {
      if (x.pendingQty === 0) continue;
      rows.push({
        orderItemId: x.i.id,
        orderId: o.id,
        orderNumber: o.number,
        orderCreatedAt: o.createdAt,
        dueDate: o.dueDate,
        clientId: o.client.id,
        clientName: o.client.name,
        categoryId: x.i.categoryId,
        categoryName: x.i.category.name,
        categoryOrder: x.i.category.sortOrder,
        reference: x.i.reference,
        description: x.i.description,
        size: x.i.size,
        fineness: x.i.fineness,
        quantity: x.i.quantity,
        pendingQty: x.pendingQty,
        preparedQty: x.preparedQty,
        toPrepare: Math.max(0, x.pendingQty - x.preparedQty),
        estimatedGrams: fix(x.left),
        preps: x.i.preps.map((p) => ({ id: p.id, quantity: p.quantity, grams: p.grams.toString(), preparedAt: p.preparedAt, preparedBy: p.preparedBy?.name ?? null })),
      });
    }
    const r = readiness(its.map((x) => ({ pendingQty: x.pendingQty, preparedQty: x.preparedQty })));
    if (r.prepared > 0) {
      const grams = o.items.flatMap((i) => i.preps).reduce((s, p) => s.add(D(p.grams)), new Decimal(0));
      withPrep.push({ id: o.id, number: o.number, clientId: o.client.id, clientName: o.client.name, createdAt: o.createdAt, pieces: r.prepared, grams: fix(grams), ready: r.ready, missing: r.missing });
    }
  }
  withPrep.sort((a, b) => Number(b.ready) - Number(a.ready) || a.createdAt.getTime() - b.createdAt.getTime());
  return { rows, orders: withPrep };
}

/** Separa piezas de un ítem con su peso real. No toca el saldo. */
export async function prepareItem(input: { orderItemId: string; quantity: string; grams: string; userId?: string | null; idempotencyKey?: string | null }) {
  if (input.idempotencyKey) {
    const existing = await db.orderItemPrep.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
    if (existing) return existing;
  }
  try {
    return await db.$transaction(async (tx) => {
      const it = await tx.orderItem.findUnique({ where: { id: input.orderItemId }, include: { order: true } });
      if (!it) throw new PrepError("La pieza del pedido no existe");
      if (!OPEN.includes(it.order.status)) throw new PrepError("El pedido ya no está abierto");
      const delivered = (await deliveredByItem([it.id], tx)).get(it.id)?.qty ?? 0;
      const prepared = (await preparedByItem([it.id], tx)).get(it.id)?.qty ?? 0;
      const available = Math.max(0, it.quantity - delivered - prepared);
      const v = validatePrep(input, available);
      if (!v.ok) throw new PrepError(v.errors.quantity ?? v.errors.grams ?? "Revise la separación", v.errors as Record<string, string>);
      const p = await tx.orderItemPrep.create({
        data: { orderItemId: it.id, quantity: v.quantity, grams: fix(v.grams), preparedById: input.userId || null, idempotencyKey: input.idempotencyKey || null },
      });
      await tx.auditLog.create({
        data: { entity: "Order", entityId: it.orderId, action: "SEPARAR", userId: input.userId || null, detail: JSON.stringify({ prepId: p.id, linea: it.line, piezas: v.quantity, gramos: fix(v.grams) }) },
      });
      await syncReady(tx, [it.orderId]);
      return p;
    });
  } catch (e) {
    if (input.idempotencyKey && e instanceof Error && /Unique constraint/i.test(e.message)) {
      const existing = await db.orderItemPrep.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
      if (existing) return existing;
    }
    throw e;
  }
}

/** Quita una separación (error, o la pieza era para otro cliente). La pieza vuelve a quedar pendiente. */
export async function unprepare(prepId: string, userId: string | null, reason?: string | null) {
  return db.$transaction(async (tx) => {
    const p = await tx.orderItemPrep.findUnique({ where: { id: prepId }, include: { orderItem: true } });
    if (!p) throw new PrepError("La separación no existe");
    if (p.status === "QUITADA") return p;
    if (p.status !== "SEPARADA") throw new PrepError("Esta pieza ya se entregó; revierta la entrega si fue un error");
    const updated = await tx.orderItemPrep.update({ where: { id: p.id }, data: { status: "QUITADA", removedAt: new Date(), removedReason: reason?.trim() || null } });
    await tx.auditLog.create({
      data: { entity: "Order", entityId: p.orderItem.orderId, action: "QUITAR_SEPARACION", userId, detail: JSON.stringify({ prepId: p.id, linea: p.orderItem.line, piezas: p.quantity, gramos: p.grams.toString(), motivo: reason?.trim() || null }) },
    });
    await syncReady(tx, [p.orderItem.orderId]);
    return updated;
  });
}

/** Separaciones vigentes de un pedido, con lo necesario para la hoja, el aviso y la entrega. */
export async function orderPrep(orderId: string) {
  const o = await db.order.findUnique({
    where: { id: orderId },
    include: {
      client: true,
      items: {
        orderBy: { line: "asc" },
        include: { category: true, preps: { where: { status: "SEPARADA" }, orderBy: { preparedAt: "asc" }, include: { preparedBy: { select: { name: true } } } } },
      },
    },
  });
  if (!o) return null;
  const delivered = await deliveredByItem(o.items.map((i) => i.id));
  const items = o.items.map((i) => ({ ...i, pendingQty: Math.max(0, i.quantity - (delivered.get(i.id)?.qty ?? 0)), preparedQty: i.preps.reduce((s, p) => s + p.quantity, 0) }));
  const preps = items.flatMap((i) =>
    i.preps.map((p) => ({
      id: p.id,
      orderItemId: i.id,
      line: i.line,
      categoryId: i.categoryId,
      categoryName: i.category.name,
      reference: i.reference,
      description: i.description,
      size: i.size,
      fineness: i.fineness,
      quantity: p.quantity,
      grams: p.grams.toString(),
      preparedAt: p.preparedAt,
      preparedBy: p.preparedBy?.name ?? null,
    })),
  );
  const r = readiness(items);
  const grams = preps.reduce((s, p) => s.add(p.grams), new Decimal(0));
  const notified: string[] | null = o.notifiedPrepIds ? JSON.parse(o.notifiedPrepIds) : null;
  return { order: o, items, preps, readiness: r, grams: fix(grams), notified };
}

/** Historial del alistamiento y del aviso (bitácora del pedido). */
export async function orderPrepHistory(orderId: string) {
  return db.auditLog.findMany({
    where: { entity: "Order", entityId: orderId, action: { in: ["SEPARAR", "QUITAR_SEPARACION", "AVISO_WHATSAPP", "ENTREGA_PREPARADO"] } },
    orderBy: { createdAt: "desc" },
    include: { user: { select: { name: true } } },
    take: 50,
  });
}

/** Deja constancia de que se abrió WhatsApp con el aviso. El panel no sabe si el mensaje se envió. */
export async function recordNotice(orderId: string, userId: string | null) {
  return db.$transaction(async (tx) => {
    const preps = await tx.orderItemPrep.findMany({ where: { status: "SEPARADA", orderItem: { orderId } }, select: { id: true, quantity: true, grams: true } });
    const ids = preps.map((p) => p.id);
    await tx.order.update({ where: { id: orderId }, data: { notifiedAt: new Date(), notifiedPrepIds: JSON.stringify(ids) } });
    await tx.auditLog.create({
      data: { entity: "Order", entityId: orderId, action: "AVISO_WHATSAPP", userId, detail: JSON.stringify({ piezas: preps.reduce((s, p) => s + p.quantity, 0), gramos: fix(preps.reduce((s, p) => s.add(D(p.grams)), new Decimal(0))) }) },
    });
  });
}
