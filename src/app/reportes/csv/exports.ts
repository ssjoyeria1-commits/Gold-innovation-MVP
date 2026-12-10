import "server-only";
import Decimal from "decimal.js";
import { db } from "@/lib/db";
import { csvDate, toCSV, type Period } from "@/domain/reports";
import { PAYMENT_METHODS, type PaymentMethod } from "@/domain/wholesale";
import { periodReport } from "@/server/reports";

const D = (v: { toString(): string } | null | undefined) => new Decimal(v ? v.toString() : 0);
type Build = (p: Period, clientId?: string) => Promise<string>;

const LEDGER_TYPES: Record<string, string> = { COMPROMISO: "Compromiso de entrega", ENTREGA: "Entrega de joyería", REVERSION: "Reversión", AJUSTE: "Ajuste" };

export const CSV_EXPORTS: Record<string, { label: string; build: Build }> = {
  saldos: {
    label: "Saldos por cliente",
    build: async (p, clientId) => {
      const r = await periodReport(p, clientId);
      return toCSV(
        ["Cliente", "Código", "Gramos al inicio", "Movimiento (g)", "Gramos al corte", "Por cobrar al inicio (COP)", "Movimiento (COP)", "Por cobrar al corte (COP)"],
        r.perClient.map((c) => [c.client.name, c.client.code, c.grams.opening, c.grams.net, c.grams.closing, c.money.opening, c.money.net, c.money.closing]),
      );
    },
  },
  movimientos: {
    label: "Movimientos en gramos",
    build: async (p, clientId) => {
      const rows = await db.gramLedger.findMany({
        where: { ...(clientId ? { clientId } : {}), occurredAt: { gte: p.start, lt: p.end } },
        include: { client: { select: { name: true } } },
        orderBy: { occurredAt: "asc" },
      });
      const [rc, en] = await Promise.all([
        db.goldReceipt.findMany({ where: { id: { in: rows.filter((r) => r.sourceType === "RECEPCION").map((r) => r.sourceId) } }, select: { id: true, number: true } }),
        db.delivery.findMany({ where: { id: { in: rows.filter((r) => r.sourceType === "ENTREGA").map((r) => r.sourceId) } }, select: { id: true, number: true } }),
      ]);
      const num = new Map([...rc, ...en].map((x) => [x.id, x.number ?? ""]));
      return toCSV(
        ["Fecha", "Cliente", "Movimiento", "Documento", "Gramos", "Motivo"],
        rows.map((r) => [csvDate(r.occurredAt), r.client.name, LEDGER_TYPES[r.type] ?? r.type, num.get(r.sourceId) ?? "", D(r.amount), r.reason]),
      );
    },
  },
  recepciones: {
    label: "Recepciones",
    build: async (p, clientId) => {
      const rows = await db.goldReceipt.findMany({
        where: { ...(clientId ? { clientId } : {}), status: { not: "BORRADOR" }, receivedAt: { gte: p.start, lt: p.end } },
        include: { client: { select: { name: true } } },
        orderBy: { receivedAt: "asc" },
      });
      return toCSV(
        ["Recepción", "Fecha", "Cliente", "Estado", "Peso bruto (g)", "Oro puro (g)", "Comprometido (g)"],
        rows.map((r) => [r.number, csvDate(r.receivedAt), r.client.name, r.status === "REVERTIDA" ? "Revertida" : "Confirmada", D(r.grossGrams), D(r.pureGrams), D(r.committedGrams)]),
      );
    },
  },
  entregas: {
    label: "Entregas",
    build: async (p, clientId) => {
      const rows = await db.delivery.findMany({
        where: { ...(clientId ? { clientId } : {}), deliveredAt: { gte: p.start, lt: p.end } },
        include: { client: { select: { name: true } }, document: { select: { number: true } } },
        orderBy: { deliveredAt: "asc" },
      });
      return toCSV(
        ["Entrega", "Comprobante", "Fecha", "Cliente", "Estado", "Piezas", "Gramos", "Mano de obra (COP)", "Saldo antes (g)", "Saldo después (g)"],
        rows.map((d) => [d.number, d.document?.number, csvDate(d.deliveredAt), d.client.name, d.status === "REVERTIDA" ? "Revertida" : "Confirmada", d.totalPieces, D(d.totalGrams), D(d.laborTotal), D(d.balanceBefore), D(d.balanceAfter)]),
      );
    },
  },
  ventas: {
    label: "Ventas mayoristas",
    build: async (p, clientId) => {
      const rows = await db.wholesaleSale.findMany({
        where: { ...(clientId ? { clientId } : {}), soldAt: { gte: p.start, lt: p.end } },
        include: { client: { select: { name: true } }, items: { select: { quantity: true } }, payments: { where: { status: "VIGENTE" }, select: { amount: true } } },
        orderBy: { soldAt: "asc" },
      });
      return toCSV(
        ["Venta", "Fecha", "Cliente", "Estado", "Piezas", "Total (COP)", "Abonado (COP)", "Saldo (COP)"],
        rows.map((s) => {
          const paid = s.payments.reduce((x, y) => x.add(D(y.amount)), new Decimal(0));
          const cancelled = s.status === "ANULADA";
          return [s.number, csvDate(s.soldAt), s.client.name, cancelled ? "Anulada" : "Activa", s.items.reduce((n, i) => n + i.quantity, 0), D(s.total), paid, cancelled ? new Decimal(0) : D(s.total).sub(paid)];
        }),
      );
    },
  },
  abonos: {
    label: "Abonos",
    build: async (p, clientId) => {
      const rows = await db.wholesalePayment.findMany({
        where: { ...(clientId ? { sale: { clientId } } : {}), paidAt: { gte: p.start, lt: p.end } },
        include: { sale: { select: { number: true, client: { select: { name: true } } } } },
        orderBy: { paidAt: "asc" },
      });
      return toCSV(
        ["Abono", "Fecha", "Venta", "Cliente", "Medio", "Referencia", "Valor (COP)", "Estado", "Motivo de anulación"],
        rows.map((x) => [x.number, csvDate(x.paidAt), x.sale.number, x.sale.client.name, PAYMENT_METHODS[x.method as PaymentMethod] ?? x.method, x.reference, D(x.amount), x.status === "ANULADO" ? "Anulado" : "Vigente", x.reversalReason]),
      );
    },
  },
};
