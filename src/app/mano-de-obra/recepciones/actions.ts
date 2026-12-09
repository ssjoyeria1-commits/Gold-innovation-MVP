"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { RawLine } from "@/domain/receipts";
import { confirmReceipt, discardDraft, ReceiptError, reverseReceipt, saveReceipt } from "@/server/receipts";

// Nota de seguridad: sin inicio de sesión en la demo local (DECISIONS.md, D-07).

export type ReceiptFormState = {
  message?: string;
  fieldErrors?: Record<string, string>;
  lineErrors?: Record<number, Record<string, string>>;
};

function refresh(clientId?: string) {
  revalidatePath("/mano-de-obra/recepciones");
  revalidatePath("/mano-de-obra/saldos");
  revalidatePath("/");
  if (clientId) revalidatePath(`/clientes/${clientId}`);
}

function parseLines(raw: FormDataEntryValue | null): RawLine[] {
  try {
    const v = JSON.parse(String(raw ?? "[]"));
    return Array.isArray(v) ? v.map((l) => ({ description: String(l.description ?? ""), grossGrams: String(l.grossGrams ?? ""), fineness: String(l.fineness ?? ""), unit: String(l.unit ?? "") })) : [];
  } catch {
    return [];
  }
}

export async function saveReceiptAction(draftId: string | null, _prev: ReceiptFormState, form: FormData): Promise<ReceiptFormState> {
  const confirm = form.get("intent") === "confirmar";
  let id: string;
  let clientId: string;
  try {
    const r = await saveReceipt(
      {
        clientId: String(form.get("clientId") ?? ""),
        receivedAt: String(form.get("receivedAt") ?? ""),
        responsibleId: String(form.get("responsibleId") ?? ""),
        notes: String(form.get("notes") ?? ""),
        idempotencyKey: String(form.get("idempotencyKey") ?? "") || null,
        lines: parseLines(form.get("lines")),
      },
      { confirm, draftId },
    );
    id = r.id;
    clientId = r.clientId;
  } catch (e) {
    if (e instanceof ReceiptError) return { message: e.message, fieldErrors: e.fieldErrors, lineErrors: e.lineErrors };
    console.error(e);
    return { message: "No se pudo guardar la recepción. Intente de nuevo; no se registró ningún movimiento." };
  }
  refresh(clientId);
  redirect(`/mano-de-obra/recepciones/${id}?${confirm ? "confirmada" : "borrador"}=1`);
}

export async function confirmDraftAction(id: string, form: FormData) {
  const r = await confirmReceipt(id, String(form.get("userId") ?? "") || null);
  refresh(r.clientId);
  redirect(`/mano-de-obra/recepciones/${id}?confirmada=1`);
}

export async function discardDraftAction(id: string) {
  await discardDraft(id);
  refresh();
  redirect("/mano-de-obra/recepciones?descartada=1");
}

export type ReverseState = { message?: string; fieldErrors?: Record<string, string> };

export async function reverseReceiptAction(id: string, _prev: ReverseState, form: FormData): Promise<ReverseState> {
  let clientId: string;
  try {
    const r = await reverseReceipt(id, String(form.get("reason") ?? ""), String(form.get("userId") ?? "") || null);
    clientId = r.clientId;
  } catch (e) {
    if (e instanceof ReceiptError) return { message: e.message, fieldErrors: e.fieldErrors };
    console.error(e);
    return { message: "No se pudo revertir. Intente de nuevo." };
  }
  refresh(clientId);
  redirect(`/mano-de-obra/recepciones/${id}?revertida=1`);
}
