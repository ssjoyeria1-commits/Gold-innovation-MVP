import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { formatGrams } from "@/domain/grams";
import { formatCOP } from "@/domain/wholesale";
import { periodFrom } from "@/domain/reports";
import { todayBogota } from "@/domain/receipts";
import { periodReport } from "@/server/reports";
import { allClientOptions } from "@/server/options";
import { formatDate } from "@/lib/format";
import { Badge, btn, PageHeader, Panel, Skeleton, StatTile } from "@/components/ui";
import { PeriodFilter } from "@/components/period-filter";
import { CSV_EXPORTS } from "./csv/exports";

export const metadata: Metadata = { title: "Reportes" };

type SP = { periodo?: string; desde?: string; hasta?: string; cliente?: string };

export default function ReportesPage({ searchParams }: PageProps<"/reportes">) {
  return (
    <>
      <PageHeader title="Reportes" subtitle="Lo que pasó en un período, separado de los saldos acumulados a la fecha de corte." />
      <Suspense fallback={<Panel><Skeleton rows={10} /></Panel>}>
        <Reporte searchParams={searchParams as Promise<SP>} />
      </Suspense>
    </>
  );
}

type Dec = { isNeg(): boolean; isZero(): boolean; abs(): { toString(): string } };
const signedG = (d: Dec) => `${d.isNeg() ? "−" : d.isZero() ? "" : "+"}${formatGrams(d.abs().toString())}`;
const signedCOP = (d: Dec) => `${d.isNeg() ? "−" : d.isZero() ? "" : "+"}${formatCOP(d.abs().toString())}`;

