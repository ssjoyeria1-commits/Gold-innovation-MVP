import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { formatGrams } from "@/domain/grams";
import { formatCOP } from "@/domain/deliveries";
import { listDocuments } from "@/server/documents";
import { formatDate } from "@/lib/format";
import { Badge, EmptyState, LinkButton, PageHeader, Panel, Skeleton } from "@/components/ui";

export const metadata: Metadata = { title: "Documentos" };

export default function DocumentosPage() {
  return (
    <>
      <PageHeader title="Documentos" subtitle="Comprobantes de entrega no fiscales. Cada entrega confirmada emite el suyo con consecutivo propio." />
      <Suspense fallback={<Panel><Skeleton rows={6} /></Panel>}>
        <Lista />
      </Suspense>
    </>
  );
}

async function Lista() {
  await connection();
  const docs = await listDocuments();
  return (
    <Panel>
      {docs.length === 0 ? (
        <EmptyState title="Aún no hay comprobantes" action={<LinkButton href="/mano-de-obra/entregas/nueva">Registrar una entrega</LinkButton>}>
          Al confirmar una entrega se emite su comprobante automáticamente.
        </EmptyState>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] border-collapse">
            <thead>
              <tr className="text-right text-[13px] text-texto-2">
                <th className="px-5 py-3 text-left font-medium">Comprobante</th>
                <th className="px-3 py-3 text-left font-medium">Cliente</th>
                <th className="px-3 py-3 text-left font-medium">Entrega</th>
                <th className="px-3 py-3 font-medium">Gramos</th>
                <th className="px-3 py-3 font-medium">Mano de obra</th>
                <th className="px-5 py-3 text-left font-medium">Estado</th>
              </tr>
            </thead>
            <tbody>
              {docs.map((d) => (
                <tr key={d.id} className="border-t border-borde-suave text-right hover:bg-fondo">
                  <td className="px-5 py-3 text-left">
                    <Link href={`/documentos/${d.id}`} className="font-medium hover:text-oro-profundo hover:underline">{d.number}</Link>
                    <div className="cifra text-xs text-texto-2">{formatDate(d.issuedAt)}</div>
                  </td>
                  <td className="px-3 py-3 text-left"><Link href={`/clientes/${d.delivery.clientId}`} className="hover:text-oro-profundo hover:underline">{d.delivery.client.name}</Link></td>
                  <td className="px-3 py-3 text-left"><Link href={`/mano-de-obra/entregas/${d.delivery.id}`} className="hover:text-oro-profundo hover:underline">{d.delivery.number}</Link></td>
                  <td className="cifra px-3 py-3">{formatGrams(d.delivery.totalGrams.toString())}</td>
                  <td className="cifra px-3 py-3">{formatCOP(d.delivery.laborTotal.toString())}</td>
                  <td className="px-5 py-3 text-left">{d.delivery.status === "REVERTIDA" ? <Badge tone="error">Entrega revertida</Badge> : <Badge tone="exito">Vigente</Badge>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}
