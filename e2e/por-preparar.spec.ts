import { expect, test, type Page } from "@playwright/test";

// «Por preparar»: buscar a quién se le debe una pieza, separarla con su peso, avisar por WhatsApp y
// entregar lo preparado sin volver a escribirlo (con y sin cambios). Datos de la semilla:
// PE-000001 Santa Fe (más antiguo) y PE-000002 María Fernanda piden TP-030; PE-000003 Santa Fe ya está todo separado.

test.describe.configure({ mode: "serial" });

const board = async (page: Page, q = "") => {
  await page.goto(`/mano-de-obra/pedidos/preparar${q ? `?q=${encodeURIComponent(q)}` : ""}`);
  await expect(page.getByRole("heading", { level: 1, name: "Por preparar" })).toBeVisible();
};

test("busca a quién se le debe la pieza, del pedido más antiguo al más nuevo", async ({ page }) => {
  await board(page);
  await page.getByLabel("Buscar pieza").fill("TP-030");
  const cards = page.getByTestId("pieza");
  await expect(cards).toHaveCount(2);
  await expect(cards.nth(0)).toContainText("Orfebrería Santa Fe");
  await expect(cards.nth(0)).toContainText("Pedido más antiguo");
  await expect(cards.nth(1)).toContainText("María Fernanda Restrepo");
  await page.getByLabel("Buscar pieza").fill("anillo talla 7");
  await expect(cards).toHaveCount(1);
  await expect(cards.first()).toContainText("María Fernanda Restrepo");
  await page.getByLabel("Buscar pieza").fill("XX-999");
  await expect(page.getByText("Ninguna pieza coincide")).toBeVisible();
});

test("separa con el peso real y se puede quitar", async ({ page }) => {
  await board(page, "AN-214 santa fe");
  const card = page.getByTestId("pieza").first();
  await card.getByRole("button", { name: "Separar" }).click();
  await card.getByLabel("Piezas").fill("4");
  await card.getByLabel("Peso real (g)").fill("19,2");
  await card.getByRole("button", { name: "Confirmar separación" }).click();
  await expect(card).toContainText("4 piezas · 19,2 g");
  await expect(card).toContainText("Faltan 6 de 10 por separar");
  page.once("dialog", (d) => d.accept());
  await card.getByRole("button", { name: "Quitar separación" }).click();
  await expect(card).toContainText("Faltan 10 de 10 por separar");
});

test("pedido listo: hoja, aviso por WhatsApp y entrega sin cambios con comprobante", async ({ page, context }) => {
  await board(page);
  const ready = page.getByTestId("pedido-separado").filter({ hasText: "PE-000003" });
  await expect(ready).toContainText("Listo para entregar");
  await ready.getByRole("link", { name: "Hoja, aviso y entrega" }).click();
  const panel = page.locator("#alistamiento");
  await expect(panel).toContainText("Total separado");
  await expect(panel).toContainText("10 piezas · 85,4 g");

  const wa = panel.getByRole("link", { name: "Avisar al cliente" });
  const href = (await wa.getAttribute("href"))!;
  expect(href).toContain("https://wa.me/573205550103");
  expect(decodeURIComponent(href)).toContain("Su pedido PE-000003 está listo en Gold Innovation: 6 Candongas CD-12 (44,8 g), 4 Gucci y rústica GR-45 (40,6 g). Total 10 piezas, 85,4 g.");
  await context.route("https://wa.me/**", (r) => r.fulfill({ body: "ok" }));
  const [popup] = await Promise.all([context.waitForEvent("page"), wa.click()]);
  await popup.close();
  await page.reload();
  await expect(page.locator("#alistamiento")).toContainText("Aviso abierto en WhatsApp el");

  await page.locator("#alistamiento").getByRole("link", { name: "Hoja de alistamiento" }).click();
  const sheet = page.getByRole("article", { name: "Hoja de alistamiento" });
  await expect(sheet).toContainText("Orfebrería Santa Fe");
  await expect(sheet).toContainText("85,4 g");
  await expect(sheet).toContainText("NO ES COMPROBANTE");

  await page.goto(page.url().replace("/alistamiento", "/entregar"));
  await expect(page.getByText(/cambios? frente a lo preparado/)).toHaveCount(0);
  await page.getByRole("button", { name: "Confirmar entrega y generar comprobante" }).click();
  await expect(page.getByText("Entregada desde lo preparado.")).toBeVisible();
  await expect(page.getByText("Sin cambios frente a lo separado.")).toBeVisible();
  await expect(page.getByText(/Se emitió el comprobante/)).toBeVisible();
});

test("con cambios: los señala, pide confirmarlos y quedan en la entrega", async ({ page }) => {
  // María Fernanda (recepción de 81,7 g puros): separa 4 topos (6,1 g) y el anillo talla 7 (3,6 g).
  for (const [q, qty, g] of [["TP-030 maria", "4", "6,1"], ["anillo talla 7", "1", "3,6"]]) {
    await board(page, q);
    const card = page.getByTestId("pieza").first();
    await card.getByRole("button", { name: "Separar" }).click();
    await card.getByLabel("Piezas").fill(qty);
    await card.getByLabel("Peso real (g)").fill(g);
    await card.getByRole("button", { name: "Confirmar separación" }).click();
    await expect(card).toContainText("Todo separado");
  }
  await board(page);
  await page.getByTestId("pedido-separado").filter({ hasText: "PE-000002" }).getByRole("link", { name: "Hoja, aviso y entrega" }).click();
  await page.locator("#alistamiento").getByRole("link", { name: "Entregar lo preparado" }).click();
  const lines = page.getByTestId("linea-entrega");
  await lines.nth(0).getByLabel("Peso entregado (g)").fill("6,0");
  await expect(page.getByText("Hay 1 cambio frente a lo preparado")).toBeVisible();
  await expect(page.getByText("Topos TP-030 (línea 1): preparado 6,1 g → entregado 6,0 g")).toBeVisible();
  // Aunque la entrega pesa 9,6 g, usa la tabla: el oro sale de una recepción de 81,7 g puros (D-33).
  await expect(page.getByText(/Tarifas de la tabla aplicadas: el oro sale de la recepción RC-000003/)).toBeVisible();
  await expect(lines.nth(0).getByLabel("Tarifa manual (COP/g)")).toHaveCount(0);
  const submit = page.getByRole("button", { name: "Confirmar con cambios y generar comprobante" });
  await expect(submit).toBeDisabled();
  await page.getByLabel(/Confirmo el cambio/).check();
  await submit.click();
  const note = page.getByRole("note").filter({ hasText: "Entregada desde lo preparado." });
  await expect(note).toContainText("1 cambio aprobado");
  await expect(note).toContainText("preparado 6,1 g → entregado 6,0 g");
});

test("en el celular la búsqueda y el botón Separar caben sin desbordar", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await board(page, "TP-030");
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  await page.getByTestId("pieza").first().getByRole("button", { name: "Separar" }).click();
  await expect(page.getByTestId("pieza").first().getByRole("button", { name: "Confirmar separación" })).toBeInViewport();
});
