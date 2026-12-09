"use client";

import { useActionState, useState } from "react";
import { formatGrams } from "@/domain/grams";
import { formatCOP } from "@/domain/deliveries";
import { Badge, btn, inputClass, Notice } from "@/components/ui";
import type { RateState } from "./actions";

export type TariffRow = {
  id: string;
  name: string;
  description: string | null;
  active: boolean;
  ratePerGram: string;
  minGrams: string;
  maxGrams: string;
  version: number;
  history: { version: number; ratePerGram: string; createdAt: string }[];
};

const num = (v: string) => v.replace(".", ",");

export function TariffRowView({ row, action, toggle }: { row: TariffRow; action: (p: RateState, f: FormData) => Promise<RateState>; toggle: () => Promise<void> }) {
  const [editing, setEditing] = useState(false);
  const [state, formAction, pending] = useActionState(async (p: RateState, f: FormData) => {
    const r = await action(p, f);
    if (r.ok) setEditing(false);
    return r;
  }, {});
  const fe = state.fieldErrors ?? {};
  return (
    <li className={`border-b border-borde-suave px-5 py-3 last:border-0 ${row.active ? "" : "opacity-60"}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="min-w-0">
          <span className="block font-medium">{row.name} {!row.active && <Badge>Inactiva</Badge>}</span>
          {row.description && <span className="text-[13px] text-texto-2">{row.description}</span>}
        </span>
        <span className="flex flex-wrap items-center gap-3">
          <span className="cifra text-right">
            <strong className="block">{formatCOP(row.ratePerGram)}/g</strong>
            <span className="text-xs text-texto-2">{formatGrams(row.minGrams)} a {formatGrams(row.maxGrams)} · v{row.version}</span>
          </span>
          {!editing && (
            <button type="button" className={`${btn.ghost} min-h-9 px-3`} onClick={() => setEditing(true)} aria-label={`Editar tarifa de ${row.name}`}>
              Editar
            </button>
          )}
        </span>
      </div>
      {editing && (
        <form action={formAction} className="mt-3 flex flex-col gap-3 rounded-md border border-borde bg-fondo/60 p-4" noValidate>
          {state.message && <Notice tone="error">{state.message}</Notice>}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="flex flex-col gap-1 text-sm">
              Tarifa (COP/g)
              <input name="ratePerGram" defaultValue={row.ratePerGram} inputMode="numeric" className={`${inputClass} cifra text-right`} aria-invalid={fe.ratePerGram ? true : undefined} />
              {fe.ratePerGram && <span className="text-xs text-error">{fe.ratePerGram}</span>}
            </label>
            <label className="flex flex-col gap-1 text-sm">
              Desde (g)
              <input name="minGrams" defaultValue={num(row.minGrams)} inputMode="decimal" className={`${inputClass} cifra text-right`} />
              {fe.minGrams && <span className="text-xs text-error">{fe.minGrams}</span>}
            </label>
            <label className="flex flex-col gap-1 text-sm">
              Hasta (g)
              <input name="maxGrams" defaultValue={num(row.maxGrams)} inputMode="decimal" className={`${inputClass} cifra text-right`} />
              {fe.maxGrams && <span className="text-xs text-error">{fe.maxGrams}</span>}
            </label>
          </div>
          <label className="flex flex-col gap-1 text-sm">
            Nota del cambio
            <input name="note" className={inputClass} placeholder="Ej.: tarifa acordada en enero" />
          </label>
          <p className="text-xs text-texto-2">Guardar crea la versión {row.version + 1}. Las entregas ya confirmadas conservan la tarifa que usaron.</p>
          <div className="flex flex-wrap gap-2">
            <button className={btn.primary} disabled={pending}>{pending ? "Guardando…" : "Guardar versión nueva"}</button>
            <button type="button" className={btn.ghost} onClick={() => setEditing(false)}>Cancelar</button>
            <button type="button" className={`${btn.ghost} ml-auto`} onClick={() => toggle()}>
              {row.active ? "Desactivar categoría" : "Activar categoría"}
            </button>
          </div>
          {row.history.length > 1 && (
            <ul className="cifra text-xs text-texto-2">
              {row.history.map((h) => (
                <li key={h.version}>v{h.version} · {formatCOP(h.ratePerGram)}/g · {h.createdAt}</li>
              ))}
            </ul>
          )}
        </form>
      )}
    </li>
  );
}

export function NewCategoryForm({ action }: { action: (p: RateState, f: FormData) => Promise<RateState> }) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState(async (p: RateState, f: FormData) => {
    const r = await action(p, f);
    if (r.ok) setOpen(false);
    return r;
  }, {});
  const fe = state.fieldErrors ?? {};
  if (!open) {
    return (
      <button type="button" className={btn.secondary} onClick={() => setOpen(true)}>Agregar categoría</button>
    );
  }
  return (
    <form action={formAction} className="flex flex-col gap-3 rounded-md border border-borde p-4" noValidate>
      {state.message && <Notice tone="error">{state.message}</Notice>}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-sm">
          Nombre
          <input name="name" className={inputClass} aria-invalid={fe.name ? true : undefined} />
          {fe.name && <span className="text-xs text-error">{fe.name}</span>}
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Descripción
          <input name="description" className={inputClass} />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Tarifa (COP/g)
          <input name="ratePerGram" inputMode="numeric" className={`${inputClass} cifra text-right`} />
          {fe.ratePerGram && <span className="text-xs text-error">{fe.ratePerGram}</span>}
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1 text-sm">
            Desde (g)
            <input name="minGrams" defaultValue="80" inputMode="decimal" className={`${inputClass} cifra text-right`} />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Hasta (g)
            <input name="maxGrams" defaultValue="150" inputMode="decimal" className={`${inputClass} cifra text-right`} />
            {fe.maxGrams && <span className="text-xs text-error">{fe.maxGrams}</span>}
          </label>
        </div>
      </div>
      <div className="flex gap-2">
        <button className={btn.primary} disabled={pending}>{pending ? "Guardando…" : "Crear categoría"}</button>
        <button type="button" className={btn.ghost} onClick={() => setOpen(false)}>Cancelar</button>
      </div>
    </form>
  );
}
