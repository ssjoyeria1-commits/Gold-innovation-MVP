import { expect, test, type Page } from "@playwright/test";

// Fase 5: venta ficticia con abono parcial y saldo monetario correcto, sin alterar la cuenta en gramos.
test.describe.configure({ mode: "serial" });

const CLIENT = "Joyería Fase Cinco (prueba)";
let clientId = "";
let saleUrl = "";

async function gramBalance(page: Page) {
  await page.goto(`/clientes/${clientId}?tab=movimientos`);
  const tile = page.locator("div", { has: page.getByText("Saldo pendiente", { exact: true }) }).last();
  const value = tile.locator("span.cifra").first();
  await expect(value).toBeVisible();
  return (await value.innerText()).trim();
}

const tile = (page: Page, label: string) =>
  page.getByRole("region", { name: "Cuenta de la venta" }).locator("div", { has: page.getByText(label, { exact: true }) }).locator("span.cifra").first();

test("catálogo: agregar un producto con precio por pieza", async ({ page }) => {
  await page.goto("/mayoristas/catalogo");
  await expect(page.getByText("CAD-GU-45")).toBeVisible();
  await page.locator("#reference").fill("pul-e2e-01");
  await page.locator("#name").fill("Pulsera prueba E2E");
  await page.getByLabel("Categoría").fill("Pulseras");
  await page.getByLabel("Precio por pieza (COP)").fill("1.200.000");
  await page.getByLabel("Peso de referencia por pieza (g)").fill("4,5");
  await page.getByRole("button", { name: "Agregar al catálogo" }).click();
  await expect(page.getByText("Producto agregado al catálogo.")).toBeVisible();
  const row = page.getByRole("row", { name: /PUL-E2E-01/ });
  await expect(row).toContainText("$1.200.000");
  await expect(row).toContainText("4,5 g");
  // Referencia repetida
  await page.locator("#reference").fill("PUL-E2E-01");
  await page.locator("#name").fill("Otra");
  await page.getByLabel("Categoría").fill("Pulseras");
  await page.getByLabel("Precio por pieza (COP)").fill("1000");
  await page.getByRole("button", { name: "Agregar al catálogo" }).click();
  await expect(page.getByText("Ya existe un producto con esa referencia")).toBeVisible();
});

