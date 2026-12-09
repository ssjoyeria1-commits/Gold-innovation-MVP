import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { todayBogota } from "@/domain/receipts";
import { currentRule } from "@/server/receipts";
import { goldClientOptions, userOptions } from "@/server/options";
import { EmptyState, LinkButton, PageHeader, Panel, Skeleton } from "@/components/ui";
import { saveReceiptAction } from "../actions";
import { ReceiptForm } from "../receipt-form";

export const metadata: Metadata = { title: "Nueva recepción" };

export default function NuevaRecepcionPage({ searchParams }: PageProps<"/mano-de-obra/recepciones/nueva">) {
  return (
    <>
      <PageHeader title="Nueva recepción" subtitle="Oro recibido del cliente, por partidas." back={{ href: "/mano-de-obra/recepciones", label: "Recepciones" }} />
      <Suspense fallback={<Panel><Skeleton rows={8} /></Panel>}>
        <Form searchParams={searchParams as Promise<{ cliente?: string }>} />
      </Suspense>
    </>
  );
}

async function Form({ searchParams }: { searchParams: Promise<{ cliente?: string }> }) {
  await connection();
  const [sp, clients, users, rule] = await Promise.all([searchParams, goldClientOptions(), userOptions(), currentRule()]);
  if (clients.length === 0) {
    return (
      <Panel>
        <EmptyState title="No hay clientes de mano de obra" action={<LinkButton href="/clientes/nuevo">Crear cliente</LinkButton>}>
          Para registrar una recepción, primero cree un cliente de mano de obra o de ambas líneas.
        </EmptyState>
      </Panel>
    );
  }
  const preselected = clients.some((c) => c.id === sp.cliente) ? sp.cliente! : "";
  return (
    <Panel className="p-5 sm:p-6">
      <ReceiptForm
        idempotencyKey={crypto.randomUUID()}
        action={saveReceiptAction.bind(null, null)}
        clients={clients}
        users={users}
        rule={{ factor: rule.factor, version: rule.version, provisional: rule.provisional }}
        initial={{ clientId: preselected, receivedAt: todayBogota(), responsibleId: users[0]?.id ?? "", notes: "", lines: [] }}
        cancelHref={preselected ? `/clientes/${preselected}?tab=recepciones` : "/mano-de-obra/recepciones"}
      />
    </Panel>
  );
}
