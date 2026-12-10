/**
 * Reglas de la línea mayorista (puras, sin base de datos). Las usan el formulario y el servidor.
 *
 * - Todo en pesos colombianos enteros (COP). Sin IVA, descuentos automáticos ni precio por gramo (D-03).
 * - Total de la venta = Σ cantidad × precio acordado por pieza.
 * - Saldo por cobrar = total − abonos vigentes. Un abono no puede superar el saldo (sin saldos a favor).
 * - Nada de esto toca la cuenta en gramos (D-21).
 */
import Decimal from "decimal.js";
import { parseCOP } from "./deliveries";

export { formatCOP, parseCOP } from "./deliveries";

export const productCode = (n: number) => `PR-${String(n).padStart(4, "0")}`;
export const saleNumber = (n: number) => `VM-${String(n).padStart(6, "0")}`;
export const paymentNumber = (n: number) => `AB-${String(n).padStart(6, "0")}`;
export const dispatchNumber = (n: number) => `DM-${String(n).padStart(6, "0")}`;

export const PAYMENT_METHODS = {
  EFECTIVO: "Efectivo",
  TRANSFERENCIA: "Transferencia",
  CONSIGNACION: "Consignación",
  OTRO: "Otro",
} as const;
export type PaymentMethod = keyof typeof PAYMENT_METHODS;

export const PAYMENT_STATUS = { PENDIENTE: "Sin abonos", ABONADA: "Con abonos", PAGADA: "Pagada", ANULADA: "Anulada" } as const;
export type PaymentStatus = keyof typeof PAYMENT_STATUS;

export const DISPATCH_STATUS = { PENDIENTE: "Por despachar", PARCIAL: "Despacho parcial", DESPACHADA: "Despachada", ANULADA: "Anulada" } as const;
export type DispatchStatus = keyof typeof DISPATCH_STATUS;

export interface RawSaleLine {
  productId: string;
  quantity: string;
  unitPrice: string;
}

export interface CatalogProduct {
  id: string;
  reference: string;
  name: string;
  price: string;
  active: boolean;
}

export type SaleLineErrors = Partial<Record<"productId" | "quantity" | "unitPrice", string>>;

export interface ComputedSaleLine {
  line: number;
  productId: string;
  reference: string;
  name: string;
  quantity: number;
  catalogPrice: Decimal;
  unitPrice: Decimal;
  subtotal: Decimal;
  priceChanged: boolean;
}

/** Calcula las líneas y el total de una venta. El precio acordado puede diferir del catálogo (se avisa, no se bloquea). */
export function computeSale(lines: RawSaleLine[], products: Record<string, CatalogProduct>) {
  const errors: Record<number, SaleLineErrors> = {};
  const computed: ComputedSaleLine[] = [];
  lines.forEach((raw, i) => {
    const e: SaleLineErrors = {};
    const p = products[raw.productId];
    if (!p) e.productId = "Elija el producto";
    else if (!p.active) e.productId = "Producto inactivo";
    const q = Number(String(raw.quantity ?? "").trim());
    if (!Number.isInteger(q) || q <= 0) e.quantity = "Cantidad entera mayor que 0";
    const price = parseCOP(raw.unitPrice);
    if (!price || price.lte(0)) e.unitPrice = "Precio en pesos, sin decimales";
    if (Object.keys(e).length) {
      errors[i] = e;
      return;
    }
    const catalogPrice = new Decimal(p!.price);
    computed.push({
      line: i + 1,
      productId: p!.id,
      reference: p!.reference,
      name: p!.name,
      quantity: q,
      catalogPrice,
      unitPrice: price!,
      subtotal: price!.mul(q),
      priceChanged: !price!.eq(catalogPrice),
    });
  });
  const total = computed.reduce((s, l) => s.add(l.subtotal), new Decimal(0));
  const pieces = computed.reduce((s, l) => s + l.quantity, 0);
  const globalErrors: string[] = [];
  if (lines.length === 0) globalErrors.push("Agregue al menos un producto");
  const valid = globalErrors.length === 0 && Object.keys(errors).length === 0;
  return { computed, errors, globalErrors, total, pieces, valid };
}

/** Pagado y saldo de una venta a partir de sus abonos vigentes. */
export function saleBalance(total: Decimal.Value, payments: { amount: Decimal.Value; status: string }[]) {
  const t = new Decimal(total);
  const paid = payments.filter((p) => p.status === "VIGENTE").reduce((s, p) => s.add(p.amount), new Decimal(0));
  return { total: t, paid, balance: t.sub(paid) };
}

export function paymentStatusFrom(saleStatus: string, total: Decimal.Value, paid: Decimal.Value): PaymentStatus {
  if (saleStatus === "ANULADA") return "ANULADA";
  const p = new Decimal(paid);
  if (p.gte(total)) return "PAGADA";
  return p.gt(0) ? "ABONADA" : "PENDIENTE";
}

export function dispatchStatusFrom(saleStatus: string, items: { quantity: number; dispatchedQty: number }[]): DispatchStatus {
  if (saleStatus === "ANULADA") return "ANULADA";
  const sold = items.reduce((s, i) => s + i.quantity, 0);
  const sent = items.reduce((s, i) => s + Math.min(i.dispatchedQty, i.quantity), 0);
  if (sold > 0 && sent >= sold) return "DESPACHADA";
  return sent > 0 ? "PARCIAL" : "PENDIENTE";
}

/** Valida un abono contra el saldo del momento. Devuelve el monto o un mensaje de error. */
export function validatePayment(raw: string, balance: Decimal.Value): { amount: Decimal } | { error: string } {
  const amount = parseCOP(raw);
  if (!amount || amount.lte(0)) return { error: "Escriba el valor en pesos, sin decimales" };
  const b = new Decimal(balance);
  if (b.lte(0)) return { error: "La venta ya está pagada" };
  if (amount.gt(b)) return { error: `El abono supera el saldo por cobrar. Máximo ${new Intl.NumberFormat("es-CO").format(b.toNumber())}` };
  return { amount };
}

/** Valida un despacho: cantidades enteras, al menos una pieza, sin superar lo pendiente por línea. */
export function validateDispatch(
  quantities: Record<string, string>,
  pending: Record<string, number>,
): { lines: { saleItemId: string; quantity: number }[]; errors: Record<string, string>; error?: string } {
  const errors: Record<string, string> = {};
  const lines: { saleItemId: string; quantity: number }[] = [];
  for (const [id, raw] of Object.entries(quantities)) {
    const s = String(raw ?? "").trim();
    if (s === "" || s === "0") continue;
    const q = Number(s);
    if (!(id in pending)) errors[id] = "Línea no encontrada";
    else if (!Number.isInteger(q) || q < 0) errors[id] = "Cantidad entera";
    else if (q > pending[id]) errors[id] = `Máximo ${pending[id]}`;
    else lines.push({ saleItemId: id, quantity: q });
  }
  if (Object.keys(errors).length) return { lines, errors, error: "Revise las cantidades a despachar" };
  if (lines.length === 0) return { lines, errors, error: "Escriba cuántas piezas despacha" };
  return { lines, errors };
}
