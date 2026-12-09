"use client";

import { useActionState, type ReactNode } from "react";
import { btn, Field, inputClass, Notice } from "@/components/ui";

export type ReasonState = { message?: string; fieldErrors?: Record<string, string> };

/** Formulario plegable para acciones que exigen motivo y autorización (revertir, cancelar). */
export function ReasonForm({
  action,
  users,
  summary,
  children,
  submitLabel,
  placeholder,
}: {
  action: (p: ReasonState, f: FormData) => Promise<ReasonState>;
  users: { id: string; label: string }[];
  summary: string;
  children: ReactNode;
  submitLabel: string;
  placeholder?: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const fe = state.fieldErrors ?? {};
  return (
    <details className="group">
      <summary className={`${btn.danger} cursor-pointer list-none`}>{summary}</summary>
      <form action={formAction} className="mt-3 flex flex-col gap-4 rounded-md border border-borde p-4" noValidate>
        <div className="text-sm">{children}</div>
        {state.message && <Notice tone="error">{state.message}</Notice>}
        <Field id="reason" label="Motivo" required error={fe.reason}>
          <textarea id="reason" name="reason" rows={2} className={`${inputClass} py-2`} placeholder={placeholder} aria-invalid={fe.reason ? true : undefined} />
        </Field>
        <Field id="userId" label="Autoriza" required error={fe.userId}>
          <select id="userId" name="userId" className={inputClass}>
            {users.map((u) => (
              <option key={u.id} value={u.id}>{u.label}</option>
            ))}
          </select>
        </Field>
        <div>
          <button className={btn.danger} disabled={pending}>{pending ? "Procesando…" : submitLabel}</button>
        </div>
      </form>
    </details>
  );
}
