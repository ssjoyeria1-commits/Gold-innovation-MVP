"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { cancelOrder, createOrder, OrderError, setOrderStage, type RawOrderItem } from "@/server/orders";
import type { ReasonState } from "@/components/reason-form";

export type OrderFormState = {
  message?: string;
  fieldErrors?: Record<string, string>;
  lineErrors?: Record<number, Record<string, string>>;
};

function refresh(clientId?: string) {
  for (const p of ["/mano-de-obra/pedidos", "/mano-de-obra/saldos", "/"]) revalidatePath(p);
  if (clientId) revalidatePath(`/clientes/${clientId}`);
}

function parseItems(raw: FormDataEntryValue | null): RawOrderItem[] {
  try {
    const v = JSON.parse(String(raw ?? "[]"));
    const s = (x: unknown) => (x == null ? "" : String(x));
    return Array.isArray(v)
      ? v.map((l) => ({ categoryId: s(l.categoryId), reference: s(l.reference), description: s(l.description), quantity: s(l.quantity), size: s(l.size), fineness: s(l.fineness), estimatedGrams: s(l.estimatedGrams), notes: s(l.notes) }))
      : [];
  } catch {
    return [];
  }
}

export async function createOrderAction(_prev: OrderFormState, form: FormData): Promise<OrderFormState> {
  let id: string;
  let clientId: string;
  try {
    const o = await createOrder({
      clientId: String(form.get("clientId") ?? ""),
      dueDate: String(form.get("dueDate") ?? "") || null,
      notes: String(form.get("notes") ?? ""),
      idempotencyKey: String(form.get("idempotencyKey") ?? "") || null,
      userId: String(form.get("userId") ?? "") || null,
      items: parseItems(form.get("items")),
    });
    id = o.id;
    clientId = o.clientId;
  } catch (e) {
    if (e instanceof OrderError) return { message: e.message, fieldErrors: e.fieldErrors, lineErrors: e.lineErrors };
    console.error(e);
    return { message: "No se pudo crear el pedido. Intente de nuevo." };
  }
  refresh(clientId);
  redirect(`/mano-de-obra/pedidos/${id}?creado=1`);
}

export async function setStageAction(id: string, form: FormData) {
  const o = await setOrderStage(id, String(form.get("stage") ?? ""), null);
  refresh(o.clientId);
  redirect(`/mano-de-obra/pedidos/${id}`);
}

export async function cancelOrderAction(id: string, _prev: ReasonState, form: FormData): Promise<ReasonState> {
  let clientId: string;
  try {
    const o = await cancelOrder(id, String(form.get("reason") ?? ""), String(form.get("userId") ?? "") || null);
    clientId = o.clientId;
  } catch (e) {
    if (e instanceof OrderError) return { message: e.message, fieldErrors: e.fieldErrors };
    console.error(e);
    return { message: "No se pudo cancelar. Intente de nuevo." };
  }
  refresh(clientId);
  redirect(`/mano-de-obra/pedidos/${id}?cancelado=1`);
}
