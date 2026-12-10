import { describe, expect, it } from "vitest";
import { computeDelivery, formatCOP, orderStatusFrom, sourceReceipt, tableApplies, type DeliveryContext } from "./deliveries";

const rates: DeliveryContext["rates"] = {
  anillo: { categoryName: "Anillo", ratePerGram: 45000, version: 1, minGrams: 80, maxGrams: 150 },
  topos: { categoryName: "Topos", ratePerGram: 40000, version: 1, minGrams: 80, maxGrams: 150 },
  balines: { categoryName: "Balines", ratePerGram: 32000, version: 1, minGrams: 80, maxGrams: 150 },
};
// Por defecto el oro sale de una recepción de 100 g puros (dentro del rango de la tabla).
const IN_RANGE = { receiptNumber: "RC-000001", pureGrams: "100" };
const ctx = (balance: string, orderItems: DeliveryContext["orderItems"] = {}, rangeBasis: DeliveryContext["rangeBasis"] = IN_RANGE): DeliveryContext => ({ rates, balance, orderItems, rangeBasis });

describe("entregas", () => {
  it("guion: 103,5 g − 40 g = 63,5 g; luego − 25 g = 38,5 g", () => {
    const a = computeDelivery([{ categoryId: "balines", quantity: "4", weighMode: "POR_PIEZA", grams: "10", manualRate: "32000" }], ctx("103.5"));
    expect(a.valid).toBe(true);
    expect(a.totalGrams.toString()).toBe("40");
    expect(a.balanceAfter.toString()).toBe("63.5");
    const b = computeDelivery([{ categoryId: "anillo", quantity: "5", weighMode: "POR_PIEZA", grams: "5", manualRate: "45000" }], ctx("63.5"));
    expect(b.balanceAfter.toString()).toBe("38.5");
  });

  it("entrega de 39 g sobre saldo de 38,5 g se bloquea", () => {
    const r = computeDelivery([{ categoryId: "anillo", quantity: "1", weighMode: "TOTAL", grams: "39", manualRate: "45000" }], ctx("38.5"));
    expect(r.valid).toBe(false);
    expect(r.globalErrors[0]).toMatch(/Sobreentrega bloqueada/);
  });

  it("peso total de varias líneas = suma de las líneas; peso por pieza × cantidad", () => {
    const r = computeDelivery(
      [
        { categoryId: "anillo", quantity: "3", weighMode: "POR_PIEZA", grams: "12,5" },
        { categoryId: "topos", quantity: "10", weighMode: "TOTAL", grams: "52,25" },
      ],
      ctx("500"),
    );
    expect(r.computed[0].totalGrams.toString()).toBe("37.5");
    expect(r.totalGrams.toString()).toBe("89.75");
    expect(r.totalPieces).toBe(13);
  });

  it("en el rango de 80 a 150 g usa la tabla: mano de obra = gramos × tarifa de la categoría", () => {
    const r = computeDelivery(
      [
        { categoryId: "anillo", quantity: "4", weighMode: "POR_PIEZA", grams: "10" }, // 40 g × 45.000
        { categoryId: "topos", quantity: "20", weighMode: "TOTAL", grams: "50" }, // 50 g × 40.000
      ],
      ctx("500"),
    );
    expect(r.valid).toBe(true);
    expect(r.outOfRange).toBe(false);
    expect(r.computed[0].rateSource).toBe("TABLA");
    expect(r.computed[0].laborAmount.toString()).toBe("1800000");
    expect(r.computed[1].laborAmount.toString()).toBe("2000000");
    expect(r.laborTotal.toString()).toBe("3800000");
  });

  it("las entregas gastan las recepciones en orden de llegada", () => {
    const lots = [
      { number: "RC-1", pureGrams: "90", committedGrams: "124.2" },
      { number: "RC-2", pureGrams: "60", committedGrams: "82.8" },
    ];
    expect(sourceReceipt(lots, 0)?.number).toBe("RC-1");
    expect(sourceReceipt(lots, "124.1")?.remaining.toString()).toBe("0.1");
    expect(sourceReceipt(lots, "124.2")?.number).toBe("RC-2");
    expect(sourceReceipt(lots, "207")).toBeNull();
  });

  it("los límites 80 y 150 g están dentro del rango", () => {
    expect(tableApplies(80, rates.anillo)).toBe(true);
    expect(tableApplies(150, rates.anillo)).toBe(true);
    expect(tableApplies("79.999", rates.anillo)).toBe(false);
    expect(tableApplies("150.001", rates.anillo)).toBe(false);
  });

  it("si la recepción de donde sale el oro está fuera de 80–150 g puros, exige tarifa manual por línea", () => {
    const out = { receiptNumber: "RC-000002", pureGrams: "75" };
    const r = computeDelivery([{ categoryId: "anillo", quantity: "1", weighMode: "TOTAL", grams: "40" }], ctx("100", {}, out));
    expect(r.valid).toBe(false);
    expect(r.outOfRange).toBe(true);
    expect(r.errors[0].manualRate).toMatch(/La tabla no aplica/);
    // Sin recepción con saldo también es manual.
    expect(computeDelivery([{ categoryId: "anillo", quantity: "1", weighMode: "TOTAL", grams: "40" }], ctx("100", {}, null)).outOfRange).toBe(true);
    // Una entrega de 40 g usa la tabla si el oro sale de una recepción de 80 g puros (el total de la entrega no importa).
    expect(computeDelivery([{ categoryId: "anillo", quantity: "1", weighMode: "TOTAL", grams: "40" }], ctx("100", {}, { receiptNumber: "RC-3", pureGrams: "80" })).outOfRange).toBe(false);
    const ok = computeDelivery([{ categoryId: "anillo", quantity: "1", weighMode: "TOTAL", grams: "40", manualRate: "46.000" }], ctx("100", {}, out));
    expect(ok.computed[0].rateSource).toBe("MANUAL");
    expect(ok.computed[0].rateApplied.toString()).toBe("46000");
    expect(ok.laborTotal.toString()).toBe("1840000");
  });

  it("redondea la mano de obra al peso más cercano", () => {
    const r = computeDelivery([{ categoryId: "anillo", quantity: "1", weighMode: "TOTAL", grams: "100,123" }], ctx("200"));
    // 100,123 × 45.000 = 4.505.535
    expect(r.computed[0].laborAmount.toString()).toBe("4505535");
  });

  it("no permite entregar más piezas de las pendientes en el pedido, ni cambiar su categoría", () => {
    const items = { oi1: { id: "oi1", categoryId: "anillo", pendingQty: 3, label: "Anillo" } };
    const r = computeDelivery(
      [
        { categoryId: "anillo", orderItemId: "oi1", quantity: "2", weighMode: "POR_PIEZA", grams: "5", manualRate: "1" },
        { categoryId: "anillo", orderItemId: "oi1", quantity: "2", weighMode: "POR_PIEZA", grams: "5", manualRate: "1" },
      ],
      ctx("500", items),
    );
    expect(r.valid).toBe(false);
    expect(r.errors[0].orderItemId).toMatch(/Solo quedan 3/);
    const c = computeDelivery([{ categoryId: "topos", orderItemId: "oi1", quantity: "1", weighMode: "TOTAL", grams: "5", manualRate: "1" }], ctx("500", items));
    expect(c.errors[0].categoryId).toMatch(/No coincide/);
  });

  it("rechaza cantidades no enteras y pesos inválidos", () => {
    const r = computeDelivery(
      [
        { categoryId: "anillo", quantity: "1,5", weighMode: "TOTAL", grams: "5" },
        { categoryId: "anillo", quantity: "1", weighMode: "TOTAL", grams: "0" },
        { categoryId: "", quantity: "1", weighMode: "TOTAL", grams: "5" },
      ],
      ctx("500"),
    );
    expect(r.errors[0].quantity).toBeDefined();
    expect(r.errors[1].grams).toBeDefined();
    expect(r.errors[2].categoryId).toBeDefined();
  });
});

describe("estado del pedido", () => {
  it("se deriva de lo entregado", () => {
    expect(orderStatusFrom("EN_PRODUCCION", false, [{ quantity: 4, deliveredQty: 0 }])).toBe("EN_PRODUCCION");
    expect(orderStatusFrom("LISTO", false, [{ quantity: 4, deliveredQty: 2 }])).toBe("ENTREGADO_PARCIAL");
    expect(orderStatusFrom("LISTO", false, [{ quantity: 4, deliveredQty: 4 }, { quantity: 1, deliveredQty: 1 }])).toBe("ENTREGADO");
    expect(orderStatusFrom("LISTO", true, [{ quantity: 4, deliveredQty: 0 }])).toBe("CANCELADO");
  });
});

describe("moneda", () => {
  it("COP sin decimales", () => {
    expect(formatCOP(3800000)).toBe("$3.800.000");
  });
});
