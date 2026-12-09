import { db } from "@/lib/db";

/** Vacía la base de pruebas en orden de dependencias. */
export async function resetDb() {
  await db.gramLedger.deleteMany({ where: { reversesId: { not: null } } });
  await db.gramLedger.deleteMany();
  await db.deliveryDocument.deleteMany();
  await db.deliveryItem.deleteMany();
  await db.delivery.deleteMany();
  await db.orderItem.deleteMany();
  await db.order.deleteMany();
  await db.laborRate.deleteMany();
  await db.laborCategory.deleteMany();
  await db.goldReceipt.deleteMany();
  await db.auditLog.deleteMany();
  await db.client.deleteMany();
  await db.user.deleteMany();
}
