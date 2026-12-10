/**
 * Datos semilla FICTICIOS para la demostración. Ningún dato corresponde a personas o empresas reales.
 * Es idempotente: se puede ejecutar varias veces sin duplicar registros ni borrar datos existentes.
 */
import "dotenv/config";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "../src/generated/prisma/client";
import { computeLines, receiptDate, receiptNumber } from "../src/domain/receipts";
import { computeDelivery, deliveryNumber, orderNumber } from "../src/domain/deliveries";
import { DEFAULT_LABOR_TABLE, LABOR_RANGE } from "../src/domain/labor";
import { issueDocumentInTx } from "../src/server/document-issue";
import { computeSale, dispatchNumber, paymentNumber, productCode, saleNumber } from "../src/domain/wholesale";

const db = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: process.env.DATABASE_URL! }) });

const settings = [
  {
    key: "empresa",
    value: {
      nombre: "Gold Innovation",
      razonSocial: "Pendiente de confirmar",
      nit: "Pendiente de confirmar",
      direccion: "Pendiente de confirmar",
      telefono: "Pendiente de confirmar",
      desde: 2009,
    },
    note: "Datos comerciales por confirmar con Gold Innovation",
  },
  {
    key: "regla_compromiso",
    value: {
      factor: "1.38",
      base: "GRAMOS_PUROS",
      provisional: true,
      descripcion: "Gramos de joyería comprometidos = gramos puros × 1,38 (hipótesis por confirmar)",
    },
    note: "Regla provisional del documento maestro, sección 3.2",
  },
  {
    key: "formato_gramos",
    value: { decimalesGuardados: 6, decimalesMinimos: 1, decimalesMaximos: 3 },
    note: "Decisión de Simon, 09/12/2026",
  },
];

const users = [
  { name: "Administración (demo)", email: "admin@demo.local", role: "ADMIN" },
  { name: "Operador de taller (demo)", email: "operador@demo.local", role: "OPERADOR" },
];

const clients = [
  { code: "CL-0001", name: "Joyería Aurora S.A.S.", idType: "NIT", idNumber: "900000001-1", phone: "573105550101", email: "compras@aurora.example", city: "Medellín", address: "Calle 10 # 40-20, local 105", businessLine: "AMBOS", notes: "Cliente ficticio del guion comercial." },
  { code: "CL-0002", name: "Taller Esmeralda", idType: "NIT", idNumber: "900000002-2", phone: "573155550102", email: "taller@esmeralda.example", city: "Bogotá", address: "Carrera 7 # 12-30, oficina 402", businessLine: "MANO_DE_OBRA", notes: null },
  { code: "CL-0003", name: "Orfebrería Santa Fe", idType: "NIT", idNumber: "900000003-3", phone: "573205550103", email: null, city: "Bogotá", address: null, businessLine: "MANO_DE_OBRA", notes: "Prefiere entregas los viernes." },
  { code: "CL-0004", name: "Distribuidora Brillo del Caribe", idType: "NIT", idNumber: "900000004-4", phone: "573005550104", email: "pedidos@brillocaribe.example", city: "Barranquilla", address: "Vía 40 # 75-10, bodega 3", businessLine: "MAYORISTA", notes: null },
  { code: "CL-0005", name: "María Fernanda Restrepo", idType: "CC", idNumber: "1000000005", phone: "573125550105", email: null, city: "Cali", address: null, businessLine: "MANO_DE_OBRA", notes: "Cliente ficticio persona natural." },
  { code: "CL-0006", name: "Joyas del Eje Mayoristas", idType: "NIT", idNumber: "900000006-6", phone: "573185550106", email: "ventas@joyaseje.example", city: "Pereira", address: null, businessLine: "AMBOS", notes: null },
];

