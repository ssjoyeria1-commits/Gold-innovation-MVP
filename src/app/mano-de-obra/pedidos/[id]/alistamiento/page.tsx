import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import Decimal from "decimal.js";
import { formatGrams } from "@/domain/grams";
import { formatPhone } from "@/domain/clients";
import { orderPrep } from "@/server/prep";
import { formatDate, formatDateTime } from "@/lib/format";
import { Notice, PageHeader, Panel, Skeleton } from "@/components/ui";
import { PrintButton } from "@/components/print-button";

export const metadata: Metadata = { title: "Hoja de alistamiento" };

export default function HojaPage({ params, searchParams }: PageProps<"/mano-de-obra/pedidos/[id]/alistamiento">) {
  return (
    <Suspense fallback={<Panel><Skeleton rows={8} /></Panel>}>
      <Hoja params={params} searchParams={searchParams as Promise<{ papel?: string }>} />
    </Suspense>
  );
}

/**
 * Hoja que va en la bolsa con las piezas separadas (no hay impresora de etiquetas).
 * No es el comprobante: no lleva consecutivo ni cambia saldos.
 */
async function Hoja({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ papel?: string }> }) {
  await connection();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const prep = await orderPrep(id);
  if (!prep) notFound();
  const { order, preps, readiness: r } = prep;
  const half = sp.papel === "media";
  const now = new Date();
  return (
    <>
      <style>{`@page { size: ${half ? "5.5in 8.5in" : "letter"}; margin: 10mm; }`}</style>
      <div className="flex flex-col gap-4 print:hidden">
        <PageHeader title="Hoja de alistamiento" back={{ href: `/mano-de-obra/pedidos/${id}#alistamiento`, label: `Pedido ${order.number}` }} />
        {!r.ready && preps.length > 0 && <Notice tone="aviso">Faltan {r.missing} piezas por separar. La hoja muestra solo lo separado hasta ahora.</Notice>}
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-borde bg-superficie p-4">
          <span className="text-sm text-texto-2">Papel:</span>
          {[["carta", "Carta"], ["media", "Media carta"]].map(([k, l]) => (
            <a key={k} href={`?papel=${k}`} aria-current={(half ? "media" : "carta") === k ? "true" : undefined} className={`inline-flex min-h-10 items-center rounded-full border px-4 text-sm ${(half ? "media" : "carta") === k ? "border-oro-profundo bg-aviso-fondo font-medium" : "border-borde text-texto-2"}`}>{l}</a>
          ))}
          <span className="grow" />
          <PrintButton label="Imprimir hoja" />
        </div>
      </div>
      <article aria-label="Hoja de alistamiento" className={`mx-auto w-full ${half ? "max-w-[560px]" : "max-w-[820px]"} rounded-lg border border-borde bg-white p-6 text-[13px] print:max-w-none print:rounded-none print:border-0 print:p-0`}>
        <header className="flex items-start justify-between gap-4 border-b-2 border-texto pb-3">
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element -- la impresión necesita la imagen tal cual */}
            <img src="/logo-gold-innovation.png" alt="Logo de Gold Innovation" width={44} height={44} className="rounded" />
            <div>
              <p className="font-display text-xl leading-none font-semibold">Gold Innovation</p>
              <p className="mt-1 text-[11px] tracking-wide text-texto-2">HOJA DE ALISTAMIENTO · NO ES COMPROBANTE</p>
            </div>
          </div>
          <div className="text-right">
            <p className="cifra text-2xl font-semibold">{order.number}</p>
            <p className="cifra text-[11px] text-texto-2">Impresa {formatDateTime(now)}</p>
          </div>
        </header>
        <dl className="grid grid-cols-2 gap-3 py-3">
          <div><dt className="text-[11px] text-texto-2">Cliente</dt><dd className="text-base font-semibold">{order.client.name}</dd></div>
          <div><dt className="text-[11px] text-texto-2">Teléfono</dt><dd className="cifra">{order.client.phone ? formatPhone(order.client.phone) : "—"}</dd></div>
          <div><dt className="text-[11px] text-texto-2">Pedido del</dt><dd className="cifra">{formatDate(order.createdAt)}</dd></div>
          <div><dt className="text-[11px] text-texto-2">Compromiso</dt><dd className="cifra">{order.dueDate ? formatDate(order.dueDate) : "—"}</dd></div>
        </dl>
        <table className="w-full border-collapse">
          <thead>
            <tr className="border-y border-texto text-left text-[11px] text-texto-2">
              <th className="py-1.5 pr-2 font-medium">Pieza</th>
              <th className="py-1.5 pr-2 font-medium">Detalle</th>
              <th className="py-1.5 pr-2 text-right font-medium">Cant.</th>
              <th className="py-1.5 pr-2 text-right font-medium">Peso</th>
              <th className="py-1.5 text-center font-medium">✓</th>
            </tr>
          </thead>
          <tbody>
            {preps.map((p) => (
              <tr key={p.id} className="border-b border-borde">
                <td className="py-2 pr-2 font-medium">{p.categoryName}{p.reference ? ` ${p.reference}` : ""}</td>
                <td className="py-2 pr-2">{[p.description, p.size && `talla ${p.size}`, p.fineness && `ley ${p.fineness}`].filter(Boolean).join(" · ") || "—"}</td>
                <td className="cifra py-2 pr-2 text-right">{p.quantity}</td>
                <td className="cifra py-2 pr-2 text-right">{formatGrams(p.grams)}</td>
                <td className="py-2 text-center"><span className="inline-block size-4 border border-texto" aria-hidden /></td>
              </tr>
            ))}
            {preps.length === 0 && (
              <tr><td colSpan={5} className="py-4 text-center text-texto-2">No hay piezas separadas.</td></tr>
            )}
          </tbody>
          <tfoot>
            <tr className="cifra border-t-2 border-texto font-semibold">
              <td className="py-2" colSpan={2}>Total {r.ready ? "(pedido completo)" : `(faltan ${r.missing})`}</td>
              <td className="py-2 pr-2 text-right">{r.prepared}</td>
              <td className="py-2 pr-2 text-right">{formatGrams(preps.reduce((s, p) => s.add(p.grams), new Decimal(0)))}</td>
              <td />
            </tr>
          </tfoot>
        </table>
        <div className="mt-10 grid grid-cols-2 gap-8 text-[11px] text-texto-2">
          <p className="border-t border-texto pt-1">Alistó: {[...new Set(preps.map((p) => p.preparedBy).filter(Boolean))].join(", ") || ""}</p>
          <p className="border-t border-texto pt-1">Revisó</p>
        </div>
      </article>
    </>
  );
}
