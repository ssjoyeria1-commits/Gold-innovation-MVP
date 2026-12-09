import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { todayBogota } from "@/domain/receipts";
import { currentRule, getReceipt } from "@/server/receipts";
import { goldClientOptions, userOptions } from "@/server/options";
import { PageHeader, Panel, Skeleton } from "@/components/ui";
import { saveReceiptAction } from "../../actions";
import { ReceiptForm } from "../../receipt-form";

export const metadata: Metadata = { title: "Editar borrador" };

export default function EditarRecepcionPage({ params }: PageProps<"/mano-de-obra/recepciones/[id]/editar">) {
  return (
    <Suspense fallback={<Panel><Skeleton rows={8} /></Panel>}>
      <Editor params={params} />
    </Suspense>
  );
}

async function Editor({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const r = await getReceipt(id);
  if (!r) notFound();
  if (r.status !== "BORRADOR") redirect(`/mano-de-obra/recepciones/${id}`);
  const [clients, users, rule] = await Promise.all([goldClientOptions(), userOptions(), currentRule()]);
  return (
    <>
      <PageHeader title="Editar borrador" subtitle={`${r.client.name} · aún no afecta el saldo`} back={{ href: `/mano-de-obra/recepciones/${id}`, label: "Volver al borrador" }} />
      <Panel className="p-5 sm:p-6">
        <ReceiptForm
        idempotencyKey={crypto.randomUUID()}
          action={saveReceiptAction.bind(null, id)}
          clients={clients}
          users={users}
          rule={{ factor: rule.factor, version: rule.version, provisional: rule.provisional }}
          initial={{
            clientId: r.clientId,
            receivedAt: r.receivedAt ? new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota" }).format(r.receivedAt) : todayBogota(),
            responsibleId: r.responsibleId ?? users[0]?.id ?? "",
            notes: r.notes ?? "",
            lines: r.items.map((i) => ({ description: i.description ?? "", grossGrams: i.grossGrams.toString().replace(".", ","), fineness: i.fineness.toString().replace(".", ","), unit: i.finenessUnit })),
          }}
          cancelHref={`/mano-de-obra/recepciones/${id}`}
        />
      </Panel>
    </>
  );
}
