import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { listSales } from "@/server/wholesale";
import { EmptyState, FilterPills, LinkButton, PageHeader, Panel, Skeleton } from "@/components/ui";
import { SalesTable } from "../sales-table";

export const metadata: Metadata = { title: "Ventas mayoristas" };

const FILTERS = [
  { id: "POR_COBRAR", label: "Por cobrar" },
  { id: "PAGADAS", label: "Pagadas" },
  { id: "ANULADAS", label: "Anuladas" },
  { id: "TODAS", label: "Todas" },
];

export default function VentasPage({ searchParams }: PageProps<"/mayoristas/ventas">) {
  return (
    <>
      <PageHeader
        title="Ventas"
        subtitle="Ventas mayoristas por pieza, abonos y despachos. Todo en pesos."
        back={{ href: "/mayoristas", label: "Mayoristas" }}
        actions={<LinkButton href="/mayoristas/ventas/nueva">Nueva venta</LinkButton>}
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
  const estado = FILTERS.some((f) => f.id === sp.estado) ? sp.estado! : "POR_COBRAR";
  const rows = await listSales({ status: estado });
  return (
    <Panel>
      <FilterPills label="Filtrar ventas" items={FILTERS} current={estado} hrefFor={(id) => (id === "POR_COBRAR" ? "/mayoristas/ventas" : `/mayoristas/ventas?estado=${id}`)} />
      {rows.length === 0 ? (
        <EmptyState title="Sin ventas en este estado" action={<LinkButton href="/mayoristas/ventas/nueva">Registrar venta</LinkButton>}>
          Las ventas mayoristas se cobran en pesos y nunca afectan los saldos en gramos.
        </EmptyState>
      ) : (
        <SalesTable rows={rows} />
      )}
    </Panel>
  );
}
