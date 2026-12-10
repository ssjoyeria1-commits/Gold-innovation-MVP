import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { resetDb } from "../../test/reset";
import { DEFAULT_LABOR_TABLE, LABOR_RANGE } from "@/domain/labor";
import { gramAccounts, ledgerBalance, reconcile } from "./ledger";
import { saveReceipt } from "./receipts";
import { confirmDelivery, DeliveryError, reverseDelivery } from "./deliveries";
import { cancelOrder, createOrder, getOrder, OrderError, reservedByClient } from "./orders";
import { currentRates, updateRate } from "./labor";

// Casos de la sección 8 del documento maestro: 103,5 − 40 − 25 = 38,5; bloqueo de 39 g; reversión.
let clientId: string;
let userId: string;
let cat: Record<string, string>;

beforeEach(async () => {
  await resetDb();
  userId = (await db.user.create({ data: { name: "Prueba", email: "prueba@demo.local", role: "ADMIN" } })).id;
  clientId = (await db.client.create({ data: { code: "CL-9001", name: "Cliente de prueba", idNumber: "TEST-1", businessLine: "AMBOS" } })).id;
  cat = {};
  for (const [i, c] of DEFAULT_LABOR_TABLE.entries()) {
    const created = await db.laborCategory.create({
      data: { name: c.name, description: c.description, sortOrder: i, rates: { create: { version: 1, ratePerGram: c.ratePerGram, ...LABOR_RANGE } } },
    });
    cat[c.name] = created.id;
  }
  await saveReceipt(
    { clientId, receivedAt: "2026-12-09", responsibleId: userId, notes: null, lines: [{ grossGrams: "100", fineness: "750", unit: "MILESIMAS" }] },
    { confirm: true },
  );
});

const header = () => ({ clientId, deliveredAt: "2026-12-09", responsibleId: userId, notes: null });

/** Cliente con una recepción de 100 g de oro puro (dentro de 80–150 g): sus entregas usan la tabla (D-33). Saldo 138 g. */
async function inRangeClient() {
  const id = (await db.client.create({ data: { code: "CL-9002", name: "Cliente en rango", idNumber: "TEST-2", businessLine: "MANO_DE_OBRA" } })).id;
  await saveReceipt({ clientId: id, receivedAt: "2026-12-09", responsibleId: userId, notes: null, lines: [{ grossGrams: "100", fineness: "1000", unit: "MILESIMAS" }] }, { confirm: true });
  return { ...header(), clientId: id };
}
const line = (categoryId: string, grams: string, extra: Record<string, string> = {}) => ({
  categoryId,
  quantity: "1",
  weighMode: "TOTAL",
  grams,
  manualRate: "40.000",
  ...extra,
});

