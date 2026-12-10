/**
 * Reglas de entregas de joyería (puras, sin base de datos).
 * Las usan el formulario (vista previa) y el servidor (confirmación).
 *
 * - Cada línea: categoría, cantidad y peso real (por pieza o total). Total entregado = suma de líneas (D-04).
 * - Mano de obra = gramos de la línea × tarifa por gramo de su categoría (D-11).
 * - La tabla de tarifas aplica si la recepción de donde sale el oro tuvo entre 80 y 150 g de oro puro; las entregas
 *   gastan las recepciones en orden de llegada. Fuera del rango, o sin recepción, se exige tarifa manual (D-33).
 * - Sobreentrega bloqueada: el total no puede superar el saldo pendiente.
 */
import Decimal from "decimal.js";
import { STORED_DECIMALS } from "./grams";
import { parseDecimalInput } from "./receipts";

/** Pesos colombianos escritos a mano: "46.000", "$ 46 000", "46000". El punto es separador de miles. */
export function parseCOP(raw: string | null | undefined): Decimal | null {
  if (raw == null) return null;
  const v = String(raw).replace(/[\s.$]/g, "").replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(v)) return null;
  const d = new Decimal(v);
  return d.isInteger() ? d : null;
}

export const WEIGH_MODES = { POR_PIEZA: "Peso por pieza", TOTAL: "Peso total de la línea" } as const;
export type WeighMode = keyof typeof WEIGH_MODES;

export interface RawDeliveryLine {
  categoryId: string;
  orderItemId?: string | null;
  reference?: string | null;
  description?: string | null;
  fineness?: string | null;
  quantity: string;
  weighMode: string;
  grams: string; // por pieza o total, según weighMode
  manualRate?: string | null; // COP por gramo, solo fuera del rango de la tabla
  prepId?: string | null; // separación de la que sale la línea (entrega desde lo preparado)
}

export interface RateInfo {
  categoryName: string;
  ratePerGram: Decimal.Value;
  version: number;
  minGrams: Decimal.Value;
  maxGrams: Decimal.Value;
}

export interface PendingOrderItem {
  id: string;
  categoryId: string;
  pendingQty: number;
  label: string;
}

/** Recepción de donde sale el oro de la entrega: su oro puro decide si aplica la tabla de tarifas (D-33). */
export interface RangeBasis {
  receiptNumber: string;
  pureGrams: Decimal.Value;
}

export interface DeliveryContext {
  rates: Record<string, RateInfo>; // por categoryId
  rangeBasis?: RangeBasis | null; // sin recepción con saldo, la tarifa es manual
  balance: Decimal.Value; // saldo pendiente del cliente antes de entregar
  orderItems: Record<string, PendingOrderItem>; // ítems de pedidos abiertos del cliente
}

export type DeliveryLineErrors = Partial<Record<"categoryId" | "quantity" | "grams" | "manualRate" | "orderItemId" | "weighMode", string>>;

export interface ComputedDeliveryLine {
  line: number;
  categoryId: string;
  categoryName: string;
  orderItemId: string | null;
  reference: string | null;
  description: string | null;
  fineness: string | null;
  quantity: number;
  weighMode: WeighMode;
  unitGrams: Decimal | null;
  totalGrams: Decimal;
  rateApplied: Decimal;
  rateSource: "TABLA" | "MANUAL";
  rateVersion: number | null;
  laborAmount: Decimal;
}

const G = (d: Decimal) => d.toDecimalPlaces(STORED_DECIMALS, Decimal.ROUND_HALF_UP);
const COP = (d: Decimal) => d.toDecimalPlaces(0, Decimal.ROUND_HALF_UP);

/** ¿La tabla de tarifas aplica para estos gramos de oro puro recibidos? (rango inclusivo). */
export function tableApplies(total: Decimal.Value, rate: Pick<RateInfo, "minGrams" | "maxGrams">) {
  const t = new Decimal(total);
  return t.gte(rate.minGrams) && t.lte(rate.maxGrams);
}

