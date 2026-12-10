import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { userOptions } from "@/server/options";
import { listProducts, wholesaleClientOptions } from "@/server/wholesale";
import { todayBogota } from "@/domain/receipts";
import { EmptyState, LinkButton, PageHeader, Panel, Skeleton } from "@/components/ui";
import { createSaleAction } from "../../actions";
import { SaleForm } from "../sale-form";

export const metadata: Metadata = { title: "Nueva venta mayorista" };

export default function NuevaVentaPage({ searchParams }: PageProps<"/mayoristas/ventas/nueva">) {
  return (
    <>
      <PageHeader title="Nueva venta" subtitle="Venta mayorista por pieza, en pesos colombianos." back={{ href: "/mayoristas/ventas", label: "Ventas" }} />
      <Suspense fallback={<Panel><Skeleton rows={8} /></Panel>}>
        <Form searchParams={searchParams as Promise<{ cliente?: string }>} />
      </Suspense>
    </>
  );
}

async function Form({ searchParams }: { searchParams: Promise<{ cliente?: string }> }) {
  await connection();
  const [sp, clients, users, products] = await Promise.all([searchParams, wholesaleClientOptions(), userOptions(), listProducts()]);
  if (clients.length === 0) {
    return (
      <Panel>
        <EmptyState title="No hay clientes mayoristas" action={<LinkButton href="/clientes/nuevo">Crear cliente</LinkButton>}>
          Cree un cliente con línea «Mayorista» o «Ambas».
        </EmptyState>
      </Panel>
    );
  }
  if (products.length === 0) {
    return (
      <Panel>
        <EmptyState title="El catálogo está vacío" action={<LinkButton href="/mayoristas/catalogo">Ir al catálogo</LinkButton>} />
      </Panel>
    );
  }
  return (
    <Panel className="p-5 sm:p-6">
      <SaleForm
        action={createSaleAction}
        idempotencyKey={crypto.randomUUID()}
        clients={clients}
        users={users}
        today={todayBogota()}
        products={products.map((p) => ({ id: p.id, reference: p.reference, name: p.name, price: p.price.toString(), active: p.active, category: p.category }))}
        initialClientId={clients.some((c) => c.id === sp.cliente) ? sp.cliente! : ""}
      />
    </Panel>
  );
}
