import { expect, test } from "@playwright/test";
import fs from "node:fs";

// Fase 4: confirmar una entrega, obtener su comprobante, imprimirlo o compartirlo sin modificar el saldo.
test.describe.configure({ mode: "serial" });

const CLIENT = "Taller Comprobantes (prueba)";
let clientId = "";
let docUrl = "";

async function pending(page: import("@playwright/test").Page) {
  await page.goto(`/clientes/${clientId}?tab=movimientos`);
  const tile = page.locator("div", { has: page.getByText("Saldo pendiente", { exact: true }) }).last();
  const value = tile.locator("span.cifra").first();
  await expect(value).toBeVisible();
  return (await value.innerText()).trim();
}

test("confirmar entrega emite el comprobante con piezas, saldos y mano de obra", async ({ page }) => {
  await page.goto("/clientes/nuevo");
  await page.getByLabel("Nombre o razón social").fill(CLIENT);
  await page.getByLabel("Número de identificación").fill("900000098-8");
  await page.getByLabel("Teléfono / WhatsApp").fill("3105550199");
  await page.getByRole("button", { name: /Crear cliente|Guardar/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: CLIENT })).toBeVisible();
  clientId = new URL(page.url()).pathname.split("/").pop()!;

  await page.goto(`/mano-de-obra/recepciones/nueva?cliente=${clientId}`);
  await page.getByLabel("Peso bruto (g)").fill("100");
  await page.getByRole("button", { name: "18k (750)" }).click();
  await page.getByRole("button", { name: "Revisar y confirmar" }).click();
  await page.getByRole("button", { name: "Confirmar recepción" }).click();
  await expect(page.getByText("Recepción confirmada.")).toBeVisible();

  await page.goto(`/mano-de-obra/entregas/nueva?cliente=${clientId}`);
  await page.locator("#cat-0").selectOption({ label: "Anillo · $45.000/g" });
  await page.locator("#ref-0").fill("AN-214");
  await page.locator("#qty-0").fill("8");
  await page.locator("#grams-0").fill("5");
  await page.locator("#rate-0").fill("45.000");
  await page.getByRole("button", { name: "Revisar y confirmar" }).click();
  await page.getByRole("button", { name: "Confirmar entrega" }).click();
  await expect(page.getByText(/Se emitió el comprobante CE-\d{6}/)).toBeVisible();
  await page.getByRole("link", { name: /Ver comprobante CE-\d{6}/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: /Comprobante de entrega CE-\d{6}/ })).toBeVisible();
  docUrl = new URL(page.url()).pathname;

  const sheet = page.getByRole("article");
  await expect(sheet.getByText(CLIENT, { exact: false })).toBeVisible();
  await expect(sheet.getByText("AN-214")).toBeVisible();
  await expect(sheet.getByText("$1.800.000").first()).toBeVisible();
  await expect(sheet.getByText("103,5 g")).toBeVisible();
  await expect(sheet.getByText("63,5 g")).toBeVisible();
  await expect(sheet.getByText(/no fiscal/).first()).toBeVisible();
  await page.screenshot({ path: "e2e/capturas/fase4-comprobante.png", fullPage: true });
});

test("imprimir, descargar PDF y WhatsApp no cambian el saldo ni el consecutivo", async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as { __printed: number }).__printed = 0;
    window.print = () => void ((window as unknown as { __printed: number }).__printed += 1);
  });
  await page.goto(docUrl);
  const number = (await page.locator("h1").innerText()).match(/CE-\d{6}/)![0];

  await page.getByRole("button", { name: "Imprimir" }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __printed: number }).__printed)).toBe(1);

  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Descargar PDF" }).click()]);
  expect(download.suggestedFilename()).toBe(`${number}.pdf`);
  const file = await download.path();
  expect(fs.readFileSync(file).subarray(0, 5).toString()).toBe("%PDF-");
  fs.copyFileSync(file, `e2e/capturas/fase4-${number}.pdf`);

  const wa = page.getByRole("link", { name: "Enviar por WhatsApp" });
  const href = (await wa.getAttribute("href"))!;
  expect(href.startsWith("https://wa.me/573105550199?text=")).toBe(true);
  expect(decodeURIComponent(href.split("text=")[1])).toContain(`${number}`);
  expect(decodeURIComponent(href.split("text=")[1])).toContain("Saldo pendiente después de la entrega: 63,5 g");

  // Papel carta: la descarga usa el mismo consecutivo.
  await page.getByRole("link", { name: "Carta" }).click();
  await expect(page.getByRole("link", { name: "Descargar PDF" })).toHaveAttribute("href", /papel=CARTA/);

  await page.reload();
  await expect(page.getByText("Impreso")).toBeVisible();
  await expect(page.getByText("PDF descargado")).toBeVisible();
  expect(await pending(page)).toBe("63,5 g");
  await page.goto("/documentos");
  await expect(page.getByRole("link", { name: number })).toHaveCount(1);
  await page.screenshot({ path: "e2e/capturas/fase4-documentos.png", fullPage: true });
});

test("la ficha del cliente lista sus comprobantes; vista en móvil", async ({ page }) => {
  await page.goto(`/clientes/${clientId}?tab=documentos`);
  await expect(page.getByRole("link", { name: /CE-\d{6} · entrega EN-\d{6}/ })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(docUrl);
  await expect(page.getByRole("article")).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  await page.screenshot({ path: "e2e/capturas/fase4-comprobante-movil.png", fullPage: true });
});