describe("entregas", () => {
  it("103,5 − 40 − 25 = 38,5 g y el libro cuadra", async () => {
    const a = await confirmDelivery({ ...header(), lines: [line(cat.Anillo, "40")] });
    expect(a.number).toBe("EN-000001");
    expect(a.balanceBefore.toString()).toBe("103.5");
    expect(a.balanceAfter.toString()).toBe("63.5");
    const b = await confirmDelivery({ ...header(), lines: [line(cat.Topos, "25")] });
    expect(b.balanceAfter.toString()).toBe("38.5");
    expect((await ledgerBalance(clientId)).toString()).toBe("38.5");
    const acc = (await gramAccounts(clientId)).get(clientId)!;
    expect(acc.delivered.toString()).toBe("65");
    expect((await reconcile(clientId)).ok).toBe(true);
  });

  it("con 38,5 g pendientes, entregar 39 g se bloquea y no cambia nada", async () => {
    await confirmDelivery({ ...header(), lines: [line(cat.Anillo, "65")] });
    await expect(confirmDelivery({ ...header(), lines: [line(cat.Anillo, "39")] })).rejects.toThrow(/Sobreentrega/);
    expect(await db.delivery.count()).toBe(1);
    expect((await ledgerBalance(clientId)).toString()).toBe("38.5");
  });

  it("las entregas gastan las recepciones en orden de llegada: la tabla depende de la que se está gastando", async () => {
    // Primera recepción: 75 g puros (103,5 g de joyería), fuera de rango. Segunda: 100 g puros (138 g), dentro.
    await saveReceipt({ clientId, receivedAt: "2026-12-10", responsibleId: userId, notes: null, lines: [{ grossGrams: "100", fineness: "1000", unit: "MILESIMAS" }] }, { confirm: true });
    const a = await confirmDelivery({ ...header(), lines: [line(cat.Anillo, "100", { manualRate: "45.000" })] });
    expect(a).toMatchObject({ rateInRange: false, rangeReceipt: "RC-000001" });
    // Quedan 3,5 g de la primera: la siguiente entrega aún sale de ella.
    const b = await confirmDelivery({ ...header(), lines: [line(cat.Anillo, "3,5", { manualRate: "45.000" })] });
    expect(b.rangeReceipt).toBe("RC-000001");
    // Agotada la primera, la siguiente sale de la segunda (100 g puros): usa la tabla.
    const c = await confirmDelivery({ ...header(), lines: [{ categoryId: cat.Anillo, quantity: "1", weighMode: "TOTAL", grams: "50" }] });
    expect(c).toMatchObject({ rateInRange: true, rangeReceipt: "RC-000002" });
    // Revertir la primera devuelve su oro: la próxima vuelve a salir de RC-000001.
    await reverseDelivery(a.id, "Prueba de orden", userId);
    const { receiptSource } = await import("./deliveries");
    expect((await receiptSource(clientId))?.number).toBe("RC-000001");
  });

  it("doble confirmación con la misma clave descuenta una sola vez", async () => {
    const input = { ...header(), idempotencyKey: "k-1", lines: [line(cat.Anillo, "40")] };
    const [x, y] = await Promise.all([confirmDelivery(input), confirmDelivery(input)]);
    expect(x.id).toBe(y.id);
    expect(await db.delivery.count()).toBe(1);
    expect((await ledgerBalance(clientId)).toString()).toBe("63.5");
  });

  it("si la recepción tuvo 80–150 g puros usa la tabla y guarda la versión de tarifa", async () => {
    // 40 g de anillos (45.000) + 50 g de topos (40.000) = 90 g, del oro de una recepción de 100 g puros
    const d = await confirmDelivery({
      ...(await inRangeClient()),
      lines: [
        { categoryId: cat.Anillo, quantity: "8", weighMode: "POR_PIEZA", grams: "5" },
        { categoryId: cat.Topos, quantity: "10", weighMode: "TOTAL", grams: "50" },
      ],
    });
    expect(d.rateInRange).toBe(true);
    expect(d.rangeReceipt).toBe("RC-000002");
    expect(d.rangePureGrams?.toString()).toBe("100");
    expect(d.totalPieces).toBe(18);
    expect(d.laborTotal.toString()).toBe("3800000");
    const items = await db.deliveryItem.findMany({ where: { deliveryId: d.id }, orderBy: { line: "asc" } });
    expect(items[0].unitGrams?.toString()).toBe("5");
    expect(items[0].rateSource).toBe("TABLA");
    expect(items[0].rateVersion).toBe(1);
  });

  it("si la recepción tuvo menos de 80 g puros (75 g) exige tarifa manual y la guarda como MANUAL", async () => {
    await expect(confirmDelivery({ ...header(), lines: [{ ...line(cat.Anillo, "40"), manualRate: "" }] })).rejects.toBeInstanceOf(DeliveryError);
    const d = await confirmDelivery({ ...header(), lines: [line(cat.Anillo, "40", { manualRate: "46.000" })] });
    expect(d.rateInRange).toBe(false);
    expect(d.laborTotal.toString()).toBe("1840000");
    const it0 = await db.deliveryItem.findFirstOrThrow({ where: { deliveryId: d.id } });
    expect(it0.rateSource).toBe("MANUAL");
    expect(it0.rateVersion).toBeNull();
  });

  it("cambiar la tarifa crea versión 2 y las entregas anteriores conservan la suya", async () => {
    const before = await confirmDelivery({
      ...(await inRangeClient()),
      lines: [{ categoryId: cat.Anillo, quantity: "1", weighMode: "TOTAL", grams: "90" }],
    });
    await updateRate(cat.Anillo, { ratePerGram: "47.000", minGrams: "80", maxGrams: "150" }, userId);
    const rates = await currentRates();
    expect(rates[cat.Anillo].version).toBe(2);
    expect(rates[cat.Anillo].ratePerGram).toBe("47000");
    const it0 = await db.deliveryItem.findFirstOrThrow({ where: { deliveryId: before.id } });
    expect(it0.rateApplied.toString()).toBe("45000");
  });

  it("revertir la entrega de 25 g devuelve el saldo a 63,5 g", async () => {
    await confirmDelivery({ ...header(), lines: [line(cat.Anillo, "40")] });
    const b = await confirmDelivery({ ...header(), lines: [line(cat.Topos, "25")] });
    await expect(reverseDelivery(b.id, "x", userId)).rejects.toThrow(/motivo/);
    const r = await reverseDelivery(b.id, "Pieza devuelta por defecto", userId);
    expect(r.status).toBe("REVERTIDA");
    expect((await ledgerBalance(clientId)).toString()).toBe("63.5");
    await reverseDelivery(b.id, "Pieza devuelta por defecto", userId); // idempotente
    expect((await ledgerBalance(clientId)).toString()).toBe("63.5");
    expect((await reconcile(clientId)).ok).toBe(true);
  });
});

