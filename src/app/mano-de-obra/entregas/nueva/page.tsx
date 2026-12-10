import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { formatGrams } from "@/domain/grams";
import { todayBogota } from "@/domain/receipts";
import { db } from "@/lib/db";
import { goldClientOptions, userOptions } from "@/server/options";
import { deliveryContext } from "@/server/deliveries";
import { laborTable } from "@/server/labor";
import { reservedByClient } from "@/server/orders";
import { btn, EmptyState, Field, inputClass, LinkButton, Notice, PageHeader, Panel, Skeleton } from "@/components/ui";
import { confirmDeliveryAction } from "../actions";
import { DeliveryForm } from "../delivery-form";

export const metadata: Metadata = { title: "Nueva entrega" };

export default function NuevaEntregaPage({ searchParams }: PageProps<"/mano-de-obra/entregas/nueva">) {
  return (
    <>
      <PageHeader title="Nueva entrega" subtitle="Joyería entregada al cliente, con desglose de piezas y mano de obra." back={{ href: "/mano-de-obra/entregas", label: "Entregas" }} />
      <Suspense fallback={<Panel><Skeleton rows={8} /></Panel>}>
        <Form searchParams={searchParams as Promise<{ cliente?: string }>} />
      </Suspense>
    </>
  );
}

async function Form({ searchParams }: { searchParams: Promise<{ cliente?: string }> }) {
  await connection();
  const [sp, clients, users] = await Promise.all([searchParams, goldClientOptions(), userOptions()]);
  if (clients.length === 0) {
    return (
      <Panel>
        <EmptyState title="No hay clientes de mano de obra" action={<LinkButton href="/clientes/nuevo">Crear cliente</LinkButton>}>
          Para registrar una entrega, primero cree un cliente y registre una recepción de oro.
        </EmptyState>
      </Panel>
    );
  }
  const selected = clients.find((c) => c.id === sp.cliente);
  if (!selected) {
    // Paso 1: elegir el cliente. Su saldo, tarifas y pedidos pendientes se cargan en el paso 2.
    return (
      <Panel className="p-5 sm:p-6">
        <form method="get" className="flex max-w-xl flex-col gap-4">
          <h2 className="text-base font-semibold">¿A qué cliente se entrega?</h2>
          <Field id="cliente" label="Cliente" required>
            <select id="cliente" name="cliente" className={inputClass} required defaultValue="">
              <option value="" disabled>Elija un cliente…</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>{c.label}</option>
              ))}
            </select>
          </Field>
          <div><button className={btn.primary}>Continuar</button></div>
        </form>
      </Panel>
    );
  }
  const [client, { ctx, items }, table, reserved] = await Promise.all([
    db.client.findUniqueOrThrow({ where: { id: selected.id }, select: { id: true, name: true } }),
    deliveryContext(selected.id),
    laborTable(),
    reservedByClient(selected.id),
  ]);
  const rates = table
    .filter((c) => c.current)
    .map((c) => ({
      categoryId: c.id,
      categoryName: c.name,
      description: c.description,
      ratePerGram: c.current!.ratePerGram.toString(),
      version: c.current!.version,
      minGrams: c.current!.minGrams.toString(),
      maxGrams: c.current!.maxGrams.toString(),
    }));
  const balance = String(ctx.balance);
  if (Number(balance) <= 0) {
    return (
      <Panel>
        <EmptyState title={`${client.name} no tiene saldo pendiente`} action={<LinkButton href={`/mano-de-obra/recepciones/nueva?cliente=${client.id}`}>Registrar recepción</LinkButton>}>
          Saldo actual: {formatGrams(balance)}. Para entregar joyería, primero registre una recepción de oro.
        </EmptyState>
      </Panel>
    );
  }
  if (rates.length === 0) {
    return <Notice tone="error">No hay categorías de mano de obra con tarifa. Configúrelas en Configuración.</Notice>;
  }
  return (
    <Panel className="p-5 sm:p-6">
      <DeliveryForm
        action={confirmDeliveryAction}
        idempotencyKey={crypto.randomUUID()}
        client={client}
        users={users}
        rates={rates}
        balance={balance}
        rangeBasis={ctx.rangeBasis ?? null}
        reserved={(reserved.get(client.id) ?? 0).toString()}
        today={todayBogota()}
        orderItems={items.map((i) => ({
          id: i.id,
          label: i.label,
          categoryId: i.categoryId,
          pendingQty: i.pendingQty,
          reference: i.reference,
          description: i.description,
          fineness: i.fineness,
        }))}
      />
    </Panel>
  );
}
