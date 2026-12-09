import "server-only";
import { db } from "@/lib/db";
import { readSnapshot } from "@/domain/documents";
import { issueDocumentInTx } from "./document-issue";

export { issueDocumentInTx };

/** Emite el comprobante de una entrega que aún no lo tiene (p. ej. entregas anteriores a la Fase 4). */
export async function ensureDocument(deliveryId: string) {
  return db.$transaction((tx) => issueDocumentInTx(tx, deliveryId));
}

export async function getDocument(id: string) {
  const doc = await db.deliveryDocument.findUnique({
    where: { id },
    include: { delivery: { select: { id: true, status: true, reversedAt: true, reversalReason: true, clientId: true } } },
  });
  if (!doc) return null;
  const { snapshot, intact } = readSnapshot(doc.snapshot, doc.checksum);
  const events = await db.auditLog.findMany({ where: { entity: "DeliveryDocument", entityId: id }, orderBy: { createdAt: "asc" } });
  return { ...doc, snapshot, intact, events };
}

export async function listDocuments(filter: { clientId?: string } = {}) {
  return db.deliveryDocument.findMany({
    omit: { snapshot: true },
    where: filter.clientId ? { delivery: { clientId: filter.clientId } } : {},
    include: { delivery: { select: { id: true, number: true, status: true, clientId: true, deliveredAt: true, totalGrams: true, totalPieces: true, laborTotal: true, client: { select: { name: true } } } } },
    orderBy: { issuedAt: "desc" },
  });
}

const EVENTS = ["VER", "IMPRIMIR", "PDF", "WHATSAPP", "COMPARTIR"] as const;
export type DocumentEvent = (typeof EVENTS)[number];

/** Registra que se imprimió, descargó o compartió. No cambia el documento ni el saldo. */
export async function recordDocumentEvent(id: string, action: DocumentEvent, detail?: Record<string, unknown>) {
  if (!EVENTS.includes(action)) return;
  await db.auditLog.create({ data: { entity: "DeliveryDocument", entityId: id, action, detail: detail ? JSON.stringify(detail) : null } });
}
