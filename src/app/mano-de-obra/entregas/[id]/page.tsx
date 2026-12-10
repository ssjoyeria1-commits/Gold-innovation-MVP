import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { formatGrams } from "@/domain/grams";
import { formatCOP, WEIGH_MODES, type WeighMode } from "@/domain/deliveries";
import { deliveryLedger, getDelivery } from "@/server/deliveries";
import { userOptions } from "@/server/options";
import { formatDate, formatDateTime } from "@/lib/format";
import { describeChange, type PrepChange } from "@/domain/prep";
import { Badge, btn, DataRow, LinkButton, Notice, PageHeader, Panel, Skeleton, StatTile } from "@/components/ui";
import { ReasonForm } from "@/components/reason-form";
import { reverseDeliveryAction } from "../actions";
import { issueDocumentAction } from "@/app/documentos/actions";
import { DELIVERY_STATUS, deliveryTone, type DeliveryStatus } from "../status";

export const metadata: Metadata = { title: "Entrega" };

export default function EntregaPage({ params, searchParams }: PageProps<"/mano-de-obra/entregas/[id]">) {
  return (
    <Suspense fallback={<Panel><Skeleton rows={8} /></Panel>}>
      <Detalle params={params} searchParams={searchParams as Promise<Record<string, string | undefined>>} />
    </Suspense>
  );
}

