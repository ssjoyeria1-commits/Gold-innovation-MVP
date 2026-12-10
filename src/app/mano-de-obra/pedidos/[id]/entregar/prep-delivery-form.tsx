"use client";

import { useActionState, useMemo, useState } from "react";
import { formatGrams } from "@/domain/grams";
import { computeDelivery, formatCOP, tableApplies, type PendingOrderItem, type RangeBasis, type RateInfo, type RawDeliveryLine } from "@/domain/deliveries";
import { RangeNotice } from "@/app/mano-de-obra/entregas/delivery-form";
import { describeChange, prepChanges, type DeliveringLine } from "@/domain/prep";
import { parseDecimalInput } from "@/domain/receipts";
import { btn, Field, inputClass, Notice, Panel } from "@/components/ui";
import type { PrepDeliveryState } from "../../prep-actions";

type Option = { id: string; label: string };
type Prepared = { prepId: string; orderItemId: string; categoryId: string; label: string; detail: string; quantity: number; grams: string };
type Addable = { orderItemId: string; categoryId: string; label: string; free: number };
type Line = DeliveringLine & { categoryId: string; detail?: string; manualRate: string };

const comma = (v: string) => v.replace(".", ",");

export function PrepDeliveryForm({
  action,
  prepared,
  addable,
  rates,
  orderItems,
  balance,
  rangeBasis,
  users,
  today,
  idempotencyKey,
}: {
  action: (prev: PrepDeliveryState, form: FormData) => Promise<PrepDeliveryState>;
  prepared: Prepared[];
  addable: Addable[];
  rates: Record<string, RateInfo>;
  orderItems: Record<string, PendingOrderItem>;
  balance: string;
  rangeBasis: RangeBasis | null;
  users: Option[];
  today: string;
  idempotencyKey: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const [lines, setLines] = useState<Line[]>(() =>
    prepared.map((p) => ({ prepId: p.prepId, orderItemId: p.orderItemId, categoryId: p.categoryId, label: p.label, detail: p.detail, quantity: String(p.quantity), grams: comma(p.grams), excluded: false, manualRate: "" })),
  );
  const [adding, setAdding] = useState("");
  const [deliveredAt, setDeliveredAt] = useState(today);
  const [responsibleId, setResponsibleId] = useState(users[0]?.id ?? "");
  const [notes, setNotes] = useState("");
  const [confirmed, setConfirmed] = useState(false);

  const kept = lines.filter((l) => !l.excluded);
  // La vista previa usa la misma función que el servidor al confirmar.
  const calc = useMemo(() => {
    const raw: RawDeliveryLine[] = lines
      .filter((l) => !l.excluded)
      .map((l) => ({ categoryId: l.categoryId, orderItemId: l.orderItemId, quantity: l.quantity, weighMode: "TOTAL", grams: l.grams, manualRate: l.manualRate, prepId: l.prepId }));
    return computeDelivery(raw, { rates, balance, orderItems, rangeBasis });
  }, [lines, rates, balance, orderItems, rangeBasis]);
  const changes = useMemo(() => prepChanges(prepared, lines), [prepared, lines]);
  const changedPrep = new Set(lines.filter((l, i) => l.prepId && (l.excluded || l.quantity !== String(prepared[i]?.quantity) || !parseDecimalInput(l.grams)?.eq(prepared[i]?.grams ?? "0"))).map((l) => l.prepId));
  const anyRate = Object.values(rates)[0];
  const outOfRange = !!anyRate && !(rangeBasis && tableApplies(rangeBasis.pureGrams, anyRate));
  const keptIndex = (l: Line) => kept.indexOf(l);
  const lineErr = (l: Line) => {
    const k = keptIndex(l);
    return k < 0 ? undefined : (state.lineErrors?.[k] ?? calc.errors[k]);
  };
  const update = (i: number, patch: Partial<Line>) => {
    setConfirmed(false);
    setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  };
  const add = () => {
    const a = addable.find((x) => x.orderItemId === adding);
    if (!a) return;
    setConfirmed(false);
    setLines((ls) => [...ls, { orderItemId: a.orderItemId, categoryId: a.categoryId, label: a.label, quantity: "1", grams: "", excluded: false, manualRate: "" }]);
    setAdding("");
  };
  const g = (v: string) => formatGrams(v);
  const canSubmit = kept.length > 0 && calc.valid && (changes.length === 0 || confirmed);

  return (
    <form action={formAction} className="flex flex-col gap-5">
      <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
      <input type="hidden" name="lines" value={JSON.stringify(lines.map(({ prepId, orderItemId, label, quantity, grams, excluded, manualRate }) => ({ prepId, orderItemId, label, quantity, grams, excluded, manualRate })))} />
      <input type="hidden" name="confirmChanges" value={confirmed ? "1" : ""} />

      <Panel title={`Piezas preparadas (${prepared.length})`}>
        <ul className="divide-y divide-borde-suave">
          {lines.map((l, i) => {
            const prep = l.prepId ? prepared[i] : undefined;
            const changed = l.prepId ? changedPrep.has(l.prepId) : true;
            const e = lineErr(l);
            return (
              <li key={l.prepId ?? `add-${i}`} data-testid="linea-entrega" className={`flex flex-col gap-3 px-5 py-4 ${l.excluded ? "opacity-60" : ""} ${changed ? "bg-aviso-fondo/60" : ""}`}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-medium">
                      {l.label}
                      {!l.prepId && <span className="ml-2 rounded-full bg-aviso-fondo px-2 py-0.5 text-xs text-aviso-texto">Agregada</span>}
                      {l.excluded && <span className="ml-2 rounded-full bg-borde-suave px-2 py-0.5 text-xs text-texto-2">No se entrega</span>}
                    </p>
                    {prep && <p className="text-sm text-texto-2 tabular-nums">{prep.detail ? `${prep.detail} · ` : ""}preparado: {prep.quantity} {prep.quantity === 1 ? "pieza" : "piezas"}, {g(prep.grams)}</p>}
                  </div>
                  {l.prepId ? (
                    <label className="flex min-h-10 items-center gap-2 text-sm">
                      <input type="checkbox" className="size-5" checked={!!l.excluded} onChange={(ev) => update(i, { excluded: ev.target.checked })} />
                      No se entrega
                    </label>
                  ) : (
                    <button type="button" className={btn.ghost} onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}>Quitar</button>
                  )}
                </div>
                {!l.excluded && (
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <Field id={`q-${i}`} label="Piezas" error={e?.quantity ?? e?.orderItemId}>
                      <input id={`q-${i}`} inputMode="numeric" className={inputClass} value={l.quantity} onChange={(ev) => update(i, { quantity: ev.target.value })} />
                    </Field>
                    <Field id={`g-${i}`} label="Peso entregado (g)" error={e?.grams}>
                      <input id={`g-${i}`} inputMode="decimal" className={inputClass} value={l.grams} onChange={(ev) => update(i, { grams: ev.target.value })} />
                    </Field>
                    {outOfRange && (
                      <Field id={`r-${i}`} label="Tarifa manual (COP/g)" error={e?.manualRate} hint="La tabla no aplica a esta recepción">
                        <input id={`r-${i}`} inputMode="numeric" className={inputClass} value={l.manualRate} onChange={(ev) => update(i, { manualRate: ev.target.value })} placeholder="Ej.: 45.000" />
                      </Field>
                    )}
                    {calc.computed.find((c) => c.line === keptIndex(l) + 1) && (
                      <div className="flex flex-col justify-end text-sm">
                        <span className="text-texto-2">Mano de obra</span>
                        <span className="cifra font-semibold">{formatCOP(calc.computed.find((c) => c.line === keptIndex(l) + 1)!.laborAmount)}</span>
                      </div>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        {addable.length > 0 && (
          <div className="flex flex-wrap items-end gap-2 border-t border-borde p-5">
            <Field id="agregar" label="Agregar una pieza pendiente del cliente que no estaba separada">
              <select id="agregar" className={inputClass} value={adding} onChange={(e) => setAdding(e.target.value)}>
                <option value="">Elija la pieza…</option>
                {addable.map((a) => (
                  <option key={a.orderItemId} value={a.orderItemId}>{a.label} · {a.free} pendientes</option>
                ))}
              </select>
            </Field>
            <button type="button" className={btn.secondary} onClick={add} disabled={!adding}>Agregar</button>
          </div>
        )}
      </Panel>

      {changes.length > 0 && (
        <div role="alert" className="rounded-lg border border-[#e9d3a1] bg-aviso-fondo p-5 text-sm text-aviso-texto">
          <p className="font-semibold">Hay {changes.length} {changes.length === 1 ? "cambio" : "cambios"} frente a lo preparado</p>
          <ul className="mt-2 list-disc pl-5">
            {changes.map((c, i) => <li key={i}>{describeChange(c, g)}</li>)}
          </ul>
          <label className="mt-3 flex min-h-10 items-center gap-2 font-medium text-texto">
            <input type="checkbox" className="size-5" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
            Confirmo {changes.length === 1 ? "el cambio" : "los cambios"}: la entrega y el comprobante salen con lo realmente entregado
          </label>
        </div>
      )}

      <Panel title="Entrega">
        <div className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-3">
          <Field id="deliveredAt" label="Fecha de entrega" required error={state.fieldErrors?.deliveredAt}>
            <input id="deliveredAt" name="deliveredAt" type="date" className={inputClass} value={deliveredAt} onChange={(e) => setDeliveredAt(e.target.value)} />
          </Field>
          <Field id="responsibleId" label="Entrega y aprueba" required error={state.fieldErrors?.responsibleId}>
            <select id="responsibleId" name="responsibleId" className={inputClass} value={responsibleId} onChange={(e) => setResponsibleId(e.target.value)}>
              {users.map((u) => <option key={u.id} value={u.id}>{u.label}</option>)}
            </select>
          </Field>
          <Field id="notes" label="Observaciones">
            <input id="notes" name="notes" className={inputClass} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Field>
        </div>
        <dl className="cifra grid grid-cols-2 gap-px border-t border-borde bg-borde sm:grid-cols-4">
          {[
            ["Piezas", String(calc.totalPieces)],
            ["Total a entregar", g(calc.totalGrams.toString())],
            ["Saldo después", g(calc.balanceAfter.toString())],
            ["Mano de obra", formatCOP(calc.laborTotal)],
          ].map(([k, v]) => (
            <div key={k} className="bg-superficie px-5 py-3">
              <dt className="text-[13px] text-texto-2">{k}</dt>
              <dd className="text-lg font-semibold">{v}</dd>
            </div>
          ))}
        </dl>
      </Panel>

      {anyRate && <RangeNotice rangeBasis={rangeBasis} range={`${g(String(anyRate.minGrams))} a ${g(String(anyRate.maxGrams))}`} inRange={!outOfRange} />}
      {calc.globalErrors.map((m) => <Notice key={m} tone="error">{m}</Notice>)}
      {state.message && <Notice tone="error">{state.message}</Notice>}

      <div className="flex flex-wrap gap-2">
        <button className={btn.primary} disabled={!canSubmit || pending}>
          {pending ? "Confirmando…" : changes.length ? "Confirmar con cambios y generar comprobante" : "Confirmar entrega y generar comprobante"}
        </button>
      </div>
      <p className="text-[13px] text-texto-2">Al confirmar se descuenta el saldo en gramos y se emite el comprobante de entrega, igual que en una entrega normal.</p>
    </form>
  );
}
