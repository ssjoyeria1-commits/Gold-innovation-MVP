import { describe, expect, it } from "vitest";
import { computeLines, parseDecimalInput, receiptDate, todayBogota } from "./receipts";

describe("partidas de una recepción", () => {
  it("50 g a 1000 + 20 g a 750 → 70 g brutos, 65 g puros, 89,7 g comprometidos", () => {
    const r = computeLines(
      [
        { grossGrams: "50", fineness: "1000", unit: "MILESIMAS" },
        { grossGrams: "20", fineness: "750", unit: "MILESIMAS" },
      ],
      "1.38",
    );
    expect(r.valid).toBe(true);
    expect(r.totals.gross.toString()).toBe("70");
    expect(r.totals.pure.toString()).toBe("65");
    expect(r.totals.committed.toString()).toBe("89.7");
  });

  it("guarda la ley original y la pureza normalizada", () => {
    const r = computeLines([{ grossGrams: "100", fineness: "18", unit: "QUILATES" }], "1.38");
    expect(r.computed[0].fineness.toString()).toBe("18");
    expect(r.computed[0].purity.toString()).toBe("0.75");
    expect(r.computed[0].committedGrams.toString()).toBe("103.5");
  });

  it("acepta coma decimal y separador de miles es-CO", () => {
    expect(parseDecimalInput("1.234,5")?.toString()).toBe("1234.5");
    expect(parseDecimalInput("12,75")?.toString()).toBe("12.75");
    expect(parseDecimalInput("12.75")?.toString()).toBe("12.75");
    expect(parseDecimalInput("abc")).toBeNull();
  });

  it("marca errores por partida y no la calcula", () => {
    const r = computeLines(
      [
        { grossGrams: "-5", fineness: "750", unit: "MILESIMAS" },
        { grossGrams: "10", fineness: "1200", unit: "MILESIMAS" },
        { grossGrams: "10", fineness: "", unit: "QUILATES" },
        { grossGrams: "10", fineness: "18", unit: "OTRA" },
      ],
      "1.38",
    );
    expect(r.valid).toBe(false);
    expect(r.computed).toHaveLength(0);
    expect(r.errors[0].grossGrams).toMatch(/mayor que 0/);
    expect(r.errors[1].fineness).toMatch(/fuera de rango/);
    expect(r.errors[2].fineness).toMatch(/Escriba la ley/);
    expect(r.errors[3].unit).toBeDefined();
  });

  it("sin partidas no es válida", () => {
    expect(computeLines([], "1.38").valid).toBe(false);
  });
});

describe("fechas de recepción", () => {
  it("la fecha queda en el mismo día de Colombia", () => {
    expect(receiptDate("2026-12-09").toISOString()).toBe("2026-12-09T17:00:00.000Z");
  });
  it("hoy en Colombia", () => {
    expect(todayBogota(new Date("2026-12-10T03:00:00Z"))).toBe("2026-12-09");
  });
});
