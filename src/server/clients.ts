import "server-only";
import { db } from "@/lib/db";
import { clientInputSchema, nextClientCode, type ClientInput } from "@/domain/clients";
import type { Prisma } from "@/generated/prisma/client";

export type ClientFilter = { q?: string; status?: "ACTIVO" | "ARCHIVADO" | "TODOS"; line?: string };

/** Busca por nombre, identificación o teléfono. */
export async function listClients({ q, status = "ACTIVO", line }: ClientFilter = {}) {
  const where: Prisma.ClientWhereInput = {};
  if (status !== "TODOS") where.status = status;
  if (line === "MANO_DE_OBRA") where.businessLine = { in: ["MANO_DE_OBRA", "AMBOS"] };
  if (line === "MAYORISTA") where.businessLine = { in: ["MAYORISTA", "AMBOS"] };
  const term = q?.trim();
  if (term) {
    const digits = term.replace(/\D/g, "");
    const or: Prisma.ClientWhereInput[] = [
      { name: { contains: term } },
      { code: { contains: term.toUpperCase() } },
      { idNumber: { contains: term.replace(/\s+/g, "").toUpperCase() } },
    ];
    if (digits.length >= 3) or.push({ phone: { contains: digits } }, { idNumber: { contains: digits } });
    where.OR = or;
  }
  return db.client.findMany({ where, orderBy: [{ status: "asc" }, { name: "asc" }] });
}

export async function getClient(id: string) {
  return db.client.findUnique({ where: { id } });
}

export async function clientHistory(id: string) {
  return db.auditLog.findMany({ where: { entity: "Client", entityId: id }, orderBy: { createdAt: "desc" } });
}

export async function clientStats() {
  const [activos, archivados, porLinea] = await Promise.all([
    db.client.count({ where: { status: "ACTIVO" } }),
    db.client.count({ where: { status: "ARCHIVADO" } }),
    db.client.groupBy({ by: ["businessLine"], where: { status: "ACTIVO" }, _count: { _all: true } }),
  ]);
  const by = Object.fromEntries(porLinea.map((r) => [r.businessLine, r._count._all])) as Record<string, number>;
  return {
    activos,
    archivados,
    manoDeObra: (by.MANO_DE_OBRA ?? 0) + (by.AMBOS ?? 0),
    mayoristas: (by.MAYORISTA ?? 0) + (by.AMBOS ?? 0),
    ambas: by.AMBOS ?? 0,
  };
}

export async function recentClients(take = 5) {
  return db.client.findMany({ orderBy: { createdAt: "desc" }, take });
}

export class DuplicateIdError extends Error {}

function isUniqueViolation(e: unknown) {
  return typeof e === "object" && e !== null && "code" in e && (e as { code: string }).code === "P2002";
}

export async function createClient(input: unknown, userId?: string) {
  const data: ClientInput = clientInputSchema.parse(input);
  try {
    return await db.$transaction(async (tx) => {
      const last = await tx.client.findFirst({ orderBy: { code: "desc" }, select: { code: true } });
      const client = await tx.client.create({
        data: { ...data, code: nextClientCode(last?.code), createdById: userId },
      });
      await tx.auditLog.create({
        data: { entity: "Client", entityId: client.id, action: "CREAR", userId, detail: JSON.stringify(data) },
      });
      return client;
    });
  } catch (e) {
    if (isUniqueViolation(e)) throw new DuplicateIdError("Ya existe un cliente con esa identificación");
    throw e;
  }
}

export async function updateClient(id: string, input: unknown, userId?: string) {
  const data: ClientInput = clientInputSchema.parse(input);
  try {
    return await db.$transaction(async (tx) => {
      const before = await tx.client.findUniqueOrThrow({ where: { id } });
      const changes: Record<string, { antes: unknown; despues: unknown }> = {};
      for (const [k, v] of Object.entries(data)) {
        const prev = before[k as keyof typeof before];
        if ((prev ?? null) !== (v ?? null)) changes[k] = { antes: prev ?? null, despues: v ?? null };
      }
      const client = await tx.client.update({ where: { id }, data });
      if (Object.keys(changes).length > 0) {
        await tx.auditLog.create({
          data: { entity: "Client", entityId: id, action: "EDITAR", userId, detail: JSON.stringify(changes) },
        });
      }
      return client;
    });
  } catch (e) {
    if (isUniqueViolation(e)) throw new DuplicateIdError("Ya existe un cliente con esa identificación");
    throw e;
  }
}

/** Archivar no borra: el cliente y su historial se conservan y se puede restaurar. */
export async function setClientArchived(id: string, archived: boolean, userId?: string) {
  return db.$transaction(async (tx) => {
    const client = await tx.client.update({
      where: { id },
      data: { status: archived ? "ARCHIVADO" : "ACTIVO", archivedAt: archived ? new Date() : null },
    });
    await tx.auditLog.create({
      data: { entity: "Client", entityId: id, action: archived ? "ARCHIVAR" : "RESTAURAR", userId },
    });
    return client;
  });
}
