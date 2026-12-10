/**
 * Reglas de los reportes (puras). Distinguen dos cosas que no se deben mezclar:
 *  - FLUJOS del período: lo que pasó entre "desde" y "hasta" (recibido, entregado, vendido, cobrado).
 *  - SALDOS a la fecha de corte: lo acumulado hasta el final de "hasta".
 * Identidad que se comprueba siempre: saldo inicial + flujos netos = saldo final.
 * Gramos y pesos nunca se suman entre sí.
 */
import Decimal from "decimal.js";

export interface Period {
  from: string; // AAAA-MM-DD, inclusive
  to: string; // AAAA-MM-DD, inclusive
  start: Date; // 00:00 de "from" en Bogotá
  end: Date; // 00:00 del día siguiente a "to" en Bogotá (exclusivo)
}

const YMD = /^\d{4}-\d{2}-\d{2}$/;
const bogotaMidnight = (ymd: string) => new Date(`${ymd}T00:00:00-05:00`);
const addDays = (ymd: string, n: number) => {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

export const PERIOD_PRESETS = {
  hoy: "Hoy",
  "7d": "Últimos 7 días",
  mes: "Este mes",
  "mes-anterior": "Mes anterior",
  anio: "Este año",
} as const;
export type PeriodPreset = keyof typeof PERIOD_PRESETS;

/** Período a partir de un atajo, o de fechas escritas. Fechas inválidas o invertidas caen en "este mes". */
export function periodFrom(input: { periodo?: string; desde?: string; hasta?: string }, today: string): Period & { preset: PeriodPreset | "personalizado" } {
  const make = (from: string, to: string) => ({ from, to, start: bogotaMidnight(from), end: bogotaMidnight(addDays(to, 1)) });
  const { desde, hasta } = input;
  if (desde && hasta && YMD.test(desde) && YMD.test(hasta) && desde <= hasta && !isNaN(bogotaMidnight(desde).getTime()) && !isNaN(bogotaMidnight(hasta).getTime())) {
    return { ...make(desde, hasta), preset: "personalizado" };
  }
  const [y, m] = today.split("-").map(Number);
  const monthStart = `${today.slice(0, 7)}-01`;
  switch (input.periodo) {
    case "hoy":
      return { ...make(today, today), preset: "hoy" };
    case "7d":
      return { ...make(addDays(today, -6), today), preset: "7d" };
    case "mes-anterior": {
      const prev = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
      return { ...make(`${prev}-01`, addDays(monthStart, -1)), preset: "mes-anterior" };
    }
    case "anio":
      return { ...make(`${y}-01-01`, today), preset: "anio" };
    default:
      return { ...make(monthStart, today), preset: "mes" };
  }
}

/** Fecha efectiva de una anulación: nunca antes de la operación que anula. */
const eff = (base: Date, later: Date | null) => (later ? (later > base ? later : base) : null);
const inRange = (d: Date, p: Pick<Period, "start" | "end">) => d >= p.start && d < p.end;
const before = (d: Date, p: Pick<Period, "start">) => d < p.start;

// ───────────── Gramos ─────────────

export interface LedgerRow {
  clientId: string;
  type: string; // COMPROMISO | ENTREGA | AJUSTE | REVERSION
  sourceType: string; // RECEPCION | ENTREGA | AJUSTE
  amount: Decimal.Value;
  occurredAt: Date;
}

export interface GramReport {
  opening: Decimal;
  committed: Decimal; // compromisos nuevos del período
  delivered: Decimal; // entregas del período (positivo)
  reversals: Decimal; // reversiones netas del período (con signo)
  adjustments: Decimal;
  net: Decimal;
  closing: Decimal;
  movements: number;
  ok: boolean; // inicial + neto = final
}

export function gramReport(rows: LedgerRow[], p: Pick<Period, "start" | "end">): GramReport {
  const z = () => new Decimal(0);
  const r = { opening: z(), committed: z(), delivered: z(), reversals: z(), adjustments: z(), net: z(), closing: z(), movements: 0 };
  for (const e of rows) {
    const a = new Decimal(e.amount);
    if (e.occurredAt >= p.end) continue;
    r.closing = r.closing.add(a);
    if (before(e.occurredAt, p)) {
      r.opening = r.opening.add(a);
      continue;
    }
    r.movements++;
    r.net = r.net.add(a);
    if (e.type === "COMPROMISO") r.committed = r.committed.add(a);
    else if (e.type === "ENTREGA") r.delivered = r.delivered.sub(a);
    else if (e.type === "REVERSION") r.reversals = r.reversals.add(a);
    else r.adjustments = r.adjustments.add(a);
  }
  const ok = r.opening.add(r.committed).sub(r.delivered).add(r.reversals).add(r.adjustments).eq(r.closing) && r.opening.add(r.net).eq(r.closing);
  return { ...r, ok };
}

// ───────────── Pesos (mayoristas) ─────────────

export interface SaleRow {
  clientId: string;
  total: Decimal.Value;
  soldAt: Date;
  cancelledAt: Date | null;
}
export interface PaymentRow {
  clientId: string;
  amount: Decimal.Value;
  paidAt: Date;
  reversedAt: Date | null;
}

export interface MoneyReport {
  opening: Decimal; // por cobrar al inicio
  sold: Decimal; // ventas del período
  cancelled: Decimal; // ventas anuladas en el período
  collected: Decimal; // abonos del período
  voided: Decimal; // abonos anulados en el período
  net: Decimal;
  closing: Decimal; // por cobrar al corte
  sales: number;
  payments: number;
  ok: boolean;
}

/**
 * Cartera por fechas. Una anulación cuenta en la fecha en que se hizo (nunca antes de la venta o el abono),
 * así el saldo a cualquier fecha se puede reconstruir y la identidad inicial + neto = final se cumple.
 */
export function moneyReport(sales: SaleRow[], payments: PaymentRow[], p: Pick<Period, "start" | "end">): MoneyReport {
  const z = () => new Decimal(0);
  const r = { opening: z(), sold: z(), cancelled: z(), collected: z(), voided: z(), sales: 0, payments: 0 };
  for (const s of sales) {
    const t = new Decimal(s.total);
    const c = eff(s.soldAt, s.cancelledAt);
    if (before(s.soldAt, p)) r.opening = r.opening.add(t);
    else if (inRange(s.soldAt, p)) {
      r.sold = r.sold.add(t);
      r.sales++;
    }
    if (c && before(c, p)) r.opening = r.opening.sub(t);
    else if (c && inRange(c, p)) r.cancelled = r.cancelled.add(t);
  }
  for (const x of payments) {
    const a = new Decimal(x.amount);
    const v = eff(x.paidAt, x.reversedAt);
    if (before(x.paidAt, p)) r.opening = r.opening.sub(a);
    else if (inRange(x.paidAt, p)) {
      r.collected = r.collected.add(a);
      r.payments++;
    }
    if (v && before(v, p)) r.opening = r.opening.add(a);
    else if (v && inRange(v, p)) r.voided = r.voided.add(a);
  }
  const net = r.sold.sub(r.cancelled).sub(r.collected).add(r.voided);
  const closing = moneyBalanceAt(sales, payments, p.end);
  return { ...r, net, closing, ok: r.opening.add(net).eq(closing) };
}

/** Por cobrar a una fecha (exclusiva), calculado directamente desde ventas y abonos. */
export function moneyBalanceAt(sales: SaleRow[], payments: PaymentRow[], at: Date) {
  let b = new Decimal(0);
  for (const s of sales) {
    if (s.soldAt >= at) continue;
    const c = eff(s.soldAt, s.cancelledAt);
    if (!c || c >= at) b = b.add(s.total);
  }
  for (const x of payments) {
    if (x.paidAt >= at) continue;
    const v = eff(x.paidAt, x.reversedAt);
    if (!v || v >= at) b = b.sub(x.amount);
  }
  return b;
}

// ───────────── CSV ─────────────

/** CSV para Excel en español: separador punto y coma, decimales con coma, BOM UTF-8. */
export function toCSV(headers: string[], rows: (string | number | Decimal | null | undefined)[][]) {
  const cell = (v: string | number | Decimal | null | undefined) => {
    if (v == null) return "";
    const s = v instanceof Decimal ? v.toString().replace(".", ",") : typeof v === "number" ? String(v).replace(".", ",") : v;
    return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return "﻿" + [headers, ...rows].map((r) => r.map(cell).join(";")).join("\r\n") + "\r\n";
}

/** Fecha AAAA-MM-DD → DD/MM/AAAA para los archivos. */
export const csvDate = (d: Date) => {
  const ymd = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota" }).format(d);
  return `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}/${ymd.slice(0, 4)}`;
};
