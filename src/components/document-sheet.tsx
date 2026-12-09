import { formatGrams } from "@/domain/grams";
import { formatCOP, ORDER_STATUS, type OrderStatus } from "@/domain/deliveries";
import { DOCUMENT_TITLE, NON_FISCAL_NOTICE, type DocumentSnapshot } from "@/domain/documents";
import { formatDate, formatDateTime } from "@/lib/format";

/** Hoja del comprobante en HTML (vista previa e impresión). Se dibuja solo con el contenido congelado. */
export function DocumentSheet({ s, reverted }: { s: DocumentSnapshot; reverted?: { at: Date | null; reason: string | null } }) {
  const tiles: [string, string, boolean][] = [
    ["Piezas entregadas", String(s.totales.pieces), false],
    ["Total entregado", formatGrams(s.totales.grams), false],
    ["Saldo anterior", formatGrams(s.totales.balanceBefore), false],
    ["Saldo restante", formatGrams(s.totales.balanceAfter), true],
    ["Mano de obra", formatCOP(s.totales.labor), true],
  ];
  return (
    <article aria-label={`${DOCUMENT_TITLE} ${s.number}`} className="doc-sheet mx-auto w-full max-w-[820px] overflow-hidden rounded-lg border border-borde bg-white shadow-sm print:max-w-none print:rounded-none print:border-0 print:shadow-none">
      <header className="flex flex-wrap items-start justify-between gap-4 bg-marca px-6 py-5 text-[#d8d2c6] [print-color-adjust:exact]">
        <div className="flex items-center gap-4">
          {/* eslint-disable-next-line @next/next/no-img-element -- la impresión necesita la imagen tal cual */}
          <img src="/logo-gold-innovation.png" alt="Logo de Gold Innovation" width={72} height={72} className="rounded" />
          <div className="text-[12px] leading-snug">
            <p className="font-display text-[28px] leading-none font-semibold text-oro-claro">{s.empresa.nombre}</p>
            <p className="mt-1.5">Razón social: {s.empresa.razonSocial}</p>
            <p>NIT: {s.empresa.nit} · Tel.: {s.empresa.telefono}</p>
            <p>Dirección: {s.empresa.direccion}</p>
          </div>
        </div>
        <div className="text-right text-[12px] leading-snug">
          <p className="text-[13px] font-semibold tracking-wide text-oro">{DOCUMENT_TITLE.toUpperCase()}</p>
          <p className="cifra text-[26px] font-semibold text-white">{s.number}</p>
          <p>Emitido: {formatDateTime(s.issuedAt)}</p>
          <p>Entrega {s.entrega.number} del {formatDate(s.entrega.deliveredAt)}</p>
          <p className="text-oro-claro">Documento no fiscal</p>
        </div>
      </header>

      <div className="flex flex-col gap-5 px-6 py-5 text-[13px]">
        {reverted && (
          <p className="rounded border border-[#f3c3bd] bg-error-fondo px-3 py-2 font-semibold text-error [print-color-adjust:exact]">
            Entrega revertida{reverted.at ? ` el ${formatDate(reverted.at)}` : ""}. {reverted.reason}
          </p>
        )}
        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          {[
            ["Cliente", `${s.cliente.name} (${s.cliente.code})`],
            ["Identificación", `${s.cliente.idType} ${s.cliente.idNumber}`],
            ["Ciudad", s.cliente.city],
            ["Responsable", s.entrega.responsible],
          ].map(([k, v]) => (
            <div key={k}>
              <dt className="text-[11px] text-texto-2 uppercase">{k}</dt>
              <dd className="mt-0.5 font-medium">{v || "—"}</dd>
            </div>
          ))}
        </dl>

        <div className="overflow-x-auto print:overflow-visible">
          <table className="w-full min-w-[640px] border-collapse print:min-w-0">
            <thead>
              <tr className="bg-[#f3efe6] text-right text-[11px] text-texto-2 [print-color-adjust:exact]">
                <th className="px-2 py-2 text-left font-semibold">#</th>
                <th className="px-2 py-2 text-left font-semibold">Categoría</th>
                <th className="px-2 py-2 text-left font-semibold">Referencia / descripción</th>
                <th className="px-2 py-2 font-semibold">Cant.</th>
                <th className="px-2 py-2 font-semibold">Peso/pza</th>
                <th className="px-2 py-2 font-semibold">Peso total</th>
                <th className="px-2 py-2 font-semibold">Tarifa/g</th>
                <th className="px-2 py-2 font-semibold">Mano de obra</th>
              </tr>
            </thead>
            <tbody>
              {s.lineas.map((l) => (
                <tr key={l.line} className="cifra border-b border-borde text-right break-inside-avoid">
                  <td className="px-2 py-2 text-left">{l.line}</td>
                  <td className="px-2 py-2 text-left">{l.categoryName}</td>
                  <td className="px-2 py-2 text-left">
                    {[l.reference, l.description].filter(Boolean).join(" · ") || "—"}
                    {l.orderNumber && <span className="block text-[11px] text-texto-2">Pedido {l.orderNumber}</span>}
                  </td>
                  <td className="px-2 py-2">{l.quantity}</td>
                  <td className="px-2 py-2">{l.unitGrams ? formatGrams(l.unitGrams) : "—"}</td>
                  <td className="px-2 py-2 font-semibold">{formatGrams(l.totalGrams)}</td>
                  <td className="px-2 py-2">
                    {formatCOP(l.rateApplied)}
                    {l.rateSource === "MANUAL" && <span className="block text-[11px] text-texto-2">manual</span>}
                  </td>
                  <td className="px-2 py-2 font-semibold">{formatCOP(l.laborAmount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-5 [print-color-adjust:exact] print:grid-cols-5">
          {tiles.map(([k, v, dark]) => (
            <div key={k} className={`rounded px-3 py-2.5 ${dark ? "bg-marca" : "bg-[#f8f5ee]"}`}>
              <span className={`block text-[10px] uppercase ${dark ? "text-oro" : "text-texto-2"}`}>{k}</span>
              <span className={`cifra mt-0.5 block text-[17px] font-semibold ${dark ? "text-white" : ""}`}>{v}</span>
            </div>
          ))}
        </div>

        {s.pedidos.length > 0 && (
          <section>
            <h3 className="mb-1 text-[13px] font-semibold">Pedidos asociados</h3>
            <ul className="flex flex-col gap-1">
              {s.pedidos.map((p) => (
                <li key={p.number}>
                  <strong>{p.number}</strong> ({ORDER_STATUS[p.status as OrderStatus] ?? p.status}):{" "}
                  {p.items.map((i) => `${i.categoryName}${i.reference ? ` ${i.reference}` : ""} ${i.delivered}/${i.quantity} entregadas${i.pending ? `, faltan ${i.pending}` : ""}`).join("; ")}
                </li>
              ))}
            </ul>
          </section>
        )}

        <div className="flex flex-col gap-1 text-[11.5px] text-texto-2">
          <p>
            {s.totales.rateInRange
              ? "Mano de obra calculada con la tabla de tarifas por gramo de cada categoría (rango de 80 a 150 g por entrega)."
              : "La entrega quedó fuera del rango de la tabla de tarifas; se usaron tarifas por gramo acordadas manualmente."}
          </p>
          {s.regla.provisional && <p>Saldos en gramos de joyería calculados con regla provisional (gramos puros × {s.regla.factor.replace(".", ",")}), pendiente de confirmar.</p>}
          {s.entrega.notes && <p>Observaciones: {s.entrega.notes}</p>}
          <p>{NON_FISCAL_NOTICE}</p>
        </div>

        <div className="mt-8 grid grid-cols-2 gap-10 text-[11px] text-texto-2">
          <p className="border-t border-oro-profundo pt-1.5">Entregado por (Gold Innovation)</p>
          <p className="border-t border-oro-profundo pt-1.5">Recibido por (cliente)</p>
        </div>
      </div>
    </article>
  );
}
