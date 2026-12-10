import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { DISPATCH_STATUS, PAYMENT_METHODS, PAYMENT_STATUS, formatCOP, type PaymentMethod } from "@/domain/wholesale";
import { todayBogota } from "@/domain/receipts";
import { getSale } from "@/server/wholesale";
import { userOptions } from "@/server/options";
import { formatDate } from "@/lib/format";
import { Badge, DataRow, Notice, PageHeader, Panel, Skeleton, StatTile } from "@/components/ui";
import { ReasonForm } from "@/components/reason-form";
import { addPaymentAction, cancelSaleAction, createDispatchAction, reverseDispatchAction, reversePaymentAction } from "../../actions";
import { dispatchTone, paymentTone } from "../../status";
import { DispatchForm, PaymentForm } from "./sale-actions";

export const metadata: Metadata = { title: "Venta mayorista" };

export default function VentaPage({ params, searchParams }: PageProps<"/mayoristas/ventas/[id]">) {
  return (
    <Suspense fallback={<Panel><Skeleton rows={8} /></Panel>}>
      <Detalle params={params} searchParams={searchParams as Promise<Record<string, string | undefined>>} />
    </Suspense>
  );
}

const MESSAGES: Record<string, string> = {
  creada: "Venta registrada. Queda por cobrar completa hasta que se registren abonos.",
  abono: "Abono registrado. El saldo por cobrar se actualizó.",
  abonoAnulado: "Abono anulado. Su valor vuelve al saldo por cobrar.",
  despacho: "Despacho registrado.",
  despachoRevertido: "Despacho revertido. Las piezas vuelven a quedar pendientes.",
  anulada: "Venta anulada. Ya no suma a la cartera.",
};

