import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { resetDb } from "../../test/reset";
import { DEFAULT_LABOR_TABLE, LABOR_RANGE } from "@/domain/labor";
import { ledgerBalance, reconcile } from "./ledger";
import { saveReceipt } from "./receipts";
import { confirmDelivery, confirmDeliveryFromPrep, reverseDelivery } from "./deliveries";
import { createOrder, getOrder } from "./orders";
import { orderPrep, orderPrepHistory, prepareItem, prepQueue, recordNotice, unprepare } from "./prep";

let userId: string;
let santaFe: string;
let aurora: string;
let cat: Record<string, string>;

async function client(code: string, name: string) {
  const id = (await db.client.create({ data: { code, name, idNumber: code, businessLine: "MANO_DE_OBRA", phone: "573205550103" } })).id;
  await saveReceipt({ clientId: id, receivedAt: "2026-12-01", responsibleId: userId, notes: null, lines: [{ grossGrams: "200", fineness: "750", unit: "MILESIMAS" }] }, { confirm: true });
  return id;
}

beforeEach(async () => {
  await resetDb();
  userId = (await db.user.create({ data: { name: "Alistadora", email: "a@demo.local", role: "OPERADOR" } })).id;
  cat = {};
  for (const [i, c] of DEFAULT_LABOR_TABLE.entries()) {
    cat[c.name] = (await db.laborCategory.create({ data: { name: c.name, description: c.description, sortOrder: i, rates: { create: { version: 1, ratePerGram: c.ratePerGram, ...LABOR_RANGE } } } })).id;
  }
  santaFe = await client("CL-9101", "Orfebrería Santa Fe");
  aurora = await client("CL-9102", "Joyería Aurora");
});

async function twoOrders() {
  const old = await createOrder({ clientId: santaFe, items: [{ categoryId: cat.Topos, reference: "TP-030", quantity: "6", estimatedGrams: "9" }] });
  await db.order.update({ where: { id: old.id }, data: { createdAt: new Date("2026-12-01T10:00:00Z") } });
  const neu = await createOrder({
    clientId: aurora,
    items: [
      { categoryId: cat.Candongas, reference: "CD-12", quantity: "6", estimatedGrams: "45" },
      { categoryId: cat["Gucci y rústica"], reference: "GR-45", quantity: "4", estimatedGrams: "40" },
    ],
  });
  return { old, neu };
}

