import "server-only";
import Decimal from "decimal.js";
import { db } from "@/lib/db";
import { gramReport, moneyBalanceAt, moneyReport, type GramReport, type LedgerRow, type MoneyReport, type Period, type PaymentRow, type SaleRow } from "@/domain/reports";
import { gramAccounts, sumAccounts } from "./ledger";
import { receivables } from "./wholesale";
import { formatGrams } from "@/domain/grams";
import { formatCOP } from "@/domain/wholesale";

const D = (v: { toString(): string } | null | undefined) => new Decimal(v ? v.toString() : 0);

async function loadRows(clientId?: string) {
  const where = clientId ? { clientId } : {};
  const [ledger, sales, payments] = await Promise.all([
    db.gramLedger.findMany({ where, select: { clientId: true, type: true, sourceType: true, amount: true, occurredAt: true } }),
    db.wholesaleSale.findMany({ where, select: { clientId: true, total: true, soldAt: true, cancelledAt: true } }),
    db.wholesalePayment.findMany({
      where: clientId ? { sale: { clientId } } : {},
      select: { amount: true, paidAt: true, reversedAt: true, sale: { select: { clientId: true } } },
    }),
  ]);
  const ledgerRows: LedgerRow[] = ledger.map((e) => ({ ...e, amount: e.amount.toString() }));
  const saleRows: SaleRow[] = sales.map((s) => ({ ...s, total: s.total.toString() }));
  const paymentRows: PaymentRow[] = payments.map((p) => ({ clientId: p.sale.clientId, amount: p.amount.toString(), paidAt: p.paidAt, reversedAt: p.reversedAt }));
  return { ledgerRows, saleRows, paymentRows };
}

export interface ClientPeriodRow {
  client: { id: string; name: string; code: string; businessLine: string };
  grams: GramReport;
  money: MoneyReport;
}

export interface Check {
  label: string;
  detail: string;
  ok: boolean;
}

/**
 * Reporte de un período: flujos (recibido, entregado, vendido, cobrado) separados de los saldos
 * al inicio y al corte, por cliente, con las comprobaciones de conciliación.
 */
