/**
 * Emisión del comprobante (sin "server-only" para que también la use la semilla de datos).
 * Solo usa la transacción que recibe: no importa otros servicios del servidor.
 */
import type { Prisma } from "@/generated/prisma/client";
import { checksumOf, documentNumber, type DocumentSnapshot } from "@/domain/documents";
import { orderStatusFrom } from "@/domain/deliveries";
import { PROVISIONAL_COMMITMENT_RULE } from "@/domain/grams";

type Tx = Prisma.TransactionClient;
const PENDING = "Pendiente de confirmar";

type Empresa = { nombre?: string; razonSocial?: string; nit?: string; direccion?: string; telefono?: string; desde?: number };

/**
 * Emite el comprobante de una entrega dentro de la transacción indicada.
 * Idempotente: si ya existe, lo devuelve sin cambiar nada (mismo consecutivo, mismo contenido).
 */
export async function issueDocumentInTx(tx: Tx, deliveryId: string) {
  const existing = await tx.deliveryDocument.findUnique({ where: { deliveryId } });
  if (existing) return existing;
  const d = await tx.delivery.findUniqueOrThrow({
    where: { id: deliveryId },
    include: {
      client: true,
      responsible: true,
      items: { orderBy: { line: "asc" }, include: { orderItem: { include: { order: true } } } },
    },
  });
  const empresaRow = await tx.setting.findFirst({ where: { key: "empresa" }, orderBy: { version: "desc" } });
  const empresa = (empresaRow ? JSON.parse(empresaRow.value) : {}) as Empresa;
  const ruleRow = await tx.setting.findFirst({ where: { key: "regla_compromiso" }, orderBy: { version: "desc" } });
  const rule = ruleRow ? (JSON.parse(ruleRow.value) as { factor: string; provisional: boolean }) : { factor: PROVISIONAL_COMMITMENT_RULE.factor, provisional: true };

  // Pedidos asociados, con su avance al momento de emitir.
  const orderIds = [...new Set(d.items.filter((i) => i.orderItem).map((i) => i.orderItem!.orderId))];
  const orders = orderIds.length
    ? await tx.order.findMany({ where: { id: { in: orderIds } }, include: { items: { orderBy: { line: "asc" }, include: { category: true } } }, orderBy: { number: "asc" } })
    : [];
  const itemIds = orders.flatMap((o) => o.items.map((i) => i.id));
  const deliveredRows = itemIds.length
    ? await tx.deliveryItem.findMany({ where: { orderItemId: { in: itemIds }, delivery: { status: "CONFIRMADA" } }, select: { orderItemId: true, quantity: true } })
    : [];
  const delivered = new Map<string, { qty: number }>();
  for (const r of deliveredRows) delivered.set(r.orderItemId!, { qty: (delivered.get(r.orderItemId!)?.qty ?? 0) + r.quantity });

  const count = await tx.deliveryDocument.count();
  const number = documentNumber(count + 1);
  const issuedAt = new Date();
  const snapshot: DocumentSnapshot = {
    version: 1,
    number,
    issuedAt: issuedAt.toISOString(),
    empresa: {
      nombre: empresa.nombre || "Gold Innovation",
      razonSocial: empresa.razonSocial || PENDING,
      nit: empresa.nit || PENDING,
      direccion: empresa.direccion || PENDING,
      telefono: empresa.telefono || PENDING,
      desde: empresa.desde ?? null,
    },
    cliente: {
      code: d.client.code,
      name: d.client.name,
      idType: d.client.idType,
      idNumber: d.client.idNumber,
      phone: d.client.phone,
      city: d.client.city,
      address: d.client.address,
    },
    entrega: { number: d.number, deliveredAt: d.deliveredAt.toISOString(), responsible: d.responsible?.name ?? null, notes: d.notes },
    lineas: d.items.map((i) => ({
      line: i.line,
      categoryName: i.categoryName,
      reference: i.reference,
      description: i.description,
      quantity: i.quantity,
      weighMode: i.weighMode,
      unitGrams: i.unitGrams?.toString() ?? null,
      totalGrams: i.totalGrams.toString(),
      fineness: i.fineness,
      rateApplied: i.rateApplied.toString(),
      rateSource: i.rateSource,
      rateVersion: i.rateVersion,
      laborAmount: i.laborAmount.toString(),
      orderNumber: i.orderItem?.order.number ?? null,
    })),
    pedidos: orders.map((o) => {
      const items = o.items.map((i) => {
        const dq = Math.min(delivered.get(i.id)?.qty ?? 0, i.quantity);
        return { categoryName: i.category.name, reference: i.reference, quantity: i.quantity, delivered: dq, pending: i.quantity - dq };
      });
      return { number: o.number, status: orderStatusFrom(o.stage, !!o.cancelledAt, items.map((i) => ({ quantity: i.quantity, deliveredQty: i.delivered }))), items };
    }),
    totales: {
      pieces: d.totalPieces,
      grams: d.totalGrams.toString(),
      labor: d.laborTotal.toString(),
      balanceBefore: d.balanceBefore.toString(),
      balanceAfter: d.balanceAfter.toString(),
      rateInRange: d.rateInRange,
      rangeReceipt: d.rangeReceipt,
      rangePureGrams: d.rangePureGrams?.toString() ?? null,
    },
    regla: { factor: rule.factor, provisional: rule.provisional },
  };
  const doc = await tx.deliveryDocument.create({
    data: { number, deliveryId, issuedAt, snapshot: JSON.stringify(snapshot), checksum: checksumOf(snapshot) },
  });
  await tx.auditLog.create({ data: { entity: "DeliveryDocument", entityId: doc.id, action: "EMITIR", userId: d.responsibleId, detail: JSON.stringify({ number, entrega: d.number }) } });
  return doc;
}

