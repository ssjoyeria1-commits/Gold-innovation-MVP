import { describe, expect, it } from "vitest";
import { checksumOf, documentNumber, paperFrom, readSnapshot, stableJson, waPhone, whatsappLink, type DocumentSnapshot } from "./documents";

const snap = (): DocumentSnapshot => ({
  version: 1,
  number: "CE-000001",
  issuedAt: "2026-12-09T15:00:00.000Z",
  empresa: { nombre: "Gold Innovation", razonSocial: "Pendiente de confirmar", nit: "Pendiente de confirmar", direccion: "Pendiente de confirmar", telefono: "Pendiente de confirmar", desde: 2009 },
  cliente: { code: "CL-0001", name: "Joyería Aurora S.A.S.", idType: "NIT", idNumber: "900000001-1", phone: "573105550101", city: "Medellín", address: null },
  entrega: { number: "EN-000002", deliveredAt: "2026-12-09T17:00:00.000Z", responsible: "Admin", notes: null },
  lineas: [],
  pedidos: [],
  totales: { pieces: 8, grams: "40", labor: "1800000", balanceBefore: "103.5", balanceAfter: "63.5", rateInRange: false },
  regla: { factor: "1.38", provisional: true },
});

describe("comprobante", () => {
  it("consecutivo CE de seis dígitos", () => {
    expect(documentNumber(1)).toBe("CE-000001");
    expect(documentNumber(123)).toBe("CE-000123");
  });
  it("la huella no depende del orden de las claves y detecta cambios", () => {
    const a = snap();
    const b = JSON.parse(stableJson(a)) as DocumentSnapshot;
    expect(checksumOf(b)).toBe(checksumOf(a));
    const sum = checksumOf(a);
    expect(readSnapshot(JSON.stringify(a), sum).intact).toBe(true);
    const tampered = { ...a, totales: { ...a.totales, balanceAfter: "70" } };
    expect(readSnapshot(JSON.stringify(tampered), sum).intact).toBe(false);
  });
  it("teléfono para WhatsApp con indicativo 57", () => {
    expect(waPhone("310 555 0101")).toBe("573105550101");
    expect(waPhone("+57 310 555 0101")).toBe("573105550101");
    expect(waPhone("")).toBeNull();
    expect(waPhone("12345")).toBeNull();
  });
  it("enlace wa.me con texto codificado y sin teléfono deja elegir contacto", () => {
    expect(whatsappLink("3105550101", "Hola, 40,0 g")).toBe("https://wa.me/573105550101?text=Hola%2C%2040%2C0%20g");
    expect(whatsappLink(null, "x")).toBe("https://wa.me/?text=x");
  });
  it("papel A4 por defecto", () => {
    expect(paperFrom("CARTA")).toBe("CARTA");
    expect(paperFrom("otro")).toBe("A4");
    expect(paperFrom(null)).toBe("A4");
  });
});