export async function periodReport(period: Period, clientId?: string) {
  const { ledgerRows, saleRows, paymentRows } = await loadRows(clientId);
  const range = { gte: period.start, lt: period.end };
  const cw = clientId ? { clientId } : {};
  const [receipts, deliveries, dispatches, clients, ledgerAtCut, laterLedger, laterMoney] = await Promise.all([
    db.goldReceipt.findMany({ where: { ...cw, status: { not: "BORRADOR" }, receivedAt: range }, select: { grossGrams: true, pureGrams: true, committedGrams: true, status: true } }),
    db.delivery.findMany({ where: { ...cw, deliveredAt: range }, select: { totalGrams: true, totalPieces: true, laborTotal: true, status: true } }),
    db.wholesaleDispatchItem.findMany({
      where: { dispatch: { status: "CONFIRMADO", dispatchedAt: range, ...(clientId ? { sale: { clientId } } : {}) } },
      select: { quantity: true },
    }),
    db.client.findMany({ where: clientId ? { id: clientId } : {}, select: { id: true, name: true, code: true, businessLine: true } }),
    // Suma independiente del libro hasta el corte, para contrastar con el reporte.
    db.gramLedger.findMany({ where: { ...cw, occurredAt: { lt: period.end } }, select: { amount: true } }),
    db.gramLedger.count({ where: { ...cw, occurredAt: { gte: period.end } } }),
    Promise.all([
      db.wholesaleSale.count({ where: { ...cw, OR: [{ soldAt: { gte: period.end } }, { cancelledAt: { gte: period.end } }] } }),
      db.wholesalePayment.count({ where: { ...(clientId ? { sale: { clientId } } : {}), OR: [{ paidAt: { gte: period.end } }, { reversedAt: { gte: period.end } }] } }),
    ]).then(([a, b]) => a + b),
  ]);

  const grams = gramReport(ledgerRows, period);
  const money = moneyReport(saleRows, paymentRows, period);

  const live = receipts.filter((r) => r.status === "CONFIRMADA");
  const confirmedDeliveries = deliveries.filter((d) => d.status === "CONFIRMADA");
  const flows = {
    receipts: live.length,
    receiptsReverted: receipts.length - live.length,
    gross: live.reduce((s, r) => s.add(D(r.grossGrams)), new Decimal(0)),
    pure: live.reduce((s, r) => s.add(D(r.pureGrams)), new Decimal(0)),
    deliveries: confirmedDeliveries.length,
    deliveredPieces: confirmedDeliveries.reduce((s, d) => s + d.totalPieces, 0),
    labor: confirmedDeliveries.reduce((s, d) => s.add(D(d.laborTotal)), new Decimal(0)),
    dispatchedPieces: dispatches.reduce((s, d) => s + d.quantity, 0),
  };

  const byClient = new Map(clients.map((c) => [c.id, c]));
  const ids = new Set([...ledgerRows.map((r) => r.clientId), ...saleRows.map((r) => r.clientId)]);
  const perClient: ClientPeriodRow[] = [...ids]
    .filter((id) => byClient.has(id))
    .map((id) => ({
      client: byClient.get(id)!,
      grams: gramReport(ledgerRows.filter((r) => r.clientId === id), period),
      money: moneyReport(saleRows.filter((r) => r.clientId === id), paymentRows.filter((r) => r.clientId === id), period),
    }))
    .filter((r) => !r.grams.opening.isZero() || !r.grams.closing.isZero() || r.grams.movements > 0 || !r.money.opening.isZero() || !r.money.closing.isZero() || r.money.sales + r.money.payments > 0)
    .sort((a, b) => a.client.name.localeCompare(b.client.name));

  const fmt = (d: Decimal) => formatGrams(d);
  const cop = (d: Decimal) => (d.isNeg() ? "−" : "") + formatCOP(d.abs());
  const ledgerSum = ledgerAtCut.reduce((s, r) => s.add(D(r.amount)), new Decimal(0));
  const checks: Check[] = [
    { label: "Gramos: saldo inicial + movimientos del período = saldo al corte", detail: `${fmt(grams.opening)} + (${grams.net.isNeg() ? "−" : ""}${fmt(grams.net.abs())}) = ${fmt(grams.closing)}`, ok: grams.ok },
    { label: "Gramos: saldo al corte = suma del libro de movimientos hasta esa fecha", detail: `${fmt(grams.closing)} / ${fmt(ledgerSum)}`, ok: grams.closing.eq(ledgerSum) },
    {
      label: "Gramos: suma de clientes = total",
      detail: `${perClient.length} clientes`,
      ok: perClient.reduce((s, r) => s.add(r.grams.closing), new Decimal(0)).eq(grams.closing),
    },
    { label: "Pesos: por cobrar inicial + ventas − anulaciones − abonos + abonos anulados = por cobrar al corte", detail: `${cop(money.opening)} + (${cop(money.net)}) = ${cop(money.closing)}`, ok: money.ok },
    {
      label: "Pesos: suma de clientes = total",
      detail: `${perClient.length} clientes`,
      ok: perClient.reduce((s, r) => s.add(r.money.closing), new Decimal(0)).eq(money.closing),
    },
  ];
  // Si no hay nada después del corte, el saldo al corte debe ser el mismo que muestran Saldos y Cartera hoy.
  if (laterLedger === 0) {
    const current = sumAccounts((await gramAccounts(clientId)).values()).pending;
    checks.push({ label: "Gramos: saldo al corte = saldos actuales de la pantalla Saldos", detail: `${fmt(grams.closing)} / ${fmt(current)}`, ok: current.eq(grams.closing) });
  }
  if (laterMoney === 0) {
    const current = (await receivables(clientId)).totals.balance;
    checks.push({ label: "Pesos: por cobrar al corte = cartera actual", detail: `${cop(money.closing)} / ${cop(current)}`, ok: current.eq(money.closing) });
  }

  return { period, grams, money, flows, perClient, checks, allOk: checks.every((c) => c.ok) };
}
export type PeriodReport = Awaited<ReturnType<typeof periodReport>>;

/** Por cobrar a una fecha (para pruebas y para la ficha). */
export async function receivableAt(at: Date, clientId?: string) {
  const { saleRows, paymentRows } = await loadRows(clientId);
  return moneyBalanceAt(saleRows, paymentRows, at);
}

