import { getDocument, recordDocumentEvent } from "@/server/documents";
import { renderDocumentPdf } from "@/server/pdf";
import { paperFrom } from "@/domain/documents";

// PDF del comprobante, generado siempre desde el contenido congelado al emitir.
export async function GET(request: Request, ctx: RouteContext<"/documentos/[id]/pdf">) {
  const { id } = await ctx.params;
  const doc = await getDocument(id);
  if (!doc) return new Response("Comprobante no encontrado", { status: 404 });
  if (!doc.intact) return new Response("El contenido del comprobante no coincide con su huella de emisión", { status: 409 });
  const url = new URL(request.url);
  const paper = paperFrom(url.searchParams.get("papel"));
  const reverted = doc.delivery.status === "REVERTIDA" ? { at: doc.delivery.reversedAt, reason: doc.delivery.reversalReason } : undefined;
  const pdf = await renderDocumentPdf(doc.snapshot, { paper, reverted });
  if (url.searchParams.get("registro") !== "no") await recordDocumentEvent(id, "PDF", { papel: paper });
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${url.searchParams.get("ver") ? "inline" : "attachment"}; filename="${doc.number}.pdf"`,
      "Cache-Control": "no-store",
    },
  });
}
