import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { formatGrams } from "@/domain/grams";
import { ORDER_STAGES, ORDER_STATUS, type OrderStatus } from "@/domain/deliveries";
import { getOrder } from "@/server/orders";
import { orderPrep, orderPrepHistory } from "@/server/prep";
import { describeChange, groupLines, noticeOutdated, noticeText, type PrepChange } from "@/domain/prep";
import { waPhone, whatsappLink } from "@/domain/documents";
import { formatDateTime } from "@/lib/format";
import { NoticeButton, UnprepareButton } from "./prep-panel";
import { userOptions } from "@/server/options";
import { formatDate } from "@/lib/format";
import { Badge, btn, DataRow, LinkButton, Notice, PageHeader, Panel, Skeleton, StatTile } from "@/components/ui";
import { ReasonForm } from "@/components/reason-form";
import { cancelOrderAction, setStageAction } from "../actions";
import { orderTone } from "../status";

export const metadata: Metadata = { title: "Pedido" };

export default function PedidoPage({ params, searchParams }: PageProps<"/mano-de-obra/pedidos/[id]">) {
  return (
    <Suspense fallback={<Panel><Skeleton rows={8} /></Panel>}>
      <Detalle params={params} searchParams={searchParams as Promise<Record<string, string | undefined>>} />
    </Suspense>
  );
}

