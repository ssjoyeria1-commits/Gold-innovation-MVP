import "server-only";
import Decimal from "decimal.js";
import { db } from "@/lib/db";
import { PROVISIONAL_COMMITMENT_RULE, STORED_DECIMALS } from "@/domain/grams";
import { computeLines, receiptDate, receiptHeaderSchema, receiptNumber, type RawLine } from "@/domain/receipts";
import { currentSetting } from "./settings";
import { ledgerBalance } from "./ledger";

type Tx = Parameters<Parameters<typeof db.$transaction>[0]>[0];

export class ReceiptError extends Error {
  constructor(
    message: string,
    public fieldErrors?: Record<string, string>,
    public lineErrors?: Record<number, Record<string, string>>,
  ) {
    super(message);
    this.name = "ReceiptError";
  }
}

export interface ReceiptInput {
  clientId: string;
  receivedAt: string;
  responsibleId: string;
  notes?: string | null;
  lines: RawLine[];
  idempotencyKey?: string | null;
}

type Rule = { factor: string; base: string; provisional: boolean };

/** Regla vigente de compromiso. Si no hay configuración guardada, usa la provisional del documento maestro. */
export async function currentRule() {
  const s = await currentSetting<Rule>("regla_compromiso");
  if (s) return { key: s.key, version: s.version, factor: s.data.factor, base: s.data.base, provisional: s.data.provisional };
  const r = PROVISIONAL_COMMITMENT_RULE;
  return { key: r.key, version: r.version, factor: r.factor, base: r.base, provisional: r.provisional };
}

const fix = (d: Decimal) => d.toDecimalPlaces(STORED_DECIMALS, Decimal.ROUND_HALF_UP).toString();

async function validate(input: ReceiptInput) {
  const header = receiptHeaderSchema.safeParse(input);
  const rule = await currentRule();
  const lines = computeLines(input.lines ?? [], rule.factor);
  const fieldErrors: Record<string, string> = {};
  if (!header.success) for (const i of header.error.issues) fieldErrors[String(i.path[0])] ??= i.message;
  if ((input.lines ?? []).length === 0) fieldErrors.lines = "Agregue al menos una partida";
  if (header.success) {
    const client = await db.client.findUnique({ where: { id: header.data.clientId } });
    if (!client) fieldErrors.clientId = "Cliente no encontrado";
    else if (client.status !== "ACTIVO") fieldErrors.clientId = "El cliente está archivado";
    else if (client.businessLine === "MAYORISTA") fieldErrors.clientId = "El cliente no es de mano de obra";
  }
  if (Object.keys(fieldErrors).length || !lines.valid || !header.success) {
    throw new ReceiptError("Revise los datos de la recepción", fieldErrors, lines.errors as Record<number, Record<string, string>>);
  }
  return { header: header.data, rule, lines };
}

function headerData(v: Awaited<ReturnType<typeof validate>>) {
  return {
    clientId: v.header.clientId,
    receivedAt: receiptDate(v.header.receivedAt),
    responsibleId: v.header.responsibleId,
    notes: v.header.notes,
    grossGrams: fix(v.lines.totals.gross),
    pureGrams: fix(v.lines.totals.pure),
    committedGrams: fix(v.lines.totals.committed),
  };
}

function itemsData(v: Awaited<ReturnType<typeof validate>>) {
  return v.lines.computed.map((l) => ({
    line: l.line,
    description: l.description,
    grossGrams: fix(l.grossGrams),
    fineness: l.fineness.toString(),
    finenessUnit: l.finenessUnit,
    purity: l.purity.toString(),
    pureGrams: fix(l.pureGrams),
    committedGrams: fix(l.committedGrams),
  }));
}

/** Confirma dentro de una transacción: congela la regla, asigna número y registra el compromiso. */
async function confirmInTx(tx: Tx, id: string, userId: string | null) {
  const rule = await currentRule();
  const r = await tx.goldReceipt.findUniqueOrThrow({ where: { id }, include: { items: true } });
  if (r.status !== "BORRADOR") return r; // ya confirmada: no se duplica nada
  // Recalcula desde las partidas guardadas con la regla vigente (la vista previa usa la misma función).
  const recomputed = computeLines(
    r.items.map((i) => ({ description: i.description, grossGrams: i.grossGrams.toString(), fineness: i.fineness.toString(), unit: i.finenessUnit })),
    rule.factor,
  );
  if (!recomputed.valid) throw new ReceiptError("Las partidas del borrador no son válidas");
  for (const l of recomputed.computed) {
    await tx.goldReceiptItem.update({
      where: { receiptId_line: { receiptId: id, line: l.line } },
      data: { purity: l.purity.toString(), pureGrams: fix(l.pureGrams), committedGrams: fix(l.committedGrams) },
    });
  }
  const count = await tx.goldReceipt.count({ where: { number: { not: null } } });
  const now = new Date();
  // updateMany con condición de estado: si otra petición confirmó primero, no cambia nada.
  const changed = await tx.goldReceipt.updateMany({
    where: { id, status: "BORRADOR" },
    data: {
      status: "CONFIRMADA",
      number: receiptNumber(count + 1),
      confirmedAt: now,
      ruleKey: rule.key,
      ruleVersion: rule.version,
      factor: rule.factor,
      ruleBase: rule.base,
      ruleProvisional: rule.provisional,
      grossGrams: fix(recomputed.totals.gross),
      pureGrams: fix(recomputed.totals.pure),
      committedGrams: fix(recomputed.totals.committed),
    },
  });
  if (changed.count === 1) {
    await tx.gramLedger.create({
      data: {
        clientId: r.clientId,
        type: "COMPROMISO",
        amount: fix(recomputed.totals.committed),
        sourceType: "RECEPCION",
        sourceId: id,
        receiptId: id,
        provisional: rule.provisional,
        occurredAt: r.receivedAt,
        userId,
      },
    });
    await tx.auditLog.create({ data: { entity: "GoldReceipt", entityId: id, action: "CONFIRMAR", userId } });
  }
  return tx.goldReceipt.findUniqueOrThrow({ where: { id } });
}