async function Detalle({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  await connection();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const s = await getSale(id);
  if (!s) notFound();
  const users = await userOptions();
  const today = todayBogota();
  const active = s.status === "ACTIVA";
  const flash = Object.keys(MESSAGES).find((k) => sp[k]);
  const pendingItems = s.items.filter((i) => i.pendingQty > 0);
  const livePayments = s.payments.filter((p) => p.status === "VIGENTE").length;
  const liveDispatches = s.dispatches.filter((d) => d.status === "CONFIRMADO").length;

  return (
    <>
      <PageHeader
        title={`Venta ${s.number}`}
        back={{ href: "/mayoristas/ventas", label: "Ventas" }}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <Link href={`/clientes/${s.clientId}`} className="font-medium text-oro-profundo hover:underline">{s.client.name}</Link>
            <span>· {formatDate(s.soldAt)}</span>
            <Badge tone={paymentTone[s.paymentStatus]}>{PAYMENT_STATUS[s.paymentStatus]}</Badge>
            {active && <Badge tone={dispatchTone[s.dispatchStatus]}>{DISPATCH_STATUS[s.dispatchStatus]}</Badge>}
          </span>
        }
      />
      {flash && <Notice tone="exito">{MESSAGES[flash]}</Notice>}
      {!active && <Notice tone="error" title={`Anulada el ${formatDate(s.cancelledAt!)}.`}>Motivo: {s.cancelReason}</Notice>}

      <section aria-label="Cuenta de la venta" className="grid grid-cols-1 gap-px overflow-hidden rounded-lg border border-borde bg-borde sm:grid-cols-3">
        <StatTile label="Total vendido" value={formatCOP(s.total.toString())} struck={!active} hint={`${s.pieces} piezas · sin IVA`} />
        <StatTile label="Abonado" value={formatCOP(s.paid)} hint={`${livePayments} ${livePayments === 1 ? "abono" : "abonos"}`} />
        <StatTile label="Saldo por cobrar" value={formatCOP(s.balance)} dark hint="En pesos. No afecta los gramos." />
      </section>

      <Panel title={`Productos (${s.items.length})`}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] border-collapse">
            <thead>
              <tr className="text-right text-[13px] text-texto-2">
                <th className="px-5 py-3 text-left font-medium">#</th>
                <th className="px-3 py-3 text-left font-medium">Producto</th>
                <th className="px-3 py-3 font-medium">Cantidad</th>
                <th className="px-3 py-3 font-medium">Despachadas</th>
                <th className="px-3 py-3 font-medium">Precio por pieza</th>
                <th className="px-5 py-3 font-medium">Subtotal</th>
              </tr>
            </thead>
            <tbody>
              {s.items.map((i) => (
                <tr key={i.id} className="cifra border-t border-borde-suave text-right">
                  <td className="px-5 py-3 text-left">{i.line}</td>
                  <td className="px-3 py-3 text-left">
                    <span className="font-medium">{i.reference}</span> · {i.name}
                    {!i.unitPrice.equals(i.catalogPrice) && <span className="block text-xs text-texto-2">Catálogo en la venta: {formatCOP(i.catalogPrice.toString())}</span>}
                  </td>
                  <td className="px-3 py-3">{i.quantity}</td>
                  <td className={`px-3 py-3 font-semibold ${i.pendingQty === 0 ? "text-exito" : ""}`}>{i.dispatchedQty}</td>
                  <td className="px-3 py-3">{formatCOP(i.unitPrice.toString())}</td>
                  <td className="px-5 py-3 font-semibold">{formatCOP(i.subtotal.toString())}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="cifra border-t border-borde text-right font-semibold">
                <td colSpan={5} className="px-3 py-3">Total</td>
                <td className="px-5 py-3">{formatCOP(s.total.toString())}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </Panel>

      <div className="flex flex-col gap-6">
        <Panel title="Abonos">
          {active && s.balance.gt(0) && (
            <div className="border-b border-borde p-5">
              <PaymentForm action={addPaymentAction.bind(null, id, s.clientId)} users={users} balance={s.balance.toString()} today={today} idempotencyKey={crypto.randomUUID()} />
            </div>
          )}
          {active && s.balance.lte(0) && <p className="border-b border-borde p-5 text-sm text-exito">Venta pagada por completo.</p>}
          {s.payments.length === 0 ? (
            <p className="p-5 text-sm text-texto-2">Sin abonos todavía.</p>
          ) : (
            <ul>
              {s.payments.map((p) => (
                <li key={p.id} className="border-b border-borde-suave px-5 py-3 last:border-0">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span>
                      <span className="cifra font-medium">{p.number}</span> · {formatDate(p.paidAt)} · {PAYMENT_METHODS[p.method as PaymentMethod] ?? p.method}
                      {p.reference && <span className="text-texto-2"> · {p.reference}</span>}
                      {p.status === "ANULADO" && <span className="block text-xs text-error">Anulado: {p.reversalReason}</span>}
                    </span>
                    <span className={`cifra font-semibold ${p.status === "ANULADO" ? "text-texto-2 line-through" : ""}`}>{formatCOP(p.amount.toString())}</span>
                  </div>
                  {p.status === "VIGENTE" && active && (
                    <div className="mt-2">
                      <ReasonForm action={reversePaymentAction.bind(null, p.id, id, s.clientId)} users={users} idPrefix={`pay-${p.id}-`} summary="Anular abono…" submitLabel="Confirmar anulación" placeholder="Ej.: transferencia rechazada">
                        El valor vuelve al saldo por cobrar. El abono queda en el historial.
                      </ReasonForm>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Despachos">
          {active && pendingItems.length > 0 && (
            <div className="border-b border-borde p-5">
              <DispatchForm
                action={createDispatchAction.bind(null, id, s.clientId)}
                users={users}
                today={today}
                idempotencyKey={crypto.randomUUID()}
                items={pendingItems.map((i) => ({ id: i.id, label: `${i.reference} · ${i.name}`, pendingQty: i.pendingQty }))}
              />
            </div>
          )}
          {active && pendingItems.length === 0 && <p className="border-b border-borde p-5 text-sm text-exito">Todas las piezas fueron despachadas.</p>}
          {s.dispatches.length === 0 ? (
            <p className="p-5 text-sm text-texto-2">Sin despachos todavía. El despacho es independiente del pago.</p>
          ) : (
            <ul>
              {s.dispatches.map((d) => (
                <li key={d.id} className="border-b border-borde-suave px-5 py-3 last:border-0">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className={d.status === "REVERTIDO" ? "text-texto-2 line-through" : ""}>
                      <span className="cifra font-medium">{d.number}</span> · {formatDate(d.dispatchedAt)}
                      {d.notes && <span className="text-texto-2"> · {d.notes}</span>}
                    </span>
                    <span className="cifra text-sm">{((n) => `${n} ${n === 1 ? "pieza" : "piezas"}`)(d.items.reduce((n, x) => n + x.quantity, 0))}</span>
                  </div>
                  <p className="mt-1 text-xs text-texto-2">{d.items.map((x) => `${x.quantity} × ${x.saleItem.reference}`).join(" · ")}</p>
                  {d.status === "REVERTIDO" && <p className="text-xs text-error">Revertido: {d.reversalReason}</p>}
                  {d.status === "CONFIRMADO" && active && (
                    <div className="mt-2">
                      <ReasonForm action={reverseDispatchAction.bind(null, d.id, id, s.clientId)} users={users} idPrefix={`disp-${d.id}-`} summary="Revertir despacho…" submitLabel="Confirmar reversión" placeholder="Ej.: error de conteo">
                        Las piezas vuelven a quedar pendientes. No cambia el saldo por cobrar.
                      </ReasonForm>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <Panel title="Datos">
        <dl className="grid grid-cols-1 gap-4 p-5 text-sm sm:grid-cols-3">
          <DataRow label="Registró" value={s.responsible?.name} />
          <DataRow label="Creada" value={formatDate(s.createdAt)} />
          <DataRow label="Observaciones" value={s.notes} />
        </dl>
        {active && (
          <div className="border-t border-borde p-5">
            {livePayments || liveDispatches ? (
              <p className="text-sm text-texto-2">Para anular la venta, primero anule sus abonos y revierta sus despachos.</p>
            ) : (
              <ReasonForm action={cancelSaleAction.bind(null, id, s.clientId)} users={users} idPrefix="sale-" summary="Anular venta…" submitLabel="Confirmar anulación" placeholder="Ej.: el cliente desistió">
                La venta deja de sumar a la cartera. Queda en el historial con el motivo.
              </ReasonForm>
            )}
          </div>
        )}
      </Panel>
    </>
  );
}
