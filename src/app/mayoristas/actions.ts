"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import {
  addPayment,
  cancelSale,
  createDispatch,
  createProduct,
  createSale,
  reverseDispatch,
  reversePayment,
  setProductActive,
  updateProduct,
  WholesaleError,
  type ProductInput,
} from "@/server/wholesale";
import type { RawSaleLine } from "@/domain/wholesale";
import type { ReasonState } from "@/components/reason-form";

export type WholesaleFormState = {
  message?: string;
  ok?: boolean;
  fieldErrors?: Record<string, string>;
  lineErrors?: Record<string | number, Record<string, string> | string>;
};

const str = (f: FormData, k: string) => String(f.get(k) ?? "");

function refresh(clientId?: string) {
  for (const p of ["/mayoristas", "/mayoristas/ventas", "/mayoristas/catalogo", "/"]) revalidatePath(p);
  if (clientId) revalidatePath(`/clientes/${clientId}`);
}

function fail(e: unknown, generic: string): WholesaleFormState {
  if (e instanceof WholesaleError) return { message: e.message, fieldErrors: e.fieldErrors, lineErrors: e.lineErrors };
  console.error(e);
  return { message: generic };
}

const productFrom = (f: FormData): ProductInput => ({
  reference: str(f, "reference"),
  name: str(f, "name"),
  category: str(f, "category"),
  fineness: str(f, "fineness"),
  weightGrams: str(f, "weightGrams"),
  price: str(f, "price"),
  notes: str(f, "notes"),
});

export async function createProductAction(_p: WholesaleFormState, f: FormData): Promise<WholesaleFormState> {
  try {
    await createProduct(productFrom(f));
  } catch (e) {
    return fail(e, "No se pudo crear el producto.");
  }
  refresh();
  return { ok: true, message: "Producto agregado al catálogo." };
}

export async function updateProductAction(id: string, _p: WholesaleFormState, f: FormData): Promise<WholesaleFormState> {
  try {
    await updateProduct(id, productFrom(f));
  } catch (e) {
    return fail(e, "No se pudo guardar el producto.");
  }
  refresh();
  redirect("/mayoristas/catalogo?guardado=1");
}

export async function toggleProductAction(id: string, active: boolean) {
  await setProductActive(id, active);
  refresh();
  redirect(`/mayoristas/catalogo/${id}`);
}

function parseLines(raw: FormDataEntryValue | null): RawSaleLine[] {
  try {
    const v = JSON.parse(String(raw ?? "[]"));
    const s = (x: unknown) => (x == null ? "" : String(x));
    return Array.isArray(v) ? v.map((l) => ({ productId: s(l.productId), quantity: s(l.quantity), unitPrice: s(l.unitPrice) })) : [];
  } catch {
    return [];
  }
}

export async function createSaleAction(_p: WholesaleFormState, f: FormData): Promise<WholesaleFormState> {
  let id: string, clientId: string;
  try {
    const s = await createSale({
      clientId: str(f, "clientId"),
      soldAt: str(f, "soldAt"),
      responsibleId: str(f, "userId") || null,
      notes: str(f, "notes"),
      idempotencyKey: str(f, "idempotencyKey") || null,
      lines: parseLines(f.get("lines")),
    });
    id = s.id;
    clientId = s.clientId;
  } catch (e) {
    return fail(e, "No se pudo registrar la venta. Intente de nuevo.");
  }
  refresh(clientId);
  redirect(`/mayoristas/ventas/${id}?creada=1`);
}

export async function addPaymentAction(saleId: string, clientId: string, _p: WholesaleFormState, f: FormData): Promise<WholesaleFormState> {
  try {
    await addPayment(saleId, {
      amount: str(f, "amount"),
      method: str(f, "method"),
      paidAt: str(f, "paidAt"),
      reference: str(f, "reference"),
      notes: str(f, "notes"),
      responsibleId: str(f, "userId") || null,
      idempotencyKey: str(f, "idempotencyKey") || null,
    });
  } catch (e) {
    return fail(e, "No se pudo registrar el abono. Intente de nuevo.");
  }
  refresh(clientId);
  revalidatePath(`/mayoristas/ventas/${saleId}`);
  redirect(`/mayoristas/ventas/${saleId}?abono=1`);
}

export async function createDispatchAction(saleId: string, clientId: string, _p: WholesaleFormState, f: FormData): Promise<WholesaleFormState> {
  const quantities: Record<string, string> = {};
  for (const [k, v] of f.entries()) if (k.startsWith("qty:")) quantities[k.slice(4)] = String(v);
  try {
    await createDispatch(saleId, {
      dispatchedAt: str(f, "dispatchedAt"),
      quantities,
      notes: str(f, "notes"),
      responsibleId: str(f, "userId") || null,
      idempotencyKey: str(f, "idempotencyKey") || null,
    });
  } catch (e) {
    return fail(e, "No se pudo registrar el despacho. Intente de nuevo.");
  }
  refresh(clientId);
  revalidatePath(`/mayoristas/ventas/${saleId}`);
  redirect(`/mayoristas/ventas/${saleId}?despacho=1`);
}

async function withReason(fn: () => Promise<unknown>, saleId: string, clientId: string, flag: string): Promise<ReasonState> {
  try {
    await fn();
  } catch (e) {
    if (e instanceof WholesaleError) return { message: e.message, fieldErrors: e.fieldErrors };
    console.error(e);
    return { message: "No se pudo completar. Intente de nuevo." };
  }
  refresh(clientId);
  revalidatePath(`/mayoristas/ventas/${saleId}`);
  redirect(`/mayoristas/ventas/${saleId}?${flag}=1`);
}

export async function reversePaymentAction(paymentId: string, saleId: string, clientId: string, _p: ReasonState, f: FormData): Promise<ReasonState> {
  return withReason(() => reversePayment(paymentId, str(f, "reason"), str(f, "userId") || null), saleId, clientId, "abonoAnulado");
}

export async function reverseDispatchAction(dispatchId: string, saleId: string, clientId: string, _p: ReasonState, f: FormData): Promise<ReasonState> {
  return withReason(() => reverseDispatch(dispatchId, str(f, "reason"), str(f, "userId") || null), saleId, clientId, "despachoRevertido");
}

export async function cancelSaleAction(saleId: string, clientId: string, _p: ReasonState, f: FormData): Promise<ReasonState> {
  return withReason(() => cancelSale(saleId, str(f, "reason"), str(f, "userId") || null), saleId, clientId, "anulada");
}
