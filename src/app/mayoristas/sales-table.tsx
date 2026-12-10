import Link from "next/link";
import { DISPATCH_STATUS, PAYMENT_STATUS, formatCOP } from "@/domain/wholesale";
import type { listSales } from "@/server/wholesale";
import { formatDate } from "@/lib/format";
import { Badge } from "@/components/ui";
import { dispatchTone, paymentTone } from "./status";

/** Tabla de ventas mayoristas: la usan la lista de ventas y la ficha del cliente. */
export function SalesTable({ rows, showClient = true }: { rows: Awaited<ReturnType<typeof listSales>>; showClient?: boolean }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[820px] border-collapse">
        <thead>
          <tr className="text-right text-[13px] text-texto-2">
            <th className="px-5 py-3 text-left font-medium">Venta</th>
            {showClient && <th className="px-3 py-3 text-left font-medium">Cliente</th>}
            <th className="px-3 py-3 font-medium">Piezas</th>
            <th className="px-3 py-3 font-medium">Total</th>
            <th className="px-3 py-3 font-medium">Abonado</th>
            <th className="px-3 py-3 font-medium">Por cobrar</th>
            <th className="px-5 py-3 text-left font-medium">Estado</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((s) => (
            <tr key={s.id} className="border-t border-borde-suave text-right hover:bg-fondo">
              <td className="px-5 py-3 text-left">
                <Link href={`/mayoristas/ventas/${s.id}`} className="font-medium hover:text-oro-profundo hover:underline">{s.number}</Link>
                <div className="cifra text-xs text-texto-2">{formatDate(s.soldAt)}</div>
              </td>
              {showClient && (
                <td className="px-3 py-3 text-left">
                  <Link href={`/clientes/${s.client.id}`} className="hover:text-oro-profundo hover:underline">{s.client.name}</Link>
                </td>
              )}
              <td className="cifra px-3 py-3">{s.dispatchedPieces} / {s.pieces}</td>
              <td className={`cifra px-3 py-3 ${s.status === "ANULADA" ? "line-through opacity-70" : ""}`}>{formatCOP(s.total)}</td>
              <td className="cifra px-3 py-3">{formatCOP(s.paid)}</td>
              <td className="cifra px-3 py-3 font-semibold">{formatCOP(s.balance)}</td>
              <td className="px-5 py-3 text-left">
                <span className="flex flex-wrap gap-1.5">
                  <Badge tone={paymentTone[s.paymentStatus]}>{PAYMENT_STATUS[s.paymentStatus]}</Badge>
                  {s.status !== "ANULADA" && <Badge tone={dispatchTone[s.dispatchStatus]}>{DISPATCH_STATUS[s.dispatchStatus]}</Badge>}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
