"use client";

import Link from "next/link";
import { useActionState, useEffect, useMemo, useState } from "react";
import { useWho } from "../who";
import { formatGrams } from "@/domain/grams";
import { matchesSearch } from "@/domain/prep";
import type { QueueRow, ReadyOrder } from "@/server/prep";
import { formatDate, formatDateTime } from "@/lib/format";
import { Badge, btn, EmptyState, inputClass, Panel } from "@/components/ui";
import { prepareAction, unprepareAction, type PrepFormState } from "../prep-actions";

type Option = { id: string; label: string };
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function PrepBoard({ rows, orders, users, keys, initialQuery }: { rows: QueueRow[]; orders: ReadyOrder[]; users: Option[]; keys: Record<string, string>; initialQuery: string }) {
  const [query, setQuery] = useState(initialQuery);
  const [category, setCategory] = useState("");
  const [who, setWho] = useWho(users);

  const searched = useMemo(() => rows.filter((r) => matchesSearch({ ...r, clientName: r.clientName, orderNumber: r.orderNumber }, query)), [rows, query]);
  const categories = useMemo(() => {
    const m = new Map<string, { id: string; name: string; order: number; count: number }>();
    for (const r of searched) {
      const c = m.get(r.categoryId) ?? { id: r.categoryId, name: r.categoryName, order: r.categoryOrder, count: 0 };
      c.count += r.toPrepare;
      m.set(r.categoryId, c);
    }
    return [...m.values()].sort((a, b) => a.order - b.order);
  }, [searched]);
  const visible = category ? searched.filter((r) => r.categoryId === category) : searched;
  const groups = categories.filter((c) => !category || c.id === category).map((c) => ({ ...c, rows: visible.filter((r) => r.categoryId === c.id) }));
  // La pieza del pedido más antiguo es la que se atiende primero (por categoría y referencia).
  const firstFor = new Set<string>();
  const seen = new Set<string>();
  for (const r of rows) {
    if (r.toPrepare === 0) continue;
    const k = `${r.categoryId}|${(r.reference ?? "").toLowerCase()}`;
    if (!seen.has(k)) {
      seen.add(k);
      firstFor.add(r.orderItemId);
    }
  }
  const missing = visible.reduce((s, r) => s + r.toPrepare, 0);

  return (
    <div className="flex flex-col gap-5">
      {orders.length > 0 && (
        <Panel title="Pedidos con piezas separadas">
          <ul className="divide-y divide-borde-suave">
            {orders.map((o) => (
              <li key={o.id} data-testid="pedido-separado" className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                <div className="min-w-0">
                  <p className="font-medium">
                    {o.clientName} <span className="cifra text-sm text-texto-2">· {o.number}</span>
                  </p>
                  <p className="cifra text-sm text-texto-2">
                    {plural(o.pieces, "pieza separada", "piezas separadas")} · {formatGrams(o.grams)}
                    {!o.ready && ` · faltan ${o.missing}`}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {o.ready ? <Badge tone="oro">Listo para entregar</Badge> : <Badge tone="aviso">En alistamiento</Badge>}
                  <Link href={`/mano-de-obra/pedidos/${o.id}#alistamiento`} className={btn.secondary}>
                    {o.ready ? "Hoja, aviso y entrega" : "Ver pedido"}
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <Panel>
        <div className="flex flex-col gap-3 border-b border-borde p-4">
          <label htmlFor="buscar" className="text-sm font-medium">Buscar pieza</label>
          <input
            id="buscar"
            type="search"
            inputMode="search"
            autoComplete="off"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Referencia, descripción, categoría, talla o cliente (ej.: AN-214, anillo talla 7)"
            className={inputClass}
          />
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filtrar por categoría">
            <CatPill active={!category} onClick={() => setCategory("")}>Todas</CatPill>
            {categories.map((c) => (
              <CatPill key={c.id} active={category === c.id} onClick={() => setCategory(c.id)}>
                {c.name} <span className="cifra text-texto-2">{c.count}</span>
              </CatPill>
            ))}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-texto-2">
            <span role="status" className="cifra">
              {visible.length === 0 ? "Sin resultados" : `${plural(visible.length, "pieza pendiente", "piezas pendientes")} · ${missing} por separar`}
            </span>
            <label className="flex items-center gap-2">
              Quién alista
              <select value={who} onChange={(e) => setWho(e.target.value)} className={`${inputClass} w-auto min-h-10 text-sm`} aria-label="Quién alista">
                {users.map((u) => (
                  <option key={u.id} value={u.id}>{u.label}</option>
                ))}
              </select>
            </label>
          </div>
        </div>

        {visible.length === 0 ? (
          <EmptyState title={rows.length === 0 ? "No hay piezas pendientes" : "Ninguna pieza coincide"}>
            {rows.length === 0
              ? "Todos los pedidos abiertos están entregados o separados."
              : "Si la pieza no está en ningún pedido, va a vitrina para venta al detal o mayorista."}
          </EmptyState>
        ) : (
          groups.map((g) => (
            <section key={g.id} aria-label={g.name}>
              <h2 className="sticky top-0 z-10 border-b border-borde bg-fondo px-5 py-2 text-sm font-semibold">
                {g.name} <span className="cifra font-normal text-texto-2">· {g.count} por separar</span>
              </h2>
              <ul className="divide-y divide-borde-suave">
                {g.rows.map((r) => (
                  <PieceRow key={r.orderItemId} r={r} first={firstFor.has(r.orderItemId)} who={who} idempotencyKey={keys[r.orderItemId]} />
                ))}
              </ul>
            </section>
          ))
        )}
      </Panel>
    </div>
  );
}

function CatPill({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`inline-flex min-h-10 items-center gap-1.5 rounded-full border px-4 text-sm ${active ? "border-oro-profundo bg-aviso-fondo font-medium text-texto" : "border-borde text-texto-2 hover:text-texto"}`}
    >
      {children}
    </button>
  );
}

function PieceRow({ r, first, who, idempotencyKey }: { r: QueueRow; first: boolean; who: string; idempotencyKey: string }) {
  const [open, setOpen] = useState(false);
  const done = r.toPrepare === 0;
  const detail = [r.description, r.size && `talla ${r.size}`, r.fineness && `ley ${r.fineness}`].filter(Boolean).join(" · ");
  return (
    <li className={`flex flex-col gap-2 px-5 py-4 ${done ? "bg-fondo/60" : ""}`} data-testid="pieza">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-medium">
            {r.reference ?? r.categoryName}
            {detail && <span className="font-normal text-texto-2"> · {detail}</span>}
          </p>
          <p className="flex flex-wrap gap-x-1.5 text-sm text-texto-2">
            <Link href={`/clientes/${r.clientId}`} className="text-oro-profundo hover:underline">{r.clientName}</Link>
            <span className="cifra">· <Link href={`/mano-de-obra/pedidos/${r.orderId}`} className="hover:underline">{r.orderNumber}</Link> del {formatDate(r.orderCreatedAt)}</span>
            {r.dueDate && <span className="cifra">· compromiso {formatDate(r.dueDate)}</span>}
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {first && <Badge tone="info">Pedido más antiguo</Badge>}
          {done ? <Badge tone="exito">Todo separado</Badge> : null}
        </div>
      </div>
      <p className="text-sm text-texto-2 tabular-nums">
        {done ? `${plural(r.preparedQty, "pieza separada", "piezas separadas")} de ${r.pendingQty} pendientes` : `Faltan ${r.toPrepare} de ${r.pendingQty} por separar`} · estimado {formatGrams(r.estimatedGrams)}
      </p>
      {r.preps.length > 0 && (
        <ul className="flex flex-col gap-1">
          {r.preps.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-exito-fondo px-3 py-1.5 text-sm text-exito">
              <span className="tabular-nums">
                ✓ {plural(p.quantity, "pieza", "piezas")} · {formatGrams(p.grams)} · {p.preparedBy ?? "—"} {formatDateTime(p.preparedAt)}
              </span>
              <form action={unprepareAction.bind(null, p.id, r.orderId)}>
                <input type="hidden" name="userId" value={who} />
                <button className="min-h-9 rounded px-2 text-sm text-error underline-offset-2 hover:underline" onClick={(e) => { if (!window.confirm("¿Quitar esta separación? La pieza vuelve a quedar pendiente.")) e.preventDefault(); }}>
                  Quitar separación
                </button>
              </form>
            </li>
          ))}
        </ul>
      )}
      {!done &&
        (open ? (
          <PrepForm r={r} who={who} idempotencyKey={idempotencyKey} onDone={() => setOpen(false)} onCancel={() => setOpen(false)} />
        ) : (
          <div>
            <button type="button" className={btn.primary} onClick={() => setOpen(true)}>
              Separar
            </button>
          </div>
        ))}
    </li>
  );
}

function PrepForm({ r, who, idempotencyKey, onDone, onCancel }: { r: QueueRow; who: string; idempotencyKey: string; onDone: () => void; onCancel: () => void }) {
  const [state, action, pending] = useActionState<PrepFormState, FormData>(prepareAction, {});
  const [qty, setQty] = useState(String(r.toPrepare));
  const [grams, setGrams] = useState("");
  useEffect(() => {
    if (state.ok) onDone();
  }, [state.ok, state.at, onDone]);
  const fe = state.fieldErrors ?? {};
  const id = r.orderItemId;
  return (
    <form action={action} className="grid grid-cols-2 gap-3 rounded-md border border-oro-profundo/40 bg-aviso-fondo/40 p-3 sm:grid-cols-[8rem_10rem_auto]">
      <input type="hidden" name="orderItemId" value={id} />
      <input type="hidden" name="userId" value={who} />
      <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
      <div className="flex flex-col gap-1">
        <label htmlFor={`qty-${id}`} className="text-sm font-medium">Piezas</label>
        <input id={`qty-${id}`} name="quantity" inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value)} className={inputClass} aria-invalid={!!fe.quantity} />
        {fe.quantity && <p className="text-xs text-error">{fe.quantity}</p>}
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor={`grams-${id}`} className="text-sm font-medium">Peso real (g)</label>
        <input id={`grams-${id}`} name="grams" inputMode="decimal" value={grams} onChange={(e) => setGrams(e.target.value)} placeholder="Ej.: 12,4" className={inputClass} aria-invalid={!!fe.grams} autoFocus />
        {fe.grams && <p className="text-xs text-error">{fe.grams}</p>}
      </div>
      <div className="col-span-2 flex items-end gap-2 sm:col-span-1">
        <button className={btn.primary} disabled={pending}>{pending ? "Guardando…" : "Confirmar separación"}</button>
        <button type="button" className={btn.ghost} onClick={onCancel}>Cancelar</button>
      </div>
      {state.message && !state.ok && <p role="alert" className="col-span-full text-sm text-error">{state.message}</p>}
      <p className="col-span-full text-xs text-texto-2">Peso total de las piezas que separa. Separar no descuenta el saldo: solo la entrega lo hace.</p>
    </form>
  );
}