export function computeDelivery(lines: RawDeliveryLine[], ctx: DeliveryContext) {
  const errors: Record<number, DeliveryLineErrors> = {};
  const globalErrors: string[] = [];
  type Partial1 = { i: number; raw: RawDeliveryLine; qty: number; unit: Decimal | null; total: Decimal; mode: WeighMode };
  const parsed: Partial1[] = [];

  // 1) Cantidades y pesos.
  lines.forEach((raw, i) => {
    const e: DeliveryLineErrors = {};
    if (!raw.categoryId || !ctx.rates[raw.categoryId]) e.categoryId = "Elija la categoría";
    const qtyDec = parseDecimalInput(raw.quantity);
    const qty = qtyDec && qtyDec.isInteger() && qtyDec.gt(0) ? qtyDec.toNumber() : null;
    if (!qty) e.quantity = "Cantidad entera mayor que 0";
    const mode = raw.weighMode as WeighMode;
    if (!(mode in WEIGH_MODES)) e.weighMode = "Elija cómo se pesó";
    const g = parseDecimalInput(raw.grams);
    if (!g) e.grams = "Escriba el peso real";
    else if (g.lte(0)) e.grams = "El peso debe ser mayor que 0";
    else if (g.decimalPlaces() > STORED_DECIMALS) e.grams = `Máximo ${STORED_DECIMALS} decimales`;
    if (raw.orderItemId) {
      const oi = ctx.orderItems[raw.orderItemId];
      if (!oi) e.orderItemId = "La pieza del pedido ya no está pendiente";
      else if (raw.categoryId && oi.categoryId !== raw.categoryId) e.categoryId = "No coincide con la categoría del pedido";
    }
    if (Object.keys(e).length || !qty || !g || !(mode in WEIGH_MODES)) {
      errors[i] = e;
      return;
    }
    const unit = mode === "POR_PIEZA" ? g : null;
    const total = G(mode === "POR_PIEZA" ? g.mul(qty) : g);
    parsed.push({ i, raw, qty, unit, total, mode });
  });

  // 2) Asignación a pedidos: no entregar más piezas de las pendientes por ítem.
  const byItem = new Map<string, number>();
  for (const p of parsed) if (p.raw.orderItemId) byItem.set(p.raw.orderItemId, (byItem.get(p.raw.orderItemId) ?? 0) + p.qty);
  for (const p of parsed) {
    const id = p.raw.orderItemId;
    if (id && (byItem.get(id) ?? 0) > ctx.orderItems[id].pendingQty) {
      errors[p.i] = { ...errors[p.i], orderItemId: `Solo quedan ${ctx.orderItems[id].pendingQty} pieza(s) pendientes en ese pedido` };
    }
  }

  const totalGrams = parsed.reduce((s, p) => s.add(p.total), new Decimal(0));
  const totalPieces = parsed.reduce((s, p) => s + p.qty, 0);

  // 3) Tarifas: la tabla aplica si el oro puro de la recepción de donde sale el oro está en su rango; si no, tarifa manual.
  const computed: ComputedDeliveryLine[] = [];
  let anyOutOfRange = false;
  for (const p of parsed) {
    if (errors[p.i]) continue;
    const rate = ctx.rates[p.raw.categoryId];
    let rateApplied: Decimal;
    let rateSource: "TABLA" | "MANUAL";
    if (ctx.rangeBasis && tableApplies(ctx.rangeBasis.pureGrams, rate)) {
      rateApplied = new Decimal(rate.ratePerGram);
      rateSource = "TABLA";
    } else {
      anyOutOfRange = true;
      const m = parseCOP(p.raw.manualRate);
      if (!m || m.lt(0)) {
        errors[p.i] = { ...errors[p.i], manualRate: "La tabla no aplica: escriba la tarifa por gramo" };
        continue;
      }
      rateApplied = COP(m);
      rateSource = "MANUAL";
    }
    computed.push({
      line: p.i + 1,
      categoryId: p.raw.categoryId,
      categoryName: rate.categoryName,
      orderItemId: p.raw.orderItemId || null,
      reference: p.raw.reference?.trim() || null,
      description: p.raw.description?.trim() || null,
      fineness: p.raw.fineness?.trim() || null,
      quantity: p.qty,
      weighMode: p.mode,
      unitGrams: p.unit,
      totalGrams: p.total,
      rateApplied,
      rateSource,
      rateVersion: rateSource === "TABLA" ? rate.version : null,
      laborAmount: COP(p.total.mul(rateApplied)),
    });
  }

  const balanceBefore = new Decimal(ctx.balance);
  const balanceAfter = balanceBefore.sub(totalGrams);
  if (lines.length === 0) globalErrors.push("Agregue al menos una pieza");
  if (balanceAfter.isNegative()) {
    globalErrors.push("Sobreentrega bloqueada: el total supera el saldo pendiente del cliente");
  }
  const laborTotal = computed.reduce((s, l) => s.add(l.laborAmount), new Decimal(0));
  const valid = lines.length > 0 && Object.keys(errors).length === 0 && globalErrors.length === 0;
  return { computed, errors, globalErrors, totalGrams, totalPieces, laborTotal, balanceBefore, balanceAfter, outOfRange: anyOutOfRange, valid };
}