describe("pedidos", () => {
  const order = () =>
    createOrder({
      clientId,
      dueDate: "2026-12-20",
      userId,
      items: [
        { categoryId: cat.Anillo, quantity: "4", estimatedGrams: "20", reference: "AN-01" },
        { categoryId: cat.Topos, quantity: "2", estimatedGrams: "6" },
      ],
    });

  it("reserva gramos sin tocar el saldo", async () => {
    const o = await order();
    expect(o.number).toBe("PE-000001");
    expect((await reservedByClient(clientId)).get(clientId)?.toString()).toBe("26");
    expect((await ledgerBalance(clientId)).toString()).toBe("103.5");
  });

  it("entrega parcial y total actualizan el estado del pedido; la reversión lo devuelve", async () => {
    const o = await order();
    const full = await getOrder(o.id);
    const [anillos, topos] = full!.items;
    await confirmDelivery({
      ...header(),
      lines: [{ categoryId: cat.Anillo, orderItemId: anillos.id, quantity: "4", weighMode: "POR_PIEZA", grams: "5.2", manualRate: "45000" }],
    });
    let g = await getOrder(o.id);
    expect(g!.status).toBe("ENTREGADO_PARCIAL");
    expect(g!.reserved.toString()).toBe("6");
    await expect(
      confirmDelivery({ ...header(), lines: [{ categoryId: cat.Topos, orderItemId: topos.id, quantity: "3", weighMode: "TOTAL", grams: "9", manualRate: "1" }] }),
    ).rejects.toBeInstanceOf(DeliveryError);
    const last = await confirmDelivery({
      ...header(),
      lines: [{ categoryId: cat.Topos, orderItemId: topos.id, quantity: "2", weighMode: "TOTAL", grams: "6.4", manualRate: "40000" }],
    });
    g = await getOrder(o.id);
    expect(g!.status).toBe("ENTREGADO");
    expect(g!.reserved.toString()).toBe("0");
    await reverseDelivery(last.id, "Error de registro", userId);
    expect((await getOrder(o.id))!.status).toBe("ENTREGADO_PARCIAL");
  });

  it("solo se cancela un pedido sin piezas entregadas", async () => {
    const o = await order();
    const items = (await getOrder(o.id))!.items;
    await confirmDelivery({ ...header(), lines: [{ categoryId: cat.Anillo, orderItemId: items[0].id, quantity: "1", weighMode: "TOTAL", grams: "5", manualRate: "45000" }] });
    await expect(cancelOrder(o.id, "Cliente desiste", userId)).rejects.toBeInstanceOf(OrderError);
    const o2 = await order();
    const c = await cancelOrder(o2.id, "Cliente desiste", userId);
    expect(c.status).toBe("CANCELADO");
  });
});

