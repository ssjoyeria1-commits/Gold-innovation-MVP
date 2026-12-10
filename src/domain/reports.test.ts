import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import { csvDate, gramReport, moneyBalanceAt, moneyReport, periodFrom, toCSV } from "./reports";

const at = (ymd: string, h = 12) => new Date(`${ymd}T${String(h).padStart(2, "0")}:00:00-05:00`);

describe("períodos", () => {
  it("atajos y fechas personalizadas en hora de Colombia", () => {
    expect(periodFrom({}, "2026-12-10")).toMatchObject({ from: "2026-12-01", to: "2026-12-10", preset: "mes" });
    expect(periodFrom({ periodo: "7d" }, "2026-12-10")).toMatchObject({ from: "2026-12-04", to: "2026-12-10" });
    expect(periodFrom({ periodo: "mes-anterior" }, "2026-01-15")).toMatchObject({ from: "2025-12-01", to: "2025-12-31" });
    expect(periodFrom({ periodo: "anio" }, "2026-12-10")).toMatchObject({ from: "2026-01-01" });
    const p = periodFrom({ desde: "2026-12-05", hasta: "2026-12-07" }, "2026-12-10");
    expect(p.preset).toBe("personalizado");
    expect(p.start.toISOString()).toBe("2026-12-05T05:00:00.000Z");
    expect(p.end.toISOString()).toBe("2026-12-08T05:00:00.000Z");
    expect(periodFrom({ desde: "2026-12-09", hasta: "2026-12-01" }, "2026-12-10").preset).toBe("mes");
  });
});

describe("gramos: flujos y saldos", () => {
  const rows = [
    { clientId: "a", type: "COMPROMISO", sourceType: "RECEPCION", amount: "103.5", occurredAt: at("2026-11-20") },
    { clientId: "a", type: "ENTREGA", sourceType: "ENTREGA", amount: "-40", occurredAt: at("2026-12-02") },
    { clientId: "a", type: "ENTREGA", sourceType: "ENTREGA", amount: "-25", occurredAt: at("2026-12-03") },
    { clientId: "a", type: "REVERSION", sourceType: "ENTREGA", amount: "25", occurredAt: at("2026-12-04") },
    { clientId: "a", type: "COMPROMISO", sourceType: "RECEPCION", amount: "10", occurredAt: at("2026-12-20") },
  ];
  it("separa saldo inicial, flujos del período y saldo al corte", () => {
    const r = gramReport(rows, periodFrom({ desde: "2026-12-01", hasta: "2026-12-10" }, "2026-12-10"));
    expect(r.opening.toString()).toBe("103.5");
    expect(r.delivered.toString()).toBe("65");
    expect(r.reversals.toString()).toBe("25");
    expect(r.committed.toString()).toBe("0");
    expect(r.closing.toString()).toBe("63.5");
    expect(r.movements).toBe(3);
    expect(r.ok).toBe(true);
  });
});

describe("pesos: cartera por fechas", () => {
  const sales = [
    { clientId: "b", total: "9550000", soldAt: at("2026-11-30"), cancelledAt: null },
    { clientId: "b", total: "1000000", soldAt: at("2026-12-02"), cancelledAt: at("2026-12-05", 9) },
  ];
  const payments = [
    { clientId: "b", amount: "3000000", paidAt: at("2026-12-03"), reversedAt: null },
    { clientId: "b", amount: "500000", paidAt: at("2026-12-04"), reversedAt: at("2026-12-04", 8) }, // anulado "antes" de la hora del abono
  ];
  it("ventas, anulaciones, abonos y abonos anulados del período; identidad exacta", () => {
    const r = moneyReport(sales, payments, periodFrom({ desde: "2026-12-01", hasta: "2026-12-10" }, "2026-12-10"));
    expect(r.opening.toString()).toBe("9550000");
    expect(r.sold.toString()).toBe("1000000");
    expect(r.cancelled.toString()).toBe("1000000");
    expect(r.collected.toString()).toBe("3500000");
    expect(r.voided.toString()).toBe("500000");
    expect(r.closing.toString()).toBe("6550000");
    expect(r.ok).toBe(true);
  });
  it("saldo a una fecha intermedia", () => {
    expect(moneyBalanceAt(sales, payments, at("2026-12-03", 13)).toString()).toBe(new Decimal(10550000 - 3000000).toString());
  });
});

describe("CSV", () => {
  it("punto y coma, coma decimal, comillas y BOM", () => {
    const csv = toCSV(["Cliente", "Gramos"], [["Joyería \"Aurora\"; S.A.S.", new Decimal("103.5")]]);
    expect(csv.startsWith("﻿Cliente;Gramos\r\n")).toBe(true);
    expect(csv).toContain('"Joyería ""Aurora""; S.A.S.";103,5');
    expect(csvDate(at("2026-12-05"))).toBe("05/12/2026");
  });
});
