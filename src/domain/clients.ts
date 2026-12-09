/**
 * Reglas de clientes: validación de datos y normalización de teléfono.
 * Se ejecutan en el servidor antes de guardar.
 */
import { z } from "zod";

export const BUSINESS_LINES = {
  MANO_DE_OBRA: "Mano de obra",
  MAYORISTA: "Mayorista",
  AMBOS: "Ambas líneas",
} as const;
export type BusinessLine = keyof typeof BUSINESS_LINES;

export const ID_TYPES = {
  NIT: "NIT",
  CC: "Cédula de ciudadanía",
  CE: "Cédula de extranjería",
  PAS: "Pasaporte",
} as const;

export const CLIENT_STATUS = { ACTIVO: "Activo", ARCHIVADO: "Archivado" } as const;

/**
 * Normaliza un teléfono a solo dígitos con indicativo de país, listo para wa.me.
 * Un celular colombiano de 10 dígitos (3xx…) recibe el indicativo 57.
 * Devuelve null si queda vacío; lanza error si no parece un número válido.
 */
export function normalizePhone(raw: string | null | undefined): string | null {
  if (!raw || !raw.trim()) return null;
  let digits = raw.replace(/[^\d+]/g, "");
  if (digits.startsWith("+")) digits = digits.slice(1);
  digits = digits.replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.length === 10 && digits.startsWith("3")) digits = "57" + digits;
  if (digits.length < 8 || digits.length > 15) {
    throw new Error("Teléfono inválido: use 10 dígitos o el número con indicativo");
  }
  return digits;
}

/** Muestra un teléfono normalizado de forma legible: +57 310 555 0101. */
export function formatPhone(normalized: string | null | undefined): string {
  if (!normalized) return "";
  if (normalized.startsWith("57") && normalized.length === 12) {
    const n = normalized.slice(2);
    return `+57 ${n.slice(0, 3)} ${n.slice(3, 6)} ${n.slice(6)}`;
  }
  return `+${normalized}`;
}

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Máximo ${max} caracteres`)
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional();

export const clientInputSchema = z.object({
  name: z.string().trim().min(2, "Escriba el nombre o razón social").max(160, "Máximo 160 caracteres"),
  idType: z.enum(Object.keys(ID_TYPES) as [keyof typeof ID_TYPES, ...(keyof typeof ID_TYPES)[]], {
    message: "Elija el tipo de identificación",
  }),
  idNumber: z
    .string()
    .trim()
    .min(3, "Escriba la identificación")
    .max(30, "Máximo 30 caracteres")
    .transform((v) => v.replace(/\s+/g, "").toUpperCase()),
  phone: z
    .string()
    .trim()
    .optional()
    .nullable()
    .transform((v, ctx) => {
      try {
        return normalizePhone(v);
      } catch (e) {
        ctx.addIssue({ code: "custom", message: (e as Error).message });
        return z.NEVER;
      }
    }),
  email: z
    .string()
    .trim()
    .optional()
    .nullable()
    .transform((v) => (v ? v.toLowerCase() : null))
    .refine((v) => v === null || z.email().safeParse(v).success, "Correo inválido"),
  address: optionalText(200),
  city: optionalText(80),
  businessLine: z.enum(["MANO_DE_OBRA", "MAYORISTA", "AMBOS"], { message: "Elija la línea de negocio" }),
  notes: optionalText(1000),
});

export type ClientInput = z.output<typeof clientInputSchema>;

/** Convierte un FormData en un objeto plano para validar. */
export function formToClientInput(form: FormData) {
  const get = (k: string) => {
    const v = form.get(k);
    return typeof v === "string" ? v : null;
  };
  return {
    name: get("name") ?? "",
    idType: get("idType") ?? "",
    idNumber: get("idNumber") ?? "",
    phone: get("phone"),
    email: get("email"),
    address: get("address"),
    city: get("city"),
    businessLine: get("businessLine") ?? "",
    notes: get("notes"),
  };
}

/** Siguiente consecutivo legible de cliente: CL-0001, CL-0002… */
export function nextClientCode(lastCode: string | null | undefined): string {
  const n = lastCode ? Number(lastCode.replace(/\D/g, "")) || 0 : 0;
  return `CL-${String(n + 1).padStart(4, "0")}`;
}
