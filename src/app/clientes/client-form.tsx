"use client";

import Link from "next/link";
import { useActionState } from "react";
import { BUSINESS_LINES, ID_TYPES } from "@/domain/clients";
import { btn, Field, inputClass, Notice } from "@/components/ui";
import type { ClientFormState } from "./actions";

type Values = Partial<Record<"name" | "idType" | "idNumber" | "phone" | "email" | "address" | "city" | "businessLine" | "notes", string | null>>;

export function ClientForm({
  action,
  initial,
  submitLabel,
  cancelHref,
}: {
  action: (prev: ClientFormState, form: FormData) => Promise<ClientFormState>;
  initial?: Values;
  submitLabel: string;
  cancelHref: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const v = { ...initial, ...state.values } as Values;
  const err = state.errors ?? {};
  const a11y = (k: string) => ({ "aria-invalid": err[k] ? true : undefined, "aria-describedby": err[k] ? `${k}-error` : undefined });

  return (
    <form action={formAction} className="flex flex-col gap-6" noValidate>
      {state.message && <Notice tone="error">{state.message}</Notice>}
      {Object.keys(err).length > 0 && <Notice tone="error">Revise los campos marcados.</Notice>}

      <fieldset className="grid grid-cols-1 gap-5 md:grid-cols-2">
        <legend className="mb-4 text-base font-semibold">Identificación</legend>
        <div className="md:col-span-2">
          <Field id="name" label="Nombre o razón social" required error={err.name}>
            <input id="name" name="name" defaultValue={v.name ?? ""} className={inputClass} autoComplete="organization" required {...a11y("name")} />
          </Field>
        </div>
        <Field id="idType" label="Tipo de identificación" required error={err.idType}>
          <select id="idType" name="idType" defaultValue={v.idType ?? "NIT"} className={inputClass} {...a11y("idType")}>
            {Object.entries(ID_TYPES).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        <Field id="idNumber" label="Número de identificación" required error={err.idNumber} hint="NIT con dígito de verificación, p. ej. 900123456-7">
          <input id="idNumber" name="idNumber" defaultValue={v.idNumber ?? ""} className={inputClass} required {...a11y("idNumber")} />
        </Field>
        <div className="md:col-span-2">
          <Field id="businessLine" label="Línea de negocio" required error={err.businessLine}>
            <div role="radiogroup" aria-labelledby="businessLine" className="flex flex-wrap gap-2">
              {Object.entries(BUSINESS_LINES).map(([k, label]) => (
                <label key={k} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-borde bg-superficie px-4 has-[:checked]:border-oro-profundo has-[:checked]:bg-aviso-fondo">
                  <input type="radio" name="businessLine" value={k} defaultChecked={(v.businessLine ?? "MANO_DE_OBRA") === k} className="accent-oro-profundo" />
                  {label}
                </label>
              ))}
            </div>
          </Field>
        </div>
      </fieldset>

      <fieldset className="grid grid-cols-1 gap-5 md:grid-cols-2">
        <legend className="mb-4 text-base font-semibold">Contacto</legend>
        <Field id="phone" label="Teléfono / WhatsApp" error={err.phone} hint="Celular de 10 dígitos o con indicativo (+57)">
          <input id="phone" name="phone" type="tel" inputMode="tel" defaultValue={v.phone ?? ""} className={inputClass} autoComplete="tel" {...a11y("phone")} />
        </Field>
        <Field id="email" label="Correo" error={err.email}>
          <input id="email" name="email" type="email" defaultValue={v.email ?? ""} className={inputClass} autoComplete="email" {...a11y("email")} />
        </Field>
        <Field id="address" label="Dirección" error={err.address}>
          <input id="address" name="address" defaultValue={v.address ?? ""} className={inputClass} autoComplete="street-address" {...a11y("address")} />
        </Field>
        <Field id="city" label="Ciudad" error={err.city}>
          <input id="city" name="city" defaultValue={v.city ?? ""} className={inputClass} autoComplete="address-level2" {...a11y("city")} />
        </Field>
        <div className="md:col-span-2">
          <Field id="notes" label="Observaciones" error={err.notes}>
            <textarea id="notes" name="notes" rows={3} defaultValue={v.notes ?? ""} className={`${inputClass} py-2`} {...a11y("notes")} />
          </Field>
        </div>
      </fieldset>

      <div className="flex flex-wrap gap-2 border-t border-borde pt-5">
        <button type="submit" className={btn.primary} disabled={pending}>
          {pending ? "Guardando…" : submitLabel}
        </button>
        <Link href={cancelHref} className={btn.ghost}>
          Cancelar
        </Link>
      </div>
    </form>
  );
}
