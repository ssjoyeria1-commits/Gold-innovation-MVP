import { expect, test } from "@playwright/test";

const SECTIONS = [
  ["/", "Inicio"],
  ["/clientes", "Clientes"],
  ["/mano-de-obra/recepciones", "Recepciones"],
  ["/mano-de-obra/saldos", "Saldos en gramos"],
  ["/mano-de-obra/recepciones/nueva", "Nueva recepción"],
  ["/mano-de-obra/pedidos", "Pedidos"],
  ["/mano-de-obra/entregas", "Entregas"],
  ["/mayoristas", "Mayoristas"],
  ["/documentos", "Documentos"],
  ["/reportes", "Reportes"],
  ["/configuracion", "Configuración"],
] as const;

test("todas las secciones abren sin errores", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  for (const [path, title] of SECTIONS) {
    const res = await page.goto(path);
    expect(res?.status(), path).toBe(200);
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  }
  expect(errors).toEqual([]);
});

test("crear, recargar, editar, buscar, archivar y restaurar un cliente", async ({ page }) => {
  await page.goto("/clientes/nuevo");

  // Validación en el servidor: sin nombre ni identificación no se guarda.
  await page.getByRole("button", { name: "Crear cliente" }).click();
  await expect(page.getByText("Revise los campos marcados.")).toBeVisible();
  await expect(page.getByText("Escriba el nombre o razón social")).toBeVisible();

  await page.getByLabel("Nombre o razón social").fill("Joyería Prueba Recorrido");
  await page.getByLabel("Número de identificación").fill("900 555 777-1");
  await page.getByLabel("Teléfono / WhatsApp").fill("310 555 9999");
  await page.getByLabel("Ciudad").fill("Envigado");
  await page.getByText("Ambas líneas").click();
  await page.getByRole("button", { name: "Crear cliente" }).click();

  await expect(page.getByRole("heading", { level: 1, name: "Joyería Prueba Recorrido" })).toBeVisible();
  await expect(page.getByText("Cliente creado. Ya quedó guardado.")).toBeVisible();
  const url = page.url().split("?")[0];

  // Persistencia: al recargar, los datos siguen ahí.
  await page.goto(url);
  await expect(page.getByText("+57 310 555 9999")).toBeVisible();
  await expect(page.getByText("900555777-1")).toBeVisible();
  await expect(page.getByRole("link", { name: "Abrir WhatsApp" })).toHaveAttribute("href", "https://wa.me/573105559999");

  // Edición.
  await page.getByRole("link", { name: "Editar" }).click();
  await page.getByLabel("Ciudad").fill("Sabaneta");
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(page.getByText("Cambios guardados.")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Sabaneta")).toBeVisible();

  // Historial registra creación y edición.
  await page.getByRole("link", { name: "Historial" }).click();
  await expect(page.getByText("Cliente creado")).toBeVisible();
  await expect(page.getByText("Campos: Ciudad")).toBeVisible();

  // Búsqueda por teléfono y por identificación.
  await page.goto("/clientes?q=5559999");
  await expect(page.getByRole("link", { name: "Joyería Prueba Recorrido" })).toBeVisible();
  await expect(page.getByText("1 cliente")).toBeVisible();
  await page.goto("/clientes?q=900555777");
  await expect(page.getByRole("link", { name: "Joyería Prueba Recorrido" })).toBeVisible();

  // Archivar: sale de la lista de activos, sigue en archivados.
  await page.goto(url);
  await page.getByText("Archivar cliente…").click();
  await page.getByRole("button", { name: "Sí, archivar" }).click();
  await expect(page.getByRole("button", { name: "Restaurar cliente" })).toBeVisible();
  await page.goto("/clientes?q=Prueba%20Recorrido");
  await expect(page.getByText("Sin resultados")).toBeVisible();
  await page.goto("/clientes?q=Prueba%20Recorrido&estado=ARCHIVADO");
  await expect(page.getByRole("link", { name: "Joyería Prueba Recorrido" })).toBeVisible();

  // Restaurar.
  await page.goto(url);
  await page.getByRole("button", { name: "Restaurar cliente" }).click();
  await expect(page.getByText("Archivar cliente…")).toBeVisible();
});

test("no permite dos clientes con la misma identificación", async ({ page }) => {
  await page.goto("/clientes/nuevo");
  await page.getByLabel("Nombre o razón social").fill("Duplicado de Aurora");
  await page.getByLabel("Número de identificación").fill("900000001-1");
  await page.getByRole("button", { name: "Crear cliente" }).click();
  await expect(page.getByText("Ya existe un cliente con esa identificación")).toBeVisible();
  // Lo escrito no se pierde.
  await expect(page.getByLabel("Nombre o razón social")).toHaveValue("Duplicado de Aurora");
});

test("inicio muestra indicadores calculados desde los datos", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: /Clientes activos/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Cuenta en gramos (mano de obra)" })).toBeVisible();
});

test("capturas en escritorio, tablet y móvil", async ({ page }) => {
  for (const [name, width, height] of [["escritorio", 1440, 900], ["tablet", 820, 1180], ["movil", 390, 844]] as const) {
    await page.setViewportSize({ width, height });
    for (const [path, slug] of [["/", "inicio"], ["/clientes", "clientes"]] as const) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      // Sin desbordamiento horizontal de la página.
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `${slug} ${name}`).toBeLessThanOrEqual(0);
      await page.screenshot({ path: `e2e/capturas/${slug}-${name}.png`, fullPage: true });
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/clientes");
  await page.getByRole("link", { name: "Joyería Aurora S.A.S." }).first().click();
  await page.waitForLoadState("networkidle");
  await page.screenshot({ path: "e2e/capturas/ficha-escritorio.png", fullPage: true });
  await page.goto("/clientes/nuevo");
  await page.screenshot({ path: "e2e/capturas/nuevo-cliente-escritorio.png", fullPage: true });
});
