import { expect, test } from "@playwright/test";

// Fase 6: indicadores con datos reales, filtros por fecha y cliente, conciliación, historial y CSV.
test.describe.configure({ mode: "serial" });

const BRILLO = "Distribuidora Brillo del Caribe";
let brilloId = "";

test("reportes: flujos separados de saldos y conciliación completa", async ({ page }) => {
  await page.goto("/reportes?periodo=anio");
  await expect(page.getByRole("heading", { name: "Flujos del período" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Saldos", exact: true })).toBeVisible();
  await expect(page.getByText("Todo cuadra")).toBeVisible();
  await expect(page.getByText("No cuadra")).toHaveCount(0);
  await page.screenshot({ path: "e2e/capturas/fase6-reportes.png", fullPage: true });
});

test("filtro por cliente y fechas: saldo al corte y período anterior", async ({ page }) => {
  await page.goto("/reportes");
  const option = page.locator('select[name="cliente"] option', { hasText: BRILLO });
  brilloId = (await option.getAttribute("value"))!;
  await page.getByLabel("Desde").fill("2026-12-01");
  await page.getByLabel("Hasta (fecha de corte)").fill("2026-12-08");
  await page.locator('select[name="cliente"]').selectOption(brilloId);
  await page.getByRole("button", { name: "Aplicar" }).click();
  await expect(page).toHaveURL(/desde=2026-12-01/);
  const tile = (label: string) => page.getByText(label, { exact: true }).locator("xpath=following-sibling::span[1]");
  await expect(tile("Vendido")).toHaveText("$9.550.000");
  await expect(tile("Cobrado (abonos)")).toHaveText("$3.000.000");
  await expect(tile("Por cobrar al inicio")).toHaveText("$0");
  await expect(tile("Por cobrar al corte")).toHaveText("$6.550.000");
  await expect(page.getByText("Todo cuadra")).toBeVisible();

  await page.goto(`/reportes?desde=2026-11-01&hasta=2026-11-30&cliente=${brilloId}`);
  await expect(tile("Vendido")).toHaveText("$0");
  await expect(tile("Por cobrar al corte")).toHaveText("$0");
});

test("exportación CSV con los mismos filtros", async ({ page, request }) => {
  const res = await request.get(`/reportes/csv/abonos?desde=2026-12-01&hasta=2026-12-31&cliente=${brilloId}`);
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toContain("text/csv");
  const body = await res.text();
  expect(body.charCodeAt(0)).toBe(0xfeff);
  expect(body).toContain("Abono;Fecha;Venta;Cliente");
  expect(body).toContain("AB-000001;07/12/2026;VM-000001;Distribuidora Brillo del Caribe;Transferencia");
  const saldos = await (await request.get(`/reportes/csv/saldos?desde=2026-12-01&hasta=2026-12-31`)).text();
  expect(saldos).toContain("Distribuidora Brillo del Caribe;CL-0004;0;0;0;0;6550000;6550000");
  expect((await request.get("/reportes/csv/inexistente")).status()).toBe(404);

  await page.goto("/reportes");
  for (const label of ["Saldos por cliente", "Movimientos en gramos", "Recepciones", "Entregas", "Ventas mayoristas", "Abonos"]) {
    await expect(page.getByRole("main").getByRole("link", { name: label, exact: true })).toBeVisible();
  }
});

test("actividad del cliente en ambas líneas e inicio con período", async ({ page }) => {
  await page.goto(`/clientes/${brilloId}?tab=actividad`);
  await expect(page.getByText("Venta mayorista · VM-000001")).toBeVisible();
  await expect(page.getByText("Abono recibido · AB-000001 · VM-000001")).toBeVisible();
  await expect(page.getByText("Despacho mayorista · DM-000001 · VM-000001")).toBeVisible();
  await page.screenshot({ path: "e2e/capturas/fase6-actividad.png", fullPage: true });

  await page.goto("/");
  await page.getByRole("link", { name: "Este año" }).click();
  await expect(page.getByRole("link", { name: "Este año" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByText("Movimiento del período")).toBeVisible();
  await page.screenshot({ path: "e2e/capturas/fase6-inicio.png", fullPage: true });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/reportes?periodo=anio");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  await page.screenshot({ path: "e2e/capturas/fase6-reportes-movil.png", fullPage: true });
});
