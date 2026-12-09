import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { formatGrams } from "@/domain/grams";
import { formatCOP } from "@/domain/deliveries";
import { DOCUMENT_TITLE, paperFrom, waPhone, whatsappLink, whatsappText } from "@/domain/documents";
import { getDocument } from "@/server/documents";
import { formatDate, formatDateTime } from "@/lib/format";
import { DocumentSheet } from "@/components/document-sheet";
import { Notice, PageHeader, Panel, Skeleton } from "@/components/ui";
import { DocumentToolbar } from "./toolbar";

export const metadata: Metadata = { title: "Comprobante" };

const EVENT_LABEL: Record<string, string> = { EMITIR: "Emitido", IMPRIMIR: "Impreso", PDF: "PDF descargado", WHATSAPP: "WhatsApp abierto", COMPARTIR: "PDF compartido" };

export default function DocumentoPage({ params, searchParams }: PageProps<"/documentos/[id]">) {
  return (
    <Suspense fallback={<Panel><Skeleton rows={10} /></Panel>}>
      <Detalle params={params} searchParams={searchParams as Promise<{ papel?: string }>} />
    </Suspense>
  );
}

async function Detalle({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ papel?: string }> }) {
  await connection();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const doc = await getDocument(id);
  if (!doc) notFound();
  const s = doc.snapshot;
  const paper = paperFrom(sp.papel);
  const reverted = doc.delivery.status === "REVERTIDA" ? { at: doc.delivery.reversedAt, reason: doc.delivery.reversalReason } : undefined;
  const text = whatsappText(s, { grams: (v) => formatGrams(v), cop: (v) => formatCOP(v), date: (v) => formatDate(v) });

  return (
    <>
      {/* Tamaño de página para imprimir según el papel elegido. */}
      <style>{`@page { size: ${paper === "CARTA" ? "letter" : "A4"}; margin: 12mm; }`}</style>
      <div className="flex flex-col gap-4 print:hidden">
        <PageHeader
          title={`${DOCUMENT_TITLE} ${s.number}`}
          back={{ href: `/mano-de-obra/entregas/${doc.delivery.id}`, label: `Entrega ${s.entrega.number}` }}
          subtitle={
            <>
              <Link href={`/clientes/${doc.delivery.clientId}`} className="font-medium text-oro-profundo hover:underline">{s.cliente.name}</Link> · emitido el {formatDateTime(s.issuedAt)}
            </>
          }
        />
        {!doc.intact && <Notice tone="error" title="Atención.">El contenido guardado no coincide con su huella de emisión. No lo comparta y avise al administrador.</Notice>}
        <Notice tone="info">Reimprimir o compartir usa el mismo consecutivo y el contenido emitido; no cambia el saldo del cliente.</Notice>
        <DocumentToolbar id={doc.id} number={s.number} paper={paper} waHref={whatsappLink(s.cliente.phone, text)} hasPhone={!!waPhone(s.cliente.phone)} shareText={text} />
      </div>
      <DocumentSheet s={s} reverted={reverted} />
      <Panel title="Historial del documento" className="print:hidden">
        <ul>
          {doc.events.map((e) => (
            <li key={e.id} className="flex justify-between gap-3 border-b border-borde-suave px-5 py-2.5 text-sm last:border-0">
              <span>{EVENT_LABEL[e.action] ?? e.action}</span>
              <span className="cifra text-texto-2">{formatDateTime(e.createdAt)}</span>
            </li>
          ))}
        </ul>
      </Panel>
    </>
  );
}
