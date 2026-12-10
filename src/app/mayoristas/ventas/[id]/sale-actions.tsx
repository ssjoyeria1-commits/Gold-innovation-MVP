"use client";

import { useActionState } from "react";
import { PAYMENT_METHODS, formatCOP } from "@/domain/wholesale";
import { btn, Field, inputClass, Notice } from "@/components/ui";
import type { WholesaleFormState } from "../../actions";

type Option = { id: string; label: string };

export function PaymentForm({
  action,
  users,
  balance,
  today,
  idempotencyKey,
}: {
  action: (p: WholesaleFormState, f: FormData) => Promise<WholesaleFormState>;
  users: Option[];
  balance: string;
  today: string;
  idempotencyKey: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const fe = state.fieldErrors ?? {};
  return (
    <form action={formAction} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
      {state.message && <Notice tone="error">{state.message}</Notice>}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field id="amount" label="Valor del abono (COP)" required error={fe.amount} hint={`Saldo por cobrar: ${formatCOP(balance)}`}>
          <input id="amount" name="amount" inputMode="numeric" className={`${inputClass} cifra text-right`} placeholder="Ej.: 3.000.000" aria-invalid={fe.amount ? true : undefined} />
        </Field>
        <Field id="method" label="Medio de pago" required error={fe.method}>
          <select id="method" name="method" defaultValue="TRANSFERENCIA" className={inputClass}>
            {Object.entries(PAYMENT_METHODS).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
        </Field>
        <Field id="paidAt" label="Fecha" required error={fe.paidAt}>
          <input id="paidAt" name="paidAt" type="date" defaultValue={today} className={inputClass} />
        </Field>
        <Field id="reference" label="Referencia o comprobante">
          <input id="reference" name="reference" className={inputClass} placeholder="Ej.: transferencia 12345" />
        </Field>
      </div>
      <div className="flex flex-wrap items-end gap-4">
        <div className="min-w-56 flex-1">
          <Field id="pay-user" label="Recibe">
            <select id="pay-user" name="userId" className={inputClass}>
              {users.map((u) => (
                <option key={u.id} value={u.id}>{u.label}</option>
              ))}
            </select>
          </Field>
        </div>
        <button className={btn.primary} disabled={pending}>{pending ? "Registrando…" : "Registrar abono"}</button>
      </div>
    </form>
  );
}

export function DispatchForm({
  action,
  users,
  items,
  today,
  idempotencyKey,
}: {
  action: (p: WholesaleFormState, f: FormData) => Promise<WholesaleFormState>;
  users: Option[];
  items: { id: string; label: string; pendingQty: number }[];
  today: string;
  idempotencyKey: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const fe = state.fieldErrors ?? {};
  const le = (state.lineErrors ?? {}) as Record<string, string>;
  return (
    <form action={formAction} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
      {state.message && <Notice tone="error">{state.message}</Notice>}
      <ul className="flex flex-col gap-2">
        {items.map((i) => (
          <li key={i.id} className="grid grid-cols-[1fr_8rem] items-center gap-3">
            <label htmlFor={`qty-${i.id}`} className="min-w-0 text-sm">
              {i.label}
              <span className="block text-xs text-texto-2">Pendientes: {i.pendingQty}</span>
              {le[i.id] && <span className="block text-xs text-error">{le[i.id]}</span>}
            </label>
            <input id={`qty-${i.id}`} name={`qty:${i.id}`} inputMode="numeric" defaultValue={String(i.pendingQty)} className={`${inputClass} cifra text-right`} aria-invalid={le[i.id] ? true : undefined} />
          </li>
        ))}
      </ul>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Field id="dispatchedAt" label="Fecha de despacho" required error={fe.dispatchedAt}>
          <input id="dispatchedAt" name="dispatchedAt" type="date" defaultValue={today} className={inputClass} />
        </Field>
        <Field id="disp-user" label="Despacha">
          <select id="disp-user" name="userId" className={inputClass}>
            {users.map((u) => (
              <option key={u.id} value={u.id}>{u.label}</option>
            ))}
          </select>
        </Field>
        <Field id="disp-notes" label="Observaciones">
          <input id="disp-notes" name="notes" className={inputClass} placeholder="Ej.: guía 8812" />
        </Field>
      </div>
      <div>
        <button className={btn.secondary} disabled={pending}>{pending ? "Registrando…" : "Registrar despacho"}</button>
      </div>
    </form>
  );
}
