import { describe, expect, it } from "vitest";
import { committedGrams, formatGrams, GoldRuleError, pureGrams, purityFrom, receiptTotals } from "./grams";

// Casos de la sección 8 del documento maestro que dependen solo de las fórmulas.
describe("conversión de ley y compromiso (regla provisional 1,38)", () => {
  it("100 g a 750 milésimas → 75 g puros y 103,5 g comprometidos", () => {
    const pure = pureGrams(100, purityFrom(750, "MILESIMAS"));
    expect(pure.toString()).toBe("75");
    expect(committedGrams(pure).toString()).toBe("103.5");
  });

  it("100 g a 18k nominales → mismo resultado", () => {
    const pure = pureGrams(100, purityFrom(18, "QUILATES"));
    expect(pure.toString()).toBe("75");
    expect(committedGrams(pure).toString()).toBe("103.5");
  });

  it("75 % equivale a 750 milésimas", () => {
    expect(purityFrom(75, "PORCENTAJE").toString()).toBe("0.75");
  });

  it("partidas de 50 g a 1000 y 20 g a 750 → 65 g puros y 89,7 g comprometidos", () => {
    const t = receiptTotals([
      { grossGrams: 50, fineness: 1000, unit: "MILESIMAS" },
      { grossGrams: 20, fineness: 750, unit: "MILESIMAS" },
    ]);
    expect(t.gross.toString()).toBe("70");
    expect(t.pure.toString()).toBe("65");
    expect(t.committed.toString()).toBe("89.7");
  });

  it("80 g a 900 → 72 g puros y 99,36 g comprometidos", () => {
    const pure = pureGrams(80, purityFrom(900, "MILESIMAS"));
    expect(committedGrams(pure).toString()).toBe("99.36");
  });

  it("aritmética exacta: 0,1 + 0,2 no produce errores de float", () => {
    const t = receiptTotals([
      { grossGrams: "0.1", fineness: 1000, unit: "MILESIMAS" },
      { grossGrams: "0.2", fineness: 1000, unit: "MILESIMAS" },
    ]);
    expect(t.pure.toString()).toBe("0.3");
  });

  it("acepta coma decimal", () => {
    expect(pureGrams("10,5", 1).toString()).toBe("10.5");
  });
});

describe("rechazos (ley inválida o peso negativo)", () => {
  it.each([
    [0, "MILESIMAS"],
    [1001, "MILESIMAS"],
    [-750, "MILESIMAS"],
    [25, "QUILATES"],
    [101, "PORCENTAJE"],
  ] as const)("ley %s %s se rechaza", (f, u) => {
    expect(() => purityFrom(f, u)).toThrow(GoldRuleError);
  });

  it("peso negativo o cero se rechaza", () => {
    expect(() => pureGrams(-10, 0.75)).toThrow(GoldRuleError);
    expect(() => pureGrams(0, 0.75)).toThrow(GoldRuleError);
  });

  it("texto no numérico se rechaza", () => {
    expect(() => pureGrams("abc", 0.75)).toThrow(GoldRuleError);
  });

  it("recepción sin partidas se rechaza", () => {
    expect(() => receiptTotals([])).toThrow(GoldRuleError);
  });
});

describe("formato de gramos: 1 decimal mínimo, hasta 3 si el valor los tiene", () => {
  it.each([
    [75, "75,0 g"],
    [103.5, "103,5 g"],
    ["38.5", "38,5 g"],
    ["99.36", "99,36 g"],
    ["292.56", "292,56 g"],
    ["0", "0,0 g"],
    ["1234.5", "1.234,5 g"],
    ["10.1234", "10,123 g"],
    ["10.0005", "10,001 g"],
  ])("%s → %s", (v, expected) => {
    expect(formatGrams(v)).toBe(expected);
  });
});