describe("por preparar", () => {
  it("la cola va del pedido más antiguo al más nuevo y separar no toca el saldo", async () => {
    const { old, neu } = await twoOrders();
    const extra = await createOrder({ clientId: aurora, items: [{ categoryId: cat.Topos, reference: "TP-030", quantity: "2", estimatedGrams: "3" }] });
    const q = await prepQueue();
    const topos = q.rows.filter((r) => r.reference === "TP-030");
    expect(topos.map((r) => r.orderId)).toEqual([old.id, extra.id]);
    expect(q.rows[0].orderId).toBe(old.id);
    const before = (await ledgerBalance(aurora)).toString();
    const item = q.rows.find((r) => r.orderId === neu.id && r.reference === "CD-12")!;
    await prepareItem({ orderItemId: item.orderItemId, quantity: "6", grams: "45", userId });
    expect((await ledgerBalance(aurora)).toString()).toBe(before);
    expect((await reconcile(aurora)).ok).toBe(true);
    const after = await prepQueue();
    expect(after.rows.find((r) => r.orderItemId === item.orderItemId)).toMatchObject({ preparedQty: 6, toPrepare: 0 });
    await expect(prepareItem({ orderItemId: item.orderItemId, quantity: "1", grams: "1", userId })).rejects.toThrow(/No quedan/);
  });

  it("con todo separado pasa solo a Listo; al quitar vuelve a su etapa", async () => {
    const { neu } = await twoOrders();
    const o = (await getOrder(neu.id))!;
    await prepareItem({ orderItemId: o.items[0].id, quantity: "6", grams: "45", userId });
    expect((await db.order.findUnique({ where: { id: neu.id } }))!.status).toBe("PENDIENTE");
    const p2 = await prepareItem({ orderItemId: o.items[1].id, quantity: "4", grams: "40", userId, idempotencyKey: "sep-1" });
    // Doble toque: misma clave, una sola separación.
    await prepareItem({ orderItemId: o.items[1].id, quantity: "4", grams: "40", userId, idempotencyKey: "sep-1" });
    expect(await db.orderItemPrep.count()).toBe(2);
    expect((await db.order.findUnique({ where: { id: neu.id } }))!.status).toBe("LISTO");
    await unprepare(p2.id, userId, "Era para otro cliente");
    expect((await db.order.findUnique({ where: { id: neu.id } }))!.status).toBe("PENDIENTE");
    const h = await orderPrepHistory(neu.id);
    expect(h.map((x) => x.action)).toEqual(["QUITAR_SEPARACION", "SEPARAR", "SEPARAR"]);
  });

  it("entregar lo preparado sin cambios descuenta el saldo, emite comprobante y cierra el pedido", async () => {
    const { neu } = await twoOrders();
    const o = (await getOrder(neu.id))!;
    await prepareItem({ orderItemId: o.items[0].id, quantity: "6", grams: "45", userId });
    await prepareItem({ orderItemId: o.items[1].id, quantity: "4", grams: "40", userId });
    await recordNotice(neu.id, userId);
    const prep = (await orderPrep(neu.id))!;
    expect(prep.notified).toHaveLength(2);
    const before = await ledgerBalance(aurora);
    const d = await confirmDeliveryFromPrep({
      orderId: neu.id, deliveredAt: "2026-12-10", responsibleId: userId, confirmChanges: false, idempotencyKey: "ent-1",
      lines: prep.preps.map((p) => ({ prepId: p.id, orderItemId: p.orderItemId, label: "", quantity: String(p.quantity), grams: p.grams })),
    });
    expect(d.totalGrams.toString()).toBe("85");
    expect(d.rateInRange).toBe(true);
    expect(d.fromOrderId).toBe(neu.id);
    expect(JSON.parse(d.prepChanges!)).toEqual([]);
    expect((await ledgerBalance(aurora)).toString()).toBe(before.sub(85).toString());
    expect(await db.deliveryDocument.count({ where: { deliveryId: d.id } })).toBe(1);
    expect((await db.order.findUnique({ where: { id: neu.id } }))!.status).toBe("ENTREGADO");
    expect(await db.orderItemPrep.count({ where: { status: "ENTREGADA" } })).toBe(2);
    // Revertir devuelve las piezas a separadas y el pedido a Listo.
    await reverseDelivery(d.id, "Error de prueba", userId);
    expect(await db.orderItemPrep.count({ where: { status: "SEPARADA" } })).toBe(2);
    expect((await db.order.findUnique({ where: { id: neu.id } }))!.status).toBe("LISTO");
  });

  it("con cambios exige aprobarlos y los guarda", async () => {
    const { old, neu } = await twoOrders();
    const o = (await getOrder(neu.id))!;
    const other = (await createOrder({ clientId: aurora, items: [{ categoryId: cat.Topos, reference: "TP-030", quantity: "2", estimatedGrams: "3" }] }));
    const otherItem = (await getOrder(other.id))!.items[0];
    await prepareItem({ orderItemId: o.items[0].id, quantity: "6", grams: "45", userId });
    await prepareItem({ orderItemId: o.items[1].id, quantity: "4", grams: "40", userId });
    const prep = (await orderPrep(neu.id))!;
    const lines = [
      { prepId: prep.preps[0].id, orderItemId: prep.preps[0].orderItemId, label: "", quantity: "6", grams: "44,8" },
      { prepId: prep.preps[1].id, orderItemId: prep.preps[1].orderItemId, label: "", quantity: "4", grams: "40", excluded: true },
      { orderItemId: otherItem.id, label: "x", quantity: "2", grams: "3" },
    ];
    const base = { orderId: neu.id, deliveredAt: "2026-12-10", responsibleId: userId, lines };
    await expect(confirmDeliveryFromPrep({ ...base, confirmChanges: false })).rejects.toThrow(/Hay 3 cambios/);
    expect(await db.delivery.count()).toBe(0);
    // Fuera del rango 80–150 g (47,8 g): tarifa manual por línea, como hoy.
    await expect(confirmDeliveryFromPrep({ ...base, confirmChanges: true })).rejects.toThrow();
    const d = await confirmDeliveryFromPrep({ ...base, confirmChanges: true, lines: lines.map((l) => ({ ...l, manualRate: "45.000" })) });
    expect(d.totalGrams.toString()).toBe("47.8");
    const changes = JSON.parse(d.prepChanges!);
    expect(changes.map((c: { kind: string }) => c.kind)).toEqual(["PESO", "NO_SE_ENTREGA", "AGREGADA"]);
    expect(changes[2].label).toContain(other.number);
    // La pieza no entregada sigue separada; el pedido queda parcial y Listo con lo que falta separado.
    const left = await db.orderItemPrep.findMany({ where: { status: "SEPARADA" } });
    expect(left.map((p) => p.id)).toEqual([prep.preps[1].id]);
    expect((await db.order.findUnique({ where: { id: neu.id } }))!.status).toBe("ENTREGADO_PARCIAL");
    expect((await orderPrep(neu.id))!.readiness.ready).toBe(true);
    expect((await orderPrepHistory(neu.id))[0].action).toBe("ENTREGA_PREPARADO");
    expect(old.id).toBeDefined();
  });

  it("una entrega normal consume las separaciones que ya no tienen piezas pendientes", async () => {
    const { old } = await twoOrders();
    const it = (await getOrder(old.id))!.items[0];
    await prepareItem({ orderItemId: it.id, quantity: "6", grams: "9", userId });
    await confirmDelivery({ clientId: santaFe, deliveredAt: "2026-12-10", responsibleId: userId, lines: [{ categoryId: cat.Topos, orderItemId: it.id, quantity: "6", weighMode: "TOTAL", grams: "9", manualRate: "40000" }] });
    expect(await db.orderItemPrep.count({ where: { status: "SEPARADA" } })).toBe(0);
    expect((await db.order.findUnique({ where: { id: old.id } }))!.status).toBe("ENTREGADO");
  });
});
