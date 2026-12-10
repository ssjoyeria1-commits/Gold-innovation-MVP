import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { BUSINESS_LINES, type BusinessLine } from "@/domain/clients";
import { clientStats, recentClients } from "@/server/clients";
import { gramAccounts, sumAccounts } from "@/server/ledger";
import { listReceipts } from "@/server/receipts";
import { listDeliveries } from "@/server/deliveries";
import { reservedByClient } from "@/server/orders";
import { receivables } from "@/server/wholesale";
import { periodReport } from "@/server/reports";
import { periodFrom } from "@/domain/reports";
import { todayBogota } from "@/domain/receipts";
import { PeriodFilter } from "@/components/period-filter";
import { formatCOP } from "@/domain/deliveries";
import Decimal from "decimal.js";
import { formatGrams } from "@/domain/grams";
import { GramTiles } from "@/components/gram-tiles";
import { formatDate, formatInt } from "@/lib/format";
import { Badge, EmptyState, LinkButton, PageHeader, Panel, Skeleton, StatTile } from "@/components/ui";

type SP = { periodo?: string; desde?: string; hasta?: string };

export default function InicioPage({ searchParams }: PageProps<"/">) {
  return (
    <>
      <PageHeader
        title="Inicio"
        subtitle="Resumen de la operación. Los indicadores se calculan con los datos guardados."
        actions={
          <>
            <LinkButton href="/clientes/nuevo">Nuevo cliente</LinkButton>
            <LinkButton href="/mano-de-obra/recepciones/nueva" variant="secondary">Nueva recepción</LinkButton>
            <LinkButton href="/mano-de-obra/pedidos/nuevo" variant="secondary">Nuevo pedido</LinkButton>
            <LinkButton href="/mano-de-obra/entregas/nueva" variant="secondary">Nueva entrega</LinkButton>
            <LinkButton href="/mayoristas/ventas/nueva" variant="secondary">Nueva venta</LinkButton>
          </>
        }
      />
      <Suspense fallback={<Panel><Skeleton rows={3} /></Panel>}>
        <Indicadores searchParams={searchParams as Promise<SP>} />
      </Suspense>
    </>
  );
}

