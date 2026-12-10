"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { prepareItem, PrepError, recordNotice, unprepare } from "@/server/prep";
import { confirmDeliveryFromPrep, DeliveryError, type PrepDeliveryLine } from "@/server/deliveries";

export type PrepFormState = { ok?: boolean; message?: string; fieldErrors?: Record<string, string>; at?: number };
export type PrepDeliveryState = { message?: string; fieldErrors?: Record<string, string>; lineErrors?: Record<number, Record<string, string>>; globalErrors?: string[] };

function refresh(orderId?: string) {
  for (const p of ["/mano-de-obra/pedidos", "/mano-de-obra/pedidos/preparar", "/mano-de-obra/entregas", "/mano-de-obra/saldos", "/"]) revalidatePath(p);
  if (orderId) revalidatePath(`/mano-de-obra/pedidos/${orderId}`);
}

export async function prepareAction(_prev: PrepFormState, form: FormData): Promise<PrepFormState> {
  try {
    const p = await prepareItem({
      orderItemId: String(form.get("orderItemId") ?? ""),
      quantity: String(form.get("quantity") ?? ""),
      grams: String(form.get("grams") ?? ""),
      userId: String(form.get("userId") ?? "") || null,
      idempotencyKey: String(form.get("idempotencyKey") ?? "") || null,
    });
    const it = await db.orderItem.findUnique({ where: { id: p.orderItemId }, select: { orderId: true } });
    refresh(it?.orderId);
    return { ok: true, at: Date.now() };
  } catch (e) {
    if (e instanceof PrepError) return { message: e.message, fieldErrors: e.fieldErrors };
    console.error(e);
    return { message: "No se pudo separar. Intente de nuevo." };
  }
}

export async function unprepareAction(prepId: string, orderId: string, form: FormData) {
  try {
    await unprepare(prepId, String(form.get("userId") ?? "") || null, String(form.get("reason") ?? "") || null);
  } catch (e) {
    if (!(e instanceof PrepError)) throw e;
  }
  refresh(orderId);
}

export async function recordNoticeAction(orderId: string, userId: string | null) {
  await recordNotice(orderId, userId);
  refresh(orderId);
}

function parseLines(raw: FormDataEntryValue | null): PrepDeliveryLine[] {
  try {
    const v = JSON.parse(String(raw ?? "[]"));
    const s = (x: unknown) => (x == null ? "" : String(x));
    return Array.isArray(v)
      ? v.map((l) => ({ prepId: s(l.prepId) || null, orderItemId: s(l.orderItemId), label: s(l.label), quantity: s(l.quantity), grams: s(l.grams), excluded: !!l.excluded, manualRate: s(l.manualRate) }))
      : [];
  } catch {
    return [];
  }
}

export async function deliverPrepAction(orderId: string, _prev: PrepDeliveryState, form: FormData): Promise<PrepDeliveryState> {
  let id: string;
  try {
    const d = await confirmDeliveryFromPrep({
      orderId,
      deliveredAt: String(form.get("deliveredAt") ?? ""),
      responsibleId: String(form.get("responsibleId") ?? ""),
      notes: String(form.get("notes") ?? ""),
      confirmChanges: form.get("confirmChanges") === "1",
      idempotencyKey: String(form.get("idempotencyKey") ?? "") || null,
      lines: parseLines(form.get("lines")),
    });
    id = d.id;
  } catch (e) {
    if (e instanceof DeliveryError) return { message: e.message, fieldErrors: e.fieldErrors, lineErrors: e.lineErrors, globalErrors: e.globalErrors };
    console.error(e);
    return { message: "No se pudo confirmar la entrega. Intente de nuevo; el saldo no cambió." };
  }
  refresh(orderId);
  redirect(`/mano-de-obra/entregas/${id}?confirmada=1`);
}
