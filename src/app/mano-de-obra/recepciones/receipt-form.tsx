"use client";

import Link from "next/link";
import { useActionState, useMemo, useState } from "react";
import { formatGrams } from "@/domain/grams";
import { computeLines, FINENESS_UNITS, type RawLine } from "@/domain/receipts";
import { btn, Field, inputClass, Notice } from "@/components/ui";
import { LABOR_RANGE } from "@/domain/labor";
import type { ReceiptFormState } from "./actions";

type Option = { id: string; label: string };
type Rule = { factor: string; version: number; provisional: boolean };

const PRESETS: { label: string; fineness: string; unit: keyof typeof FINENESS_UNITS }[] = [
  { label: "1000", fineness: "1000", unit: "MILESIMAS" },
  { label: "18k (750)", fineness: "750", unit: "MILESIMAS" },
  { label: "14k (585)", fineness: "585", unit: "MILESIMAS" },
];

const emptyLine = (): RawLine => ({ description: "", grossGrams: "", fineness: "", unit: "MILESIMAS" });
const factorText = (f: string) => f.replace(".", ",");
const purityText = (p: { toNumber(): number }) =>
  new Intl.NumberFormat("es-CO", { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 3 }).format(p.toNumber());

export function ReceiptForm({
  action,
  clients,
  users,
  rule,
  initial,
  cancelHref,
  idempotencyKey: key,
}: {
  action: (prev: ReceiptFormState, form: FormData) => Promise<ReceiptFormState>;
  clients: Option[];
  users: Option[];
  rule: Rule;
  initial: { clientId: string; receivedAt: string; responsibleId: string; notes: string; lines: RawLine[] };
  cancelHref: string;
  /** Clave única por formulario: un reintento o doble clic no crea otra recepción. */
  idempotencyKey: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const [clientId, setClientId] = useState(initial.clientId);
  const [receivedAt, setReceivedAt] = useState(initial.receivedAt);
  const [responsibleId, setResponsibleId] = useState(initial.responsibleId);
  const [notes, setNotes] = useState(initial.notes);
  const [lines, setLines] = useState<RawLine[]>(initial.lines.length ? initial.lines : [emptyLine()]);
  const [reviewing, setReviewing] = useState(false);

  // La vista previa usa exactamente las mismas funciones que el servidor al confirmar.
  const calc = useMemo(() => computeLines(lines, rule.factor), [lines, rule.factor]);
  const touched = (i: number) => lines[i].grossGrams !== "" || lines[i].fineness !== "";
  const serverLineErr = state.lineErrors ?? {};
  const fe = state.fieldErrors ?? {};

  const update = (i: number, patch: Partial<RawLine>) => {
    setReviewing(false);
    setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  };
  const lineError = (i: number, k: "grossGrams" | "fineness" | "unit") =>
    serverLineErr[i]?.[k] ?? (touched(i) ? calc.errors[i]?.[k] : undefined);
  const computedFor = (i: number) => (calc.errors[i] ? undefined : calc.computed.find((c) => c.line === i + 1));
  const clientName = clients.find((c) => c.id === clientId)?.label;

  return (
    <form action={formAction} className="flex flex-col gap-6" noValidate>
      <input type="hidden" name="lines" value={JSON.stringify(lines)} />
      <input type="hidden" name="idempotencyKey" value={key} />
      {/* Los valores viajan en campos ocultos: durante la revisión los controles visibles quedan bloqueados. */}
      <input type="hidden" name="clientId" value={clientId} />
      <input type="hidden" name="receivedAt" value={receivedAt} />
      <input type="hidden" name="responsibleId" value={responsibleId} />
      <input type="hidden" name="notes" value={notes} />

      {rule.provisional && (
        <Notice tone="aviso" title="Simulación: regla provisional.">
          Compromiso = gramos puros × {factorText(rule.factor)} (versión {rule.version}), pendiente de confirmar por Gold Innovation.
        </Notice>
      )}
      {state.message && <Notice tone="error">{state.message}</Notice>}

      <fieldset className="grid grid-cols-1 gap-5 md:grid-cols-3" disabled={reviewing}>
        <legend className="mb-4 text-base font-semibold">Datos de la recepción</legend>
        <Field id="clientId" label="Cliente" required error={fe.clientId}>
          <select id="clientId" value={clientId} onChange={(e) => { setReviewing(false); setClientId(e.target.value); }} className={inputClass} aria-invalid={fe.clientId ? true : undefined}>
            <option value="">Elija un cliente…</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>{c.label}</option>
            ))}
          </select>
        </Field>
        <Field id="receivedAt" label="Fecha de recepción" required error={fe.receivedAt}>
          <input id="receivedAt" type="date" value={receivedAt} onChange={(e) => setReceivedAt(e.target.value)} className={inputClass} />
        </Field>
        <Field id="responsibleId" label="Responsable" required error={fe.responsibleId}>
          <select id="responsibleId" value={responsibleId} onChange={(e) => setResponsibleId(e.target.value)} className={inputClass}>
            {users.map((u) => (
              <option key={u.id} value={u.id}>{u.label}</option>
            ))}
          </select>
        </Field>
      </fieldset>

      <fieldset className="flex flex-col gap-3" disabled={reviewing}>
        <legend className="mb-1 text-base font-semibold">Partidas de oro</legend>
        <p className="text-sm text-texto-2">Una partida por cada ley distinta. Escriba la ley tal como la declara el cliente o la mide el ensayo; el sistema no la deduce de la descripción.</p>
        {fe.lines && <Notice tone="error">{fe.lines}</Notice>}
        <ol className="flex flex-col gap-3">
          {lines.map((l, i) => {
            const c = computedFor(i);
            return (
              <li key={i} className="rounded-lg border border-borde bg-fondo/60 p-4">
                <div className="mb-3 flex items-center justify-between gap-3">
                  <span className="text-sm font-semibold">Partida {i + 1}</span>
                  {lines.length > 1 && (
                    <button type="button" className={`${btn.ghost} min-h-9 px-2`} onClick={() => { setReviewing(false); setLines((ls) => ls.filter((_, j) => j !== i)); }}>
                      Quitar
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)]">
                  <Field id={`desc-${i}`} label="Descripción">
                    <input id={`desc-${i}`} value={l.description ?? ""} onChange={(e) => update(i, { description: e.target.value })} placeholder="Ej.: lingote, chatarra, cadenas" className={inputClass} />
                  </Field>
                  <Field id={`gross-${i}`} label="Peso bruto (g)" required error={lineError(i, "grossGrams")}>
                    <input id={`gross-${i}`} inputMode="decimal" value={l.grossGrams} onChange={(e) => update(i, { grossGrams: e.target.value })} placeholder="0,0" className={`${inputClass} cifra text-right`} aria-invalid={lineError(i, "grossGrams") ? true : undefined} />
                  </Field>
                  <Field id={`fin-${i}`} label="Ley" required error={lineError(i, "fineness")}>
                    <input id={`fin-${i}`} inputMode="decimal" value={l.fineness} onChange={(e) => update(i, { fineness: e.target.value })} placeholder={l.unit === "QUILATES" ? "18" : l.unit === "PORCENTAJE" ? "75" : "750"} className={`${inputClass} cifra text-right`} aria-invalid={lineError(i, "fineness") ? true : undefined} />
                  </Field>
                  <Field id={`unit-${i}`} label="Unidad de ley" required error={lineError(i, "unit")}>
                    <select id={`unit-${i}`} value={l.unit} onChange={(e) => update(i, { unit: e.target.value })} className={inputClass}>
                      {Object.entries(FINENESS_UNITS).map(([k, label]) => (
                        <option key={k} value={k}>{label}</option>
                      ))}
                    </select>
                  </Field>
                </div>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap gap-1.5" aria-label="Leyes frecuentes">
                    {PRESETS.map((p) => (
                      <button key={p.label} type="button" onClick={() => update(i, { fineness: p.fineness, unit: p.unit })} className="min-h-9 rounded-full border border-borde bg-superficie px-3 text-xs text-texto-2 hover:border-oro-profundo hover:text-oro-profundo">
                        {p.label}
                      </button>
                    ))}
                  </div>
                  <p className="cifra text-sm text-texto-2" aria-live="polite">
                    {c ? (
                      <>Pureza {purityText(c.purity)} · <strong className="text-texto">{formatGrams(c.pureGrams)} puros</strong> · {formatGrams(c.committedGrams)} comprometidos</>
                    ) : (
                      "Complete peso y ley para ver el cálculo"
                    )}
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
        <div>
          <button type="button" className={btn.secondary} onClick={() => { setReviewing(false); setLines((ls) => [...ls, emptyLine()]); }}>
            Agregar partida
          </button>
        </div>
      </fieldset>

      <Field id="notes" label="Observaciones">
        <textarea id="notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className={`${inputClass} py-2`} readOnly={reviewing} />
      </Field>

      <section aria-label="Resumen" className="overflow-hidden rounded-lg border border-borde">
        <div className="grid grid-cols-1 gap-px bg-borde sm:grid-cols-3">
          <Total label="Peso bruto recibido" value={formatGrams(calc.totals.gross)} />
          <Total label="Oro puro equivalente" value={formatGrams(calc.totals.pure)} />
          <Total label={`Joyería comprometida (× ${factorText(rule.factor)})`} value={formatGrams(calc.totals.committed)} strong />
        </div>
        <p className="border-t border-borde bg-superficie px-5 py-3 text-[13px] text-texto-2">
          Gramos puros = peso bruto × pureza. Compromiso = gramos puros × {factorText(rule.factor)}. Nunca se restan gramos de joyería de gramos puros.
        </p>
      </section>

      {calc.totals.pure.gt(0) && calc.totals.pure.lt(LABOR_RANGE.minGrams) && (
        <Notice tone="aviso" title="Por debajo de la recepción mínima.">
          Esta recepción suma {formatGrams(calc.totals.pure)} de oro puro y la mínima es de {formatGrams(LABOR_RANGE.minGrams)}. Se puede registrar, pero la joyería que salga de ella se cobra con tarifa escrita a mano.
        </Notice>
      )}
      {calc.totals.pure.gt(LABOR_RANGE.maxGrams) && (
        <Notice tone="aviso" title="Por encima del rango de la tabla.">
          Esta recepción suma {formatGrams(calc.totals.pure)} de oro puro, más de {formatGrams(LABOR_RANGE.maxGrams)}: la joyería que salga de ella se cobra con tarifa escrita a mano.
        </Notice>
      )}
      {reviewing && (
        <Notice tone="info" title="Revise antes de confirmar.">
          Se registrará un compromiso de {formatGrams(calc.totals.committed)} a favor de {clientName ?? "el cliente"}. Una recepción confirmada no se edita ni se borra; solo se puede revertir con motivo.
        </Notice>
      )}

      <div className="flex flex-wrap gap-2 border-t border-borde pt-5">
        {!reviewing ? (
          <>
            <button key="revisar" type="button" className={btn.primary} disabled={!calc.valid || !clientId} onClick={() => setReviewing(true)}>
              Revisar y confirmar
            </button>
            <button key="borrador" type="submit" name="intent" value="borrador" className={btn.secondary} disabled={pending}>
              {pending ? "Guardando…" : "Guardar borrador"}
            </button>
            <Link href={cancelHref} className={btn.ghost}>Cancelar</Link>
          </>
        ) : (
          <>
            <button key="confirmar" type="submit" name="intent" value="confirmar" className={btn.primary} disabled={pending || !key}>
              {pending ? "Confirmando…" : "Confirmar recepción"}
            </button>
            <button key="volver" type="button" className={btn.secondary} onClick={() => setReviewing(false)} disabled={pending}>
              Volver a editar
            </button>
          </>
        )}
      </div>
    </form>
  );
}

function Total({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={`px-5 py-4 ${strong ? "bg-marca" : "bg-superficie"}`}>
      <span className={`block text-[13px] ${strong ? "text-oro" : "text-texto-2"}`}>{label}</span>
      <span className={`cifra mt-1 block text-2xl font-semibold ${strong ? "text-oro-claro" : ""}`}>{value}</span>
    </div>
  );
}
