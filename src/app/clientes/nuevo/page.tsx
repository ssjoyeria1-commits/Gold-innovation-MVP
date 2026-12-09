import type { Metadata } from "next";
import { PageHeader, Panel } from "@/components/ui";
import { createClientAction } from "../actions";
import { ClientForm } from "../client-form";

export const metadata: Metadata = { title: "Nuevo cliente" };

export default function NuevoClientePage() {
  return (
    <>
      <PageHeader title="Nuevo cliente" back={{ href: "/clientes", label: "Clientes" }} />
      <Panel className="p-5 sm:p-6">
        <ClientForm action={createClientAction} submitLabel="Crear cliente" cancelHref="/clientes" />
      </Panel>
    </>
  );
}
