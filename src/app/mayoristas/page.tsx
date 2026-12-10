import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { formatCOP } from "@/domain/wholesale";
import { receivables, recentPayments, listProducts } from "@/server/wholesale";
import { formatDate } from "@/lib/format";
import { EmptyState, LinkButton, PageHeader, Panel, Skeleton, StatTile } from "@/components/ui";

export const metadata: Metadata = { title: "Mayoristas" };

export default function MayoristasPage() {
  return (
    <>
      <PageHeader
        title="Mayoristas"
        subtitle="Cartera en pesos colombianos. Se lleva aparte de la cuenta en gramos."
        actions={
          <>
            <LinkButton href="/mayoristas/catalogo" variant="secondary">Catálogo</LinkButton>
            <LinkButton href="/mayoristas/ventas/nueva">Nueva venta</LinkButton>
          </>
        }
      />
      <Suspense fallback={<Panel><Skeleton rows={8} /></Panel>}>
        <Resumen />
      </Suspense>
    </>
  );
}

async function Resumen() {
  await connection();
  const [{ rows, totals }, payments, products] = await Promise.all([receivables(), recentPayments(), listProducts()]);
  return (
    <>
      <section aria-label="Cartera mayorista" className="grid grid-cols-1 gap-px overflow-hidden rounded-lg border border-borde bg-borde sm:grid-cols-4">
        <StatTile label="Vendido" value={formatCOP(totals.sold)} hint={`${totals.sales} ${totals.sales === 1 ? "venta activa" : "ventas activas"}`} />
        <StatTile label="Abonado" value={formatCOP(totals.paid)} />
        <StatTile label="Productos en catálogo" value={products.length} hint={<Link href="/mayoristas/catalogo" className="hover:underline">Ver catálogo</Link>} />
        <StatTile label="Saldo por cobrar" value={formatCOP(totals.balance)} dark hint="Pesos, sin IVA" />
      </section>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[3fr_2fr]">
        <Panel title="Cartera por cliente" actions={<Link href="/mayoristas/ventas" className="text-sm text-oro-profundo hover:underline">Ver ventas</Link>}>
          {rows.length === 0 ? (
            <EmptyState title="Sin ventas" action={<LinkButton href="/mayoristas/ventas/nueva">Registrar venta</LinkButton>} />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] border-collapse">
                <thead>
                  <tr className="text-right text-[13px] text-texto-2">
                    <th className="px-5 py-3 text-left font-medium">Cliente</th>
                    <th className="px-3 py-3 font-medium">Vendido</th>
                    <th className="px-3 py-3 font-medium">Abonado</th>
                    <th className="px-5 py-3 font-medium">Por cobrar</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.client.id} className="border-t border-borde-suave text-right hover:bg-fondo">
                      <td className="px-5 py-3 text-left">
                        <Link href={`/clientes/${r.client.id}?tab=ventas`} className="font-medium hover:text-oro-profundo hover:underline">{r.client.name}</Link>
                        <div className="text-xs text-texto-2">{r.sales} {r.sales === 1 ? "venta" : "ventas"} · {r.open} por cobrar</div>
                      </td>
                      <td className="cifra px-3 py-3">{formatCOP(r.sold)}</td>
                      <td className="cifra px-3 py-3">{formatCOP(r.paid)}</td>
                      <td className="cifra px-5 py-3 font-semibold">{formatCOP(r.balance)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="cifra border-t border-borde text-right font-semibold">
                    <td className="px-5 py-3 text-left">Total</td>
                    <td className="px-3 py-3">{formatCOP(totals.sold)}</td>
                    <td className="px-3 py-3">{formatCOP(totals.paid)}</td>
                    <td className="px-5 py-3">{formatCOP(totals.balance)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </Panel>

        <Panel title="Últimos abonos">
          {payments.length === 0 ? (
            <p className="p-5 text-sm text-texto-2">Sin abonos todavía.</p>
          ) : (
            <ul>
              {payments.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 border-b border-borde-suave px-5 py-3 last:border-0">
                  <span className="min-w-0">
                    <Link href={`/mayoristas/ventas/${p.sale.id}`} className="font-medium hover:text-oro-profundo hover:underline">{p.sale.client.name}</Link>
                    <span className="block text-xs text-texto-2">{p.number} · {p.sale.number} · {formatDate(p.paidAt)}</span>
                  </span>
                  <span className={`cifra font-semibold ${p.status === "ANULADO" ? "text-texto-2 line-through" : ""}`}>{formatCOP(p.amount.toString())}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
      <p className="text-[13px] text-texto-2">Sin IVA, descuentos automáticos ni política de crédito: esas reglas siguen pendientes de definir con Gold Innovation. No se aplica el 38 % a ventas mayoristas.</p>
    </>
  );
}
