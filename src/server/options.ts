import "server-only";
import { db } from "@/lib/db";

/** Clientes activos que pueden recibir oro (mano de obra o ambas líneas). */
export async function goldClientOptions() {
  const cs = await db.client.findMany({
    where: { status: "ACTIVO", businessLine: { in: ["MANO_DE_OBRA", "AMBOS"] } },
    orderBy: { name: "asc" },
    select: { id: true, name: true, code: true },
  });
  return cs.map((c) => ({ id: c.id, label: `${c.name} (${c.code})` }));
}

export async function userOptions() {
  const us = await db.user.findMany({ where: { active: true }, orderBy: { createdAt: "asc" } });
  return us.map((u) => ({ id: u.id, label: u.name }));
}

/** Todos los clientes (activos primero) para filtros de reportes. */
export async function allClientOptions() {
  const cs = await db.client.findMany({ orderBy: [{ status: "asc" }, { name: "asc" }], select: { id: true, name: true, code: true } });
  return cs.map((c) => ({ id: c.id, label: `${c.name} (${c.code})` }));
}
