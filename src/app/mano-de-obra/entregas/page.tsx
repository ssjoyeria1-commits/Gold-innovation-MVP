import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { formatGrams } from "@/domain/grams";
import { formatCOP } from "@/domain/deliveries";
import { listDeliveries } from "@/server/deliveries";
import { formatDate } from "@/lib/format";
import { Badge, EmptyState, FilterPills, LinkButton, PageHeader, Panel, Skeleton } from "@/components/ui";
import { DELIVERY_STATUS, deliveryTone, type DeliveryStatus } from "./status";

export const metadata: Metadata = { title: "Entregas" };

const FILTERS = [
  { id: "TODAS", label: "Todas" },
  { id: "CONFIRMADA", label: "Confirmadas" },
  { id: "REVERTIDA", label: "Revertidas" },
];

export default function EntregasPage({ searchParams }: PageProps<"/mano-de-obra/entregas">) {
  return (
    <>
      <PageHeader
        title="Entregas"
        subtitle="Joyería entregada a los clientes de mano de obra."
        actions={<LinkButton href="/mano-de-obra/entregas/nueva">Nueva entrega</LinkButton>}
      />
      <Suspense fallback={<Panel><Skeleton rows={6} /></Panel>}>
        <Lista searchParams={searchParams as Promise<{ estado?: string }>} />
      </Suspense>
    </>
  );
}

async function Lista({ searchParams }: { searchParams: Promise<{ estado?: string }> }) {
  await connection();
  const sp = await searchParams;
  const estado = FILTERS.some((f) => f.id === sp.estado) ? sp.estado! : "TODAS";
  const rows = await listDeliveries({ status: estado });
  return (
    <Panel>
      <FilterPills label="Filtrar por estado" items={FILTERS} current={estado} hrefFor={(id) => (id === "TODAS" ? "/mano-de-obra/entregas" : `/mano-de-obra/entregas?estado=${id}`)} />
      {rows.length === 0 ? (
        <EmptyState title={estado === "TODAS" ? "Aún no hay entregas" : "Sin entregas en este estado"} action={estado === "TODAS" ? <LinkButton href="/mano-de-obra/entregas/nueva">Registrar la primera</LinkButton> : undefined}>
          {estado === "TODAS" ? "Cada entrega descuenta del saldo en gramos del cliente y calcula la mano de obra." : undefined}
        </EmptyState>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] border-collapse">
            <thead>
              <tr className="text-right text-[13px] text-texto-2">
                <th className="px-5 py-3 text-left font-medium">Entrega</th>
                <th className="px-3 py-3 text-left font-medium">Cliente</th>
                <th className="px-3 py-3 font-medium">Piezas</th>
                <th className="px-3 py-3 font-medium">Gramos</th>
                <th className="px-3 py-3 font-medium">Mano de obra</th>
                <th className="px-3 py-3 font-medium">Saldo después</th>
                <th className="px-5 py-3 text-left font-medium">Estado</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((d) => (
                <tr key={d.id} className="border-t border-borde-suave text-right hover:bg-fondo">
                  <td className="px-5 py-3 text-left">
                    <Link href={`/mano-de-obra/entregas/${d.id}`} className="font-medium hover:text-oro-profundo hover:underline">{d.number}</Link>
                    <div className="cifra text-xs text-texto-2">{formatDate(d.deliveredAt)}</div>
                  </td>
                  <td className="px-3 py-3 text-left">
                    <Link href={`/clientes/${d.client.id}`} className="hover:text-oro-profundo hover:underline">{d.client.name}</Link>
                  </td>
                  <td className="cifra px-3 py-3">{d.totalPieces}</td>
                  <td className={`cifra px-3 py-3 font-semibold ${d.status === "REVERTIDA" ? "text-texto-2 line-through" : ""}`}>{formatGrams(d.totalGrams.toString())}</td>
                  <td className="cifra px-3 py-3">{formatCOP(d.laborTotal.toString())}</td>
                  <td className="cifra px-3 py-3">{formatGrams(d.balanceAfter.toString())}</td>
                  <td className="px-5 py-3 text-left"><Badge tone={deliveryTone[d.status as DeliveryStatus]}>{DELIVERY_STATUS[d.status as DeliveryStatus]}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}
