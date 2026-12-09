import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

const btnBase =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-md px-4 text-sm font-medium transition-colors disabled:opacity-60 disabled:cursor-not-allowed";
export const btn = {
  primary: `${btnBase} bg-oro-profundo text-white hover:bg-oro-profundo-hover`,
  secondary: `${btnBase} border border-oro-profundo bg-superficie text-oro-profundo hover:bg-fondo`,
  dark: `${btnBase} bg-marca text-oro-claro hover:bg-marca-2`,
  ghost: `${btnBase} text-texto-2 hover:bg-borde-suave hover:text-texto`,
  danger: `${btnBase} border border-error bg-superficie text-error hover:bg-error-fondo`,
};

export function LinkButton({ variant = "primary", className = "", ...props }: ComponentProps<typeof Link> & { variant?: keyof typeof btn }) {
  return <Link {...props} className={`${btn[variant]} ${className}`} />;
}

export function PageHeader({ title, subtitle, actions, back }: { title: string; subtitle?: ReactNode; actions?: ReactNode; back?: { href: string; label: string } }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {back && (
          <Link href={back.href} className="mb-2 inline-flex min-h-8 items-center text-sm text-oro-profundo hover:underline">
            ← {back.label}
          </Link>
        )}
        <h1 className="font-display text-[40px] leading-[1.05] font-semibold text-texto">{title}</h1>
        {subtitle && <p className="mt-1.5 text-texto-2">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Panel({ title, actions, children, className = "" }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`min-w-0 rounded-lg border border-borde bg-superficie ${className}`}>
      {title && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-borde px-5 py-4">
          <h2 className="text-base font-semibold">{title}</h2>
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

const badgeTones = {
  exito: "bg-exito-fondo text-exito",
  aviso: "bg-aviso-fondo text-aviso-texto",
  error: "bg-error-fondo text-error",
  info: "bg-info-fondo text-info",
  neutro: "bg-borde-suave text-texto-2",
  oro: "bg-marca text-oro-claro",
};
export function Badge({ tone = "neutro", children }: { tone?: keyof typeof badgeTones; children: ReactNode }) {
  return <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${badgeTones[tone]}`}>{children}</span>;
}

export function Notice({ tone = "aviso", title, children }: { tone?: "aviso" | "info" | "error" | "exito"; title?: string; children: ReactNode }) {
  const tones = {
    aviso: "border-[#e9d3a1] bg-aviso-fondo text-aviso-texto",
    info: "border-[#c5d7ef] bg-info-fondo text-info",
    error: "border-[#f3c3bd] bg-error-fondo text-error",
    exito: "border-[#bfdccb] bg-exito-fondo text-exito",
  };
  return (
    <div role="note" className={`rounded-md border px-4 py-3 text-sm ${tones[tone]}`}>
      {title && <strong className="font-semibold">{title} </strong>}
      {children}
    </div>
  );
}

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-12 text-center">
      <p className="font-display text-2xl font-semibold">{title}</p>
      {children && <div className="max-w-md text-texto-2">{children}</div>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

export function Skeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="flex flex-col gap-3 p-5" aria-busy="true" aria-label="Cargando">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="h-5 animate-pulse rounded bg-borde-suave motion-reduce:animate-none" />
      ))}
    </div>
  );
}

export const inputClass =
  "min-h-11 w-full rounded-md border border-borde bg-superficie px-3 text-base text-texto placeholder:text-[#9a938a] focus:border-oro-profundo focus:outline-none focus-visible:outline-2 aria-[invalid=true]:border-error";

export function Field({ id, label, required, error, hint, children }: { id: string; label: string; required?: boolean; error?: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
        {required && <span className="text-error"> *</span>}
      </label>
      {children}
      {hint && !error && <p className="text-xs text-texto-2">{hint}</p>}
      {error && (
        <p id={`${id}-error`} className="text-xs text-error">
          {error}
        </p>
      )}
    </div>
  );
}