// ───────────── Historial unificado del cliente ─────────────

export interface TimelineEvent {
  at: Date;
  kind: string;
  title: string;
  number: string;
  href: string;
  grams?: Decimal; // con signo: lo que cambió el saldo en gramos
  cop?: Decimal; // con signo: lo que cambió el saldo por cobrar
  note?: string | null;
  struck?: boolean;
}

/** Todo lo que le ha pasado a un cliente, en ambas líneas, en orden cronológico (más reciente primero). */
export async function clientTimeline(clientId: string): Promise<TimelineEvent[]> {
  const [receipts, deliveries, orders, sales] = await Promise.all([
    db.goldReceipt.findMany({ where: { clientId, status: { not: "BORRADOR" } } }),
    db.delivery.findMany({ where: { clientId } }),
    db.order.findMany({ where: { clientId } }),
    db.wholesaleSale.findMany({ where: { clientId }, include: { payments: true, dispatches: { include: { items: true } } } }),
  ]);
  const ev: TimelineEvent[] = [];
  for (const r of receipts) {
    ev.push({ at: r.receivedAt, kind: "RECEPCION", title: "Recepción de oro", number: r.number ?? "", href: `/mano-de-obra/recepciones/${r.id}`, grams: D(r.committedGrams), struck: r.status === "REVERTIDA", note: `${formatGrams(D(r.pureGrams))} puros` });
    if (r.reversedAt) ev.push({ at: r.reversedAt, kind: "REVERSION", title: "Recepción revertida", number: r.number ?? "", href: `/mano-de-obra/recepciones/${r.id}`, grams: D(r.committedGrams).neg(), note: r.reversalReason });
  }
  for (const d of deliveries) {
    ev.push({ at: d.deliveredAt, kind: "ENTREGA", title: "Entrega de joyería", number: d.number, href: `/mano-de-obra/entregas/${d.id}`, grams: D(d.totalGrams).neg(), struck: d.status === "REVERTIDA", note: `${d.totalPieces} piezas · mano de obra ${formatCOP(D(d.laborTotal))}` });
    if (d.reversedAt) ev.push({ at: d.reversedAt, kind: "REVERSION", title: "Entrega revertida", number: d.number, href: `/mano-de-obra/entregas/${d.id}`, grams: D(d.totalGrams), note: d.reversalReason });
  }
  for (const o of orders) {
    ev.push({ at: o.createdAt, kind: "PEDIDO", title: "Pedido creado", number: o.number, href: `/mano-de-obra/pedidos/${o.id}`, struck: !!o.cancelledAt });
    if (o.cancelledAt) ev.push({ at: o.cancelledAt, kind: "PEDIDO", title: "Pedido cancelado", number: o.number, href: `/mano-de-obra/pedidos/${o.id}`, note: o.cancelReason });
  }
  for (const s of sales) {
    const href = `/mayoristas/ventas/${s.id}`;
    ev.push({ at: s.soldAt, kind: "VENTA", title: "Venta mayorista", number: s.number, href, cop: D(s.total), struck: s.status === "ANULADA" });
    if (s.cancelledAt) ev.push({ at: s.cancelledAt, kind: "VENTA", title: "Venta anulada", number: s.number, href, cop: D(s.total).neg(), note: s.cancelReason });
    for (const p of s.payments) {
      ev.push({ at: p.paidAt, kind: "ABONO", title: "Abono recibido", number: `${p.number} · ${s.number}`, href, cop: D(p.amount).neg(), struck: p.status === "ANULADO" });
      if (p.reversedAt) ev.push({ at: p.reversedAt, kind: "ABONO", title: "Abono anulado", number: `${p.number} · ${s.number}`, href, cop: D(p.amount), note: p.reversalReason });
    }
    for (const d of s.dispatches) {
      const n = d.items.reduce((x, i) => x + i.quantity, 0);
      ev.push({ at: d.dispatchedAt, kind: "DESPACHO", title: "Despacho mayorista", number: `${d.number} · ${s.number}`, href, note: `${n} ${n === 1 ? "pieza" : "piezas"}`, struck: d.status === "REVERTIDO" });
    }
  }
  return ev.sort((a, b) => b.at.getTime() - a.at.getTime());
}
