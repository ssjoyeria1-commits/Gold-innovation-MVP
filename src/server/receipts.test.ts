import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { gramAccounts, ledgerBalance, reconcile } from "./ledger";
import { confirmReceipt, discardDraft, ReceiptError, reverseReceipt, saveReceipt } from "./receipts";

// Pruebas de integración contra SQLite real (vitest.db): casos de la sección 8 del documento maestro.
let clientId: string;
let userId: string;

beforeEach(async () => {
  await db.gramLedger.deleteMany({ where: { reversesId: { not: null } } });
  await db.gramLedger.deleteMany();
  await db.goldReceipt.deleteMany();
  await db.auditLog.deleteMany();
  await db.client.deleteMany();
  await db.user.deleteMany();
  userId = (await db.user.create({ data: { name: "Prueba", email: "prueba@demo.local", role: "ADMIN" } })).id;
  clientId = (await db.client.create({ data: { code: "CL-9001", name: "Cliente de prueba", idNumber: "TEST-1", businessLine: "AMBOS" } })).id;
});

const base = () => ({ clientId, receivedAt: "2026-12-09", responsibleId: userId, notes: null });

describe("recepciones y saldo en gramos", () => {
  it("100 g a 750: 75 g puros, 103,5 g comprometidos y un movimiento en el libro", async () => {
    const r = await saveReceipt({ ...base(), lines: [{ grossGrams: "100", fineness: "750", unit: "MILESIMAS" }] }, { confirm: true });
    expect(r.status).toBe("CONFIRMADA");
    expect(r.number).toBe("RC-000001");
    expect(r.pureGrams.toString()).toBe("75");
    expect(r.committedGrams.toString()).toBe("103.5");
    expect(r.factor?.toString()).toBe("1.38");
    expect((await ledgerBalance(clientId)).toString()).toBe("103.5");
  });

  it("100 g a 18k da el mismo resultado", async () => {
    await saveReceipt({ ...base(), lines: [{ grossGrams: "100", fineness: "18", unit: "QUILATES" }] }, { confirm: true });
    expect((await ledgerBalance(clientId)).toString()).toBe("103.5");
  });

  it("partidas de 50 g a 1000 y 20 g a 750: 65 g puros y 89,7 g comprometidos", async () => {
    const r = await saveReceipt(
      {
        ...base(),
        lines: [
          { grossGrams: "50", fineness: "1000", unit: "MILESIMAS" },
          { grossGrams: "20", fineness: "750", unit: "MILESIMAS" },
        ],
      },
      { confirm: true },
    );
    expect(r.pureGrams.toString()).toBe("65");
    expect(r.committedGrams.toString()).toBe("89.7");
  });

  it("un borrador no genera movimientos; al confirmarlo, sí", async () => {
    const d = await saveReceipt({ ...base(), lines: [{ grossGrams: "100", fineness: "750", unit: "MILESIMAS" }] }, { confirm: false });
    expect(d.status).toBe("BORRADOR");
    expect(d.number).toBeNull();
    expect(await db.gramLedger.count()).toBe(0);
    await confirmReceipt(d.id, userId);
    expect((await ledgerBalance(clientId)).toString()).toBe("103.5");
  });

  it("ley inválida o peso negativo: rechazo sin movimiento ni recepción", async () => {
    await expect(saveReceipt({ ...base(), lines: [{ grossGrams: "-100", fineness: "750", unit: "MILESIMAS" }] }, { confirm: true })).rejects.toBeInstanceOf(ReceiptError);
    await expect(saveReceipt({ ...base(), lines: [{ grossGrams: "100", fineness: "1200", unit: "MILESIMAS" }] }, { confirm: true })).rejects.toBeInstanceOf(ReceiptError);
    expect(await db.goldReceipt.count()).toBe(0);
    expect(await db.gramLedger.count()).toBe(0);
  });

  it("acumula varias recepciones del mismo cliente", async () => {
    await saveReceipt({ ...base(), lines: [{ grossGrams: "100", fineness: "750", unit: "MILESIMAS" }] }, { confirm: true });
    await saveReceipt({ ...base(), lines: [{ grossGrams: "80", fineness: "900", unit: "MILESIMAS" }] }, { confirm: true });
    const acc = (await gramAccounts(clientId)).get(clientId)!;
    expect(acc.grossReceived.toString()).toBe("180");
    expect(acc.pureReceived.toString()).toBe("147");
    expect(acc.committed.toString()).toBe("202.86");
    expect(acc.pending.toString()).toBe("202.86");
    expect(acc.receipts).toBe(2);
    expect((await reconcile(clientId)).ok).toBe(true);
  });

  it("doble confirmación o reintento: una sola recepción y un solo movimiento", async () => {
    const input = { ...base(), idempotencyKey: "clave-unica-1", lines: [{ grossGrams: "100", fineness: "750", unit: "MILESIMAS" }] };
    const [a, b] = [await saveReceipt(input, { confirm: true }), await saveReceipt(input, { confirm: true })];
    expect(a.id).toBe(b.id);
    await confirmReceipt(a.id, userId);
    await confirmReceipt(a.id, userId);
    expect(await db.goldReceipt.count()).toBe(1);
    expect(await db.gramLedger.count()).toBe(1);
  });

  it("confirmaciones simultáneas del mismo borrador: un solo movimiento", async () => {
    const d = await saveReceipt({ ...base(), lines: [{ grossGrams: "10", fineness: "750", unit: "MILESIMAS" }] }, { confirm: false });
    await Promise.allSettled([confirmReceipt(d.id, userId), confirmReceipt(d.id, userId), confirmReceipt(d.id, userId)]);
    expect(await db.gramLedger.count()).toBe(1);
  });

  it("reversión: pide motivo, agrega un movimiento negativo y deja el saldo como antes", async () => {
    const r1 = await saveReceipt({ ...base(), lines: [{ grossGrams: "100", fineness: "750", unit: "MILESIMAS" }] }, { confirm: true });
    const r2 = await saveReceipt({ ...base(), lines: [{ grossGrams: "50", fineness: "1000", unit: "MILESIMAS" }] }, { confirm: true });
    await expect(reverseReceipt(r2.id, "", userId)).rejects.toBeInstanceOf(ReceiptError);
    const rev = await reverseReceipt(r2.id, "Peso mal digitado en balanza", userId);
    expect(rev.status).toBe("REVERTIDA");
    expect((await ledgerBalance(clientId)).toString()).toBe("103.5");
    expect(await db.gramLedger.count()).toBe(3); // nada se borró
    await reverseReceipt(r2.id, "Segundo intento", userId); // no duplica
    expect(await db.gramLedger.count()).toBe(3);
    const acc = (await gramAccounts(clientId)).get(clientId)!;
    expect(acc.pureReceived.toString()).toBe("75"); // la revertida no cuenta como recibida
    expect(r1.status).toBe("CONFIRMADA");
    expect((await reconcile(clientId)).ok).toBe(true);
  });

  it("no se puede revertir si el saldo quedaría negativo", async () => {
    const r = await saveReceipt({ ...base(), lines: [{ grossGrams: "100", fineness: "750", unit: "MILESIMAS" }] }, { confirm: true });
    // Simula una entrega (Fase 3) de 40 g contra el saldo.
    await db.gramLedger.create({ data: { clientId, type: "ENTREGA", amount: "-40", sourceType: "ENTREGA", sourceId: "x", occurredAt: new Date() } });
    await expect(reverseReceipt(r.id, "Intento de reversión", userId)).rejects.toThrow(/ya recibió joyería/);
  });

  it("solo los borradores se descartan", async () => {
    const d = await saveReceipt({ ...base(), lines: [{ grossGrams: "10", fineness: "750", unit: "MILESIMAS" }] }, { confirm: false });
    await discardDraft(d.id);
    expect(await db.goldReceipt.count()).toBe(0);
    const c = await saveReceipt({ ...base(), lines: [{ grossGrams: "10", fineness: "750", unit: "MILESIMAS" }] }, { confirm: true });
    await expect(discardDraft(c.id)).rejects.toBeInstanceOf(ReceiptError);
  });

  it("un cliente solo mayorista no puede recibir oro de mano de obra", async () => {
    const m = await db.client.create({ data: { code: "CL-9002", name: "Mayorista", idNumber: "TEST-2", businessLine: "MAYORISTA" } });
    await expect(
      saveReceipt({ ...base(), clientId: m.id, lines: [{ grossGrams: "10", fineness: "750", unit: "MILESIMAS" }] }, { confirm: true }),
    ).rejects.toBeInstanceOf(ReceiptError);
  });

  it("aritmética exacta con decimales en el libro", async () => {
    for (const g of ["0.1", "0.2", "0.3"]) {
      await saveReceipt({ ...base(), lines: [{ grossGrams: g, fineness: "1000", unit: "MILESIMAS" }] }, { confirm: true });
    }
    // 0,6 × 1,38 = 0,828 exacto
    expect((await ledgerBalance(clientId)).toString()).toBe("0.828");
  });
});
