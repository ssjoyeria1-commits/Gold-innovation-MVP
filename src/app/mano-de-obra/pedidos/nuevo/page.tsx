import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { goldClientOptions, userOptions } from "@/server/options";
import { laborTable } from "@/server/labor";
import { EmptyState, LinkButton, PageHeader, Panel, Skeleton } from "@/components/ui";
import { createOrderAction } from "../actions";
import { OrderForm } from "../order-form";

export const metadata: Metadata = { title: "Nuevo pedido" };

export default function NuevoPedidoPage({ searchParams }: PageProps<"/mano-de-obra/pedidos/nuevo">) {
  return (
    <>
      <PageHeader title="Nuevo pedido" subtitle="Piezas específicas que el cliente solicita." back={{ href: "/mano-de-obra/pedidos", label: "Pedidos" }} />
      <Suspense fallback={<Panel><Skeleton rows={8} /></Panel>}>
        <Form searchParams={searchParams as Promise<{ cliente?: string }>} />
      </Suspense>
    </>
  );
}

async function Form({ searchParams }: { searchParams: Promise<{ cliente?: string }> }) {
  await connection();
  const [sp, clients, users, table] = await Promise.all([searchParams, goldClientOptions(), userOptions(), laborTable()]);
  if (clients.length === 0) {
    return (
      <Panel>
        <EmptyState title="No hay clientes de mano de obra" action={<LinkButton href="/clientes/nuevo">Crear cliente</LinkButton>} />
      </Panel>
    );
  }
  return (
    <Panel className="p-5 sm:p-6">
      <OrderForm
        action={createOrderAction}
        idempotencyKey={crypto.randomUUID()}
        clients={clients}
        users={users}
        categories={table.filter((c) => c.current).map((c) => ({ id: c.id, name: c.name, ratePerGram: c.current!.ratePerGram.toString() }))}
        initialClientId={clients.some((c) => c.id === sp.cliente) ? sp.cliente! : ""}
      />
    </Panel>
  );
}
