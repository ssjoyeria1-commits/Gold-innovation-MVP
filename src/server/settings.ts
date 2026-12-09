import "server-only";
import { db } from "@/lib/db";

/** Devuelve la versión vigente (la más alta) de una configuración. */
export async function currentSetting<T = unknown>(key: string) {
  const s = await db.setting.findFirst({ where: { key }, orderBy: { version: "desc" } });
  return s ? { ...s, data: JSON.parse(s.value) as T } : null;
}
