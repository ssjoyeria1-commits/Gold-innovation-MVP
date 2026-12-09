"use server";

import { revalidatePath } from "next/cache";
import { createCategory, LaborError, setCategoryActive, updateRate } from "@/server/labor";

export type RateState = { ok?: boolean; message?: string; fieldErrors?: Record<string, string> };

const f = (form: FormData, k: string) => String(form.get(k) ?? "");

export async function updateRateAction(categoryId: string, _prev: RateState, form: FormData): Promise<RateState> {
  try {
    await updateRate(categoryId, { ratePerGram: f(form, "ratePerGram"), minGrams: f(form, "minGrams"), maxGrams: f(form, "maxGrams"), note: f(form, "note") }, null);
  } catch (e) {
    if (e instanceof LaborError) return { message: e.message, fieldErrors: e.fieldErrors };
    console.error(e);
    return { message: "No se pudo guardar la tarifa." };
  }
  revalidatePath("/configuracion");
  return { ok: true };
}

export async function createCategoryAction(_prev: RateState, form: FormData): Promise<RateState> {
  try {
    await createCategory(
      { name: f(form, "name"), description: f(form, "description"), ratePerGram: f(form, "ratePerGram"), minGrams: f(form, "minGrams"), maxGrams: f(form, "maxGrams"), note: null },
      null,
    );
  } catch (e) {
    if (e instanceof LaborError) return { message: e.message, fieldErrors: e.fieldErrors };
    console.error(e);
    return { message: "No se pudo crear la categoría." };
  }
  revalidatePath("/configuracion");
  return { ok: true };
}

export async function toggleCategoryAction(categoryId: string, active: boolean) {
  await setCategoryActive(categoryId, active, null);
  revalidatePath("/configuracion");
}
