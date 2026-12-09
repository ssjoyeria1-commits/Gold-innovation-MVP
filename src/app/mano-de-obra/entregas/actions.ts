"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { RawDeliveryLine } from "@/domain/deliveries";
import { confirmDelivery, DeliveryError, reverseDelivery } from "@/server/deliveries";
import type { ReasonState } from "@/components/reason-form";

export type DeliveryFormState = {
  message?: string;
  fieldErrors?: Record<string, string>;
  lineErrors?: Record<number, Record<string, string>>;
};

function refresh(clientId?: string) {
  for (const p of ["/mano-de-obra/entregas", "/mano-de-obra/pedidos", "/mano-de-obra/saldos", "/"]) revalidatePath(p);
  if (clientId) revalidatePath(`/clientes/${clientId}`);
}

function parseLines(raw: FormDataEntryValue | null): RawDeliveryLine[] {
  try {
    const v = JSON.parse(String(raw ?? "[]"));
    if (!Array.isArray(v)) return [];
    const s = (x: unknown) => (x == null ? "" : String(x));
    return v.map((l) => ({
      categoryId: s(l.categoryId),
      orderItemId: s(l.orderItemId) || null,
      reference: s(l.reference),
      description: s(l.description),
      fineness: s(l.fineness),
      quantity: s(l.quantity),
      weighMode: s(l.weighMode),
      grams: s(l.grams),
      manualRate: s(l.manualRate),
    }));
  } catch {
    return [];
  }
}

export async function confirmDeliveryAction(_prev: DeliveryFormState, form: FormData): Promise<DeliveryFormState> {
  let id: string;
  let clientId: string;
  try {
    const d = await confirmDelivery({
      clientId: String(form.get("clientId") ?? ""),
      deliveredAt: String(form.get("deliveredAt") ?? ""),
      responsibleId: String(form.get("responsibleId") ?? ""),
      notes: String(form.get("notes") ?? ""),
      idempotencyKey: String(form.get("idempotencyKey") ?? "") || null,
      lines: parseLines(form.get("lines")),
    });
    id = d.id;
    clientId = d.clientId;
  } catch (e) {
    if (e instanceof DeliveryError) return { message: e.message, fieldErrors: e.fieldErrors, lineErrors: e.lineErrors };
    console.error(e);
    return { message: "No se pudo confirmar la entrega. Intente de nuevo; el saldo no cambió." };
  }
  refresh(clientId);
  redirect(`/mano-de-obra/entregas/${id}?confirmada=1`);
}

export async function reverseDeliveryAction(id: string, _prev: ReasonState, form: FormData): Promise<ReasonState> {
  let clientId: string;
  try {
    const d = await reverseDelivery(id, String(form.get("reason") ?? ""), String(form.get("userId") ?? "") || null);
    clientId = d.clientId;
  } catch (e) {
    if (e instanceof DeliveryError) return { message: e.message, fieldErrors: e.fieldErrors };
    console.error(e);
    return { message: "No se pudo revertir. Intente de nuevo." };
  }
  refresh(clientId);
  redirect(`/mano-de-obra/entregas/${id}?revertida=1`);
}
