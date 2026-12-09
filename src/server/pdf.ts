import "server-only";
import path from "node:path";
import PDFDocument from "pdfkit";
import { formatGrams } from "@/domain/grams";
import { formatCOP, WEIGH_MODES, ORDER_STATUS, type OrderStatus, type WeighMode } from "@/domain/deliveries";
import { DOCUMENT_TITLE, NON_FISCAL_NOTICE, type DocumentSnapshot, type Paper } from "@/domain/documents";
import { formatDate, formatDateTime } from "@/lib/format";

const BLACK = "#0b0a0d";
const GOLD = "#7a6430";
const CHAMPAGNE = "#d1c297";
const MUTED = "#6b645a";
const LINE = "#e6e0d4";
const RED = "#b42318";
const LOGO = path.join(process.cwd(), "public", "logo-gold-innovation.png");

/** Genera el PDF del comprobante a partir del contenido congelado. Mismo snapshot → mismo documento. */
export function renderDocumentPdf(s: DocumentSnapshot, opts: { paper: Paper; reverted?: { at: Date | null; reason: string | null } }): Promise<Buffer> {
  const doc = new PDFDocument({
    size: opts.paper === "CARTA" ? "LETTER" : "A4",
    margins: { top: 42, bottom: 48, left: 42, right: 42 },
    info: { Title: `${DOCUMENT_TITLE} ${s.number}`, Author: s.empresa.nombre, Subject: `Entrega ${s.entrega.number} · ${s.cliente.name}`, CreationDate: new Date(s.issuedAt) },
    bufferPages: true,
  });
  const chunks: Buffer[] = [];
  doc.on("data", (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve) => doc.on("end", () => resolve(Buffer.concat(chunks))));

  const L = doc.page.margins.left;
  const W = doc.page.width - L - doc.page.margins.right;
  const bottom = () => doc.page.height - doc.page.margins.bottom - 20;
  const g = (v: string) => formatGrams(v);

  // Encabezado: banda negra con logo y datos de la empresa.
  doc.rect(0, 0, doc.page.width, 112).fill(BLACK);
  try {
    doc.image(LOGO, L, 20, { width: 72, height: 72 });
  } catch {
    /* sin logo, el documento sigue siendo válido */
  }
  doc.fillColor(CHAMPAGNE).font("Times-Bold").fontSize(24).text(s.empresa.nombre, L + 86, 26, { width: 260 });
  doc.font("Helvetica").fontSize(8.5).fillColor("#d8d2c6");
  doc.text(`Razón social: ${s.empresa.razonSocial}`, L + 86, 56, { width: 250 });
  doc.text(`NIT: ${s.empresa.nit}  ·  Tel.: ${s.empresa.telefono}`, { width: 250 });
  doc.text(`Dirección: ${s.empresa.direccion}`, { width: 250 });
  doc.fillColor(CHAMPAGNE).font("Helvetica-Bold").fontSize(11).text(DOCUMENT_TITLE.toUpperCase(), L + W - 200, 26, { width: 200, align: "right" });
  doc.font("Helvetica-Bold").fontSize(20).fillColor("#ffffff").text(s.number, L + W - 200, 42, { width: 200, align: "right" });
  doc.font("Helvetica").fontSize(8.5).fillColor("#d8d2c6");
  doc.text(`Emitido: ${formatDateTime(s.issuedAt)}`, L + W - 200, 70, { width: 200, align: "right" });
  doc.text(`Entrega ${s.entrega.number} del ${formatDate(s.entrega.deliveredAt)}`, { width: 200, align: "right" });
  doc.text("Documento no fiscal", { width: 200, align: "right" });

  let y = 128;
  if (opts.reverted) {
    doc.roundedRect(L, y, W, 30, 4).fill("#fdecea");
    doc.fillColor(RED).font("Helvetica-Bold").fontSize(10).text(
      `ENTREGA REVERTIDA${opts.reverted.at ? ` el ${formatDate(opts.reverted.at)}` : ""}. ${opts.reverted.reason ?? ""}`.trim(),
      L + 10, y + 10, { width: W - 20 },
    );
    y += 40;
  }

  // Cliente y entrega.
  const col = (x: number, label: string, value: string, w: number) => {
    doc.font("Helvetica").fontSize(7.5).fillColor(MUTED).text(label.toUpperCase(), x, y, { width: w });
    doc.font("Helvetica").fontSize(10).fillColor(BLACK).text(value || "-", x, y + 11, { width: w });
  };
  col(L, "Cliente", `${s.cliente.name} (${s.cliente.code})`, W * 0.4);
  col(L + W * 0.42, "Identificación", `${s.cliente.idType} ${s.cliente.idNumber}`, W * 0.2);
  col(L + W * 0.64, "Ciudad", s.cliente.city ?? "-", W * 0.16);
  col(L + W * 0.82, "Responsable", s.entrega.responsible ?? "-", W * 0.18);
  y += 40;

  // Tabla de piezas.
  const cols = [
    { k: "#", w: 0.04, a: "left" },
    { k: "Categoría", w: 0.17, a: "left" },
    { k: "Referencia / descripción", w: 0.23, a: "left" },
    { k: "Cant.", w: 0.06, a: "right" },
    { k: "Peso/pza", w: 0.1, a: "right" },
    { k: "Peso total", w: 0.11, a: "right" },
    { k: "Tarifa/g", w: 0.13, a: "right" },
    { k: "Mano de obra", w: 0.16, a: "right" },
  ] as const;
  const head = () => {
    doc.rect(L, y, W, 20).fill("#f3efe6");
    let x = L;
    doc.font("Helvetica-Bold").fontSize(7.5).fillColor(MUTED);
    for (const c of cols) {
      doc.text(c.k, x + 4, y + 6, { width: c.w * W - 8, align: c.a });
      x += c.w * W;
    }
    y += 22;
  };
  head();
  doc.font("Helvetica").fontSize(9);
  for (const l of s.lineas) {
    const cells = [
      String(l.line),
      l.categoryName,
      [l.reference, l.description, l.orderNumber && `Pedido ${l.orderNumber}`].filter(Boolean).join(" · ") || "-",
      String(l.quantity),
      l.unitGrams ? g(l.unitGrams) : "-",
      g(l.totalGrams),
      `${formatCOP(l.rateApplied)}${l.rateSource === "MANUAL" ? " (manual)" : ""}`,
      formatCOP(l.laborAmount),
    ];
    const h = Math.max(...cells.map((t, i) => doc.heightOfString(t, { width: cols[i].w * W - 8 }))) + 10;
    if (y + h > bottom()) {
      doc.addPage();
      y = doc.page.margins.top;
      head();
      doc.font("Helvetica").fontSize(9);
    }
    let x = L;
    cells.forEach((t, i) => {
      doc.fillColor(BLACK).font(i === 5 || i === 7 ? "Helvetica-Bold" : "Helvetica").text(t, x + 4, y + 5, { width: cols[i].w * W - 8, align: cols[i].a });
      x += cols[i].w * W;
    });
    y += h;
    doc.moveTo(L, y).lineTo(L + W, y).lineWidth(0.5).strokeColor(LINE).stroke();
  }
  y += 14;

  // Totales.
  if (y + 120 > bottom()) {
    doc.addPage();
    y = doc.page.margins.top;
  }
  const tiles: [string, string, boolean][] = [
    ["Piezas entregadas", String(s.totales.pieces), false],
    ["Total entregado", g(s.totales.grams), false],
    ["Saldo anterior", g(s.totales.balanceBefore), false],
    ["Saldo restante", g(s.totales.balanceAfter), true],
    ["Mano de obra", formatCOP(s.totales.labor), true],
  ];
  const tw = W / tiles.length;
  tiles.forEach(([label, value, dark], i) => {
    const x = L + i * tw;
    doc.rect(x, y, tw - 4, 46).fill(dark ? BLACK : "#f8f5ee");
    doc.font("Helvetica").fontSize(7.5).fillColor(dark ? CHAMPAGNE : MUTED).text(label.toUpperCase(), x + 8, y + 8, { width: tw - 16 });
    doc.font("Helvetica-Bold").fontSize(13).fillColor(dark ? "#ffffff" : BLACK).text(value, x + 8, y + 22, { width: tw - 16 });
  });
  y += 58;

  // Pedidos asociados.
  if (s.pedidos.length) {
    doc.font("Helvetica-Bold").fontSize(10).fillColor(BLACK).text("Pedidos asociados", L, y);
    y += 16;
    for (const p of s.pedidos) {
      const line = `${p.number} (${ORDER_STATUS[p.status as OrderStatus] ?? p.status}): ` +
        p.items.map((i) => `${i.categoryName}${i.reference ? ` ${i.reference}` : ""} ${i.delivered}/${i.quantity} entregadas${i.pending ? `, faltan ${i.pending}` : ""}`).join("; ");
      doc.font("Helvetica").fontSize(9).fillColor(BLACK).text(line, L, y, { width: W });
      y = doc.y + 4;
    }
    y += 6;
  }

  // Notas.
  const notes = [
    s.totales.rateInRange
      ? "Mano de obra calculada con la tabla de tarifas por gramo de cada categoría (rango de 80 a 150 g por entrega)."
      : "La entrega quedó fuera del rango de la tabla de tarifas; se usaron tarifas por gramo acordadas manualmente.",
    s.regla.provisional ? `Saldos en gramos de joyería calculados con regla provisional (gramos puros x ${s.regla.factor.replace(".", ",")}), pendiente de confirmar.` : null,
    s.entrega.notes ? `Observaciones: ${s.entrega.notes}` : null,
    NON_FISCAL_NOTICE,
  ].filter(Boolean) as string[];
  doc.font("Helvetica").fontSize(8).fillColor(MUTED);
  for (const n of notes) {
    doc.text(n, L, y, { width: W });
    y = doc.y + 3;
  }

  // Firmas.
  y = Math.max(y + 34, Math.min(bottom() - 40, y + 60));
  if (y + 30 > bottom()) {
    doc.addPage();
    y = doc.page.margins.top + 40;
  }
  const sw = W / 2 - 20;
  for (const [i, label] of ["Entregado por (Gold Innovation)", "Recibido por (cliente)"].entries()) {
    const x = L + i * (sw + 40);
    doc.moveTo(x, y).lineTo(x + sw, y).lineWidth(0.7).strokeColor(GOLD).stroke();
    doc.font("Helvetica").fontSize(8).fillColor(MUTED).text(label, x, y + 5, { width: sw });
  }

  // Pie en cada página.
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    const fy = doc.page.height - 34;
    doc.font("Helvetica").fontSize(7).fillColor(MUTED);
    doc.text(`${s.number} · ${s.cliente.name} · Página ${i + 1} de ${range.count}`, L, fy, { width: W, align: "left", lineBreak: false });
    doc.text("Documento no fiscal", L, fy, { width: W, align: "right", lineBreak: false });
  }
  doc.end();
  return done;
}

export const weighLabel = (m: string) => WEIGH_MODES[m as WeighMode] ?? m;
