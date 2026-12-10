"use client";

import Link from "next/link";
import { useActionState, useMemo, useState } from "react";
import { computeSale, formatCOP, type CatalogProduct } from "@/domain/wholesale";
import { btn, Field, inputClass, Notice } from "@/components/ui";
import type { WholesaleFormState } from "../actions";

type Option = { id: string; label: string };
type Line = { productId: string; quantity: string; unitPrice: string };
const emptyLine = (): Line => ({ productId: "", quantity: "1", unitPrice: "" });
const miles = (v: string) => new Intl.NumberFormat("es-CO").format(Number(v));

export function SaleForm({
  action,
  clients,
  users,
  products,
  initialClientId,
  today,
  idempotencyKey: key,
}: {
  action: (p: WholesaleFormState, f: FormData) => Promise<WholesaleFormState>;
  clients: Option[];
  users: Option[];
  products: (CatalogProduct & { category: string })[];
  initialClientId: string;
  today: string;
  idempotencyKey: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const [lines, setLines] = useState<Line[]>([emptyLine()]);
  const byId = useMemo(() => Object.fromEntries(products.map((p) => [p.id, p])), [products]);
  const preview = useMemo(() => computeSale(lines, byId), [lines, byId]);
  const fe = state.fieldErrors ?? {};
  const le = (state.lineErrors ?? {}) as Record<number, Record<string, string>>;
  const update = (i: number, patch: Partial<Line>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const byLine = new Map(preview.computed.map((c) => [c.line - 1, c]));

  return (
    <form action={formAction} className="flex flex-col gap-6" noValidate>
      <input type="hidden" name="lines" value={JSON.stringify(lines)} />
      <input type="hidden" name="idempotencyKey" value={key} />
      {state.message && <Notice tone="error">{state.message}</Notice>}

      <fieldset className="grid grid-cols-1 gap-5 md:grid-cols-3">
        <legend className="mb-4 text-base font-semibold">Datos de la venta</legend>
        <Field id="clientId" label="Cliente mayorista" required error={fe.clientId}>
          <select id="clientId" name="clientId" defaultValue={initialClientId} className={inputClass} aria-invalid={fe.clientId ? true : undefined}>
            <option value="">Elija un cliente…</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>{c.label}</option>
            ))}
          </select>
        </Field>
        <Field id="soldAt" label="Fecha de venta" required error={fe.soldAt}>
          <input id="soldAt" name="soldAt" type="date" defaultValue={today} className={inputClass} />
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
        <legend className="mb-1 text-base font-semibold">Productos</legend>
        <p className="text-sm text-texto-2">El precio se toma del catálogo y se puede ajustar al precio acordado con el cliente. Valores en pesos, sin IVA.</p>
        {fe.lines && <Notice tone="error">{fe.lines}</Notice>}
        <ol className="flex flex-col gap-3">
          {lines.map((l, i) => {
            const c = byLine.get(i);
            return (
              <li key={i} className="rounded-lg border border-borde bg-fondo/60 p-4">
                <div className="mb-3 flex items-center justify-between gap-3">
                  <span className="text-sm font-semibold">Línea {i + 1}</span>
                  {lines.length > 1 && (
                    <button type="button" className={`${btn.ghost} min-h-9 px-2`} onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}>Quitar</button>
                  )}
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-[2fr_1fr_1.3fr_1.3fr]">
                  <Field id={`prod-${i}`} label="Producto" required error={le[i]?.productId}>
                    <select
                      id={`prod-${i}`}
                      value={l.productId}
                      onChange={(e) => {
                        const p = byId[e.target.value];
                        update(i, { productId: e.target.value, unitPrice: p ? miles(p.price) : "" });
                      }}
                      className={inputClass}
                    >
                      <option value="">Elija…</option>
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>{p.reference} · {p.name} · {formatCOP(p.price)}</option>
                      ))}
                    </select>
                  </Field>
                  <Field id={`qty-${i}`} label="Cantidad" required error={le[i]?.quantity}>
                    <input id={`qty-${i}`} inputMode="numeric" value={l.quantity} onChange={(e) => update(i, { quantity: e.target.value })} className={`${inputClass} cifra text-right`} />
                  </Field>
                  <Field id={`price-${i}`} label="Precio por pieza" required error={le[i]?.unitPrice} hint={c?.priceChanged ? `Catálogo: ${formatCOP(c.catalogPrice)}` : undefined}>
                    <input id={`price-${i}`} inputMode="numeric" value={l.unitPrice} onChange={(e) => update(i, { unitPrice: e.target.value })} className={`${inputClass} cifra text-right`} placeholder="0" />
                  </Field>
                  <div className="flex flex-col gap-1.5">
                    <span className="text-sm font-medium">Subtotal</span>
                    <output className="cifra flex min-h-11 items-center justify-end rounded-md bg-superficie px-3 font-semibold" aria-live="polite">
                      {c ? formatCOP(c.subtotal) : "—"}
                    </output>
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
        <div>
          <button type="button" className={btn.secondary} onClick={() => setLines((ls) => [...ls, emptyLine()])}>Agregar producto</button>
        </div>
      </fieldset>

      <Field id="notes" label="Observaciones">
        <textarea id="notes" name="notes" rows={2} className={`${inputClass} py-2`} />
      </Field>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-marca px-5 py-4 text-oro-claro">
        <span className="text-sm text-oro">{preview.pieces} piezas · sin IVA</span>
        <span className="cifra text-2xl font-semibold" data-testid="sale-total">Total {formatCOP(preview.total)}</span>
      </div>
      <p className="-mt-3 text-[13px] text-texto-2">Esta venta queda por cobrar completa. Los abonos se registran en el detalle de la venta. No afecta ningún saldo en gramos.</p>

      <div className="flex flex-wrap gap-2 border-t border-borde pt-5">
        <button className={btn.primary} disabled={pending}>{pending ? "Guardando…" : "Registrar venta"}</button>
        <Link href="/mayoristas/ventas" className={btn.ghost}>Cancelar</Link>
      </div>
    </form>
  );
}
