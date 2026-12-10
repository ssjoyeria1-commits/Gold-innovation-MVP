import { expect, test, type Page } from "@playwright/test";

// Recorrido de la Fase 2 con los casos del documento maestro (regla provisional × 1,38).

async function openAurora(page: Page, tab = "") {
  await page.goto("/clientes?q=Aurora");
  await page.getByRole("link", { name: "Joyería Aurora S.A.S." }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: "Joyería Aurora S.A.S." })).toBeVisible();
  if (tab) await page.getByRole("navigation", { name: "Secciones de la ficha" }).getByRole("link", { name: tab, exact: true }).click();
}

async function pendingOf(page: Page) {
  const tile = page.locator("div", { has: page.getByText("Saldo pendiente", { exact: true }) }).last();
  const value = tile.locator("span.cifra").first();
  await expect(value).toBeVisible();
  return (await value.innerText()).trim();
}

test.describe.configure({ mode: "serial" });

test("guion: 100 g a ley 750 → 75 g puros y 103,5 g comprometidos, persistente", async ({ page }) => {
  await openAurora(page);
  await page.getByRole("link", { name: "Nueva recepción" }).first().click();
  await expect(page.getByLabel("Cliente")).toHaveValue(/.+/);
  await expect(page.getByText("Simulación: regla provisional.")).toBeVisible();

  await page.getByLabel("Descripción").fill("Lingote 18k");
  await page.getByLabel("Peso bruto (g)").fill("100");
  await page.getByRole("button", { name: "18k (750)" }).click();
  await expect(page.getByText("75,0 g puros")).toBeVisible();
  await expect(page.getByText("103,5 g", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Revisar y confirmar" }).click();
  await expect(page.getByText(/Se registrará un compromiso de 103,5 g/)).toBeVisible();
  await page.getByRole("button", { name: "Confirmar recepción" }).click();

  await expect(page.getByRole("heading", { level: 1, name: /Recepción RC-\d{6}/ })).toBeVisible();
  await expect(page.getByText("Recepción confirmada.")).toBeVisible();
  await expect(page.getByText("+103,5 g")).toBeVisible();

  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: /Recepción RC-\d{6}/ })).toBeVisible();

  await openAurora(page, "Cuenta en gramos");
  expect(await pendingOf(page)).toBe("103,5 g");
});

test("borrador sin movimientos; al confirmar suma 89,7 g (50 g a 1000 + 20 g a 750)", async ({ page }) => {
  await page.goto("/mano-de-obra/recepciones/nueva");
  await page.getByLabel("Cliente").selectOption({ label: "Joyería Aurora S.A.S. (CL-0001)" });
  await page.getByLabel("Peso bruto (g)").fill("50");
  await page.getByRole("button", { name: "1000", exact: true }).click();
  await page.getByRole("button", { name: "Agregar partida" }).click();
  await page.locator("#gross-1").fill("20");
  await page.locator("#fin-1").fill("750");
  await expect(page.getByText("89,7 g", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Guardar borrador" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Borrador de recepción" })).toBeVisible();
  await expect(page.getByText("Sin movimientos: los borradores no afectan el saldo.")).toBeVisible();
  const draftUrl = page.url().split("?")[0];

  await openAurora(page, "Cuenta en gramos");
  expect(await pendingOf(page)).toBe("103,5 g");

  await page.goto(draftUrl);
  await page.getByRole("button", { name: "Confirmar recepción" }).click();
  await expect(page.getByText("Recepción confirmada.")).toBeVisible();
  await openAurora(page, "Cuenta en gramos");
  expect(await pendingOf(page)).toBe("193,2 g");
});

test("ley inválida o peso negativo: no se puede confirmar ni se crea movimiento", async ({ page }) => {
  await page.goto("/mano-de-obra/recepciones/nueva");
  await page.getByLabel("Cliente").selectOption({ label: "Joyería Aurora S.A.S. (CL-0001)" });
  await page.getByLabel("Peso bruto (g)").fill("-5");
  await page.locator("#fin-0").fill("1200");
  await expect(page.getByText("El peso debe ser mayor que 0")).toBeVisible();
  await expect(page.getByText(/Ley fuera de rango/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Revisar y confirmar" })).toBeDisabled();
  // Aunque se intente guardar como borrador, el servidor lo rechaza.
  await page.getByRole("button", { name: "Guardar borrador" }).click();
  await expect(page.getByText("Revise los datos de la recepción")).toBeVisible();
  await openAurora(page, "Cuenta en gramos");
  expect(await pendingOf(page)).toBe("193,2 g");
});

test("reversión con motivo: el saldo vuelve y los movimientos se conservan", async ({ page }) => {
  await openAurora(page, "Recepciones");
  // La más reciente es la de 89,7 g.
  await page.getByRole("row", { name: /89,7 g/ }).getByRole("link").first().click();
  await page.getByText("Revertir recepción…").click();
  await page.getByRole("button", { name: "Confirmar reversión" }).click();
  await expect(page.getByText(/Escriba el motivo/).first()).toBeVisible();
  await page.getByLabel("Motivo").fill("Partida registrada dos veces");
  await page.getByRole("button", { name: "Confirmar reversión" }).click();
  await expect(page.getByText("Recepción revertida.")).toBeVisible();
  await expect(page.getByText("Motivo: Partida registrada dos veces")).toBeVisible();

  await openAurora(page, "Cuenta en gramos");
  expect(await pendingOf(page)).toBe("103,5 g");
  await expect(page.getByText("−89,7 g")).toBeVisible();
  await expect(page.getByText("+89,7 g")).toBeVisible();
});

test("saldos consolidados conciliados con el libro", async ({ page }) => {
  await page.goto("/mano-de-obra/saldos");
  await expect(page.getByText("Conciliado con el libro")).toBeVisible();
  await expect(page.getByRole("row", { name: /Joyería Aurora S\.A\.S\..*103,5 g/ })).toBeVisible();
  await expect(page.getByRole("row", { name: /Taller Esmeralda.*117,3 g/ })).toBeVisible();
});

test("capturas de la Fase 2", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/mano-de-obra/recepciones/nueva");
  await page.getByLabel("Cliente").selectOption({ label: "Joyería Aurora S.A.S. (CL-0001)" });
  await page.getByLabel("Descripción").fill("Lingote 18k");
  await page.getByLabel("Peso bruto (g)").fill("100");
  await page.getByRole("button", { name: "18k (750)" }).click();
  await page.screenshot({ path: "e2e/capturas/fase2-nueva-recepcion.png", fullPage: true });
  for (const [path, name] of [["/", "fase2-inicio"], ["/mano-de-obra/saldos", "fase2-saldos"], ["/mano-de-obra/recepciones", "fase2-recepciones"]] as const) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    await page.screenshot({ path: `e2e/capturas/${name}.png`, fullPage: true });
  }
  await openAurora(page, "Cuenta en gramos");
  await page.screenshot({ path: "e2e/capturas/fase2-cuenta-cliente.png", fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/mano-de-obra/recepciones/nueva");
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await page.screenshot({ path: "e2e/capturas/fase2-nueva-recepcion-movil.png", fullPage: true });
});
