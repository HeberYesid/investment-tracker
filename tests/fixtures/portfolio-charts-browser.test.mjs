import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { expect } from "playwright/test";
import { startPreview } from "../../scripts/dev-preview.mjs";

const downloads = new Map();

async function verifyPng(page, chart, name) {
  const plot = chart.locator("svg.recharts-surface");
  await expect(plot).toBeVisible();
  const bounds = await plot.boundingBox();
  await chart.getByRole("button", { name: "Descargar PNG" }).click();
  const bitmap = await page.waitForFunction((file) => window.chartExports?.[file], `${name}.png`);
  const result = await bitmap.jsonValue();
  assert.ok(!result.error, result.error);
  assert.ok(result.width >= Math.floor(bounds.width * 2));
  assert.ok(result.height >= Math.floor(bounds.height * 2));
  assert.ok(result.plotPixels > 300, `${name} debe contener el trazado`);
  const { width, height, plotPixels, dataUrl } = result;
  downloads.set(name, { width, height, plotPixels });
  const artifacts = process.env.PORTFOLIO_CHARTS_ARTIFACTS;
  if (artifacts) await writeFile(join(artifacts, `${name}.png`), Buffer.from(dataUrl.split(",")[1], "base64"));
}

test("gráficas con una cartera sintética en Chromium", { timeout: 170_000 }, async () => {
  const preview = await startPreview({ headless: true, charts: true, signal: AbortSignal.timeout(120_000) });
  try {
    const { page, origin } = preview;
    const artifacts = process.env.PORTFOLIO_CHARTS_ARTIFACTS;
    if (artifacts) await mkdir(artifacts, { recursive: true });
    await page.addInitScript(() => {
      window.chartExports = {};
      const blobs = new Map();
      const createObjectURL = URL.createObjectURL;
      URL.createObjectURL = function (blob) {
        const url = createObjectURL.call(URL, blob);
        if (blob.type === "image/png") blobs.set(url, blob);
        return url;
      };
      const click = HTMLAnchorElement.prototype.click;
      HTMLAnchorElement.prototype.click = function () {
        if (!this.download.endsWith(".png")) return click.call(this);
        const name = this.download;
        createImageBitmap(blobs.get(this.href)).then((bitmap) => {
          const canvas = document.createElement("canvas");
          canvas.width = bitmap.width;
          canvas.height = bitmap.height;
          const ctx = canvas.getContext("2d");
          ctx.drawImage(bitmap, 0, 0);
          const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
          let plotPixels = 0;
          for (let i = 0; i < pixels.length; i += 4) {
            const [r, g, b] = [pixels[i], pixels[i + 1], pixels[i + 2]];
            if (Math.min(r, g, b) > 170 && Math.max(r, g, b) - Math.min(r, g, b) < 35) continue;
            plotPixels++;
          }
          window.chartExports[name] = { width: bitmap.width, height: bitmap.height, plotPixels, dataUrl: canvas.toDataURL("image/png") };
          bitmap.close();
        }).catch((error) => { window.chartExports[name] = { error: String(error) }; });
        blobs.delete(this.href);
      };
    });
    await page.setViewportSize({ width: 1150, height: 900 });
    const timezone = await page.context().newCDPSession(page);
    await timezone.send("Emulation.setTimezoneOverride", { timezoneId: "America/Bogota" });
    await page.goto(origin, { timeout: 30_000 });
    const evolution = page.getByTestId("evolution-chart");
    const svg = evolution.locator("svg.recharts-surface");
    await expect(svg).toBeVisible();
    async function expectAxisInside() {
      const ticks = await svg.evaluate((element) => {
        const bounds = element.getBoundingClientRect();
        const labels = [...element.querySelectorAll(".recharts-yAxis-tick-labels .recharts-cartesian-axis-tick-value")];
        return labels.map((text) => {
          const box = text.getBoundingClientRect();
          return { text: text.textContent, inside: box.left >= bounds.left && box.right <= bounds.right, offset: box.left - bounds.left };
        });
      });
      assert.ok(ticks.some(({ text }) => /[1-9](?:,\d+)?\s+M$/.test(text)) && ticks.every(({ inside }) => inside),
        `El eje debe mostrar las marcas en millones sin recortes: ${JSON.stringify(ticks)}`);
    }
    await expect.poll(async () => svg.locator(".recharts-yAxis-tick-labels .recharts-cartesian-axis-tick-value").count()).toBeGreaterThan(0);
    await expectAxisInside();
    await svg.focus();
    await page.keyboard.press("ArrowRight");
    const details = evolution.locator(".recharts-tooltip-wrapper");
    const date = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() - 1, 0));
    await expect(details).toContainText(new Intl.DateTimeFormat("es-CO", { day: "numeric", month: "long", timeZone: "UTC" }).format(date));
    await expect(details).toContainText(/2\.000\.000,00/);
    await verifyPng(page, evolution, "evolucion");
    if (artifacts) await evolution.screenshot({ path: join(artifacts, "evolucion-escritorio.png") });
    const period = evolution.getByTestId("evolution-period");
    const metrics = page.getByTestId("summary-cards");
    const monthly = page.getByTestId("monthly-summary");
    const valuationDate = metrics.getByText(/Valoración calculada el/);
    await expect(valuationDate.locator("time")).toHaveAttribute("datetime", /^\d{4}-\d{2}-\d{2}$/);
    const originalPeriod = await period.innerText();
    const originalMetrics = await metrics.innerText();
    const originalMonthly = await monthly.innerText();
    const lastMonth = new Date();
    const lastClose = new Date(Date.UTC(lastMonth.getUTCFullYear(), lastMonth.getUTCMonth(), 0)).toISOString().slice(0, 10);
    const until = page.getByLabel("Hasta", { exact: true });
    const datePresentation = until.locator("..").locator("span[aria-hidden=true]");
    await expect(datePresentation).toHaveText("dd/mm/aaaa");
    await until.focus();
    await expect(datePresentation).toBeHidden();
    await expect(until).toBeFocused();
    await until.fill(lastClose);
    await until.blur();
    await expect(datePresentation).toBeVisible();
    await expect(datePresentation).toHaveText(lastClose.split("-").reverse().join("/"));
    await expect(page).toHaveURL(new RegExp(`to=${lastClose}`));
    await expect(period).not.toHaveText(originalPeriod);
    await expect(evolution.getByText(/corte parcial/)).toHaveCount(0);
    await expect(valuationDate).toBeVisible();
    await expect(metrics).toHaveText(originalMetrics, { useInnerText: true });
    await expect(monthly).toHaveText(originalMonthly, { useInnerText: true });
    await page.getByRole("button", { name: "Limpiar", exact: true }).click();
    await expect(page).not.toHaveURL(/to=/);
    await expect(period).toHaveText(originalPeriod);
    await expect(monthly).toHaveText(originalMonthly, { useInnerText: true });

    await page.setViewportSize({ width: 390, height: 844 });
    await expect.poll(async () => (await svg.boundingBox())?.width).toBeLessThan(390);
    await expectAxisInside();
    if (artifacts) await evolution.screenshot({ path: join(artifacts, "evolucion-390.png") });

    await page.goto(`${origin}/avanzado`, { timeout: 30_000 });
    const benchmark = page.getByRole("table", { name: "Rendimiento anual en USD" });
    await expect(benchmark.getByRole("columnheader")).toHaveText(["Año", "Mi portafolio", "S&P 500", "Nasdaq-100"]);
    await expect(benchmark.getByRole("row").nth(1)).toBeVisible();
    await expect(benchmark.locator("tbody").getByText("Mi portafolio", { exact: true }).first()).toBeVisible();
    if (artifacts) await benchmark.screenshot({ path: join(artifacts, "comparacion-390.png") });
    for (const theme of ["light", "dark"]) {
      await page.emulateMedia({ colorScheme: theme });
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      const contrast = await benchmark.evaluate((element) => {
        const luminance = (color) => {
          const [red, green, blue] = color.match(/[\d.]+/g).map((number) => {
            const channel = Number(number) / 255;
            return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
          });
          return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
        };
        const primaryCell = element.querySelector("tbody td:first-of-type");
        const background = luminance(getComputedStyle(primaryCell).backgroundColor);
        const foreground = luminance(getComputedStyle(primaryCell).color);
        return (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05);
      });
      assert.ok(contrast >= 4.5);
      if (artifacts && theme === "dark") await benchmark.screenshot({ path: join(artifacts, "comparacion-390-oscuro.png") });
    }
    await page.emulateMedia({ colorScheme: "light" });
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await page.setViewportSize({ width: 1150, height: 900 });
    const data = await page.evaluate(async () => {
      const response = await fetch("/api/v1/dashboard/aggregate?groupBy=year");
      return response.json();
    });
    assert.deepEqual(data.evolution.points.slice(0, 3).map(({ valueUsd }) => valueUsd), [1_500_000, 2_000_000, 2_200_000]);
    assert.deepEqual(data.comparison.points.slice(0, 2).map(({ portfolio }) => portfolio), [100, 100]);
    assert.equal(data.returns.rows[0].adjustedReturnPct, 10);
    const byCountry = await page.evaluate(async () => (await fetch("/api/v1/dashboard/distribution?dim=country")).json());
    assert.deepEqual(byCountry.slices.map(({ label }) => label), ["Estados Unidos"]);
    process.stdout.write(`${JSON.stringify(Object.fromEntries(downloads))}\n`);
  } finally {
    await preview.close();
  }
});
