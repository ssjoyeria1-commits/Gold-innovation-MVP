"use client";

import { useActionState, useEffect, useRef } from "react";
import { btn, Field, inputClass, Notice } from "@/components/ui";
import type { WholesaleFormState } from "../actions";

export type ProductValues = { reference: string; name: string; category: string; fineness: string; weightGrams: string; price: string; notes: string };

/** Alta y edición de producto. En alta, el formulario se limpia al guardar. */
export function ProductForm({
  action,
  initial,
  submitLabel,
  categories,
}: {
  action: (p: WholesaleFormState, f: FormData) => Promise<WholesaleFormState>;
  initial?: ProductValues;
  submitLabel: string;
  categories: string[];
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const ref = useRef<HTMLFormElement>(null);
  const fe = state.fieldErrors ?? {};
  useEffect(() => {
    if (state.ok && !initial) ref.current?.reset();
  }, [state, initial]);
  const v = initial ?? { reference: "", name: "", category: "", fineness: "750", weightGrams: "", price: "", notes: "" };
  return (
    <form ref={ref} action={formAction} className="flex flex-col gap-4" noValidate>
      {state.message && <Notice tone={state.ok ? "exito" : "error"}>{state.message}</Notice>}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field id="reference" label="Referencia" required error={fe.reference}>
          <input id="reference" name="reference" defaultValue={v.reference} className={`${inputClass} uppercase`} placeholder="Ej.: CAD-045" aria-invalid={fe.reference ? true : undefined} />
        </Field>
        <Field id="name" label="Nombre" required error={fe.name}>
          <input id="name" name="name" defaultValue={v.name} className={inputClass} placeholder="Ej.: Cadena gucci 45 cm" aria-invalid={fe.name ? true : undefined} />
        </Field>
        <Field id="category" label="Categoría" required error={fe.category}>
          <input id="category" name="category" list="product-categories" defaultValue={v.category} className={inputClass} placeholder="Ej.: Cadenas" aria-invalid={fe.category ? true : undefined} />
          <datalist id="product-categories">
            {categories.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </Field>
        <Field id="price" label="Precio por pieza (COP)" required error={fe.price} hint="Sin IVA ni descuentos">
          <input id="price" name="price" inputMode="numeric" defaultValue={v.price} className={`${inputClass} cifra text-right`} placeholder="Ej.: 1.850.000" aria-invalid={fe.price ? true : undefined} />
        </Field>
        <Field id="fineness" label="Ley" hint="Informativa">
          <input id="fineness" name="fineness" inputMode="decimal" defaultValue={v.fineness} className={`${inputClass} cifra text-right`} />
        </Field>
        <Field id="weightGrams" label="Peso de referencia por pieza (g)" error={fe.weightGrams} hint="Informativo, no cambia el precio">
          <input id="weightGrams" name="weightGrams" inputMode="decimal" defaultValue={v.weightGrams} className={`${inputClass} cifra text-right`} placeholder="0,0" aria-invalid={fe.weightGrams ? true : undefined} />
        </Field>
      </div>
      <Field id="notes" label="Observaciones">
        <input id="notes" name="notes" defaultValue={v.notes} className={inputClass} />
      </Field>
      <div>
        <button className={btn.primary} disabled={pending}>{pending ? "Guardando…" : submitLabel}</button>
      </div>
    </form>
  );
}
