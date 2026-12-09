"use client";

import { useActionState } from "react";
import { btn, Field, inputClass, Notice } from "@/components/ui";
import type { ReverseState } from "../actions";

export function ReverseForm({ action, users, amount }: { action: (p: ReverseState, f: FormData) => Promise<ReverseState>; users: { id: string; label: string }[]; amount: string }) {
  const [state, formAction, pending] = useActionState(action, {});
  const fe = state.fieldErrors ?? {};
  return (
    <details className="group">
      <summary className={`${btn.danger} cursor-pointer list-none`}>Revertir recepción…</summary>
      <form action={formAction} className="mt-3 flex flex-col gap-4 rounded-md border border-borde p-4" noValidate>
        <p className="text-sm">
          Se agregará un movimiento de <strong className="cifra">−{amount}</strong> con su motivo. La recepción y su movimiento original se conservan.
        </p>
        {state.message && <Notice tone="error">{state.message}</Notice>}
        <Field id="reason" label="Motivo" required error={fe.reason}>
          <textarea id="reason" name="reason" rows={2} className={`${inputClass} py-2`} placeholder="Ej.: peso digitado con error" aria-invalid={fe.reason ? true : undefined} />
        </Field>
        <Field id="userId" label="Autoriza" required error={fe.userId}>
          <select id="userId" name="userId" className={inputClass}>
            {users.map((u) => (
              <option key={u.id} value={u.id}>{u.label}</option>
            ))}
          </select>
        </Field>
        <div>
          <button className={btn.danger} disabled={pending}>{pending ? "Revirtiendo…" : "Confirmar reversión"}</button>
        </div>
      </form>
    </details>
  );
}
