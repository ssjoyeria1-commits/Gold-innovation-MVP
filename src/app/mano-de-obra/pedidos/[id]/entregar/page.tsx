import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { todayBogota } from "@/domain/receipts";
import { prepLabel } from "@/domain/prep";
import { userOptions } from "@/server/options";
import { deliveryContext } from "@/server/deliveries";
import { orderPrep, preparedByItem } from "@/server/prep";
import { EmptyState, LinkButton, PageHeader, Panel, Skeleton } from "@/components/ui";
import { deliverPrepAction } from "../../prep-actions";
import { PrepDeliveryForm } from "./prep-delivery-form";

export const metadata: Metadata = { title: "Entregar lo preparado" };

export default function EntregarPage({ params }: PageProps<"/mano-de-obra/pedidos/[id]/entregar">) {
  return (
    <Suspense fallback={<Panel><Skeleton rows={8} /></Panel>}>
      <Entregar params={params} />
    </Suspense>
  );
}

async function Entregar({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const prep = await orderPrep(id);
  if (!prep) notFound();
  const { order, preps } = prep;
  const header = (
    <PageHeader
      title="Entregar lo preparado"
      back={{ href: `/mano-de-obra/pedidos/${id}#alistamiento`, label: `Pedido ${order.number}` }}
      subtitle={`${order.client.name} · las piezas y pesos salen de lo separado; solo se escribe si algo cambió.`}
    />
  );
  if (preps.length === 0) {
    return (
      <>
        {header}
        <Panel>
          <EmptyState title="No hay piezas separadas" action={<LinkButton href={`/mano-de-obra/pedidos/preparar?q=${order.number}`}>Ir a Por preparar</LinkButton>}>
            Separe las piezas con su peso antes de entregarlas desde aquí, o use «Entregar piezas» para una entrega normal.
          </EmptyState>
        </Panel>
      </>
    );
  }
  const [{ ctx, items }, users] = await Promise.all([deliveryContext(order.clientId), userOptions()]);
  const prepared = await preparedByItem(items.map((i) => i.id));
  // Piezas pendientes del cliente que aún no están separadas: se pueden agregar a la entrega (quedan como cambio).
  const addable = items
    .map((i) => ({ ...i, free: i.pendingQty - (prepared.get(i.id)?.qty ?? 0) }))
    .filter((i) => i.free > 0)
    .map((i) => {
      const item = prep.items.find((x) => x.id === i.id);
      const base = item ? prepLabel({ line: item.line, categoryName: i.categoryName, reference: i.reference }) : i.label;
      return { orderItemId: i.id, categoryId: i.categoryId, label: i.orderId === id ? base : `${i.categoryName}${i.reference ? ` ${i.reference}` : ""}, pedido ${i.orderNumber}`, free: i.free };
    });
  return (
    <>
      {header}
      <PrepDeliveryForm
        action={deliverPrepAction.bind(null, id)}
        prepared={preps.map((p) => ({ prepId: p.id, orderItemId: p.orderItemId, categoryId: p.categoryId, label: prepLabel(p), detail: [p.description, p.size && `talla ${p.size}`, p.fineness && `ley ${p.fineness}`].filter(Boolean).join(" · "), quantity: p.quantity, grams: p.grams }))}
        addable={addable}
        rates={ctx.rates}
        orderItems={ctx.orderItems}
        balance={String(ctx.balance)}
        rangeBasis={ctx.rangeBasis ?? null}
        users={users}
        today={todayBogota()}
        idempotencyKey={crypto.randomUUID()}
      />
    </>
  );
}
