import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { resetDb } from "../../test/reset";
import { saveReceipt } from "./receipts";
import { ledgerBalance, reconcile } from "./ledger";
import {
  addPayment,
  cancelSale,
  createDispatch,
  createProduct,
  createSale,
  getSale,
  receivables,
  reverseDispatch,
  reversePayment,
  updateProduct,
  WholesaleError,
} from "./wholesale";

// Criterio de salida de la Fase 5: venta ficticia con abono parcial y saldo correcto, sin tocar los gramos.
let clientId: string;
let laborOnlyId: string;
let userId: string;
let cadena: string;
let topos: string;

beforeEach(async () => {
  await resetDb();
  userId = (await db.user.create({ data: { name: "Prueba", email: "prueba@demo.local", role: "ADMIN" } })).id;
  clientId = (await db.client.create({ data: { code: "CL-9001", name: "Cliente ambos", idNumber: "TEST-1", businessLine: "AMBOS" } })).id;
  laborOnlyId = (await db.client.create({ data: { code: "CL-9002", name: "Solo taller", idNumber: "TEST-2", businessLine: "MANO_DE_OBRA" } })).id;
  cadena = (await createProduct({ reference: "cad-01", name: "Cadena gucci 45 cm", category: "Cadenas", price: "1.850.000", weightGrams: "6,2", fineness: "750" })).id;
  topos = (await createProduct({ reference: "TOP-02", name: "Topos lisos", category: "Topos", price: "420.000" })).id;
});

const sale = (extra: Record<string, unknown> = {}) =>
  createSale({
    clientId,
    soldAt: "2026-12-10",
    responsibleId: userId,
    lines: [
      { productId: cadena, quantity: "3", unitPrice: "1.850.000" },
      { productId: topos, quantity: "10", unitPrice: "400.000" },
    ],
    ...extra,
  });
const pay = (saleId: string, amount: string, key?: string) =>
  addPayment(saleId, { amount, method: "TRANSFERENCIA", paidAt: "2026-12-10", responsibleId: userId, idempotencyKey: key });

describe("ventas mayoristas (integración)", () => {
  it("venta con abono parcial: saldo correcto y la cuenta en gramos no cambia", async () => {
    await saveReceipt(
      { clientId, receivedAt: "2026-12-09", responsibleId: userId, notes: null, lines: [{ grossGrams: "100", fineness: "750", unit: "MILESIMAS" }] },
      { confirm: true },
    );
    const gramsBefore = (await ledgerBalance(clientId)).toString();
    const ledgerRows = await db.gramLedger.count();

    const s = await sale();
    expect(s.number).toBe("VM-000001");
    expect(s.total.toString()).toBe("9550000");
    await pay(s.id, "3.000.000");
    const d = await getSale(s.id);
    expect(d!.paid.toString()).toBe("3000000");
    expect(d!.balance.toString()).toBe("6550000");
    expect(d!.paymentStatus).toBe("ABONADA");

    expect((await ledgerBalance(clientId)).toString()).toBe(gramsBefore);
    expect(gramsBefore).toBe("103.5");
    expect(await db.gramLedger.count()).toBe(ledgerRows);
    expect((await reconcile(clientId)).ok).toBe(true);

    const c = await receivables();
    expect(c.totals.balance.toString()).toBe("6550000");
    expect(c.rows[0].client.id).toBe(clientId);
  });

  it("no acepta abonos mayores al saldo; pagar el total deja la venta pagada", async () => {
    const s = await sale();
    await expect(pay(s.id, "9.550.001")).rejects.toBeInstanceOf(WholesaleError);
    await pay(s.id, "9.550.000");
    const d = await getSale(s.id);
    expect(d!.balance.toString()).toBe("0");
    expect(d!.paymentStatus).toBe("PAGADA");
    await expect(pay(s.id, "1")).rejects.toThrow("La venta ya está pagada");
  });

  it("abono idempotente: doble clic con la misma clave registra uno solo", async () => {
    const s = await sale();
    const [a, b] = await Promise.all([pay(s.id, "1.000.000", "k-1"), pay(s.id, "1.000.000", "k-1")]);
    expect(a.id).toBe(b.id);
    expect(await db.wholesalePayment.count()).toBe(1);
    expect((await getSale(s.id))!.balance.toString()).toBe("8550000");
  });

  it("anular un abono devuelve el saldo y exige motivo", async () => {
    const s = await sale();
    const p = await pay(s.id, "3.000.000");
    await expect(reversePayment(p.id, "x", userId)).rejects.toBeInstanceOf(WholesaleError);
    await reversePayment(p.id, "Transferencia rechazada", userId);
    const d = await getSale(s.id);
    expect(d!.balance.toString()).toBe("9550000");
    expect(d!.paymentStatus).toBe("PENDIENTE");
  });

  it("solo clientes mayoristas o de ambas líneas", async () => {
    await expect(sale({ clientId: laborOnlyId })).rejects.toBeInstanceOf(WholesaleError);
  });

  it("despacho parcial, sobredespacho bloqueado y reversión", async () => {
    const s = await sale();
    const d0 = await getSale(s.id);
    const [iCad, iTop] = d0!.items;
    const disp = await createDispatch(s.id, { dispatchedAt: "2026-12-10", quantities: { [iCad.id]: "3", [iTop.id]: "4" }, responsibleId: userId });
    let d = await getSale(s.id);
    expect(d!.dispatchStatus).toBe("PARCIAL");
    expect(d!.items[1].pendingQty).toBe(6);
    await expect(createDispatch(s.id, { dispatchedAt: "2026-12-10", quantities: { [iTop.id]: "7" } })).rejects.toBeInstanceOf(WholesaleError);
    await reverseDispatch(disp.id, "Error de conteo", userId);
    d = await getSale(s.id);
    expect(d!.dispatchStatus).toBe("PENDIENTE");
    expect(d!.balance.toString()).toBe("9550000");
  });

  it("cambiar el precio del catálogo no altera ventas registradas", async () => {
    const s = await sale();
    await updateProduct(cadena, { reference: "CAD-01", name: "Cadena gucci 45 cm", category: "Cadenas", price: "2.000.000" });
    const d = await getSale(s.id);
    expect(d!.total.toString()).toBe("9550000");
    expect(d!.items[0].unitPrice.toString()).toBe("1850000");
  });

  it("anular venta solo sin abonos ni despachos vigentes", async () => {
    const s = await sale();
    const p = await pay(s.id, "100.000");
    await expect(cancelSale(s.id, "Cliente desistió", userId)).rejects.toBeInstanceOf(WholesaleError);
    await reversePayment(p.id, "Devolución del dinero", userId);
    await cancelSale(s.id, "Cliente desistió", userId);
    const d = await getSale(s.id);
    expect(d!.paymentStatus).toBe("ANULADA");
    expect((await receivables()).totals.balance.toString()).toBe("0");
  });

  it("referencia de producto única", async () => {
    await expect(createProduct({ reference: "CAD-01", name: "Otra", category: "Cadenas", price: "1000" })).rejects.toBeInstanceOf(WholesaleError);
  });
});
