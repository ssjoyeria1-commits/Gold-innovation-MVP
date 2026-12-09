"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { ensureDocument, recordDocumentEvent, type DocumentEvent } from "@/server/documents";

export async function recordEventAction(id: string, action: DocumentEvent, detail?: Record<string, string>) {
  await recordDocumentEvent(id, action, detail);
}

export async function issueDocumentAction(deliveryId: string) {
  const d = await ensureDocument(deliveryId);
  revalidatePath("/documentos");
  redirect(`/documentos/${d.id}`);
}