/** Crea una recepción como borrador o confirmada. Un reintento con la misma clave devuelve la misma recepción. */
export async function saveReceipt(input: ReceiptInput, opts: { confirm: boolean; draftId?: string | null }) {
  if (input.idempotencyKey && !opts.draftId) {
    const existing = await db.goldReceipt.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
    if (existing) return existing;
  }
  const v = await validate(input);
  const userId = v.header.responsibleId;
  return db.$transaction(async (tx) => {
    let id: string;
    if (opts.draftId) {
      const draft = await tx.goldReceipt.findUnique({ where: { id: opts.draftId } });
      if (!draft) throw new ReceiptError("La recepción no existe");
      if (draft.status !== "BORRADOR") return draft; // ya confirmada: no se modifica
      await tx.goldReceiptItem.deleteMany({ where: { receiptId: draft.id } });
      await tx.goldReceipt.update({ where: { id: draft.id }, data: { ...headerData(v), items: { create: itemsData(v) } } });
      await tx.auditLog.create({ data: { entity: "GoldReceipt", entityId: draft.id, action: "EDITAR", userId } });
      id = draft.id;
    } else {
      const created = await tx.goldReceipt.create({
        data: { ...headerData(v), idempotencyKey: input.idempotencyKey || null, items: { create: itemsData(v) } },
      });
      await tx.auditLog.create({ data: { entity: "GoldReceipt", entityId: created.id, action: "CREAR", userId } });
      id = created.id;
    }
    if (opts.confirm) return confirmInTx(tx, id, userId);
    return tx.goldReceipt.findUniqueOrThrow({ where: { id } });
  });
}

export async function confirmReceipt(id: string, userId: string | null) {
  return db.$transaction((tx) => confirmInTx(tx, id, userId));
}

/** Solo los borradores se pueden descartar: no han generado movimientos. */
export async function discardDraft(id: string) {
  const res = await db.goldReceipt.deleteMany({ where: { id, status: "BORRADOR" } });
  if (res.count === 0) throw new ReceiptError("Solo se pueden descartar borradores");
}

/**
 * Reversión autorizada: no borra nada. Agrega un movimiento negativo con motivo
 * y marca la recepción como revertida. Se bloquea si dejaría el saldo del cliente negativo.
 */
export async function reverseReceipt(id: string, reason: string, userId: string | null) {
  const motivo = reason.trim();
  if (motivo.length < 5) throw new ReceiptError("Escriba el motivo de la reversión", { reason: "Escriba el motivo (mínimo 5 caracteres)" });
  if (!userId) throw new ReceiptError("Elija quién autoriza", { userId: "Elija quién autoriza" });
  return db.$transaction(async (tx) => {
    const r = await tx.goldReceipt.findUniqueOrThrow({ where: { id } });
    if (r.status === "REVERTIDA") return r;
    if (r.status !== "CONFIRMADA") throw new ReceiptError("Solo se pueden revertir recepciones confirmadas");
    const original = await tx.gramLedger.findUniqueOrThrow({
      where: { sourceType_sourceId_type: { sourceType: "RECEPCION", sourceId: id, type: "COMPROMISO" } },
    });
    const balance = await ledgerBalance(r.clientId, tx);
    const after = balance.sub(new Decimal(original.amount.toString()));
    if (after.isNegative()) {
      throw new ReceiptError("No se puede revertir: el cliente ya recibió joyería contra este compromiso. Registre un ajuste autorizado.");
    }
    await tx.gramLedger.create({
      data: {
        clientId: r.clientId,
        type: "REVERSION",
        amount: new Decimal(original.amount.toString()).neg().toString(),
        sourceType: "RECEPCION",
        sourceId: id,
        receiptId: id,
        reversesId: original.id,
        reason: motivo,
        provisional: original.provisional,
        occurredAt: new Date(),
        userId,
      },
    });
    await tx.auditLog.create({ data: { entity: "GoldReceipt", entityId: id, action: "REVERTIR", userId, detail: JSON.stringify({ motivo }) } });
    return tx.goldReceipt.update({ where: { id }, data: { status: "REVERTIDA", reversedAt: new Date(), reversalReason: motivo } });
  });
}

export async function getReceipt(id: string) {
  return db.goldReceipt.findUnique({
    where: { id },
    include: {
      client: true,
      responsible: true,
      items: { orderBy: { line: "asc" } },
      ledger: { orderBy: { createdAt: "asc" }, include: { user: true } },
    },
  });
}

export async function listReceipts(filter: { status?: string; clientId?: string } = {}) {
  return db.goldReceipt.findMany({
    where: {
      ...(filter.status && filter.status !== "TODAS" ? { status: filter.status } : {}),
      ...(filter.clientId ? { clientId: filter.clientId } : {}),
    },
    include: { client: { select: { id: true, name: true, code: true } }, _count: { select: { items: true } } },
    orderBy: [{ receivedAt: "desc" }, { createdAt: "desc" }],
  });
}
