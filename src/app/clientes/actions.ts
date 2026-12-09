"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { formToClientInput } from "@/domain/clients";
import { createClient, DuplicateIdError, setClientArchived, updateClient } from "@/server/clients";

export type ClientFormState = {
  errors?: Record<string, string>;
  message?: string;
  values?: Record<string, string | null>;
};

// Nota de seguridad: la demo local no tiene inicio de sesión (DECISIONS.md, D-07).
// Antes de publicarla en Internet, cada acción debe verificar la sesión y el rol.

function toErrors(e: z.ZodError) {
  const errors: Record<string, string> = {};
  for (const issue of e.issues) {
    const k = String(issue.path[0] ?? "form");
    errors[k] ??= issue.message;
  }
  return errors;
}

export async function createClientAction(_prev: ClientFormState, form: FormData): Promise<ClientFormState> {
  const values = formToClientInput(form);
  let id: string;
  try {
    id = (await createClient(values)).id;
  } catch (e) {
    if (e instanceof z.ZodError) return { errors: toErrors(e), values };
    if (e instanceof DuplicateIdError) return { errors: { idNumber: e.message }, values };
    console.error(e);
    return { message: "No se pudo guardar el cliente. Intente de nuevo.", values };
  }
  revalidatePath("/clientes");
  revalidatePath("/");
  redirect(`/clientes/${id}?creado=1`);
}

export async function updateClientAction(id: string, _prev: ClientFormState, form: FormData): Promise<ClientFormState> {
  const values = formToClientInput(form);
  try {
    await updateClient(id, values);
  } catch (e) {
    if (e instanceof z.ZodError) return { errors: toErrors(e), values };
    if (e instanceof DuplicateIdError) return { errors: { idNumber: e.message }, values };
    console.error(e);
    return { message: "No se pudieron guardar los cambios. Intente de nuevo.", values };
  }
  revalidatePath("/clientes");
  revalidatePath(`/clientes/${id}`);
  revalidatePath("/");
  redirect(`/clientes/${id}?guardado=1`);
}

export async function archiveClientAction(id: string, archived: boolean) {
  await setClientArchived(id, archived);
  revalidatePath("/clientes");
  revalidatePath(`/clientes/${id}`);
  revalidatePath("/");
}
