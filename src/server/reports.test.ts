import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { resetDb } from "../../test/reset";
import { DEFAULT_LABOR_TABLE, LABOR_RANGE } from "@/domain/labor";
import { periodFrom } from "@/domain/reports";
import { todayBogota } from "@/domain/receipts";
import { saveReceipt } from "./receipts";
import { confirmDelivery, reverseDelivery } from "./deliveries";
import { addPayment, createProduct, createSale, reversePayment } from "./wholesale";
import { clientTimeline, periodReport } from "./reports";

// Criterio de salida de la Fase 6: indicadores reconciliados con los movimientos, flujos separados de saldos.
let clientId: string;
let userId: string;
let anillo: string;

beforeEach(async () => {
  await resetDb();
  userId = (await db.user.create({ data: { name: "Prueba", email: "prueba@demo.local", role: "ADMIN" } })).id;
  clientId = (await db.client.create({ data: { code: "CL-9001", name: "Cliente ambos", idNumber: "TEST-1", businessLine: "AMBOS" } })).id;
  for (const [i, c] of DEFAULT_LABOR_TABLE.entries()) {
    const cat = await db.laborCategory.create({ data: { name: c.name, description: c.description, sortOrder: i, rates: { create: { version: 1, ratePerGram: c.ratePerGram, ...LABOR_RANGE } } } });
    if (c.name === "Anillo") anillo = cat.id;
  }
});

const line = (grams: string) => ({ categoryId: anillo, quantity: "1", weighMode: "TOTAL", grams, manualRate: "45.000" });

describe("reportes por período (integración)", () => {
  it("guion completo: flujos del período, saldos al corte y conciliación", async () => {
    // Antes del período: recepción de 100 g a 750 → 103,5 g
    await saveReceipt({ clientId, receivedAt: "2026-11-20", responsibleId: userId, notes: null, lines: [{ grossGrams: "100", fineness: "750", unit: "MILESIMAS" }] }, { confirm: true });
    // En el período: entregas de 40 y 25 g, la de 25 revertida
    await confirmDelivery({ clientId, deliveredAt: "2026-12-02", responsibleId: userId, lines: [line("40")] });
    const d2 = await confirmDelivery({ clientId, deliveredAt: "2026-12-03", responsibleId: userId, lines: [line("25")] });
    await reverseDelivery(d2.id, "Error de pesaje", userId);
    // Pesos: venta de 4.400.000 con abono de 1.500.000 y otro anulado
    const p = await createProduct({ reference: "PUL-1", name: "Pulsera", category: "Pulseras", price: "1.100.000" });
    const s = await createSale({ clientId, soldAt: "2026-12-04", responsibleId: userId, lines: [{ productId: p.id, quantity: "4", unitPrice: "1.100.000" }] });
    await addPayment(s.id, { amount: "1.500.000", method: "EFECTIVO", paidAt: "2026-12-05" });
    const bad = await addPayment(s.id, { amount: "500.000", method: "EFECTIVO", paidAt: "2026-12-05" });
    await reversePayment(bad.id, "Billete falso", userId);

    const r = await periodReport(periodFrom({ desde: "2026-12-01", hasta: todayBogota() }, todayBogota()));
    expect(r.grams.opening.toString()).toBe("103.5");
    expect(r.grams.delivered.toString()).toBe("65");
    expect(r.grams.reversals.toString()).toBe("25");
    expect(r.grams.closing.toString()).toBe("63.5");
    expect(r.flows.deliveries).toBe(1); // la revertida no cuenta como entrega vigente
    expect(r.money.opening.toString()).toBe("0");
    expect(r.money.sold.toString()).toBe("4400000");
    expect(r.money.collected.toString()).toBe("2000000");
    expect(r.money.voided.toString()).toBe("500000");
    expect(r.money.closing.toString()).toBe("2900000");
    expect(r.checks.length).toBeGreaterThanOrEqual(7);
    expect(r.allOk).toBe(true);
    expect(r.perClient).toHaveLength(1);

    // Período anterior: solo el saldo inicial, sin flujos
    const nov = await periodReport(periodFrom({ desde: "2026-11-01", hasta: "2026-11-30" }, todayBogota()));
    expect(nov.grams.committed.toString()).toBe("103.5");
    expect(nov.grams.closing.toString()).toBe("103.5");
    expect(nov.money.closing.toString()).toBe("0");
    expect(nov.allOk).toBe(true);

    const tl = await clientTimeline(clientId);
    expect(tl.map((e) => e.kind)).toEqual(expect.arrayContaining(["RECEPCION", "ENTREGA", "REVERSION", "VENTA", "ABONO"]));
    expect(tl[0].at.getTime()).toBeGreaterThanOrEqual(tl[tl.length - 1].at.getTime());
  });

  it("filtrado por cliente no mezcla clientes", async () => {
    const other = (await db.client.create({ data: { code: "CL-9002", name: "Otro", idNumber: "TEST-2", businessLine: "MANO_DE_OBRA" } })).id;
    await saveReceipt({ clientId: other, receivedAt: "2026-12-02", responsibleId: userId, notes: null, lines: [{ grossGrams: "10", fineness: "1000", unit: "MILESIMAS" }] }, { confirm: true });
    const p = periodFrom({ desde: "2026-12-01", hasta: todayBogota() }, todayBogota());
    expect((await periodReport(p, clientId)).grams.closing.toString()).toBe("0");
    const all = await periodReport(p);
    expect(all.grams.committed.toString()).toBe("13.8");
    expect(all.allOk).toBe(true);
  });
});
