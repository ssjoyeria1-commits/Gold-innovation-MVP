import "server-only";
import Decimal from "decimal.js";
import { db } from "@/lib/db";

type Tx = Parameters<Parameters<typeof db.$transaction>[0]>[0];
const D = (v: { toString(): string } | null | undefined) => new Decimal(v ? v.toString() : 0);

/**
 * Saldo en gramos de joyería de un cliente = suma de su libro de movimientos.
 * Se suma con decimal.js (no con SUM de SQL) para que el resultado sea exacto.
 */
export async function ledgerBalance(clientId: string, tx: Tx | typeof db = db): Promise<Decimal> {
  const rows = await tx.gramLedger.findMany({ where: { clientId }, select: { amount: true } });
  return rows.reduce((s, r) => s.add(D(r.amount)), new Decimal(0));
}

export interface GramAccount {
  clientId: string;
  grossReceived: Decimal; // peso bruto de recepciones confirmadas vigentes
  pureReceived: Decimal; // oro puro de recepciones confirmadas vigentes
  committed: Decimal; // compromisos netos (compromisos − reversiones de compromisos)
  delivered: Decimal; // entregas netas (Fase 3)
  adjustments: Decimal; // ajustes autorizados
  pending: Decimal; // saldo = suma del libro
  receipts: number;
  provisional: boolean;
}

function emptyAccount(clientId: string): GramAccount {
  const z = new Decimal(0);
  return { clientId, grossReceived: z, pureReceived: z, committed: z, delivered: z, adjustments: z, pending: z, receipts: 0, provisional: false };
}

/** Cuentas en gramos de uno o todos los clientes, calculadas desde el libro y las recepciones. */
export async function gramAccounts(clientId?: string): Promise<Map<string, GramAccount>> {
  const where = clientId ? { clientId } : {};
  const [entries, receipts] = await Promise.all([
    db.gramLedger.findMany({ where, select: { clientId: true, type: true, amount: true, sourceType: true, provisional: true } }),
    db.goldReceipt.findMany({ where: { ...where, status: "CONFIRMADA" }, select: { clientId: true, grossGrams: true, pureGrams: true } }),
  ]);
  const map = new Map<string, GramAccount>();
  const acc = (id: string) => {
    if (!map.has(id)) map.set(id, emptyAccount(id));
    return map.get(id)!;
  };
  for (const e of entries) {
    const a = acc(e.clientId);
    const amt = D(e.amount);
    a.pending = a.pending.add(amt);
    if (e.provisional) a.provisional = true;
    if (e.sourceType === "RECEPCION") a.committed = a.committed.add(amt);
    else if (e.sourceType === "ENTREGA") a.delivered = a.delivered.sub(amt);
    else a.adjustments = a.adjustments.add(amt);
  }
  for (const r of receipts) {
    const a = acc(r.clientId);
    a.grossReceived = a.grossReceived.add(D(r.grossGrams));
    a.pureReceived = a.pureReceived.add(D(r.pureGrams));
    a.receipts += 1;
  }
  return map;
}

export function sumAccounts(accounts: Iterable<GramAccount>): GramAccount {
  const t = emptyAccount("TOTAL");
  for (const a of accounts) {
    t.grossReceived = t.grossReceived.add(a.grossReceived);
    t.pureReceived = t.pureReceived.add(a.pureReceived);
    t.committed = t.committed.add(a.committed);
    t.delivered = t.delivered.add(a.delivered);
    t.adjustments = t.adjustments.add(a.adjustments);
    t.pending = t.pending.add(a.pending);
    t.receipts += a.receipts;
    t.provisional ||= a.provisional;
  }
  return t;
}

/** Extracto del cliente: movimientos en orden con saldo acumulado. */
export async function ledgerStatement(clientId: string) {
  const rows = await db.gramLedger.findMany({
    where: { clientId },
    orderBy: [{ createdAt: "asc" }], // orden de registro: el saldo acumulado refleja cada movimiento tal como ocurrió en el sistema
    include: { receipt: { select: { id: true, number: true } } },
  });
  let running = new Decimal(0);
  return rows.map((r) => {
    running = running.add(D(r.amount));
    return { ...r, amount: D(r.amount), balance: running };
  });
}

/** Comprueba que el saldo calculado coincide con la suma del libro (reconciliación). */
export async function reconcile(clientId: string) {
  const [acc, bal] = await Promise.all([gramAccounts(clientId), ledgerBalance(clientId)]);
  const a = acc.get(clientId) ?? emptyAccount(clientId);
  const fromParts = a.committed.sub(a.delivered).add(a.adjustments);
  return { ok: fromParts.eq(bal) && a.pending.eq(bal), ledger: bal, fromParts };
}