async function Detalle({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  await connection();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const d = await getDelivery(id);
  if (!d) notFound();
  const [users, ledger] = await Promise.all([userOptions(), deliveryLedger(id)]);
  const status = d.status as DeliveryStatus;
  const reverted = status === "REVERTIDA";

  return (
    <>
      <PageHeader
        title={`Entrega ${d.number}`}
        back={{ href: "/mano-de-obra/entregas", label: "Entregas" }}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <Link href={`/clientes/${d.clientId}`} className="font-medium text-oro-profundo hover:underline">{d.client.name}</Link>
            <span>· {formatDate(d.deliveredAt)}</span>
            <Badge tone={deliveryTone[status]}>{DELIVERY_STATUS[status]}</Badge>
          </span>
        }
        actions={
          <>
            {d.document ? (
              <LinkButton href={`/documentos/${d.document.id}`}>Ver comprobante {d.document.number}</LinkButton>
            ) : (
              <form action={issueDocumentAction.bind(null, d.id)}>
                <button className={btn.primary}>Emitir comprobante</button>
              </form>
            )}
            <LinkButton href={`/mano-de-obra/entregas/nueva?cliente=${d.clientId}`} variant="secondary">Otra entrega para este cliente</LinkButton>
          </>
        }
      />

      {sp.confirmada && (
        <Notice tone="exito">
          Entrega confirmada. El saldo del cliente quedó en {formatGrams(d.balanceAfter.toString())}.
          {d.document && <> Se emitió el comprobante <Link href={`/documentos/${d.document.id}`} className="font-semibold underline">{d.document.number}</Link>.</>}
        </Notice>
      )}
      {d.fromOrderId && <FromPrep orderId={d.fromOrderId} raw={d.prepChanges} />}
      {sp.revertida && <Notice tone="exito">Entrega revertida. Los gramos volvieron al saldo del cliente.</Notice>}
      {reverted && <Notice tone="error" title={`Revertida el ${formatDate(d.reversedAt!)}.`}>Motivo: {d.reversalReason}</Notice>}
      {!d.rateInRange && (
        <Notice tone="aviso" title="Tarifa manual.">
          {d.rangeReceipt
            ? `El oro salió de la recepción ${d.rangeReceipt} (${formatGrams(d.rangePureGrams!.toString())} de oro puro), fuera del rango de la tabla; se usaron tarifas escritas a mano.`
            : "La tabla de tarifas no aplicó; se usaron tarifas escritas a mano."}
        </Notice>
      )}

      <section aria-label="Totales" className="grid grid-cols-1 gap-px overflow-hidden rounded-lg border border-borde bg-borde sm:grid-cols-2 lg:grid-cols-4">
        <StatTile label="Saldo antes" value={formatGrams(d.balanceBefore.toString())} />
        <StatTile label={`Entregado (${d.totalPieces} pza)`} value={formatGrams(d.totalGrams.toString())} struck={reverted} />
        <StatTile label="Saldo después" value={formatGrams(d.balanceAfter.toString())} dark struck={reverted} />
        <StatTile label="Mano de obra" value={formatCOP(d.laborTotal.toString())} struck={reverted} />
      </section>

      <Panel title={`Piezas (${d.items.length} líneas)`}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] border-collapse">
            <thead>
              <tr className="text-right text-[13px] text-texto-2">
                <th className="px-5 py-3 text-left font-medium">#</th>
                <th className="px-3 py-3 text-left font-medium">Categoría</th>
                <th className="px-3 py-3 text-left font-medium">Referencia / descripción</th>
                <th className="px-3 py-3 font-medium">Cant.</th>
                <th className="px-3 py-3 font-medium">Peso por pieza</th>
                <th className="px-3 py-3 font-medium">Peso total</th>
                <th className="px-3 py-3 font-medium">Tarifa/g</th>
                <th className="px-5 py-3 font-medium">Mano de obra</th>
              </tr>
            </thead>
            <tbody>
              {d.items.map((i) => (
                <tr key={i.id} className="cifra border-t border-borde-suave text-right">
                  <td className="px-5 py-3 text-left">{i.line}</td>
                  <td className="px-3 py-3 text-left">{i.categoryName}</td>
                  <td className="px-3 py-3 text-left whitespace-normal">
                    {[i.reference, i.description].filter(Boolean).join(" · ") || <span className="text-texto-2">—</span>}
                    {i.orderItem && (
                      <Link href={`/mano-de-obra/pedidos/${i.orderItem.order.id}`} className="ml-2 text-xs text-oro-profundo hover:underline">{i.orderItem.order.number}</Link>
                    )}
                  </td>
                  <td className="px-3 py-3">{i.quantity}</td>
                  <td className="px-3 py-3" title={WEIGH_MODES[i.weighMode as WeighMode]}>{i.unitGrams ? formatGrams(i.unitGrams.toString()) : <span className="text-texto-2">—</span>}</td>
                  <td className="px-3 py-3 font-semibold">{formatGrams(i.totalGrams.toString())}</td>
                  <td className="px-3 py-3">
                    {formatCOP(i.rateApplied.toString())}
                    <span className="block text-xs text-texto-2">{i.rateSource === "MANUAL" ? "manual" : `tabla v${i.rateVersion}`}</span>
                  </td>
                  <td className="px-5 py-3 font-semibold">{formatCOP(i.laborAmount.toString())}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="cifra border-t-2 border-borde text-right font-semibold">
                <td className="px-5 py-3 text-left" colSpan={3}>Total</td>
                <td className="px-3 py-3">{d.totalPieces}</td>
                <td />
                <td className="px-3 py-3">{formatGrams(d.totalGrams.toString())}</td>
                <td />
                <td className="px-5 py-3">{formatCOP(d.laborTotal.toString())}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </Panel>

      <div className="flex flex-wrap items-start gap-6">
        <Panel title="Movimientos en la cuenta" className="flex-[3_1_420px]">
          <ul>
            {ledger.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-borde-suave px-5 py-3 last:border-0">
                <span>
                  <span className="block font-medium">{m.type === "ENTREGA" ? "Entrega de joyería" : "Reversión de entrega"}</span>
                  <span className="text-[13px] text-texto-2">{formatDateTime(m.createdAt)}{m.user ? ` · ${m.user.name}` : ""}{m.reason ? ` · ${m.reason}` : ""}</span>
                </span>
                <span className={`cifra font-semibold ${Number(m.amount) < 0 ? "text-error" : "text-exito"}`}>
                  {Number(m.amount) > 0 ? "+" : "−"}{formatGrams(m.amount.toString().replace("-", ""))}
                </span>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title="Datos" className="flex-[2_1_300px]">
          <dl className="grid grid-cols-1 gap-4 p-5 text-sm">
            <DataRow label="Responsable" value={d.responsible?.name} />
            <DataRow label="Fecha de entrega" value={formatDate(d.deliveredAt)} />
            <DataRow label="Registrada" value={formatDateTime(d.createdAt)} />
            <DataRow label="Observaciones" value={d.notes} />
          </dl>
          <div className="border-t border-borde p-5">
            {!reverted ? (
              <ReasonForm action={reverseDeliveryAction.bind(null, id)} users={users} summary="Revertir entrega…" submitLabel="Confirmar reversión" placeholder="Ej.: pieza devuelta por defecto">
                Se agregará un movimiento de <strong className="cifra">+{formatGrams(d.totalGrams.toString())}</strong> que devuelve los gramos al saldo. La entrega y su movimiento original se conservan.
              </ReasonForm>
            ) : (
              <p className="text-sm text-texto-2">Entrega cerrada. Sus movimientos se conservan como historial.</p>
            )}
          </div>
        </Panel>
      </div>
    </>
  );
}

/** Entrega hecha desde lo preparado: muestra las diferencias aprobadas frente a lo separado. */
function FromPrep({ orderId, raw }: { orderId: string; raw: string | null }) {
  const changes: PrepChange[] = raw ? JSON.parse(raw) : [];
  return (
    <Notice tone={changes.length ? "aviso" : "info"} title="Entregada desde lo preparado.">
      <Link href={`/mano-de-obra/pedidos/${orderId}#alistamiento`} className="underline">Ver el alistamiento del pedido</Link>.{" "}
      {changes.length === 0 ? (
        "Sin cambios frente a lo separado."
      ) : (
        <>
          {changes.length} {changes.length === 1 ? "cambio aprobado" : "cambios aprobados"}:
          <ul className="mt-1 list-disc pl-5">
            {changes.map((c, i) => <li key={i}>{describeChange(c, (v) => formatGrams(v))}</li>)}
          </ul>
        </>
      )}
    </Notice>
  );
}