describe("comprobantes", () => {
  it("cada entrega confirmada emite su comprobante CE con el contenido congelado", async () => {
    const { getDocument, ensureDocument } = await import("./documents");
    const d = await confirmDelivery({ ...header(), lines: [line(cat.Anillo, "40", { reference: "AN-1" })] });
    const doc = await db.deliveryDocument.findUniqueOrThrow({ where: { deliveryId: d.id } });
    expect(doc.number).toBe("CE-000001");
    const full = (await getDocument(doc.id))!;
    expect(full.intact).toBe(true);
    expect(full.snapshot.totales).toMatchObject({ grams: "40", balanceBefore: "103.5", balanceAfter: "63.5", labor: "1600000", pieces: 1 });
    expect(full.snapshot.lineas[0]).toMatchObject({ categoryName: "Anillo", reference: "AN-1", rateSource: "MANUAL" });
    expect(full.snapshot.empresa.nit).toBe("Pendiente de confirmar");
    // Reemitir no crea otro ni cambia el consecutivo.
    expect((await ensureDocument(d.id)).id).toBe(doc.id);
    expect(await db.deliveryDocument.count()).toBe(1);
  });

  it("reimprimir, descargar o compartir no cambia el saldo ni el documento, aunque cambien cliente y tarifas", async () => {
    const { getDocument, recordDocumentEvent } = await import("./documents");
    const { renderDocumentPdf } = await import("./pdf");
    const h = await inRangeClient();
    const d = await confirmDelivery({ ...h, lines: [{ categoryId: cat.Anillo, quantity: "2", weighMode: "TOTAL", grams: "90" }] });
    const doc = await db.deliveryDocument.findUniqueOrThrow({ where: { deliveryId: d.id } });
    const before = (await getDocument(doc.id))!;
    expect(before.snapshot.totales).toMatchObject({ rateInRange: true, rangeReceipt: "RC-000002", rangePureGrams: "100" });
    await db.client.update({ where: { id: h.clientId }, data: { name: "Nombre cambiado" } });
    await updateRate(cat.Anillo, { ratePerGram: "50000", minGrams: "80", maxGrams: "150" }, userId);
    for (const a of ["IMPRIMIR", "PDF", "WHATSAPP", "IMPRIMIR"] as const) await recordDocumentEvent(doc.id, a);
    const pdf = await renderDocumentPdf(before.snapshot, { paper: "CARTA" });
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    const after = (await getDocument(doc.id))!;
    expect(after.snapshot).toEqual(before.snapshot);
    expect(after.snapshot.cliente.name).toBe("Cliente en rango");
    expect(after.snapshot.lineas[0].rateApplied).toBe("45000");
    expect(after.number).toBe(before.number);
    expect((await ledgerBalance(h.clientId)).toString()).toBe("48");
    expect(after.events.map((e) => e.action)).toEqual(["EMITIR", "IMPRIMIR", "PDF", "WHATSAPP", "IMPRIMIR"]);
  });

  it("el comprobante lista los pedidos asociados con lo que falta", async () => {
    const { getDocument } = await import("./documents");
    const o = await createOrder({ clientId, userId, items: [{ categoryId: cat.Anillo, quantity: "4", estimatedGrams: "20" }] });
    const item = (await getOrder(o.id))!.items[0];
    const d = await confirmDelivery({ ...header(), lines: [{ categoryId: cat.Anillo, orderItemId: item.id, quantity: "3", weighMode: "POR_PIEZA", grams: "5", manualRate: "45000" }] });
    const doc = await db.deliveryDocument.findUniqueOrThrow({ where: { deliveryId: d.id } });
    const s = (await getDocument(doc.id))!.snapshot;
    expect(s.lineas[0].orderNumber).toBe(o.number);
    expect(s.pedidos).toEqual([{ number: o.number, status: "ENTREGADO_PARCIAL", items: [{ categoryName: "Anillo", reference: null, quantity: 4, delivered: 3, pending: 1 }] }]);
  });
});
