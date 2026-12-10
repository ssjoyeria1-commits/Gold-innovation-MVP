import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { formatGrams } from "@/domain/grams";
import { ORDER_STATUS, type OrderStatus } from "@/domain/deliveries";
import { listOrders } from "@/server/orders";
import { formatDate } from "@/lib/format";
import { Badge, EmptyState, FilterPills, LinkButton, PageHeader, Panel, Skeleton } from "@/components/ui";
import { orderTone } from "./status";

export const metadata: Metadata = { title: "Pedidos" };

const FILTERS = [
  { id: "ABIERTOS", label: "Abiertos" },
  { id: "ENTREGADO", label: "Entregados" },
  { id: "CANCELADO", label: "Cancelados" },
  { id: "TODOS", label: "Todos" },
];

export default function PedidosPage({ searchParams }: PageProps<"/mano-de-obra/pedidos">) {
  return (
    <>
      <PageHeader title="Pedidos" subtitle="Piezas solicitadas por los clientes de mano de obra." actions={<><LinkButton href="/mano-de-obra/pedidos/preparar" variant="secondary">Por preparar</LinkButton><LinkButton href="/mano-de-obra/pedidos/nuevo">Nuevo pedido</LinkButton></>} />
      <Suspense fallback={<Panel><Skeleton rows={6} /></Panel>}>
        <Lista searchParams={searchParams as Promise<{ estado?: string }>} />
      </Suspense>
    </>
  );
}

async function Lista({ searchParams }: { searchParams: Promise<{ estado?: string }> }) {
  await connection();
  const sp = await searchParams;
  const estado = FILTERS.some((f) => f.id === sp.estado) ? sp.estado! : "ABIERTOS";
  const rows = await listOrders({ status: estado });
  return (
    <Panel>
      <FilterPills label="Filtrar por estado" items={FILTERS} current={estado} hrefFor={(id) => (id === "ABIERTOS" ? "/mano-de-obra/pedidos" : `/mano-de-obra/pedidos?estado=${id}`)} />
      {rows.length === 0 ? (
        <EmptyState title="Sin pedidos en este estado" action={<LinkButton href="/mano-de-obra/pedidos/nuevo">Crear pedido</LinkButton>}>
          Un pedido reserva gramos del saldo del cliente hasta que se entrega.
        </EmptyState>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] border-collapse">
            <thead>
              <tr className="text-right text-[13px] text-texto-2">
                <th className="px-5 py-3 text-left font-medium">Pedido</th>
                <th className="px-3 py-3 text-left font-medium">Cliente</th>
                <th className="px-3 py-3 font-medium">Avance</th>
                <th className="px-3 py-3 font-medium">Estimado</th>
                <th className="px-3 py-3 font-medium">Reservado</th>
                <th className="px-3 py-3 font-medium">Compromiso</th>
                <th className="px-5 py-3 text-left font-medium">Estado</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((o) => (
                <tr key={o.id} className="border-t border-borde-suave text-right hover:bg-fondo">
                  <td className="px-5 py-3 text-left">
                    <Link href={`/mano-de-obra/pedidos/${o.id}`} className="font-medium hover:text-oro-profundo hover:underline">{o.number}</Link>
                    <div className="cifra text-xs text-texto-2">{formatDate(o.createdAt)}</div>
                  </td>
                  <td className="px-3 py-3 text-left"><Link href={`/clientes/${o.client.id}`} className="hover:text-oro-profundo hover:underline">{o.client.name}</Link></td>
                  <td className="cifra px-3 py-3">{o.deliveredPieces} / {o.pieces} pza</td>
                  <td className="cifra px-3 py-3">{formatGrams(o.estimatedGrams)}</td>
                  <td className="cifra px-3 py-3 font-semibold">{formatGrams(o.reserved)}</td>
                  <td className="cifra px-3 py-3">{o.dueDate ? formatDate(o.dueDate) : "—"}</td>
                  <td className="px-5 py-3 text-left"><Badge tone={orderTone[o.status as OrderStatus]}>{ORDER_STATUS[o.status as OrderStatus]}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}