/** Formato de pesos colombianos sin decimales: $1.234.000 */
export function formatCOP(v: Decimal.Value): string {
  return new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0, minimumFractionDigits: 0 })
    .format(new Decimal(v).toNumber())
    .replace(/\s/g, "");
}

export const ORDER_STATUS = {
  PENDIENTE: "Pendiente",
  EN_PRODUCCION: "En producción",
  LISTO: "Listo",
  ENTREGADO_PARCIAL: "Entregado parcialmente",
  ENTREGADO: "Entregado",
  CANCELADO: "Cancelado",
} as const;
export type OrderStatus = keyof typeof ORDER_STATUS;
export const ORDER_STAGES = ["PENDIENTE", "EN_PRODUCCION", "LISTO"] as const;

/** Estado del pedido a partir de su etapa manual y de lo entregado por ítem. */
export function orderStatusFrom(stage: string, cancelled: boolean, items: { quantity: number; deliveredQty: number }[]): OrderStatus {
  if (cancelled) return "CANCELADO";
  const delivered = items.reduce((s, i) => s + Math.min(i.deliveredQty, i.quantity), 0);
  const ordered = items.reduce((s, i) => s + i.quantity, 0);
  if (ordered > 0 && delivered >= ordered) return "ENTREGADO";
  if (delivered > 0) return "ENTREGADO_PARCIAL";
  return (ORDER_STAGES as readonly string[]).includes(stage) ? (stage as OrderStatus) : "PENDIENTE";
}

export function orderNumber(n: number) {
  return `PE-${String(n).padStart(6, "0")}`;
}
export function deliveryNumber(n: number) {
  return `EN-${String(n).padStart(6, "0")}`;
}

/** Una recepción confirmada vigente, en orden de llegada. */
export interface ReceiptLot {
  number: string;
  pureGrams: Decimal.Value;
  committedGrams: Decimal.Value;
}

/**
 * Recepción de donde sale el oro de la próxima entrega: las entregas gastan las recepciones en orden de llegada
 * (la más antigua primero). `delivered` = gramos ya entregados (netos de reversiones). Sin saldo en ninguna, null.
 */
export function sourceReceipt(lots: ReceiptLot[], delivered: Decimal.Value): (ReceiptLot & { remaining: Decimal }) | null {
  let used = new Decimal(delivered);
  for (const l of lots) {
    const c = new Decimal(l.committedGrams);
    if (used.lt(c)) return { ...l, remaining: c.sub(used) };
    used = used.sub(c);
  }
  return null;
}
