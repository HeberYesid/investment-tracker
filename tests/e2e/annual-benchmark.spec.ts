import { join } from "node:path";
import { expect, test } from "playwright/test";

test("Avanzado renderiza en servidor, aísla el tráfico y recupera una lectura fallida", async ({ playwright }) => {
  test.setTimeout(110_000);
  const { startPreview } = await import("../../scripts/dev-preview.mjs");
  const preview = await startPreview({ headless: true, startupTimeoutMs: 65_000 });
  const { page, origin, backend } = preview;
  try {
    const anonymous = await playwright.request.newContext({ baseURL: origin });
    try {
      const response = await anonymous.get("/avanzado");
      expect(new URL(response.url()).pathname).toBe("/login");
    } finally { await anonymous.dispose(); }

    const requests: string[] = [];
    page.on("request", (request: { url: () => string }) => requests.push(request.url()));
    const initial = await fetch(`${origin}/avanzado`, { headers: { cookie: `sb-127-auth-token=${backend.cookie}` }, signal: AbortSignal.timeout(20_000) });
    expect(initial.ok).toBe(true);
    const html = await initial.text();
    expect(html).toContain("<table");
    expect(html).toContain("Nasdaq-100");
    expect(html).not.toContain("Operación semilla");

    await page.goto(`${origin}/avanzado`, { timeout: 20_000 });
    const table = page.getByRole("table", { name: "Rendimiento anual en USD" });
    await expect(table.getByRole("columnheader")).toHaveText(["Año", "Mi portafolio", "S&P 500", "Nasdaq-100"]);
    await expect(table.getByTestId("annual-return-portfolio").filter({ hasText: /^0\s*%$/ }).first()).toBeVisible();
    for (const width of [320, 1280]) {
      await page.setViewportSize({ width, height: 840 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      const region = page.getByRole("region", { name: "Rendimiento anual en USD" });
      await region.focus();
      await expect(region).toBeFocused();
      expect(await region.evaluate((element: HTMLElement) => getComputedStyle(element).outlineWidth)).toBe("2px");
      if (process.env.ANNUAL_SCREENSHOT_DIR) {
        await page.screenshot({ path: join(process.env.ANNUAL_SCREENSHOT_DIR, `avanzado-${width}.png`), fullPage: true });
      }
    }

    backend.failNextTradeRead();
    await page.reload({ timeout: 20_000 });
    await expect(page.getByRole("alert").filter({ hasText: "No se pudo cargar la comparación anual" })).toBeVisible();
    const retry = page.getByRole("button", { name: "Reintentar" });
    await retry.focus();
    await retry.press("Enter");
    await expect(table).toBeVisible();
    expect(requests.every((value) => {
      const url = new URL(value);
      return url.origin === origin && !url.pathname.startsWith("/api/v1/dashboard/") && !url.pathname.startsWith("/fixtures/");
    })).toBe(true);
    expect(backend.requests.has("GET /fixtures/annual-history")).toBe(true);
  } finally { await preview.close(); }
});
