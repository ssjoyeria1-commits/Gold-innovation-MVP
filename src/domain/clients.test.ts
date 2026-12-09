import { describe, expect, it } from "vitest";
import { clientInputSchema, formatPhone, nextClientCode, normalizePhone } from "./clients";

describe("teléfono", () => {
  it("celular colombiano de 10 dígitos recibe indicativo 57", () => {
    expect(normalizePhone("310 555 0101")).toBe("573105550101");
  });
  it("respeta un número con +57", () => {
    expect(normalizePhone("+57 (310) 555-0101")).toBe("573105550101");
  });
  it("vacío queda en null", () => {
    expect(normalizePhone("  ")).toBeNull();
  });
  it("número demasiado corto se rechaza", () => {
    expect(() => normalizePhone("12345")).toThrow();
  });
  it("se muestra legible", () => {
    expect(formatPhone("573105550101")).toBe("+57 310 555 0101");
  });
});

describe("validación de cliente", () => {
  const base = {
    name: "Joyería Aurora S.A.S.",
    idType: "NIT",
    idNumber: "900 123 456-7",
    phone: "3105550101",
    email: "Compras@Aurora.example",
    address: "",
    city: "Medellín",
    businessLine: "AMBOS",
    notes: "",
  };
  it("normaliza los datos válidos", () => {
    const r = clientInputSchema.parse(base);
    expect(r.idNumber).toBe("900123456-7");
    expect(r.phone).toBe("573105550101");
    expect(r.email).toBe("compras@aurora.example");
    expect(r.address).toBeNull();
  });
  it("rechaza nombre vacío, correo inválido y línea desconocida", () => {
    const r = clientInputSchema.safeParse({ ...base, name: " ", email: "no-es-correo", businessLine: "OTRA" });
    expect(r.success).toBe(false);
    const fields = r.error!.issues.map((i) => i.path[0]);
    expect(fields).toEqual(expect.arrayContaining(["name", "email", "businessLine"]));
  });
});

describe("consecutivo", () => {
  it("empieza en CL-0001 y suma uno", () => {
    expect(nextClientCode(null)).toBe("CL-0001");
    expect(nextClientCode("CL-0041")).toBe("CL-0042");
  });
});
