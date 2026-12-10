/**
 * Comprobante de entrega (no fiscal). Reglas puras: contenido del documento, número, verificación y texto de WhatsApp.
 * El contenido se congela al emitir (snapshot) para que una reimpresión salga idéntica (documento maestro, 4.5).
 */
import { createHash } from "node:crypto";

export const DOCUMENT_TITLE = "Comprobante de entrega";
export const NON_FISCAL_NOTICE =
  "Documento comercial interno, no fiscal. No reemplaza la factura electrónica ni cumple requisitos de la DIAN.";
export const PAPER = { A4: "A4", CARTA: "Carta" } as const;
export type Paper = keyof typeof PAPER;
export const paperFrom = (v: string | null | undefined): Paper => (v === "CARTA" ? "CARTA" : "A4");

export interface DocumentSnapshot {
  version: 1;
  number: string;
  issuedAt: string; // ISO
  empresa: { nombre: string; razonSocial: string; nit: string; direccion: string; telefono: string; desde: number | null };
  cliente: { code: string; name: string; idType: string; idNumber: string; phone: string | null; city: string | null; address: string | null };
  entrega: { number: string; deliveredAt: string; responsible: string | null; notes: string | null };
  lineas: {
    line: number;
    categoryName: string;
    reference: string | null;
    description: string | null;
    quantity: number;
    weighMode: string;
    unitGrams: string | null;
    totalGrams: string;
    fineness: string | null;
    rateApplied: string;
    rateSource: string;
    rateVersion: number | null;
    laborAmount: string;
    orderNumber: string | null;
  }[];
  pedidos: { number: string; status: string; items: { categoryName: string; reference: string | null; quantity: number; delivered: number; pending: number }[] }[];
  totales: { pieces: number; grams: string; labor: string; balanceBefore: string; balanceAfter: string; rateInRange: boolean; rangeReceipt?: string | null; rangePureGrams?: string | null };
  regla: { factor: string; provisional: boolean };
}

export function documentNumber(n: number) {
  return `CE-${String(n).padStart(6, "0")}`;
}

/** JSON estable (claves ordenadas) para que el mismo contenido dé siempre la misma huella. */
export function stableJson(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stableJson).join(",")}]`;
  if (v && typeof v === "object") {
    return `{${Object.keys(v as Record<string, unknown>)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stableJson((v as Record<string, unknown>)[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(v);
}

export function checksumOf(snapshot: DocumentSnapshot) {
  return createHash("sha256").update(stableJson(snapshot)).digest("hex");
}

/** Lee un snapshot guardado y comprueba que no se haya alterado. */
export function readSnapshot(json: string, checksum: string): { snapshot: DocumentSnapshot; intact: boolean } {
  const snapshot = JSON.parse(json) as DocumentSnapshot;
  return { snapshot, intact: checksumOf(snapshot) === checksum };
}

/** Teléfono para wa.me: solo dígitos, con indicativo 57 para celulares colombianos de 10 dígitos. */
export function waPhone(phone: string | null | undefined): string | null {
  const d = (phone ?? "").replace(/\D/g, "");
  if (!d) return null;
  if (d.length === 10 && d.startsWith("3")) return `57${d}`;
  return d.length >= 11 ? d : null;
}

export function whatsappText(s: DocumentSnapshot, fmt: { grams: (v: string) => string; cop: (v: string) => string; date: (v: string) => string }) {
  return [
    `Hola, ${s.cliente.name}.`,
    `Gold Innovation le comparte el ${DOCUMENT_TITLE.toLowerCase()} ${s.number} (entrega ${s.entrega.number} del ${fmt.date(s.entrega.deliveredAt)}).`,
    `Piezas: ${s.totales.pieces} · Peso entregado: ${fmt.grams(s.totales.grams)}.`,
    `Mano de obra: ${fmt.cop(s.totales.labor)}.`,
    `Saldo pendiente después de la entrega: ${fmt.grams(s.totales.balanceAfter)}.`,
    `Le enviamos el PDF del comprobante en este chat. Documento no fiscal.`,
  ].join("\n");
}

/** Enlace wa.me con texto prellenado. No adjunta archivos: WhatsApp no lo permite por enlace. */
export function whatsappLink(phone: string | null | undefined, text: string) {
  const p = waPhone(phone);
  return `https://wa.me/${p ?? ""}?text=${encodeURIComponent(text)}`;
}

/** Nota de tarifas del comprobante. Los comprobantes anteriores a D-33 (sin recepción) conservan su texto. */
export function rateNote(t: DocumentSnapshot["totales"], grams: (v: string) => string): string {
  if (t.rangeReceipt === undefined) {
    return t.rateInRange
      ? "Mano de obra calculada con la tabla de tarifas por gramo de cada categoría (rango de 80 a 150 g por entrega)."
      : "La entrega quedó fuera del rango de la tabla de tarifas; se usaron tarifas por gramo acordadas manualmente.";
  }
  const lot = t.rangeReceipt ? `la recepción ${t.rangeReceipt} (${grams(t.rangePureGrams ?? "0")} de oro puro)` : null;
  return t.rateInRange
    ? `Mano de obra calculada con la tabla de tarifas por gramo de cada categoría: el oro sale de ${lot}, dentro del rango de 80 a 150 g puros.`
    : `Tarifas por gramo acordadas manualmente: ${lot ? `el oro sale de ${lot}, fuera del rango de 80 a 150 g puros de la tabla` : "no hay una recepción con saldo que respalde la entrega"}.`;
}
