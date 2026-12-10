import { expect, test, type Page } from "@playwright/test";

// Recorrido de la Fase 3 con los casos del documento maestro:
// 103,5 − 40 − 25 = 38,5 g; entregar 39 g se bloquea; revertir 25 g devuelve el saldo a 63,5 g.
// Usa un cliente propio para no depender del orden de los otros recorridos.

test.describe.configure({ mode: "serial" });

const CLIENT = "Joyería Fase Tres (prueba)";
let clientUrl = "";
let secondDelivery = "";

async function pending(page: Page) {
  await page.goto(`${clientUrl}?tab=movimientos`);
  const tile = page.locator("div", { has: page.getByText("Saldo pendiente", { exact: true }) }).last();
  const value = tile.locator("span.cifra").first();
  await expect(value).toBeVisible();
  return (await value.innerText()).trim();
}

async function newDelivery(page: Page) {
  await page.goto(`/mano-de-obra/entregas/nueva?cliente=${clientUrl.split("/").pop()}`);
  await expect(page.getByText(CLIENT)).toBeVisible();
}

async function fillLine(page: Page, i: number, cat: string, qty: string, mode: "POR_PIEZA" | "TOTAL", grams: string) {
  await page.locator(`#cat-${i}`).selectOption({ label: cat });
  await page.locator(`#qty-${i}`).fill(qty);
  await page.locator(`#mode-${i}`).selectOption(mode);
  await page.locator(`#grams-${i}`).fill(grams);
}

test("preparar: cliente nuevo con recepción de 100 g a 750 (103,5 g)", async ({ page }) => {
  await page.goto("/clientes/nuevo");
  await page.getByLabel("Nombre o razón social").fill(CLIENT);
  await page.getByLabel("Número de identificación").fill("900000099-9");
  await page.getByRole("button", { name: /Crear cliente|Guardar/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: CLIENT })).toBeVisible();
  clientUrl = new URL(page.url()).pathname;

  await page.goto(`/mano-de-obra/recepciones/nueva?cliente=${clientUrl.split("/").pop()}`);
  await page.getByLabel("Peso bruto (g)").fill("100");
  await page.getByRole("button", { name: "18k (750)" }).click();
  await page.getByRole("button", { name: "Revisar y confirmar" }).click();
  await page.getByRole("button", { name: "Confirmar recepción" }).click();
  await expect(page.getByText("Recepción confirmada.")).toBeVisible();
  expect(await pending(page)).toBe("103,5 g");
});

