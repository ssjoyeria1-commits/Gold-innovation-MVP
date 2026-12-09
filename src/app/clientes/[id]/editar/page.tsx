import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getClient } from "@/server/clients";
import { PageHeader, Panel, Skeleton } from "@/components/ui";
import { updateClientAction } from "../../actions";
import { ClientForm } from "../../client-form";

export const metadata: Metadata = { title: "Editar cliente" };

export default function EditarClientePage({ params }: PageProps<"/clientes/[id]/editar">) {
  return (
    <Suspense fallback={<Panel><Skeleton rows={8} /></Panel>}>
      <Editor params={params} />
    </Suspense>
  );
}

async function Editor({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const c = await getClient(id);
  if (!c) notFound();
  return (
    <>
      <PageHeader title={`Editar: ${c.name}`} back={{ href: `/clientes/${c.id}`, label: "Volver a la ficha" }} />
      <Panel className="p-5 sm:p-6">
        <ClientForm
          action={updateClientAction.bind(null, c.id)}
          submitLabel="Guardar cambios"
          cancelHref={`/clientes/${c.id}`}
          initial={{
            name: c.name,
            idType: c.idType,
            idNumber: c.idNumber,
            phone: c.phone ? `+${c.phone}` : "",
            email: c.email,
            address: c.address,
            city: c.city,
            businessLine: c.businessLine,
            notes: c.notes,
          }}
        />
      </Panel>
    </>
  );
}
