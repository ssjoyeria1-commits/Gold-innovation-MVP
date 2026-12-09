import { describe, expect, it } from "vitest";
import { formatDate, formatInt } from "./format";

describe("formatos", () => {
  it("fecha DD/MM/AAAA en hora de Colombia", () => {
    // 03:00 UTC del 10/12 todavía es 09/12 en Bogotá (UTC-5)
    expect(formatDate("2026-12-10T03:00:00Z")).toBe("09/12/2026");
  });
  it("enteros con separador de miles es-CO", () => {
    expect(formatInt(1234567)).toBe("1.234.567");
  });
});