test("el oro sale de una recepción de 75 g puros: exige tarifa manual; saldo 63,5 g", async ({ page }) => {
  await newDelivery(page);
  await fillLine(page, 0, "Anillo · $45.000/g", "8", "POR_PIEZA", "5");
  await expect(page.getByText("La tabla no aplica.")).toBeVisible();
  await expect(page.getByText(/El oro sale de la recepción RC-\d{6} \(75,0 g de oro puro\)/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Revisar y confirmar" })).toBeDisabled();
  await page.locator("#rate-0").fill("45.000");
  await expect(page.getByText("$1.800.000").first()).toBeVisible();
  await expect(page.getByLabel("Resumen").getByText("63,5 g")).toBeVisible();
  await page.screenshot({ path: "e2e/capturas/fase3-nueva-entrega.png", fullPage: true });
  await page.getByRole("button", { name: "Revisar y confirmar" }).click();
  await expect(page.getByText(/El saldo pasará de 103,5 g a 63,5 g/)).toBeVisible();
  await page.getByRole("button", { name: "Confirmar entrega" }).click();
  await expect(page.getByRole("heading", { level: 1, name: /Entrega EN-\d{6}/ })).toBeVisible();
  await expect(page.getByText("Entrega confirmada. El saldo del cliente quedó en 63,5 g.")).toBeVisible();
  await page.screenshot({ path: "e2e/capturas/fase3-detalle-entrega.png", fullPage: true });
  expect(await pending(page)).toBe("63,5 g");
});

test("entrega de 25 g con doble clic descuenta una sola vez; saldo 38,5 g", async ({ page }) => {
  await newDelivery(page);
  await fillLine(page, 0, "Topos · $40.000/g", "10", "TOTAL", "25");
  await page.locator("#rate-0").fill("40000");
  await page.getByRole("button", { name: "Revisar y confirmar" }).click();
  await page.getByRole("button", { name: "Confirmar entrega" }).dblclick();
  await expect(page.getByRole("heading", { level: 1, name: /Entrega EN-\d{6}/ })).toBeVisible();
  secondDelivery = new URL(page.url()).pathname;
  expect(await pending(page)).toBe("38,5 g");
  await page.goto(`${clientUrl}?tab=entregas`);
  await expect(page.getByRole("link", { name: /^EN-\d{6}$/ })).toHaveCount(2);
});

test("con 38,5 g pendientes, entregar 39 g se bloquea", async ({ page }) => {
  await newDelivery(page);
  await fillLine(page, 0, "Anillo · $45.000/g", "1", "TOTAL", "39");
  await page.locator("#rate-0").fill("45000");
  await expect(page.getByText("Sobreentrega bloqueada.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Revisar y confirmar" })).toBeDisabled();
  expect(await pending(page)).toBe("38,5 g");
});

test("revertir la entrega de 25 g con motivo devuelve el saldo a 63,5 g", async ({ page }) => {
  await page.goto(secondDelivery);
  await page.getByText("Revertir entrega…").click();
  await page.getByLabel("Motivo").fill("Pieza devuelta por defecto");
  await page.getByRole("button", { name: "Confirmar reversión" }).click();
  await expect(page.getByText("Entrega revertida.")).toBeVisible();
  await expect(page.getByText("Pieza devuelta por defecto").first()).toBeVisible();
  expect(await pending(page)).toBe("63,5 g");
});

test("pedido: reserva gramos y pasa a entregado al entregar sus piezas", async ({ page }) => {
  await page.goto(`/mano-de-obra/pedidos/nuevo?cliente=${clientUrl.split("/").pop()}`);
  await page.locator("#ocat-0").selectOption({ label: "Candongas · $45.000/g" });
  await page.locator("#oref-0").fill("CD-12");
  await page.locator("#oqty-0").fill("2");
  await page.locator("#ograms-0").fill("10");
  await page.getByRole("button", { name: "Crear pedido" }).click();
  await expect(page.getByRole("heading", { level: 1, name: /Pedido PE-\d{6}/ })).toBeVisible();
  await expect(page.getByText("Pedido creado. Reserva 10,0 g del saldo del cliente.")).toBeVisible();
  const orderUrl = new URL(page.url()).pathname;
  await page.getByRole("button", { name: "En producción" }).click();
  await expect(page.getByRole("button", { name: "En producción" })).toHaveAttribute("aria-pressed", "true");

  await page.goto(`${clientUrl}?tab=movimientos`);
  await expect(page.getByText("Reservado 10,0 g · Disponible 53,5 g")).toBeVisible();

  await newDelivery(page);
  await page.locator("#oi-0").selectOption({ index: 1 });
  await expect(page.locator("#qty-0")).toHaveValue("2");
  await page.locator("#grams-0").fill("5,1");
  await page.locator("#rate-0").fill("45000");
  await page.getByRole("button", { name: "Revisar y confirmar" }).click();
  await page.getByRole("button", { name: "Confirmar entrega" }).click();
  await expect(page.getByText(/El saldo del cliente quedó en 53,3 g/)).toBeVisible();

  await page.goto(orderUrl);
  await expect(page.getByText("Entregado", { exact: true }).first()).toBeVisible();
  await page.screenshot({ path: "e2e/capturas/fase3-pedido.png", fullPage: true });
});

test("capturas de la Fase 3", async ({ page }) => {
  for (const [path, name] of [
    ["/mano-de-obra/entregas", "entregas"],
    ["/mano-de-obra/pedidos?estado=TODOS", "pedidos"],
    ["/mano-de-obra/saldos", "saldos"],
    ["/configuracion", "tarifas"],
    ["/", "inicio"],
  ]) {
    await page.goto(path);
    await expect(page.locator("h1")).toBeVisible();
    await page.screenshot({ path: `e2e/capturas/fase3-${name}.png`, fullPage: true });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await newDelivery(page);
  await fillLine(page, 0, "Anillo · $45.000/g", "2", "POR_PIEZA", "4,5");
  await page.screenshot({ path: "e2e/capturas/fase3-nueva-entrega-movil.png", fullPage: true });
});
