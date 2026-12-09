"use client";

import Link from "next/link";
import { useActionState, useMemo, useState } from "react";
import { formatGrams } from "@/domain/grams";
import { formatCOP } from "@/domain/deliveries";
import { parseDecimalInput } from "@/domain/receipts";
import { btn, Field, inputClass, Notice } from "@/components/ui";
import type { OrderFormState } from "./actions";

type Option = { id: string; label: string };
type Category = { id: string; name: string; ratePerGram: string };
type Item = { categoryId: string; reference: string; description: string; quantity: string; size: string; fineness: string; estimatedGrams: string };

const emptyItem = (): Item => ({ categoryId: "", reference: "", description: "", quantity: "1", size: "", fineness: "750", estimatedGrams: "" });

export function OrderForm({
  action,
  clients,
  users,
  categories,
  initialClientId,
  idempotencyKey: key,
}: {
  action: (p: OrderFormState, f: FormData) => Promise<OrderFormState>;
  clients: Option[];
  users: Option[];
  categories: Category[];
  initialClientId: string;
  idempotencyKey: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const [items, setItems] = useState<Item[]>([emptyItem()]);
  const fe = state.fieldErrors ?? {};
  const le = state.lineErrors ?? {};
  const totals = useMemo(() => {
    let grams = 0;
    let pieces = 0;
    for (const i of items) {
      const g = parseDecimalInput(i.estimatedGrams);
      const q = parseDecimalInput(i.quantity);
      if (g && g.gt(0)) grams += g.toNumber();
      if (q && q.gt(0)) pieces += q.toNumber();
    }
    return { grams, pieces };
  }, [items]);
  const update = (i: number, patch: Partial<Item>) => setItems((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));

  return (
    <form action={formAction} className="flex flex-col gap-6" noValidate>
      <input type="hidden" name="items" value={JSON.stringify(items)} />
      <input type="hidden" name="idempotencyKey" value={key} />
      {state.message && <Notice tone="error">{state.message}</Notice>}

      <fieldset className="grid grid-cols-1 gap-5 md:grid-cols-3">
        <legend className="mb-4 text-base font-semibold">Datos del pedido</legend>
        <Field id="clientId" label="Cliente" required error={fe.clientId}>
          <select id="clientId" name="clientId" defaultValue={initialClientId} className={inputClass} aria-invalid={fe.clientId ? true : undefined}>
            <option value="">Elija un cliente…</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>{c.label}</option>
            ))}
          </select>
        </Field>
        <Field id="dueDate" label="Fecha compromiso" error={fe.dueDate}>
          <input id="dueDate" name="dueDate" type="date" className={inputClass} />
        </Field>
        <Field id="userId" label="Registra">
          <select id="userId" name="userId" className={inputClass}>
            {users.map((u) => (
              <option key={u.id} value={u.id}>{u.label}</option>
            ))}
          </select>
        </Field>
      </fieldset>

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-1 text-base font-semibold">Piezas solicitadas</legend>
        <p className="text-sm text-texto-2">El peso estimado reserva gramos del saldo del cliente, pero no lo descuenta: solo las entregas descuentan.</p>
        {fe.items && <Notice tone="error">{fe.items}</Notice>}
        <ol className="flex flex-col gap-3">
          {items.map((it, i) => (
            <li key={i} className="rounded-lg border border-borde bg-fondo/60 p-4">
              <div className="mb-3 flex items-center justify-between gap-3">
                <span className="text-sm font-semibold">Pieza {i + 1}</span>
                {items.length > 1 && (
                  <button type="button" className={`${btn.ghost} min-h-9 px-2`} onClick={() => setItems((ls) => ls.filter((_, j) => j !== i))}>Quitar</button>
                )}
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Field id={`ocat-${i}`} label="Categoría" required error={le[i]?.categoryId}>
                  <select id={`ocat-${i}`} value={it.categoryId} onChange={(e) => update(i, { categoryId: e.target.value })} className={inputClass}>
                    <option value="">Elija…</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>{c.name} · {formatCOP(c.ratePerGram)}/g</option>
                    ))}
                  </select>
                </Field>
                <Field id={`oref-${i}`} label="Referencia">
                  <input id={`oref-${i}`} value={it.reference} onChange={(e) => update(i, { reference: e.target.value })} className={inputClass} placeholder="Ej.: AN-214" />
                </Field>
                <Field id={`odesc-${i}`} label="Descripción">
                  <input id={`odesc-${i}`} value={it.description} onChange={(e) => update(i, { description: e.target.value })} className={inputClass} placeholder="Ej.: anillo liso" />
                </Field>
                <Field id={`oqty-${i}`} label="Cantidad" required error={le[i]?.quantity}>
                  <input id={`oqty-${i}`} inputMode="numeric" value={it.quantity} onChange={(e) => update(i, { quantity: e.target.value })} className={`${inputClass} cifra text-right`} />
                </Field>
                <Field id={`osize-${i}`} label="Talla / medida">
                  <input id={`osize-${i}`} value={it.size} onChange={(e) => update(i, { size: e.target.value })} className={inputClass} />
                </Field>
                <Field id={`ofin-${i}`} label="Ley">
                  <input id={`ofin-${i}`} inputMode="decimal" value={it.fineness} onChange={(e) => update(i, { fineness: e.target.value })} className={`${inputClass} cifra text-right`} />
                </Field>
                <Field id={`ograms-${i}`} label="Peso estimado total (g)" required error={le[i]?.estimatedGrams}>
                  <input id={`ograms-${i}`} inputMode="decimal" value={it.estimatedGrams} onChange={(e) => update(i, { estimatedGrams: e.target.value })} className={`${inputClass} cifra text-right`} placeholder="0,0" />
                </Field>
              </div>
            </li>
          ))}
        </ol>
        <div>
          <button type="button" className={btn.secondary} onClick={() => setItems((ls) => [...ls, emptyItem()])}>Agregar pieza</button>
        </div>
      </fieldset>

      <Field id="notes" label="Observaciones">
        <textarea id="notes" name="notes" rows={2} className={`${inputClass} py-2`} />
      </Field>

      <p className="cifra rounded-lg border border-borde bg-superficie px-5 py-4 text-sm">
        {totals.pieces} piezas · <strong>{formatGrams(String(totals.grams))}</strong> estimados (reservados del saldo del cliente)
      </p>

      <div className="flex flex-wrap gap-2 border-t border-borde pt-5">
        <button className={btn.primary} disabled={pending}>{pending ? "Guardando…" : "Crear pedido"}</button>
        <Link href="/mano-de-obra/pedidos" className={btn.ghost}>Cancelar</Link>
      </div>
    </form>
  );
}
