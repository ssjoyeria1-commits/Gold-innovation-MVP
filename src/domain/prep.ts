/**
 * Alistamiento de pedidos de mano de obra («Por preparar»). Reglas puras, sin base de datos.
 *
 * - Separar no mueve el saldo en gramos: solo la entrega lo descuenta (D-29).
 * - Una pieza pendiente se atiende primero en el pedido más antiguo (D-30).
 * - Lo preparado pasa a la entrega sin volver a escribirlo; las diferencias se señalan y se aprueban (D-31).
 * - El aviso al cliente abre WhatsApp con el mensaje listo; el panel no lo envía solo (D-32).
 */
import Decimal from "decimal.js";
import { STORED_DECIMALS } from "./grams";
import { parseDecimalInput } from "./receipts";

export const PREP_STATUS = { SEPARADA: "Separada", ENTREGADA: "Entregada", QUITADA: "Quitada" } as const;
export type PrepStatus = keyof typeof PREP_STATUS;

/** Texto en minúsculas y sin tildes, para buscar «anillo» y encontrar «Anillo». */
export function normalize(s: string | null | undefined): string {
  return (s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
}

export interface SearchablePiece {
  categoryName: string;
  reference?: string | null;
  description?: string | null;
  size?: string | null;
  fineness?: string | null;
  clientName?: string | null;
  orderNumber?: string | null;
}

/**
 * Búsqueda por palabras: todas deben aparecer en referencia, descripción, categoría, talla, ley, cliente o pedido.
 * «AN-214», «an214», «214», «anillo talla 7», «topos aurora» funcionan.
 */
export function matchesSearch(p: SearchablePiece, query: string): boolean {
  let q = normalize(query);
  // «talla 7» compara la talla exacta (si no, «7» encontraría la ley 750).
  const sizes = [...q.matchAll(/\btalla\s+(\S+)/g)].map((m) => m[1]);
  if (sizes.length && !sizes.every((t) => normalize(p.size) === t)) return false;
  q = q.replace(/\btalla\s+\S+/g, " ");
  const words = q.split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const hay = normalize(
    [p.categoryName, p.reference, p.description, p.size && `talla ${p.size}`, p.fineness && `ley ${p.fineness}`, p.clientName, p.orderNumber].filter(Boolean).join(" "),
  );
  // Cada palabra debe ser el comienzo de alguna palabra de la pieza («7» no encuentra «18k»).
  const tokens = new Set([...hay.split(/\s+/), ...hay.split(/[\s\-_./]+/)].filter(Boolean));
  const compactTokens = [...tokens].map((t) => t.replace(/[\-_./]/g, ""));
  return words.every((w) => {
    const cw = w.replace(/[\-_./]/g, "");
    return [...tokens].some((t) => t.startsWith(w)) || compactTokens.some((t) => t.startsWith(cw));
  });
}

export interface PrepInputErrors {
  quantity?: string;
  grams?: string;
}

/** Valida una separación: cantidad entera entre 1 y lo que falta por separar; peso real mayor que 0. */
export function validatePrep(raw: { quantity: string; grams: string }, available: number) {
  const errors: PrepInputErrors = {};
  const q = parseDecimalInput(raw.quantity);
  if (!q || !q.isInteger() || q.lte(0)) errors.quantity = "Cantidad entera mayor que 0";
  else if (q.gt(available)) errors.quantity = available === 0 ? "No quedan piezas por separar" : `Solo faltan ${available} por separar`;
  const g = parseDecimalInput(raw.grams);
  if (!g) errors.grams = "Escriba el peso real";
  else if (g.lte(0)) errors.grams = "El peso debe ser mayor que 0";
  else if (g.decimalPlaces() > STORED_DECIMALS) errors.grams = `Máximo ${STORED_DECIMALS} decimales`;
  const ok = Object.keys(errors).length === 0;
  return { ok, errors, quantity: ok ? q!.toNumber() : 0, grams: ok ? g!.toDecimalPlaces(STORED_DECIMALS) : new Decimal(0) };
}

/** Un pedido está listo para entregar cuando todas sus piezas pendientes están separadas. */
export function readiness(items: { pendingQty: number; preparedQty: number }[]) {
  const pending = items.reduce((s, i) => s + i.pendingQty, 0);
  const prepared = items.reduce((s, i) => s + Math.min(i.preparedQty, i.pendingQty), 0);
  return { pending, prepared, missing: pending - prepared, ready: pending > 0 && prepared >= pending };
}

/** Etapa que debe quedar al separar o quitar: pasa sola a LISTO y vuelve a la anterior si deja de estar todo separado. */
export function stageAfterPrep(o: { stage: string; stageBeforeReady: string | null }, ready: boolean): { stage: string; stageBeforeReady: string | null } {
  if (ready && o.stage !== "LISTO") return { stage: "LISTO", stageBeforeReady: o.stage };
  if (!ready && o.stage === "LISTO" && o.stageBeforeReady) return { stage: o.stageBeforeReady, stageBeforeReady: null };
  return { stage: o.stage, stageBeforeReady: o.stageBeforeReady };
}

// ——— Entrega desde lo preparado ———

/** Nombre corto de una pieza del pedido: «Candongas CD-12 (línea 2)». */
export function prepLabel(p: { line: number; categoryName: string; reference?: string | null }) {
  return `${p.categoryName}${p.reference ? ` ${p.reference}` : ""} (línea ${p.line})`;
}

/** Una pieza separada tal como quedó al alistar. */
export interface PreparedLine {
  prepId: string;
  orderItemId: string;
  label: string;
  quantity: number;
  grams: Decimal.Value;
}

/** Lo que se va a entregar: cada separación (quizá con otro peso o cantidad, o excluida) y piezas agregadas. */
export interface DeliveringLine {
  prepId?: string | null;
  orderItemId: string;
  label: string;
  quantity: string;
  grams: string;
  excluded?: boolean;
}

export type PrepChange =
  | { kind: "PESO"; label: string; from: string; to: string }
  | { kind: "CANTIDAD"; label: string; from: number; to: number }
  | { kind: "NO_SE_ENTREGA"; label: string; quantity: number; grams: string }
  | { kind: "AGREGADA"; label: string; quantity: number; grams: string };

const gstr = (v: Decimal.Value) => new Decimal(v).toDecimalPlaces(STORED_DECIMALS).toString();

/** Diferencias entre lo preparado y lo que se entrega. Sin diferencias, la entrega se confirma de una vez. */
export function prepChanges(prepared: PreparedLine[], delivering: DeliveringLine[]): PrepChange[] {
  const out: PrepChange[] = [];
  const byPrep = new Map(delivering.filter((d) => d.prepId).map((d) => [d.prepId!, d]));
  for (const p of prepared) {
    const d = byPrep.get(p.prepId);
    if (!d || d.excluded) {
      out.push({ kind: "NO_SE_ENTREGA", label: p.label, quantity: p.quantity, grams: gstr(p.grams) });
      continue;
    }
    const q = parseDecimalInput(d.quantity);
    if (q && q.isInteger() && q.toNumber() !== p.quantity) out.push({ kind: "CANTIDAD", label: p.label, from: p.quantity, to: q.toNumber() });
    const g = parseDecimalInput(d.grams);
    if (g && !g.eq(p.grams)) out.push({ kind: "PESO", label: p.label, from: gstr(p.grams), to: gstr(g) });
  }
  for (const d of delivering) {
    if (d.prepId || d.excluded) continue;
    const q = parseDecimalInput(d.quantity);
    const g = parseDecimalInput(d.grams);
    out.push({ kind: "AGREGADA", label: d.label, quantity: q?.toNumber() ?? 0, grams: g ? gstr(g) : "0" });
  }
  return out;
}

/** Frase corta para la lista de cambios y el historial. */
export function describeChange(c: PrepChange, grams: (v: string) => string): string {
  switch (c.kind) {
    case "PESO":
      return `${c.label}: preparado ${grams(c.from)} → entregado ${grams(c.to)}`;
    case "CANTIDAD":
      return `${c.label}: preparadas ${c.from} → entregadas ${c.to} ${c.to === 1 ? "pieza" : "piezas"}`;
    case "NO_SE_ENTREGA":
      return `${c.label}: no se entrega (${c.quantity} ${c.quantity === 1 ? "pieza" : "piezas"}, ${grams(c.grams)}); sigue separada`;
    case "AGREGADA":
      return `${c.label}: agregada (${c.quantity} ${c.quantity === 1 ? "pieza" : "piezas"}, ${grams(c.grams)})`;
  }
}

// ——— Aviso al cliente ———

export interface NoticeLine {
  quantity: number;
  categoryName: string;
  reference?: string | null;
  description?: string | null;
  grams: Decimal.Value;
}

/** Agrupa las separaciones por pieza del pedido para el mensaje y la hoja. */
export function groupLines<T extends NoticeLine & { key: string }>(lines: T[]): NoticeLine[] {
  const map = new Map<string, NoticeLine>();
  for (const l of lines) {
    const cur = map.get(l.key);
    if (cur) map.set(l.key, { ...cur, quantity: cur.quantity + l.quantity, grams: new Decimal(cur.grams).add(l.grams) });
    else map.set(l.key, { quantity: l.quantity, categoryName: l.categoryName, reference: l.reference, description: l.description, grams: l.grams });
  }
  return [...map.values()];
}

/** «Hola, Joyería Aurora. Su pedido PE-000002 está listo en Gold Innovation: 6 Candongas CD-12 (45,0 g)… Puede pasar a recogerlo.» */
export function noticeText(clientName: string, orderNumber: string, lines: NoticeLine[], grams: (v: string) => string): string {
  const pieces = lines.reduce((s, l) => s + l.quantity, 0);
  const total = lines.reduce((s, l) => s.add(l.grams), new Decimal(0));
  const parts = lines.map((l) => `${l.quantity} ${l.categoryName}${l.reference ? ` ${l.reference}` : ""} (${grams(gstr(l.grams))})`);
  return `Hola, ${clientName}. Su pedido ${orderNumber} está listo en Gold Innovation: ${parts.join(", ")}. Total ${pieces} ${pieces === 1 ? "pieza" : "piezas"}, ${grams(gstr(total))}. Puede pasar a recogerlo.`;
}

/** ¿El último aviso se hizo con otras piezas de las que hoy están separadas? */
export function noticeOutdated(notifiedPrepIds: string[] | null, currentPrepIds: string[]): boolean {
  if (!notifiedPrepIds) return false;
  const a = [...notifiedPrepIds].sort().join(",");
  const b = [...currentPrepIds].sort().join(",");
  return a !== b;
}