async function Detalle({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  await connection();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const o = await getOrder(id);
  if (!o) notFound();
  const [users, prep, history] = await Promise.all([userOptions(), orderPrep(id), orderPrepHistory(id)]);
  const status = o.status as OrderStatus;
  const closed = status === "CANCELADO" || status === "ENTREGADO";
  const pieces = o.items.reduce((s, i) => s + i.quantity, 0);
  const delivered = o.items.reduce((s, i) => s + Math.min(i.deliveredQty, i.quantity), 0);
  const estimated = o.items.reduce((s, i) => s + Number(i.estimatedGrams), 0);
  const anyDelivered = delivered > 0;

  return (
    <>
      <PageHeader
        title={`Pedido ${o.number}`}
        back={{ href: "/mano-de-obra/pedidos", label: "Pedidos" }}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <Link href={`/clientes/${o.clientId}`} className="font-medium text-oro-profundo hover:underline">{o.client.name}</Link>
            <span>· creado {formatDate(o.createdAt)}</span>
            <Badge tone={orderTone[status]}>{ORDER_STATUS[status]}</Badge>
          </span>
        }
        actions={!closed ? <LinkButton href={`/mano-de-obra/entregas/nueva?cliente=${o.clientId}`}>Entregar piezas</LinkButton> : undefined}
      />
      {sp.creado && <Notice tone="exito">Pedido creado. Reserva {formatGrams(o.reserved)} del saldo del cliente.</Notice>}
      {sp.cancelado && <Notice tone="exito">Pedido cancelado. Ya no reserva gramos.</Notice>}
      {status === "CANCELADO" && <Notice tone="error" title={`Cancelado el ${formatDate(o.cancelledAt!)}.`}>Motivo: {o.cancelReason}</Notice>}

      <section aria-label="Totales" className="grid grid-cols-1 gap-px overflow-hidden rounded-lg border border-borde bg-borde sm:grid-cols-3">
        <StatTile label="Piezas entregadas" value={`${delivered} / ${pieces}`} />
        <StatTile label="Peso estimado" value={formatGrams(String(estimated))} />
        <StatTile label="Reservado del saldo" value={formatGrams(o.reserved)} dark hint="Estimado de lo que falta por entregar" />
      </section>

      {prep && (!closed || prep.preps.length > 0) && <Alistamiento orderId={id} prep={prep} history={history} users={users} />}

      {!closed && (
        <Panel title="Etapa de producción">
          <form action={setStageAction.bind(null, id)} className="flex flex-wrap gap-2 p-5">
            {ORDER_STAGES.map((s) => (
              <button key={s} name="stage" value={s} aria-pressed={o.stage === s} className={o.stage === s ? btn.dark : btn.secondary}>
                {ORDER_STATUS[s]}
              </button>
            ))}
            <p className="basis-full text-[13px] text-texto-2">La etapa es manual. Pasa sola a «Listo» cuando todo lo pendiente queda separado, y al entregar a «Entregado parcialmente» o «Entregado».</p>
          </form>
        </Panel>
      )}

      <Panel title={`Piezas (${o.items.length})`}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] border-collapse">
            <thead>
              <tr className="text-right text-[13px] text-texto-2">
                <th className="px-5 py-3 text-left font-medium">#</th>
                <th className="px-3 py-3 text-left font-medium">Categoría</th>
                <th className="px-3 py-3 text-left font-medium">Referencia / descripción</th>
                <th className="px-3 py-3 font-medium">Pedidas</th>
                <th className="px-3 py-3 font-medium">Entregadas</th>
                <th className="px-3 py-3 font-medium">Estimado</th>
                <th className="px-5 py-3 font-medium">Entregado (g)</th>
              </tr>
            </thead>
            <tbody>
              {o.items.map((i) => (
                <tr key={i.id} className="cifra border-t border-borde-suave text-right">
                  <td className="px-5 py-3 text-left">{i.line}</td>
                  <td className="px-3 py-3 text-left">{i.category.name}</td>
                  <td className="px-3 py-3 text-left whitespace-normal">
                    {[i.reference, i.description, i.size && `talla ${i.size}`, i.fineness && `ley ${i.fineness}`].filter(Boolean).join(" · ") || "—"}
                    {i.deliveryItems.length > 0 && (
                      <span className="mt-1 flex flex-wrap gap-1.5">
                        {i.deliveryItems.map((di) => (
                          <Link key={di.id} href={`/mano-de-obra/entregas/${di.delivery.id}`} className={`text-xs hover:underline ${di.delivery.status === "REVERTIDA" ? "text-texto-2 line-through" : "text-oro-profundo"}`}>
                            {di.delivery.number}
                          </Link>
                        ))}
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-3">{i.quantity}</td>
                  <td className={`px-3 py-3 font-semibold ${i.pendingQty === 0 ? "text-exito" : ""}`}>{i.deliveredQty}</td>
                  <td className="px-3 py-3">{formatGrams(i.estimatedGrams.toString())}</td>
                  <td className="px-5 py-3">{formatGrams(i.deliveredGrams)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel title="Datos">
        <dl className="grid grid-cols-1 gap-4 p-5 text-sm sm:grid-cols-3">
          <DataRow label="Fecha compromiso" value={o.dueDate ? formatDate(o.dueDate) : null} />
          <DataRow label="Etapa" value={ORDER_STATUS[o.stage as OrderStatus]} />
          <DataRow label="Observaciones" value={o.notes} />
        </dl>
        {!closed && (
          <div className="border-t border-borde p-5">
            {anyDelivered ? (
              <p className="text-sm text-texto-2">Este pedido ya tiene piezas entregadas, por eso no se puede cancelar. Revierta las entregas si fueron un error.</p>
            ) : (
              <ReasonForm action={cancelOrderAction.bind(null, id)} users={users} summary="Cancelar pedido…" submitLabel="Confirmar cancelación" placeholder="Ej.: el cliente desistió">
                El pedido deja de reservar gramos. No afecta el saldo del cliente.
              </ReasonForm>
            )}
          </div>
        )}
      </Panel>
    </>
  );
}

const HISTORY_LABEL: Record<string, string> = {
  SEPARAR: "Separó",
  QUITAR_SEPARACION: "Quitó separación",
  AVISO_WHATSAPP: "Aviso abierto en WhatsApp",
  ENTREGA_PREPARADO: "Entregó lo preparado",
};

type Prep = NonNullable<Awaited<ReturnType<typeof orderPrep>>>;
type History = Awaited<ReturnType<typeof orderPrepHistory>>;

function historyDetail(action: string, raw: string | null, lines: Map<number, string>) {
  const d = raw ? JSON.parse(raw) : {};
  const g = (v: string) => formatGrams(v);
  if (action === "SEPARAR" || action === "QUITAR_SEPARACION") {
    return `${lines.get(d.linea) ?? `línea ${d.linea}`}: ${d.piezas} ${d.piezas === 1 ? "pieza" : "piezas"}, ${g(d.gramos)}${d.motivo ? ` · ${d.motivo}` : ""}`;
  }
  if (action === "AVISO_WHATSAPP") return `${d.piezas} ${d.piezas === 1 ? "pieza" : "piezas"}, ${g(d.gramos)}. El panel no sabe si se envió.`;
  if (action === "ENTREGA_PREPARADO") {
    const cs: PrepChange[] = d.cambios ?? [];
    return cs.length ? `${d.entrega} con ${cs.length} ${cs.length === 1 ? "cambio" : "cambios"}: ${cs.map((c) => describeChange(c, g)).join("; ")}` : `${d.entrega}, sin cambios`;
  }
  return "";
}

function Alistamiento({ orderId, prep, history, users }: { orderId: string; prep: Prep; history: History; users: { id: string; label: string }[] }) {
  const { order, preps, readiness: r } = prep;
  const lines = groupLines(preps.map((p) => ({ key: p.orderItemId, quantity: p.quantity, categoryName: p.categoryName, reference: p.reference, description: p.description, grams: p.grams })));
  const text = noticeText(order.client.name, order.number, lines, (v) => formatGrams(v));
  const outdated = noticeOutdated(prep.notified, preps.map((p) => p.id));
  const lineNames = new Map(prep.items.map((i) => [i.line, `${i.category.name}${i.reference ? ` ${i.reference}` : ""}`]));
  return (
    <section id="alistamiento" className="scroll-mt-6">
      <Panel
        title="Alistamiento"
        actions={
          r.ready ? <Badge tone="oro">Listo para entregar</Badge> : r.prepared > 0 ? <Badge tone="aviso">Faltan {r.missing} por separar</Badge> : <Badge tone="neutro">Sin piezas separadas</Badge>
        }
      >
        {preps.length === 0 ? (
          <p className="px-5 py-4 text-sm text-texto-2">Cuando llegue la mercancía del taller, separe las piezas desde «Por preparar» con su peso real.</p>
        ) : (
          <ul className="divide-y divide-borde-suave">
            {preps.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-2.5 text-sm">
                <span className="min-w-0">
                  <span className="block font-medium">{p.categoryName}{p.reference && <span className="whitespace-nowrap"> {p.reference}</span>}</span>
                  <span className="block text-texto-2 tabular-nums">{p.quantity} {p.quantity === 1 ? "pieza" : "piezas"} · {formatGrams(p.grams)} · {p.preparedBy ?? "—"} · {formatDateTime(p.preparedAt)}</span>
                </span>
                <UnprepareButton prepId={p.id} orderId={orderId} users={users} />
              </li>
            ))}
            <li className="cifra flex justify-between px-5 py-2.5 text-sm font-semibold">
              <span>Total separado</span>
              <span>{r.prepared} {r.prepared === 1 ? "pieza" : "piezas"} · {formatGrams(prep.grams)}</span>
            </li>
          </ul>
        )}
        {order.notifiedAt && (
          <div className="px-5 pb-1">
            {outdated ? (
              <Notice tone="aviso" title="Se avisó con otras piezas.">El {formatDateTime(order.notifiedAt)} se abrió el aviso con piezas que ya cambiaron. Avise de nuevo para no confundir al cliente.</Notice>
            ) : (
              <p className="text-[13px] text-texto-2">Aviso abierto en WhatsApp el {formatDateTime(order.notifiedAt)}.</p>
            )}
          </div>
        )}
        <div className="flex flex-wrap gap-2 border-t border-borde p-5">
          <LinkButton href={`/mano-de-obra/pedidos/preparar?q=${encodeURIComponent(order.number)}`} variant="secondary">Separar piezas</LinkButton>
          {preps.length > 0 && <LinkButton href={`/mano-de-obra/pedidos/${orderId}/alistamiento`} variant="secondary">Hoja de alistamiento</LinkButton>}
          {r.ready && (
            <NoticeButton orderId={orderId} href={whatsappLink(order.client.phone, text)} users={users} hasPhone={!!waPhone(order.client.phone)} clientId={order.clientId} primary={!order.notifiedAt || outdated} />
          )}
          {preps.length > 0 && (
            <LinkButton href={`/mano-de-obra/pedidos/${orderId}/entregar`} variant={r.ready ? "primary" : "secondary"}>
              Entregar lo preparado
            </LinkButton>
          )}
        </div>
        {history.length > 0 && (
          <details className="border-t border-borde">
            <summary className="cursor-pointer px-5 py-3 text-sm text-oro-profundo">Historial del alistamiento ({history.length})</summary>
            <ul>
              {history.map((h) => (
                <li key={h.id} className="flex flex-wrap justify-between gap-x-3 gap-y-0.5 border-t border-borde-suave px-5 py-2 text-sm">
                  <span>
                    <span className="font-medium">{HISTORY_LABEL[h.action] ?? h.action}</span>
                    <span className="text-texto-2"> · {historyDetail(h.action, h.detail, lineNames)}</span>
                  </span>
                  <span className="cifra text-texto-2">{h.user?.name ?? "—"} · {formatDateTime(h.createdAt)}</span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </Panel>
    </section>
  );
}
