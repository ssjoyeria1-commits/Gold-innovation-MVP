/**
 * Datos semilla FICTICIOS para la demostración. Ningún dato corresponde a personas o empresas reales.
 * Es idempotente: se puede ejecutar varias veces sin duplicar registros ni borrar datos existentes.
 */
import "dotenv/config";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "../src/generated/prisma/client";
import { computeLines, receiptDate, receiptNumber } from "../src/domain/receipts";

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
  // Recepciones confirmadas de ejemplo. Joyería Aurora queda sin recepciones para el guion en vivo.
  const demoReceipts = [
    { key: "seed-rc-1", idNumber: "900000002-2", date: "2026-12-01", lines: [
      { description: "Lingote", grossGrams: "50", fineness: "1000", unit: "MILESIMAS" },
      { description: "Chatarra 18k", grossGrams: "20", fineness: "750", unit: "MILESIMAS" },
    ] },
    { key: "seed-rc-2", idNumber: "900000003-3", date: "2026-12-04", lines: [
      { description: "Cadenas usadas", grossGrams: "80", fineness: "900", unit: "MILESIMAS" },
    ] },
    { key: "seed-rc-3", idNumber: "1000000005", date: "2026-12-06", lines: [
      { description: "Anillos 14k", grossGrams: "12,4", fineness: "14", unit: "QUILATES" },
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

  console.log(`Semilla lista: ${await db.client.count()} clientes, ${await db.user.count()} usuarios, ${await db.goldReceipt.count()} recepciones.`);
}

main().finally(() => db.$disconnect());