async function Reporte({ searchParams }: { searchParams: Promise<SP> }) {
  await connection();
  const sp = await searchParams;
  const today = todayBogota();
  const period = periodFrom(sp, today);
  const clients = await allClientOptions();
  const clientId = clients.some((c) => c.id === sp.cliente) ? sp.cliente : undefined;
  const r = await periodReport(period, clientId);
  const qs = new URLSearchParams({ desde: period.from, hasta: period.to, ...(clientId ? { cliente: clientId } : {}) }).toString();
  const range = `${formatDate(period.start)} al ${formatDate(new Date(period.end.getTime() - 1))}`;
  const clientName = clientId ? clients.find((c) => c.id === clientId)?.label : null;

  return (
    <>
      <Panel>
        <PeriodFilter basePath="/reportes" period={period} preset={period.preset} clients={clients} clientId={clientId} />
        <p className="px-5 py-3 text-sm">
          Período <strong className="cifra">{range}</strong> · {clientName ?? "todos los clientes"} · fecha de corte <strong className="cifra">{formatDate(new Date(period.end.getTime() - 1))}</strong>
        </p>
      </Panel>

      <section aria-labelledby="flujos" className="flex flex-col gap-3">
        <h2 id="flujos" className="font-display text-2xl font-semibold">Flujos del período</h2>
        <p className="-mt-2 text-sm text-texto-2">Movimiento ocurrido entre las dos fechas. No son saldos.</p>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Panel title="Mano de obra (gramos)">
            <div className="grid grid-cols-2 gap-px bg-borde">
              <StatTile label="Oro puro recibido" value={formatGrams(r.flows.pure)} hint={`${r.flows.receipts} recepciones · ${formatGrams(r.flows.gross)} brutos`} />
              <StatTile label="Joyería comprometida" value={formatGrams(r.grams.committed)} hint="Regla provisional × 1,38" />
              <StatTile label="Joyería entregada" value={formatGrams(r.grams.delivered)} hint={`${r.flows.deliveries} entregas vigentes · ${r.flows.deliveredPieces} piezas`} />
              <StatTile label="Reversiones y ajustes" value={signedG(r.grams.reversals.add(r.grams.adjustments))} hint={`${r.grams.movements} movimientos en el libro`} />
            </div>
            <p className="border-t border-borde px-5 py-3 text-[13px]">Mano de obra facturada en el período: <strong className="cifra">{formatCOP(r.flows.labor)}</strong></p>
          </Panel>
          <Panel title="Mayoristas (pesos)">
            <div className="grid grid-cols-2 gap-px bg-borde">
              <StatTile label="Vendido" value={formatCOP(r.money.sold)} hint={`${r.money.sales} ventas`} />
              <StatTile label="Cobrado (abonos)" value={formatCOP(r.money.collected)} hint={`${r.money.payments} abonos`} />
              <StatTile label="Ventas anuladas" value={formatCOP(r.money.cancelled)} />
              <StatTile label="Abonos anulados" value={formatCOP(r.money.voided)} />
            </div>
            <p className="border-t border-borde px-5 py-3 text-[13px]">Piezas despachadas en el período: <strong className="cifra">{r.flows.dispatchedPieces}</strong></p>
          </Panel>
        </div>
      </section>

      <section aria-labelledby="saldos" className="flex flex-col gap-3">
        <h2 id="saldos" className="font-display text-2xl font-semibold">Saldos</h2>
        <p className="-mt-2 text-sm text-texto-2">Acumulado al inicio del período y a la fecha de corte. Gramos y pesos nunca se suman.</p>
        <div className="grid grid-cols-1 gap-px overflow-hidden rounded-lg border border-borde bg-borde sm:grid-cols-2 lg:grid-cols-4">
          <StatTile label="Gramos pendientes al inicio" value={formatGrams(r.grams.opening)} />
          <StatTile label="Gramos pendientes al corte" value={formatGrams(r.grams.closing)} dark hint={`Variación ${signedG(r.grams.net)}`} />
          <StatTile label="Por cobrar al inicio" value={formatCOP(r.money.opening)} />
          <StatTile label="Por cobrar al corte" value={formatCOP(r.money.closing)} dark hint={`Variación ${signedCOP(r.money.net)}`} />
        </div>
      </section>

      <Panel title={`Por cliente (${r.perClient.length})`}>
        {r.perClient.length === 0 ? (
          <p className="p-5 text-sm text-texto-2">Sin saldos ni movimientos en este período.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[940px] border-collapse">
              <thead>
                <tr className="text-right text-[13px] text-texto-2">
                  <th className="px-5 py-3 text-left font-medium">Cliente</th>
                  <th className="px-3 py-3 font-medium">Gramos al inicio</th>
                  <th className="px-3 py-3 font-medium">Movimiento</th>
                  <th className="px-3 py-3 font-medium">Gramos al corte</th>
                  <th className="border-l border-borde px-3 py-3 font-medium">Por cobrar al inicio</th>
                  <th className="px-3 py-3 font-medium">Movimiento</th>
                  <th className="px-5 py-3 font-medium">Por cobrar al corte</th>
                </tr>
              </thead>
              <tbody>
                {r.perClient.map((c) => (
                  <tr key={c.client.id} className="cifra border-t border-borde-suave text-right hover:bg-fondo">
                    <td className="px-5 py-3 text-left">
                      <Link href={`/clientes/${c.client.id}?tab=actividad`} className="font-medium hover:text-oro-profundo hover:underline">{c.client.name}</Link>
                    </td>
                    <td className="px-3 py-3">{formatGrams(c.grams.opening)}</td>
                    <td className="px-3 py-3">{signedG(c.grams.net)}</td>
                    <td className="px-3 py-3 font-semibold">{formatGrams(c.grams.closing)}</td>
                    <td className="border-l border-borde px-3 py-3">{formatCOP(c.money.opening)}</td>
                    <td className="px-3 py-3">{signedCOP(c.money.net)}</td>
                    <td className="px-5 py-3 font-semibold">{formatCOP(c.money.closing)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel title="Conciliación" actions={r.allOk ? <Badge tone="exito">Todo cuadra</Badge> : <Badge tone="error">Hay diferencias</Badge>}>
        <ul>
          {r.checks.map((c) => (
            <li key={c.label} className="flex flex-wrap items-center justify-between gap-3 border-b border-borde-suave px-5 py-3 text-sm last:border-0">
              <span className="min-w-0">
                {c.label}
                <span className="cifra block text-xs text-texto-2">{c.detail}</span>
              </span>
              {c.ok ? <Badge tone="exito">Cuadra</Badge> : <Badge tone="error">No cuadra</Badge>}
            </li>
          ))}
        </ul>
      </Panel>

      <Panel title="Exportar CSV">
        <p className="px-5 pt-4 text-sm text-texto-2">Con el mismo período y cliente. Se abre en Excel (separador punto y coma, decimales con coma).</p>
        <div className="flex flex-wrap gap-2 p-5">
          {Object.entries(CSV_EXPORTS).map(([k, e]) => (
            <a key={k} href={`/reportes/csv/${k}?${qs}`} className={btn.secondary} download>
              {e.label}
            </a>
          ))}
        </div>
      </Panel>
    </>
  );
}