async function main() {
  for (const s of settings) {
    const existing = await db.setting.findFirst({ where: { key: s.key } });
    if (!existing) {
      await db.setting.create({ data: { key: s.key, version: 1, value: JSON.stringify(s.value), note: s.note } });
    }
  }
  const admin = await db.user.upsert({ where: { email: users[0].email }, update: {}, create: users[0] });
  await db.user.upsert({ where: { email: users[1].email }, update: {}, create: users[1] });
  for (const c of clients) {
    const exists = await db.client.findUnique({ where: { idNumber: c.idNumber } });
    if (exists) continue;
    const created = await db.client.create({ data: { ...c, createdById: admin.id } });
    await db.auditLog.create({
      data: { entity: "Client", entityId: created.id, action: "CREAR", userId: admin.id, detail: JSON.stringify({ origen: "datos semilla" }) },
    });
  }
  // Recepciones confirmadas de ejemplo, todas de al menos 80 g de oro puro (recepción mínima).
  // Joyería Aurora queda sin recepciones para el guion en vivo.
  const demoReceipts = [
    { key: "seed-rc-1", idNumber: "900000002-2", date: "2026-12-01", lines: [
      { description: "Lingote", grossGrams: "70", fineness: "1000", unit: "MILESIMAS" },
      { description: "Chatarra 18k", grossGrams: "20", fineness: "750", unit: "MILESIMAS" },
    ] },
    { key: "seed-rc-2", idNumber: "900000003-3", date: "2026-12-04", lines: [
      { description: "Cadenas usadas", grossGrams: "100", fineness: "900", unit: "MILESIMAS" },
    ] },
    { key: "seed-rc-3", idNumber: "1000000005", date: "2026-12-06", lines: [
      { description: "Anillos 14k", grossGrams: "140", fineness: "14", unit: "QUILATES" },
    ] },
    // Segunda recepción de Santa Fe: cubre sus pedidos abiertos (incluido el que ya está separado).
    { key: "seed-rc-4", idNumber: "900000003-3", date: "2026-12-08", lines: [
      { description: "Lingote", grossGrams: "85", fineness: "1000", unit: "MILESIMAS" },
    ] },
  ];
  const rule = { factor: "1.38", version: 1 };
  for (const d of demoReceipts) {
    if (await db.goldReceipt.findUnique({ where: { idempotencyKey: d.key } })) continue;
    const client = await db.client.findUnique({ where: { idNumber: d.idNumber } });
    if (!client) continue;
    const calc = computeLines(d.lines, rule.factor);
    const number = receiptNumber((await db.goldReceipt.count({ where: { number: { not: null } } })) + 1);
    const r = await db.goldReceipt.create({
      data: {
        clientId: client.id, status: "CONFIRMADA", number, receivedAt: receiptDate(d.date), responsibleId: admin.id,
        idempotencyKey: d.key, confirmedAt: receiptDate(d.date), ruleKey: "regla_compromiso", ruleVersion: rule.version,
        factor: rule.factor, ruleBase: "GRAMOS_PUROS", ruleProvisional: true, notes: "Datos de ejemplo",
        grossGrams: calc.totals.gross.toString(), pureGrams: calc.totals.pure.toString(), committedGrams: calc.totals.committed.toString(),
        items: { create: calc.computed.map((l) => ({
          line: l.line, description: l.description, grossGrams: l.grossGrams.toString(), fineness: l.fineness.toString(),
          finenessUnit: l.finenessUnit, purity: l.purity.toString(), pureGrams: l.pureGrams.toString(), committedGrams: l.committedGrams.toString(),
        })) },
      },
    });
    await db.gramLedger.create({
      data: { clientId: client.id, type: "COMPROMISO", amount: calc.totals.committed.toString(), sourceType: "RECEPCION", sourceId: r.id,
        receiptId: r.id, provisional: true, occurredAt: r.receivedAt, userId: admin.id },
    });
  }

  // Categorías y tarifas reales de mano de obra (imagen de Gold Innovation, versión 1).
  for (const [i, c] of DEFAULT_LABOR_TABLE.entries()) {
    if (await db.laborCategory.findUnique({ where: { name: c.name } })) continue;
    await db.laborCategory.create({
      data: {
        name: c.name, description: c.description, sortOrder: i + 1,
        rates: { create: { version: 1, ratePerGram: c.ratePerGram, ...LABOR_RANGE, note: "Tabla de Gold Innovation, oro puro 80 a 150 g" } },
      },
    });
  }
  const cats = Object.fromEntries((await db.laborCategory.findMany({ include: { rates: { orderBy: { version: "desc" }, take: 1 } } })).map((c) => [c.name, c]));

  // Pedido de ejemplo abierto (Orfebrería Santa Fe).
  const santaFe = await db.client.findUnique({ where: { idNumber: "900000003-3" } });
  if (santaFe && !(await db.order.findUnique({ where: { idempotencyKey: "seed-pe-1" } }))) {
    await db.order.create({
      data: {
        number: orderNumber((await db.order.count()) + 1), clientId: santaFe.id, stage: "EN_PRODUCCION", status: "EN_PRODUCCION",
        dueDate: receiptDate("2026-12-18"), notes: "Datos de ejemplo", idempotencyKey: "seed-pe-1",
        items: { create: [
          { line: 1, categoryId: cats["Anillo"].id, reference: "AN-214", description: "Anillo liso 18k", quantity: 10, size: "Varias", fineness: "750", estimatedGrams: "48" },
          { line: 2, categoryId: cats["Topos"].id, reference: "TP-030", description: "Topo diamantado", quantity: 20, fineness: "750", estimatedGrams: "30" },
        ] },
      },
    });
  }

  // Alistamiento («Por preparar»): TP-030 y AN-214 se le deben a dos clientes (el pedido más antiguo primero),
  // y un pedido de Santa Fe ya tiene todo separado (85,4 g, dentro del rango de la tabla) para avisar y entregar.
  const maria = await db.client.findUnique({ where: { idNumber: "1000000005" } });
  const operador = await db.user.findUnique({ where: { email: "operador@demo.local" } });
  await db.order.updateMany({ where: { idempotencyKey: "seed-pe-1" }, data: { createdAt: new Date("2026-12-02T15:00:00Z") } });
  if (maria && !(await db.order.findUnique({ where: { idempotencyKey: "seed-pe-2" } }))) {
    await db.order.create({
      data: {
        number: orderNumber((await db.order.count()) + 1), clientId: maria.id, createdAt: new Date("2026-12-05T15:00:00Z"), notes: "Datos de ejemplo", idempotencyKey: "seed-pe-2",
        items: { create: [
          { line: 1, categoryId: cats["Topos"].id, reference: "TP-030", description: "Topo diamantado", quantity: 4, fineness: "750", estimatedGrams: "6" },
          { line: 2, categoryId: cats["Anillo"].id, reference: "AN-214", description: "Anillo liso 18k", quantity: 1, size: "7", fineness: "750", estimatedGrams: "3.5" },
        ] },
      },
    });
  }
  if (santaFe && !(await db.order.findUnique({ where: { idempotencyKey: "seed-pe-3" } }))) {
    const o = await db.order.create({
      data: {
        number: orderNumber((await db.order.count()) + 1), clientId: santaFe.id, createdAt: new Date("2026-12-07T15:00:00Z"), stage: "LISTO", status: "LISTO", stageBeforeReady: "EN_PRODUCCION",
        notes: "Datos de ejemplo", idempotencyKey: "seed-pe-3",
        items: { create: [
          { line: 1, categoryId: cats["Candongas"].id, reference: "CD-12", description: "Candonga mediana", quantity: 6, fineness: "750", estimatedGrams: "45" },
          { line: 2, categoryId: cats["Gucci y rústica"].id, reference: "GR-45", description: "Cadena Gucci 45 cm", quantity: 4, fineness: "750", estimatedGrams: "40" },
        ] },
      },
      include: { items: { orderBy: { line: "asc" } } },
    });
    const [cd, gr] = o.items;
    for (const [it, qty, grams, key] of [[cd, 6, "44.8", "seed-prep-1"], [gr, 4, "40.6", "seed-prep-2"]] as const) {
      const p = await db.orderItemPrep.create({ data: { orderItemId: it.id, quantity: qty, grams, preparedById: operador?.id ?? admin.id, preparedAt: new Date("2026-12-09T16:30:00Z"), idempotencyKey: key } });
      await db.auditLog.create({ data: { entity: "Order", entityId: o.id, action: "SEPARAR", userId: operador?.id ?? admin.id, createdAt: p.preparedAt, detail: JSON.stringify({ prepId: p.id, linea: it.line, piezas: qty, gramos: grams }) } });
    }
  }

  // Entrega de ejemplo con la tabla (Taller Esmeralda: recepción de 85 g puros, 117,3 g pendientes → entrega 85 g).
  const esmeralda = await db.client.findUnique({ where: { idNumber: "900000002-2" } });
  if (esmeralda && !(await db.delivery.findUnique({ where: { idempotencyKey: "seed-en-1" } }))) {
    const entries = await db.gramLedger.findMany({ where: { clientId: esmeralda.id } });
    const balance = entries.reduce((s, e) => s + Number(e.amount), 0).toFixed(6);
    const rates = Object.fromEntries(Object.values(cats).map((c) => [c.id, {
      categoryName: c.name, ratePerGram: c.rates[0].ratePerGram.toString(), version: c.rates[0].version,
      minGrams: c.rates[0].minGrams.toString(), maxGrams: c.rates[0].maxGrams.toString(),
    }]));
    const calc = computeDelivery([
      { categoryId: cats["Candongas"].id, reference: "CD-12", description: "Candonga mediana", quantity: "6", weighMode: "POR_PIEZA", grams: "7.5", fineness: "750" },
      { categoryId: cats["Gucci y rústica"].id, reference: "GR-45", description: "Cadena Gucci 45 cm", quantity: "4", weighMode: "TOTAL", grams: "40", fineness: "750" },
    ], { rates, balance, orderItems: {}, rangeBasis: { receiptNumber: "RC-000001", pureGrams: "85" } });
    if (calc.valid) {
      const at = receiptDate("2026-12-05");
      const d = await db.delivery.create({
        data: {
          number: deliveryNumber((await db.delivery.count()) + 1), clientId: esmeralda.id, deliveredAt: at, responsibleId: admin.id,
          notes: "Datos de ejemplo", totalGrams: calc.totalGrams.toString(), totalPieces: calc.totalPieces, laborTotal: calc.laborTotal.toString(),
          balanceBefore: calc.balanceBefore.toString(), balanceAfter: calc.balanceAfter.toString(), rateInRange: !calc.outOfRange, rangeReceipt: "RC-000001", rangePureGrams: "85", idempotencyKey: "seed-en-1",
          items: { create: calc.computed.map((l) => ({
            line: l.line, categoryId: l.categoryId, categoryName: l.categoryName, reference: l.reference, description: l.description,
            quantity: l.quantity, weighMode: l.weighMode, unitGrams: l.unitGrams?.toString() ?? null, totalGrams: l.totalGrams.toString(),
            fineness: l.fineness, rateApplied: l.rateApplied.toString(), rateSource: l.rateSource, rateVersion: l.rateVersion, laborAmount: l.laborAmount.toString(),
          })) },
        },
      });
      await db.gramLedger.create({
        data: { clientId: esmeralda.id, type: "ENTREGA", amount: calc.totalGrams.neg().toString(), sourceType: "ENTREGA", sourceId: d.id, occurredAt: at, userId: admin.id },
      });
    }
  }

  // Comprobante de cada entrega que aún no lo tenga (mismo proceso que al confirmar).
  for (const d of await db.delivery.findMany({ where: { document: null }, orderBy: { createdAt: "asc" } })) {
    await db.$transaction((tx) => issueDocumentInTx(tx, d.id));
  }

  // Catálogo mayorista con precios FICTICIOS por pieza (COP, sin IVA) y una venta con abono parcial.
  const catalog = [
    { reference: "CAD-GU-45", name: "Cadena gucci 45 cm", category: "Cadenas", fineness: "750", weightGrams: "6.2", price: "1850000" },
    { reference: "CAD-RU-50", name: "Cadena rústica 50 cm", category: "Cadenas", fineness: "750", weightGrams: "8.5", price: "2450000" },
    { reference: "TOP-LI-04", name: "Topos lisos 4 mm", category: "Topos", fineness: "750", weightGrams: "0.9", price: "420000" },
    { reference: "CAN-ME-20", name: "Candongas medianas 20 mm", category: "Candongas", fineness: "750", weightGrams: "3.1", price: "980000" },
    { reference: "ANI-EN-01", name: "Anillo con engaste solitario", category: "Anillos", fineness: "750", weightGrams: "3.8", price: "1650000" },
    { reference: "DIJ-CR-01", name: "Dije corona Since 2009", category: "Dijes", fineness: "750", weightGrams: "2.2", price: "760000" },
  ];
  for (const p of catalog) {
    if (await db.product.findUnique({ where: { reference: p.reference } })) continue;
    await db.product.create({ data: { ...p, code: productCode((await db.product.count()) + 1), notes: "Precio ficticio para la demostración" } });
  }
  const brillo = await db.client.findUnique({ where: { idNumber: "900000004-4" } });
  if (brillo && !(await db.wholesaleSale.findUnique({ where: { idempotencyKey: "seed-vm-1" } }))) {
    const products = Object.fromEntries((await db.product.findMany()).map((p) => [p.reference, { id: p.id, reference: p.reference, name: p.name, price: p.price.toString(), active: p.active }]));
    const calc = computeSale([
      { productId: products["CAD-GU-45"].id, quantity: "3", unitPrice: "1850000" },
      { productId: products["TOP-LI-04"].id, quantity: "10", unitPrice: "400000" },
    ], Object.fromEntries(Object.values(products).map((p) => [p.id, p])));
    const sale = await db.wholesaleSale.create({
      data: {
        number: saleNumber((await db.wholesaleSale.count()) + 1), clientId: brillo.id, soldAt: receiptDate("2026-12-06"), total: calc.total.toString(),
        responsibleId: admin.id, idempotencyKey: "seed-vm-1", notes: "Datos de ejemplo",
        items: { create: calc.computed.map((l) => ({ line: l.line, productId: l.productId, reference: l.reference, name: l.name, quantity: l.quantity, catalogPrice: l.catalogPrice.toString(), unitPrice: l.unitPrice.toString(), subtotal: l.subtotal.toString() })) },
      },
      include: { items: true },
    });
    await db.wholesalePayment.create({
      data: { number: paymentNumber((await db.wholesalePayment.count()) + 1), saleId: sale.id, amount: "3000000", method: "TRANSFERENCIA", paidAt: receiptDate("2026-12-07"), reference: "Transferencia de ejemplo", responsibleId: admin.id, idempotencyKey: "seed-ab-1" },
    });
    await db.wholesaleDispatch.create({
      data: {
        number: dispatchNumber((await db.wholesaleDispatch.count()) + 1), saleId: sale.id, dispatchedAt: receiptDate("2026-12-07"), responsibleId: admin.id, idempotencyKey: "seed-dm-1", notes: "Primer envío",
        items: { create: [{ saleItemId: sale.items[0].id, quantity: 3 }] },
      },
    });
  }

  console.log(`Semilla lista: ${await db.client.count()} clientes, ${await db.user.count()} usuarios, ${await db.goldReceipt.count()} recepciones, ${await db.laborCategory.count()} categorías, ${await db.order.count()} pedidos, ${await db.delivery.count()} entregas, ${await db.deliveryDocument.count()} comprobantes, ${await db.product.count()} productos, ${await db.wholesaleSale.count()} ventas mayoristas.`);
}

main().finally(() => db.$disconnect());