test("venta con abono parcial: saldo en pesos correcto y gramos intactos", async ({ page }) => {
  await page.goto("/clientes/nuevo");
  await page.getByLabel("Nombre o razón social").fill(CLIENT);
  await page.getByLabel("Número de identificación").fill("900000095-5");
  await page.getByText("Ambas líneas", { exact: true }).click();
  await page.getByRole("button", { name: /Crear cliente|Guardar/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: CLIENT })).toBeVisible();
  clientId = new URL(page.url()).pathname.split("/").pop()!;

  await page.goto(`/mano-de-obra/recepciones/nueva?cliente=${clientId}`);
  await page.getByLabel("Peso bruto (g)").fill("100");
  await page.getByRole("button", { name: "18k (750)" }).click();
  await page.getByRole("button", { name: "Revisar y confirmar" }).click();
  await page.getByRole("button", { name: "Confirmar recepción" }).click();
  await expect(page.getByText("Recepción confirmada.")).toBeVisible();
  expect(await gramBalance(page)).toBe("103,5 g");

  await page.goto(`/mayoristas/ventas/nueva?cliente=${clientId}`);
  await page.locator("#prod-0").selectOption({ label: "PUL-E2E-01 · Pulsera prueba E2E · $1.200.000" });
  await expect(page.locator("#price-0")).toHaveValue("1.200.000");
  await page.locator("#qty-0").fill("2");
  await page.getByRole("button", { name: "Agregar producto" }).click();
  await page.locator("#prod-1").selectOption({ label: "TOP-LI-04 · Topos lisos 4 mm · $420.000" });
  await page.locator("#qty-1").fill("5");
  await page.locator("#price-1").fill("400.000");
  await expect(page.getByText("Catálogo: $420.000")).toBeVisible();
  await expect(page.getByTestId("sale-total")).toHaveText("Total $4.400.000");
  await page.screenshot({ path: "e2e/capturas/fase5-nueva-venta.png", fullPage: true });
  await page.getByRole("button", { name: "Registrar venta" }).click();
  await expect(page.getByRole("heading", { level: 1, name: /Venta VM-\d{6}/ })).toBeVisible();
  saleUrl = new URL(page.url()).pathname;
  await expect(tile(page, "Saldo por cobrar")).toHaveText("$4.400.000");

  // Abono mayor al saldo: bloqueado
  await page.getByLabel("Valor del abono (COP)").fill("4.400.001");
  await page.getByRole("button", { name: "Registrar abono" }).click();
  await expect(page.getByText(/El abono supera el saldo por cobrar/).first()).toBeVisible();

  await page.getByLabel("Valor del abono (COP)").fill("1.500.000");
  await page.getByRole("button", { name: "Registrar abono" }).click();
  await expect(page.getByText("Abono registrado.")).toBeVisible();
  await expect(tile(page, "Abonado")).toHaveText("$1.500.000");
  await expect(tile(page, "Saldo por cobrar")).toHaveText("$2.900.000");
  await expect(page.getByText("Con abonos").first()).toBeVisible();
  await page.screenshot({ path: "e2e/capturas/fase5-venta-abono.png", fullPage: true });

  // La cuenta en gramos no cambió
  expect(await gramBalance(page)).toBe("103,5 g");
  await page.goto(`/clientes/${clientId}`);
  await expect(page.getByText("Cuenta mayorista (COP)")).toBeVisible();
  await expect(page.getByText("$2.900.000").first()).toBeVisible();
});

test("despacho parcial y sobredespacho bloqueado", async ({ page }) => {
  await page.goto(saleUrl);
  const inputs = page.locator('input[name^="qty:"]');
  await inputs.nth(0).fill("1");
  await inputs.nth(1).fill("0");
  await page.getByRole("button", { name: "Registrar despacho" }).click();
  await expect(page.getByText("Despacho registrado.")).toBeVisible();
  await expect(page.getByText("Despacho parcial").first()).toBeVisible();
  await inputs.nth(0).fill("2");
  await page.getByRole("button", { name: "Registrar despacho" }).click();
  await expect(page.getByText("Máximo 1")).toBeVisible();
  await expect(tile(page, "Saldo por cobrar")).toHaveText("$2.900.000");
});

test("anular un abono devuelve el saldo por cobrar", async ({ page }) => {
  await page.goto(saleUrl);
  await page.getByText("Anular abono…").click();
  await page.locator('textarea[name="reason"]').first().fill("Transferencia rechazada por el banco");
  await page.getByRole("button", { name: "Confirmar anulación" }).first().click();
  await expect(page.getByText("Abono anulado.")).toBeVisible();
  await expect(tile(page, "Saldo por cobrar")).toHaveText("$4.400.000");
  expect(await gramBalance(page)).toBe("103,5 g");
});

test("cartera y lista de ventas; vista móvil sin desbordes", async ({ page }) => {
  await page.goto("/mayoristas");
  await expect(page.getByRole("link", { name: "Cartera" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("row", { name: new RegExp(CLIENT.replace(/[()]/g, "\\$&")) })).toContainText("$4.400.000");
  await expect(page.getByRole("row", { name: /Distribuidora Brillo del Caribe/ })).toContainText("$6.550.000");
  await page.screenshot({ path: "e2e/capturas/fase5-cartera.png", fullPage: true });
  await page.goto("/mayoristas/ventas");
  await expect(page.getByRole("link", { name: "Ventas", exact: true }).first()).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("link", { name: "VM-000001" })).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(saleUrl);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  await page.screenshot({ path: "e2e/capturas/fase5-venta-movil.png", fullPage: true });
});
