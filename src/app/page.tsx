import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { BUSINESS_LINES, type BusinessLine } from "@/domain/clients";
import { clientStats, recentClients } from "@/server/clients";
import { gramAccounts, sumAccounts } from "@/server/ledger";
import { listReceipts } from "@/server/receipts";
import { formatGrams } from "@/domain/grams";
import { GramTiles } from "@/components/gram-tiles";
import { formatDate, formatInt } from "@/lib/format";
import { Badge, EmptyState, LinkButton, PageHeader, Panel, Skeleton } from "@/components/ui";

export default function InicioPage() {
  return (
    <>
      <PageHeader
        title="Inicio"
        subtitle="Resumen de la operación. Los indicadores se calculan con los datos guardados."
        actions={
          <>
            <LinkButton href="/clientes/nuevo">Nuevo cliente</LinkButton>
            <LinkButton href="/mano-de-obra/recepciones/nueva" variant="secondary">Nueva recepción</LinkButton>
            <QuickSoon label="Nuevo pedido" phase={3} />
            <QuickSoon label="Nueva entrega" phase={3} />
          </>
        }
      />
      <Suspense fallback={<Panel><Skeleton rows={3} /></Panel>}>
        <Indicadores />
      </Suspense>
    </>
  );
}

function QuickSoon({ label, phase }: { label: string; phase: number }) {
  return (
    <span
      aria-disabled="true"
      title={`Disponible en la Fase ${phase}`}
      className="inline-flex min-h-11 cursor-not-allowed items-center gap-2 rounded-md border border-borde bg-superficie px-4 text-sm text-texto-2"
    >
      {label} <span className="text-[11px]">Fase {phase}</span>
    </span>
  );
}

async function Indicadores() {
  await connection();
  const [s, recientes, accounts, receipts] = await Promise.all([clientStats(), recentClients(5), gramAccounts(), listReceipts({ status: "CONFIRMADA" })]);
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
            title="Cuenta en gramos (mano de obra)"
            actions={<span className="text-[13px] text-texto-2">Saldos acumulados a la fecha</span>}
          >
            <GramTiles a={total} />
            <p className="border-t border-borde px-5 py-3 text-[13px]">
              <Link href="/mano-de-obra/saldos" className="text-oro-profundo hover:underline">Ver saldos por cliente</Link>
              {total.provisional && <span className="text-aviso-texto"> · Simulación con regla provisional (× 1,38)</span>}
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
      <p className="text-[13px] text-texto-2">Los saldos mayoristas en COP tendrán su propia sección (Fase 5) y nunca se suman a los gramos.</p>
    </>
  );
}
