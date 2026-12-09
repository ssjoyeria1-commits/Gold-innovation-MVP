import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { formatGrams } from "@/domain/grams";
import { RECEIPT_STATUS, type ReceiptStatus } from "@/domain/receipts";
import { listReceipts } from "@/server/receipts";
import { formatDate } from "@/lib/format";
import { Badge, EmptyState, LinkButton, Notice, PageHeader, Panel, Skeleton } from "@/components/ui";
import { statusTone } from "./status";

export const metadata: Metadata = { title: "Recepciones" };

const FILTERS = [
  { id: "TODAS", label: "Todas" },
  { id: "CONFIRMADA", label: "Confirmadas" },
  { id: "BORRADOR", label: "Borradores" },
  { id: "REVERTIDA", label: "Revertidas" },
];

export default function RecepcionesPage({ searchParams }: PageProps<"/mano-de-obra/recepciones">) {
  return (
    <>
      <PageHeader
        title="Recepciones"
        subtitle="Oro recibido de los clientes de mano de obra."
        actions={<LinkButton href="/mano-de-obra/recepciones/nueva">Nueva recepción</LinkButton>}
      />
      <Suspense fallback={<Panel><Skeleton rows={6} /></Panel>}>
        <Lista searchParams={searchParams as Promise<{ estado?: string; descartada?: string }>} />
      </Suspense>
    </>
  );
}

async function Lista({ searchParams }: { searchParams: Promise<{ estado?: string; descartada?: string }> }) {
  await connection();
  const sp = await searchParams;
  const estado = FILTERS.some((f) => f.id === sp.estado) ? sp.estado! : "TODAS";
  const rows = await listReceipts({ status: estado });
  return (
    <>
      {sp.descartada && <Notice tone="exito">Borrador descartado.</Notice>}
      <Panel>
        <nav aria-label="Filtrar por estado" className="flex flex-wrap gap-2 border-b border-borde p-4">
          {FILTERS.map((f) => (
            <Link
              key={f.id}
              href={f.id === "TODAS" ? "/mano-de-obra/recepciones" : `/mano-de-obra/recepciones?estado=${f.id}`}
              aria-current={estado === f.id ? "page" : undefined}
              className={`inline-flex min-h-10 items-center rounded-full border px-4 text-sm ${estado === f.id ? "border-oro-profundo bg-aviso-fondo font-medium text-texto" : "border-borde text-texto-2 hover:text-texto"}`}
            >
              {f.label}
            </Link>
          ))}
        </nav>
        {rows.length === 0 ? (
          <EmptyState title={estado === "TODAS" ? "Aún no hay recepciones" : "Sin recepciones en este estado"} action={estado === "TODAS" ? <LinkButton href="/mano-de-obra/recepciones/nueva">Registrar la primera</LinkButton> : undefined}>
            {estado === "TODAS" ? "Cada recepción confirmada suma su compromiso a la cuenta en gramos del cliente." : undefined}
          </EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] border-collapse">
              <thead>
                <tr className="text-right text-[13px] text-texto-2">
                  <th className="px-5 py-3 text-left font-medium">Recepción</th>
                  <th className="px-3 py-3 text-left font-medium">Cliente</th>
                  <th className="px-3 py-3 font-medium">Partidas</th>
                  <th className="px-3 py-3 font-medium">Peso bruto</th>
                  <th className="px-3 py-3 font-medium">Oro puro</th>
                  <th className="px-3 py-3 font-medium">Comprometido</th>
                  <th className="px-5 py-3 text-left font-medium">Estado</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-t border-borde-suave text-right hover:bg-fondo">
                    <td className="px-5 py-3 text-left">
                      <Link href={`/mano-de-obra/recepciones/${r.id}`} className="font-medium hover:text-oro-profundo hover:underline">
                        {r.number ?? "Borrador"}
                      </Link>
                      <div className="cifra text-xs text-texto-2">{formatDate(r.receivedAt)}</div>
                    </td>
                    <td className="px-3 py-3 text-left">
                      <Link href={`/clientes/${r.client.id}`} className="hover:text-oro-profundo hover:underline">{r.client.name}</Link>
                    </td>
                    <td className="cifra px-3 py-3">{r._count.items}</td>
                    <td className="cifra px-3 py-3">{formatGrams(r.grossGrams.toString())}</td>
                    <td className="cifra px-3 py-3">{formatGrams(r.pureGrams.toString())}</td>
                    <td className={`cifra px-3 py-3 font-semibold ${r.status === "REVERTIDA" ? "text-texto-2 line-through" : ""}`}>{formatGrams(r.committedGrams.toString())}</td>
                    <td className="px-5 py-3 text-left"><Badge tone={statusTone[r.status as ReceiptStatus]}>{RECEIPT_STATUS[r.status as ReceiptStatus]}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </>
  );
}
