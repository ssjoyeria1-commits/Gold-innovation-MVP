import "server-only";
import Decimal from "decimal.js";
import { z } from "zod";
import { db } from "@/lib/db";
import type { RateInfo } from "@/domain/deliveries";
import { parseCOP } from "@/domain/deliveries";
import { parseDecimalInput } from "@/domain/receipts";

type Tx = Parameters<Parameters<typeof db.$transaction>[0]>[0];

export class LaborError extends Error {
  constructor(message: string, public fieldErrors?: Record<string, string>) {
    super(message);
    this.name = "LaborError";
  }
}

/** Categorías con su tarifa vigente (última versión) y el historial de versiones. */
export async function laborTable(opts: { includeInactive?: boolean } = {}) {
  const cats = await db.laborCategory.findMany({
    where: opts.includeInactive ? {} : { active: true },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    include: { rates: { orderBy: { version: "desc" } } },
  });
  return cats.map((c) => ({ ...c, current: c.rates[0] ?? null }));
}

/** Tarifas vigentes por categoría activa, en el formato que usa el cálculo de entregas. */
export async function currentRates(tx: Tx | typeof db = db): Promise<Record<string, RateInfo>> {
  const cats = await tx.laborCategory.findMany({
    where: { active: true },
    include: { rates: { orderBy: { version: "desc" }, take: 1 } },
  });
  const out: Record<string, RateInfo> = {};
  for (const c of cats) {
    const r = c.rates[0];
    if (!r) continue;
    out[c.id] = {
      categoryName: c.name,
      ratePerGram: r.ratePerGram.toString(),
      version: r.version,
      minGrams: r.minGrams.toString(),
      maxGrams: r.maxGrams.toString(),
    };
  }
  return out;
}

const rateSchema = z.object({
  ratePerGram: z.string(),
  minGrams: z.string(),
  maxGrams: z.string(),
  note: z.string().trim().max(200).optional().nullable(),
});

function parseRate(input: z.infer<typeof rateSchema>) {
  const fieldErrors: Record<string, string> = {};
  const rate = parseCOP(input.ratePerGram);
  const min = parseDecimalInput(input.minGrams);
  const max = parseDecimalInput(input.maxGrams);
  if (!rate || rate.lte(0)) fieldErrors.ratePerGram = "Tarifa en pesos, entera y mayor que 0";
  if (!min || min.lt(0)) fieldErrors.minGrams = "Gramos mínimos válidos";
  if (!max || max.lte(0)) fieldErrors.maxGrams = "Gramos máximos válidos";
  if (min && max && min.gt(max)) fieldErrors.maxGrams = "El máximo debe ser mayor o igual al mínimo";
  if (Object.keys(fieldErrors).length) throw new LaborError("Revise la tarifa", fieldErrors);
  return { ratePerGram: rate!.toString(), minGrams: min!.toString(), maxGrams: max!.toString() };
}

/** Cambiar una tarifa crea una versión nueva; las entregas anteriores conservan la que usaron. */
export async function updateRate(categoryId: string, input: z.infer<typeof rateSchema>, userId: string | null) {
  const v = parseRate(rateSchema.parse(input));
  return db.$transaction(async (tx) => {
    const last = await tx.laborRate.findFirst({ where: { categoryId }, orderBy: { version: "desc" } });
    if (
      last &&
      new Decimal(last.ratePerGram.toString()).eq(v.ratePerGram) &&
      new Decimal(last.minGrams.toString()).eq(v.minGrams) &&
      new Decimal(last.maxGrams.toString()).eq(v.maxGrams)
    ) {
      return last; // sin cambios: no crea versión
    }
    const created = await tx.laborRate.create({
      data: { categoryId, version: (last?.version ?? 0) + 1, ...v, note: input.note || null },
    });
    await tx.auditLog.create({
      data: { entity: "LaborRate", entityId: categoryId, action: "EDITAR", userId, detail: JSON.stringify({ version: created.version, ...v }) },
    });
    return created;
  });
}

const categorySchema = z.object({
  name: z.string().trim().min(2, "Escriba el nombre").max(80),
  description: z.string().trim().max(160).optional().nullable(),
});

export async function createCategory(input: z.infer<typeof categorySchema> & z.infer<typeof rateSchema>, userId: string | null) {
  const c = categorySchema.safeParse(input);
  if (!c.success) throw new LaborError("Revise la categoría", { name: c.error.issues[0].message });
  const v = parseRate(input);
  const exists = await db.laborCategory.findUnique({ where: { name: c.data.name } });
  if (exists) throw new LaborError("Ya existe esa categoría", { name: "Ya existe una categoría con ese nombre" });
  const max = await db.laborCategory.aggregate({ _max: { sortOrder: true } });
  return db.$transaction(async (tx) => {
    const cat = await tx.laborCategory.create({
      data: {
        name: c.data.name,
        description: c.data.description || null,
        sortOrder: (max._max.sortOrder ?? 0) + 1,
        rates: { create: { version: 1, ...v, note: input.note || null } },
      },
    });
    await tx.auditLog.create({ data: { entity: "LaborCategory", entityId: cat.id, action: "CREAR", userId } });
    return cat;
  });
}

export async function setCategoryActive(categoryId: string, active: boolean, userId: string | null) {
  await db.laborCategory.update({ where: { id: categoryId }, data: { active } });
  await db.auditLog.create({ data: { entity: "LaborCategory", entityId: categoryId, action: active ? "RESTAURAR" : "ARCHIVAR", userId } });
}