async function Indicadores({ searchParams }: { searchParams: Promise<SP> }) {
  await connection();
  const period = periodFrom(await searchParams, todayBogota());
  const flujo = await periodReport(period);
  const qs = new URLSearchParams({ desde: period.from, hasta: period.to }).toString();
  const [s, recientes, accounts, receipts, deliveries, reservedMap, cartera] = await Promise.all([
    clientStats(),
    recentClients(5),
    gramAccounts(),
    listReceipts({ status: "CONFIRMADA" }),
    listDeliveries({ status: "CONFIRMADA" }),
    reservedByClient(),
    receivables(),
  ]);
  const reserved = [...reservedMap.values()].reduce((x, y) => x.add(y), new Decimal(0));
  const entregas = deliveries.slice(0, 5);
  const total = sumAccounts(accounts.values());
  const ultimas = receipts.slice(0, 5);
  const tiles = [
    { label: "Clientes activos", value: s.activos, href: "/clientes" },
    { label: "Mano de obra", value: s.manoDeObra, href: "/clientes?linea=MANO_DE_OBRA" },
    { label: "Mayoristas", value: s.mayoristas, href: "/clientes?linea=MAYORISTA" },
    { label: "En ambas líneas", value: s.ambas, href: "/clientes" },
  ];
  return (
    <>
      <section aria-label="Clientes" className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-borde bg-borde md:grid-cols-4">
        {tiles.map((t) => (
          <Link key={t.label} href={t.href} className="bg-superficie px-5 py-4 hover:bg-fondo">
            <span className="block text-[13px] text-texto-2">{t.label}</span>
            <span className="cifra mt-1 block text-[28px] font-semibold">{formatInt(t.value)}</span>
          </Link>
        ))}
      </section>

      <Panel
        title="Movimiento del período"
        actions={<Link href={`/reportes?${qs}`} className="text-sm text-oro-profundo hover:underline">Ver reporte completo</Link>}
      >
        <PeriodFilter basePath="/" period={period} preset={period.preset} />
        <div className="grid grid-cols-2 gap-px bg-borde lg:grid-cols-4">
          <StatTile label="Oro puro recibido" value={formatGrams(flujo.flows.pure.toString())} hint={`${flujo.flows.receipts} recepciones`} />
          <StatTile label="Joyería entregada" value={formatGrams(flujo.grams.delivered.toString())} hint={`${flujo.flows.deliveries} entregas · ${formatCOP(flujo.flows.labor)} mano de obra`} />
          <StatTile label="Vendido a mayoristas" value={formatCOP(flujo.money.sold)} hint={`${flujo.money.sales} ventas`} />
          <StatTile label="Cobrado (abonos)" value={formatCOP(flujo.money.collected)} hint={`${flujo.money.payments} abonos`} />
        </div>
        <p className="border-t border-borde px-5 py-3 text-[13px] text-texto-2">Flujos entre las fechas elegidas. Los saldos de abajo son acumulados a hoy.</p>
      </Panel>
      <Panel
            title="Cuenta en gramos (mano de obra)"
            actions={<span className="text-[13px] text-texto-2">Saldos acumulados a la fecha</span>}
          >
            <GramTiles a={total} reserved={reserved} />
            <p className="border-t border-borde px-5 py-3 text-[13px]">
              <Link href="/mano-de-obra/saldos" className="text-oro-profundo hover:underline">Ver saldos por cliente</Link>
              {total.provisional && <span className="text-aviso-texto"> · Simulación con regla provisional (× 1,38)</span>}
            </p>
          </Panel>
      <Panel title="Cartera mayorista (COP)" actions={<span className="text-[13px] text-texto-2">Pesos, nunca se suman a los gramos</span>}>
        <div className="grid grid-cols-1 gap-px bg-borde sm:grid-cols-3">
          <StatTile label="Vendido" value={formatCOP(cartera.totals.sold)} hint={`${cartera.totals.sales} ventas activas`} />
          <StatTile label="Abonado" value={formatCOP(cartera.totals.paid)} />
          <StatTile label="Saldo por cobrar" value={formatCOP(cartera.totals.balance)} dark />
        </div>
        <p className="border-t border-borde px-5 py-3 text-[13px]">
          <Link href="/mayoristas" className="text-oro-profundo hover:underline">Ver cartera por cliente</Link>
        </p>
      </Panel>
      <div className="flex flex-wrap items-start gap-6">
        <div className="flex min-w-0 flex-[3_1_420px] flex-col gap-6">
          <Panel title="Recepciones recientes" actions={<Link href="/mano-de-obra/recepciones" className="text-sm text-oro-profundo hover:underline">Ver todas</Link>}>
            {ultimas.length === 0 ? (
              <EmptyState title="Sin recepciones" action={<LinkButton href="/mano-de-obra/recepciones/nueva">Registrar recepción</LinkButton>} />
            ) : (
              <ul>
                {ultimas.map((r) => (
                  <li key={r.id} className="border-b border-borde-suave last:border-0">
                    <Link href={`/mano-de-obra/recepciones/${r.id}`} className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-fondo">
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{r.number} · {r.client.name}</span>
                        <span className="text-[13px] text-texto-2">{formatDate(r.receivedAt)} · {formatGrams(r.pureGrams.toString())} puros</span>
                      </span>
                      <span className="cifra font-semibold">{formatGrams(r.committedGrams.toString())}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Panel title="Entregas recientes" actions={<Link href="/mano-de-obra/entregas" className="text-sm text-oro-profundo hover:underline">Ver todas</Link>}>
            {entregas.length === 0 ? (
              <EmptyState title="Sin entregas" action={<LinkButton href="/mano-de-obra/entregas/nueva">Registrar entrega</LinkButton>} />
            ) : (
              <ul>
                {entregas.map((d) => (
                  <li key={d.id} className="border-b border-borde-suave last:border-0">
                    <Link href={`/mano-de-obra/entregas/${d.id}`} className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-fondo">
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{d.number} · {d.client.name}</span>
                        <span className="text-[13px] text-texto-2">{formatDate(d.deliveredAt)} · {d.totalPieces} piezas · mano de obra {formatCOP(d.laborTotal.toString())}</span>
                      </span>
                      <span className="cifra font-semibold">−{formatGrams(d.totalGrams.toString())}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>

        <Panel title="Clientes recientes" className="flex-[2_1_300px]" actions={<Link href="/clientes" className="text-sm text-oro-profundo hover:underline">Ver todos</Link>}>
          {recientes.length === 0 ? (
            <EmptyState title="Aún no hay clientes" action={<LinkButton href="/clientes/nuevo">Crear cliente</LinkButton>} />
          ) : (
            <ul>
              {recientes.map((c) => (
                <li key={c.id} className="border-b border-borde-suave last:border-0">
                  <Link href={`/clientes/${c.id}`} className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-fondo">
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{c.name}</span>
                      <span className="text-[13px] text-texto-2">{c.code} · desde {formatDate(c.createdAt)}</span>
                    </span>
                    <Badge tone={c.businessLine === "AMBOS" ? "oro" : c.businessLine === "MAYORISTA" ? "info" : "neutro"}>
                      {BUSINESS_LINES[c.businessLine as BusinessLine]}
                    </Badge>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </>
  );
}
