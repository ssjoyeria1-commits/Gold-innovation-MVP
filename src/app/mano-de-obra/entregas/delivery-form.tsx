"use client";

import Link from "next/link";
import { useActionState, useMemo, useState } from "react";
import { formatGrams } from "@/domain/grams";
import { computeDelivery, formatCOP, tableApplies, WEIGH_MODES, type RangeBasis, type RawDeliveryLine, type RateInfo } from "@/domain/deliveries";
import { btn, Field, inputClass, Notice } from "@/components/ui";
import type { DeliveryFormState } from "./actions";

type Option = { id: string; label: string };
export type RateOption = RateInfo & { categoryId: string; description: string | null };
export type PendingItemOption = {
  id: string;
  label: string;
  categoryId: string;
  pendingQty: number;
  reference: string | null;
  description: string | null;
  fineness: string | null;
};

const emptyLine = (): RawDeliveryLine => ({ categoryId: "", orderItemId: "", reference: "", description: "", fineness: "750", quantity: "1", weighMode: "POR_PIEZA", grams: "", manualRate: "" });
const gramsRange = (r: Pick<RateInfo, "minGrams" | "maxGrams">) => `${formatGrams(String(r.minGrams))} a ${formatGrams(String(r.maxGrams))}`;

export function DeliveryForm({
  action,
  client,
  users,
  rates,
  orderItems,
  balance,
  rangeBasis,
  reserved,
  today,
  idempotencyKey: key,
}: {
  action: (prev: DeliveryFormState, form: FormData) => Promise<DeliveryFormState>;
  client: { id: string; name: string };
  users: Option[];
  rates: RateOption[];
  orderItems: PendingItemOption[];
  balance: string;
  /** Recepción de donde sale el oro: su oro puro decide si aplica la tabla. */
  rangeBasis: RangeBasis | null;
  reserved: string;
  today: string;
  /** Clave única por formulario: un doble clic o reintento no descuenta dos veces. */
  idempotencyKey: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const [deliveredAt, setDeliveredAt] = useState(today);
  const [responsibleId, setResponsibleId] = useState(users[0]?.id ?? "");
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<RawDeliveryLine[]>([emptyLine()]);
  const [reviewing, setReviewing] = useState(false);

  const rateMap = useMemo(() => Object.fromEntries(rates.map((r) => [r.categoryId, r])), [rates]);
  const itemMap = useMemo(() => Object.fromEntries(orderItems.map((i) => [i.id, { id: i.id, categoryId: i.categoryId, pendingQty: i.pendingQty, label: i.label }])), [orderItems]);
  // La vista previa usa la misma función que el servidor al confirmar.
  const calc = useMemo(() => computeDelivery(lines, { rates: rateMap, balance, orderItems: itemMap, rangeBasis }), [lines, rateMap, balance, itemMap, rangeBasis]);

  const fe = state.fieldErrors ?? {};
  const serverLineErr = state.lineErrors ?? {};
  const touched = (i: number) => lines[i].grams !== "" || lines[i].categoryId !== "";
  const lineError = (i: number, k: keyof NonNullable<(typeof calc.errors)[number]>) => serverLineErr[i]?.[k] ?? (touched(i) ? calc.errors[i]?.[k] : undefined);
  const computedFor = (i: number) => calc.computed.find((c) => c.line === i + 1);
  const needsManual = (l: RawDeliveryLine) => !!rateMap[l.categoryId] && !(rangeBasis && tableApplies(rangeBasis.pureGrams, rateMap[l.categoryId]));
  const anyRate = rates[0];
  const afterBelowReserved = calc.balanceAfter.gte(0) && calc.balanceAfter.lt(reserved) && calc.totalGrams.gt(0);

  const update = (i: number, patch: Partial<RawDeliveryLine>) => {
    setReviewing(false);
    setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  };
  const pickOrderItem = (i: number, id: string) => {
    const it = orderItems.find((o) => o.id === id);
    if (!it) return update(i, { orderItemId: "" });
    update(i, {
      orderItemId: id,
      categoryId: it.categoryId,
      reference: it.reference ?? "",
      description: it.description ?? "",
      fineness: it.fineness ?? lines[i].fineness,
      quantity: String(it.pendingQty),
    });
  };

  return (
    <form action={formAction} className="flex flex-col gap-6" noValidate>
      <input type="hidden" name="lines" value={JSON.stringify(lines)} />
      <input type="hidden" name="idempotencyKey" value={key} />
      <input type="hidden" name="clientId" value={client.id} />
      <input type="hidden" name="deliveredAt" value={deliveredAt} />
      <input type="hidden" name="responsibleId" value={responsibleId} />
      <input type="hidden" name="notes" value={notes} />

      {state.message && <Notice tone="error">{state.message}</Notice>}

      <fieldset className="grid grid-cols-1 gap-5 md:grid-cols-3" disabled={reviewing}>
        <legend className="mb-4 text-base font-semibold">Datos de la entrega</legend>
        <Field id="client" label="Cliente">
          <div className="flex min-h-11 items-center justify-between gap-2 rounded-md border border-borde bg-fondo px-3">
            <span className="truncate font-medium">{client.name}</span>
            <Link href="/mano-de-obra/entregas/nueva" className="shrink-0 text-sm text-oro-profundo hover:underline">Cambiar</Link>
          </div>
        </Field>
        <Field id="deliveredAt" label="Fecha de entrega" required error={fe.deliveredAt}>
          <input id="deliveredAt" type="date" value={deliveredAt} onChange={(e) => setDeliveredAt(e.target.value)} className={inputClass} />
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
        <legend className="mb-1 text-base font-semibold">Piezas entregadas</legend>
        <p className="text-sm text-texto-2">
          Una línea por categoría y referencia. Pese por pieza (el total se multiplica por la cantidad) o escriba el peso total de la línea.
          {orderItems.length > 0 && " Puede asociar cada línea a una pieza pendiente de un pedido."}
        </p>
        <ol className="flex flex-col gap-3">
          {lines.map((l, i) => {
            const c = computedFor(i);
            const manual = needsManual(l);
            return (
              <li key={i} className="rounded-lg border border-borde bg-fondo/60 p-4">
                <div className="mb-3 flex items-center justify-between gap-3">
                  <span className="text-sm font-semibold">Línea {i + 1}</span>
                  {lines.length > 1 && (
                    <button type="button" className={`${btn.ghost} min-h-9 px-2`} onClick={() => { setReviewing(false); setLines((ls) => ls.filter((_, j) => j !== i)); }}>
                      Quitar
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  {orderItems.length > 0 && (
                    <Field id={`oi-${i}`} label="Pieza de pedido" error={lineError(i, "orderItemId")}>
                      <select id={`oi-${i}`} value={l.orderItemId ?? ""} onChange={(e) => pickOrderItem(i, e.target.value)} className={inputClass}>
                        <option value="">Sin pedido</option>
                        {orderItems.map((o) => (
                          <option key={o.id} value={o.id}>{o.label} · faltan {o.pendingQty}</option>
                        ))}
                      </select>
                    </Field>
                  )}
                  <Field id={`cat-${i}`} label="Categoría" required error={lineError(i, "categoryId")}>
                    <select id={`cat-${i}`} value={l.categoryId} onChange={(e) => update(i, { categoryId: e.target.value })} className={inputClass} aria-invalid={lineError(i, "categoryId") ? true : undefined}>
                      <option value="">Elija…</option>
                      {rates.map((r) => (
                        <option key={r.categoryId} value={r.categoryId}>{r.categoryName} · {formatCOP(r.ratePerGram)}/g</option>
                      ))}
                    </select>
                  </Field>
                  <Field id={`ref-${i}`} label="Referencia">
                    <input id={`ref-${i}`} value={l.reference ?? ""} onChange={(e) => update(i, { reference: e.target.value })} placeholder="Ej.: AN-214" className={inputClass} />
                  </Field>
                  <Field id={`desc-${i}`} label="Descripción">
                    <input id={`desc-${i}`} value={l.description ?? ""} onChange={(e) => update(i, { description: e.target.value })} placeholder="Ej.: anillo liso" className={inputClass} />
                  </Field>
                  <Field id={`qty-${i}`} label="Cantidad" required error={lineError(i, "quantity")}>
                    <input id={`qty-${i}`} inputMode="numeric" value={l.quantity} onChange={(e) => update(i, { quantity: e.target.value })} className={`${inputClass} cifra text-right`} aria-invalid={lineError(i, "quantity") ? true : undefined} />
                  </Field>
                  <Field id={`mode-${i}`} label="Cómo se pesó" required>
                    <select id={`mode-${i}`} value={l.weighMode} onChange={(e) => update(i, { weighMode: e.target.value })} className={inputClass}>
                      {Object.entries(WEIGH_MODES).map(([k, v]) => (
                        <option key={k} value={k}>{v}</option>
                      ))}
                    </select>
                  </Field>
                  <Field id={`grams-${i}`} label={l.weighMode === "POR_PIEZA" ? "Peso por pieza (g)" : "Peso total (g)"} required error={lineError(i, "grams")}>
                    <input id={`grams-${i}`} inputMode="decimal" value={l.grams} onChange={(e) => update(i, { grams: e.target.value })} placeholder="0,0" className={`${inputClass} cifra text-right`} aria-invalid={lineError(i, "grams") ? true : undefined} />
                  </Field>
                  <Field id={`fin-${i}`} label="Ley">
                    <input id={`fin-${i}`} inputMode="decimal" value={l.fineness ?? ""} onChange={(e) => update(i, { fineness: e.target.value })} placeholder="750" className={`${inputClass} cifra text-right`} />
                  </Field>
                  {manual && (
                    <Field id={`rate-${i}`} label="Tarifa manual (COP/g)" required error={lineError(i, "manualRate")} hint="Fuera del rango de la tabla">
                      <input id={`rate-${i}`} inputMode="numeric" value={l.manualRate ?? ""} onChange={(e) => update(i, { manualRate: e.target.value })} placeholder={rateMap[l.categoryId] ? String(rateMap[l.categoryId].ratePerGram) : ""} className={`${inputClass} cifra text-right`} aria-invalid={lineError(i, "manualRate") ? true : undefined} />
                    </Field>
                  )}
                </div>
                <p className="cifra mt-3 text-right text-sm text-texto-2" aria-live="polite">
                  {c ? (
                    <>
                      {c.quantity} pza · <strong className="text-texto">{formatGrams(c.totalGrams)}</strong> · {formatCOP(c.rateApplied)}/g {c.rateSource === "MANUAL" ? "(manual)" : `(tabla v${c.rateVersion})`} · mano de obra{" "}
                      <strong className="text-texto">{formatCOP(c.laborAmount)}</strong>
                    </>
                  ) : (
                    "Complete categoría, cantidad y peso para ver el cálculo"
                  )}
                </p>
              </li>
            );
          })}
        </ol>
        <div>
          <button type="button" className={btn.secondary} onClick={() => { setReviewing(false); setLines((ls) => [...ls, emptyLine()]); }}>
            Agregar línea
          </button>
        </div>
      </fieldset>

      {anyRate && <RangeNotice rangeBasis={rangeBasis} range={gramsRange(anyRate)} inRange={!!rangeBasis && tableApplies(rangeBasis.pureGrams, anyRate)} />}
      {calc.globalErrors.filter((g) => g.startsWith("Sobreentrega")).map((g) => (
        <Notice key={g} tone="error" title="Sobreentrega bloqueada.">
          El total ({formatGrams(calc.totalGrams)}) supera el saldo pendiente de {client.name} ({formatGrams(balance)}). Ajuste las piezas o registre primero una recepción.
        </Notice>
      ))}
      {afterBelowReserved && (
        <Notice tone="aviso">Después de esta entrega el saldo ({formatGrams(calc.balanceAfter)}) queda por debajo de lo reservado para pedidos abiertos ({formatGrams(reserved)}).</Notice>
      )}

      <Field id="notes" label="Observaciones">
        <textarea id="notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className={`${inputClass} py-2`} readOnly={reviewing} />
      </Field>

      <section aria-label="Resumen" className="overflow-hidden rounded-lg border border-borde">
        <div className="grid grid-cols-1 gap-px bg-borde sm:grid-cols-2 lg:grid-cols-4">
          <Total label="Saldo antes" value={formatGrams(calc.balanceBefore)} />
          <Total label={`Esta entrega (${calc.totalPieces} pza)`} value={`− ${formatGrams(calc.totalGrams)}`} />
          <Total label="Saldo después" value={formatGrams(calc.balanceAfter)} strong negative={calc.balanceAfter.isNegative()} />
          <Total label="Mano de obra" value={formatCOP(calc.laborTotal)} />
        </div>
        <p className="border-t border-borde bg-superficie px-5 py-3 text-[13px] text-texto-2">
          Mano de obra = gramos de cada línea × tarifa por gramo de su categoría. La entrega descuenta el saldo en gramos de joyería del cliente.
        </p>
      </section>

      {reviewing && (
        <Notice tone="info" title="Revise antes de confirmar.">
          Se entregarán {formatGrams(calc.totalGrams)} ({calc.totalPieces} piezas) a {client.name}, con mano de obra de {formatCOP(calc.laborTotal)}. El saldo pasará de {formatGrams(calc.balanceBefore)} a {formatGrams(calc.balanceAfter)}. Una entrega confirmada no se edita; solo se puede revertir con motivo.
        </Notice>
      )}

      <div className="flex flex-wrap gap-2 border-t border-borde pt-5">
        {!reviewing ? (
          <>
            <button key="revisar" type="button" className={btn.primary} disabled={!calc.valid} onClick={() => setReviewing(true)}>
              Revisar y confirmar
            </button>
            <Link href={`/clientes/${client.id}?tab=entregas`} className={btn.ghost}>Cancelar</Link>
          </>
        ) : (
          <>
            <button key="confirmar" type="submit" className={btn.primary} disabled={pending || !key}>
              {pending ? "Confirmando…" : "Confirmar entrega"}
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

function Total({ label, value, strong, negative }: { label: string; value: string; strong?: boolean; negative?: boolean }) {
  return (
    <div className={`px-5 py-4 ${strong ? "bg-marca" : "bg-superficie"}`}>
      <span className={`block text-[13px] ${strong ? "text-oro" : "text-texto-2"}`}>{label}</span>
      <span className={`cifra mt-1 block text-2xl font-semibold ${strong ? (negative ? "text-[#ff9b8f]" : "text-oro-claro") : ""}`}>{value}</span>
    </div>
  );
}

/** Qué recepción respalda la entrega y si su oro puro deja usar la tabla de tarifas (D-33). */
export function RangeNotice({ rangeBasis, range, inRange }: { rangeBasis: RangeBasis | null; range: string; inRange: boolean }) {
  if (!rangeBasis) {
    return <Notice tone="aviso" title="Sin recepción con saldo.">No hay una recepción que respalde esta entrega: escriba la tarifa por gramo acordada para cada línea.</Notice>;
  }
  const lot = `la recepción ${rangeBasis.receiptNumber} (${formatGrams(String(rangeBasis.pureGrams))} de oro puro)`;
  return inRange ? (
    <Notice tone="info">Tarifas de la tabla aplicadas: el oro sale de {lot}, dentro del rango de {range} puros.</Notice>
  ) : (
    <Notice tone="aviso" title="La tabla no aplica.">
      El oro sale de {lot}, fuera del rango de {range} puros. Escriba la tarifa por gramo acordada para cada línea.
    </Notice>
  );
}
