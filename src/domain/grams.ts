/**
 * Reglas de cálculo en gramos de Gold Innovation.
 *
 * Única fuente de las fórmulas: la vista previa y la confirmación usan estas
 * mismas funciones. Toda la aritmética es decimal exacta (decimal.js), nunca float.
 *
 * Estado de las reglas (ver DECISIONS.md):
 * - Conversión de ley: requisito confirmado.
 * - Factor 1,38 sobre gramos puros: HIPÓTESIS PROVISIONAL, pendiente de Gold Innovation.
 */
import Decimal from "decimal.js";

/** Decimales que se guardan en base de datos. */
export const STORED_DECIMALS = 6;
/** Decimales mínimos y máximos que se muestran (decisión de Simon, 09/12/2026). */
export const MIN_DISPLAY_DECIMALS = 1;
export const MAX_DISPLAY_DECIMALS = 3;

export type FinenessUnit = "MILESIMAS" | "PORCENTAJE" | "QUILATES";

/** Regla provisional del compromiso de entrega. Se guarda versionada en Setting. */
export const PROVISIONAL_COMMITMENT_RULE = {
  key: "regla_compromiso",
  version: 1,
  factor: "1.38",
  base: "GRAMOS_PUROS" as const,
  provisional: true,
  description: "Gramos de joyería comprometidos = gramos puros × 1,38 (hipótesis por confirmar)",
};

export class GoldRuleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GoldRuleError";
  }
}

const D = (v: Decimal.Value) => {
  try {
    const d = new Decimal(typeof v === "string" ? v.trim().replace(",", ".") : v);
    if (!d.isFinite()) throw new Error();
    return d;
  } catch {
    throw new GoldRuleError(`Valor numérico inválido: ${String(v)}`);
  }
};

/** Pureza (0 < p ≤ 1) a partir de la ley y su unidad. */
export function purityFrom(fineness: Decimal.Value, unit: FinenessUnit): Decimal {
  const f = D(fineness);
  let p: Decimal;
  switch (unit) {
    case "MILESIMAS":
      p = f.div(1000);
      break;
    case "PORCENTAJE":
      p = f.div(100);
      break;
    case "QUILATES":
      p = f.div(24);
      break;
    default:
      throw new GoldRuleError(`Unidad de ley desconocida: ${String(unit)}`);
  }
  if (p.lte(0) || p.gt(1)) {
    throw new GoldRuleError("La pureza debe ser mayor que 0 y menor o igual a 1");
  }
  return p;
}

/** Gramos de oro puro = peso bruto × pureza. */
export function pureGrams(grossGrams: Decimal.Value, purity: Decimal.Value): Decimal {
  const g = D(grossGrams);
  const p = D(purity);
  if (g.lte(0)) throw new GoldRuleError("El peso bruto debe ser mayor que 0");
  if (p.lte(0) || p.gt(1)) throw new GoldRuleError("La pureza debe ser mayor que 0 y menor o igual a 1");
  return g.mul(p).toDecimalPlaces(STORED_DECIMALS, Decimal.ROUND_HALF_UP);
}

/** Gramos de joyería comprometidos = gramos puros × factor (provisional 1,38). */
export function committedGrams(
  pure: Decimal.Value,
  factor: Decimal.Value = PROVISIONAL_COMMITMENT_RULE.factor,
): Decimal {
  const p = D(pure);
  const f = D(factor);
  if (p.lte(0)) throw new GoldRuleError("Los gramos puros deben ser mayores que 0");
  if (f.lte(0)) throw new GoldRuleError("El factor debe ser mayor que 0");
  return p.mul(f).toDecimalPlaces(STORED_DECIMALS, Decimal.ROUND_HALF_UP);
}

/** Una partida de una recepción: peso bruto y ley con su unidad. */
export interface ReceiptLine {
  grossGrams: Decimal.Value;
  fineness: Decimal.Value;
  unit: FinenessUnit;
}

/** Totales de una recepción multipartida (para la Fase 2). */
export function receiptTotals(lines: ReceiptLine[], factor: Decimal.Value = PROVISIONAL_COMMITMENT_RULE.factor) {
  if (lines.length === 0) throw new GoldRuleError("La recepción necesita al menos una partida");
  let gross = new Decimal(0);
  let pure = new Decimal(0);
  for (const l of lines) {
    gross = gross.add(D(l.grossGrams));
    pure = pure.add(pureGrams(l.grossGrams, purityFrom(l.fineness, l.unit)));
  }
  return { gross, pure, committed: committedGrams(pure, factor) };
}

/**
 * Formato de gramos para pantalla y documentos (es-CO):
 * mínimo 1 decimal, más solo si el valor los tiene, hasta 3.
 * 75 → "75,0"; 38.5 → "38,5"; 99.36 → "99,36"; 1234.5678 → "1.234,568".
 */
export function formatGrams(value: Decimal.Value, withUnit = true): string {
  const d = D(value).toDecimalPlaces(MAX_DISPLAY_DECIMALS, Decimal.ROUND_HALF_UP);
  const [, frac = ""] = d.abs().toFixed(MAX_DISPLAY_DECIMALS).split(".");
  const significant = frac.replace(/0+$/, "").length;
  const decimals = Math.max(MIN_DISPLAY_DECIMALS, significant);
  const text = new Intl.NumberFormat("es-CO", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(d.toNumber());
  return withUnit ? `${text} g` : text;
}
