/**
 * Validación de recepciones de oro (puro, sin base de datos).
 * La usa el servidor al guardar y el formulario para la vista previa.
 */
import Decimal from "decimal.js";
import { z } from "zod";
import { committedGrams, GoldRuleError, pureGrams, purityFrom, STORED_DECIMALS, type FinenessUnit } from "./grams";

export const FINENESS_UNITS: Record<FinenessUnit, string> = {
  MILESIMAS: "Milésimas",
  PORCENTAJE: "Porcentaje",
  QUILATES: "Quilates",
};

export const RECEIPT_STATUS = {
  BORRADOR: "Borrador",
  CONFIRMADA: "Confirmada",
  REVERTIDA: "Revertida",
} as const;
export type ReceiptStatus = keyof typeof RECEIPT_STATUS;

export interface RawLine {
  description?: string | null;
  grossGrams: string;
  fineness: string;
  unit: string;
}

export interface ComputedLine {
  line: number;
  description: string | null;
  grossGrams: Decimal;
  fineness: Decimal;
  finenessUnit: FinenessUnit;
  purity: Decimal;
  pureGrams: Decimal;
  committedGrams: Decimal;
}

export type LineErrors = Partial<Record<"grossGrams" | "fineness" | "unit", string>>;

const num = (v: string) => new Decimal(v.trim().replace(/\./g, (m, i, s) => (s.includes(",") ? "" : m)).replace(",", "."));

/** Interpreta un número escrito en es-CO ("1.234,5") o con punto decimal ("1234.5"). */
export function parseDecimalInput(v: string | null | undefined): Decimal | null {
  if (v == null || !v.trim()) return null;
  try {
    const d = num(v);
    return d.isFinite() ? d : null;
  } catch {
    return null;
  }
}

/**
 * Calcula cada partida con las reglas de grams.ts.
 * Devuelve las partidas calculadas y los errores por partida; nunca calcula una partida inválida.
 */
export function computeLines(lines: RawLine[], factor: Decimal.Value) {
  const computed: ComputedLine[] = [];
  const errors: Record<number, LineErrors> = {};
  lines.forEach((l, i) => {
    const e: LineErrors = {};
    const gross = parseDecimalInput(l.grossGrams);
    const fin = parseDecimalInput(l.fineness);
    const unit = l.unit as FinenessUnit;
    if (!gross) e.grossGrams = "Escriba el peso en gramos";
    else if (gross.lte(0)) e.grossGrams = "El peso debe ser mayor que 0";
    else if (gross.decimalPlaces() > STORED_DECIMALS) e.grossGrams = `Máximo ${STORED_DECIMALS} decimales`;
    if (!(unit in FINENESS_UNITS)) e.unit = "Elija la unidad de ley";
    if (!fin) e.fineness = "Escriba la ley";
    let purity: Decimal | null = null;
    if (fin && !e.unit) {
      try {
        purity = purityFrom(fin, unit);
      } catch (err) {
        e.fineness = err instanceof GoldRuleError ? "Ley fuera de rango: la pureza debe ser mayor que 0 y hasta 100 %" : "Ley inválida";
      }
    }
    if (Object.keys(e).length > 0 || !gross || !fin || !purity) {
      errors[i] = e;
      return;
    }
    const pure = pureGrams(gross, purity);
    computed.push({
      line: i + 1,
      description: l.description?.trim() || null,
      grossGrams: gross,
      fineness: fin,
      finenessUnit: unit,
      purity: purity.toDecimalPlaces(10),
      pureGrams: pure,
      committedGrams: committedGrams(pure, factor),
    });
  });
  const totals = computed.reduce(
    (t, l) => ({ gross: t.gross.add(l.grossGrams), pure: t.pure.add(l.pureGrams), committed: t.committed.add(l.committedGrams) }),
    { gross: new Decimal(0), pure: new Decimal(0), committed: new Decimal(0) },
  );
  return { computed, errors, totals, valid: lines.length > 0 && Object.keys(errors).length === 0 };
}

export const receiptHeaderSchema = z.object({
  clientId: z.string().min(1, "Elija el cliente"),
  receivedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida"),
  responsibleId: z.string().min(1, "Elija el responsable"),
  notes: z
    .string()
    .trim()
    .max(1000)
    .optional()
    .nullable()
    .transform((v) => v || null),
});

/** Fecha de recepción (AAAA-MM-DD) a mediodía de Colombia, para que nunca cambie de día al mostrarla. */
export function receiptDate(ymd: string): Date {
  return new Date(`${ymd}T12:00:00-05:00`);
}

/** Hoy en Colombia como AAAA-MM-DD. */
export function todayBogota(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota" }).format(now);
}

export function receiptNumber(n: number) {
  return `RC-${String(n).padStart(6, "0")}`;
}
