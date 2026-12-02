import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { expect } from "playwright/test";
import { startPreview } from "../../scripts/dev-preview.mjs";

const downloads = new Map();

async function verifyPng(page, chart, name, legend = false) {
  const plot = chart.locator("svg.recharts-surface");
  await expect(plot).toBeVisible();
  const bounds = await plot.boundingBox();
  await chart.getByRole("button", { name: "Descargar gráfico" }).click();
  const bitmap = await page.waitForFunction((file) => window.chartExports?.[file], `${name}.png`);
  const result = await bitmap.jsonValue();
  assert.ok(!result.error, result.error);
  assert.ok(result.width >= Math.floor(bounds.width * 2));
  assert.ok(result.height >= Math.floor(bounds.height * 2));
  assert.ok(result.plotPixels > 300, `${name} debe contener el trazado`);
  if (legend) assert.ok(result.legendPixels > 50, `${name} debe contener la leyenda`);
  const { width, height, plotPixels, legendPixels, dataUrl } = result;
  downloads.set(name, { width, height, plotPixels, legendPixels });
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
          let legendPixels = 0;
          for (let i = 0; i < pixels.length; i += 4) {
            const x = (i / 4) % canvas.width;
            const y = Math.floor(i / 4 / canvas.width);
            const [r, g, b] = [pixels[i], pixels[i + 1], pixels[i + 2]];
            if (Math.min(r, g, b) > 170 && Math.max(r, g, b) - Math.min(r, g, b) < 35) continue;
            if (name === "benchmark.png" ? y >= 512 : name === "distribucion.png" && x >= canvas.width * 0.45) legendPixels++;
            else plotPixels++;
          }
          window.chartExports[name] = { width: bitmap.width, height: bitmap.height, plotPixels, legendPixels, dataUrl: canvas.toDataURL("image/png") };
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
      const inside = await svg.evaluate((element) => {
        const bounds = element.getBoundingClientRect();
        const labels = [...element.querySelectorAll(".recharts-yAxis-tick-labels .recharts-cartesian-axis-tick-value")];
        return labels.some((text) => /[1-9]\.\d{3}\.\d{3}/.test(text.textContent)) &&
          labels.every((text) => text.getBoundingClientRect().left >= bounds.left);
      });
      assert.ok(inside, "El eje debe mostrar completas las cifras de más de un millón");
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
    await page.setViewportSize({ width: 390, height: 844 });
    await expect.poll(async () => (await svg.boundingBox())?.width).toBeLessThan(390);
    await expectAxisInside();
    if (artifacts) await evolution.screenshot({ path: join(artifacts, "evolucion-390.png") });

    await page.goto(`${origin}/avanzado`, { timeout: 30_000 });
    const benchmark = page.getByTestId("benchmark-chart");
    await expect(benchmark).toContainText("Período común:");
    await expect(benchmark.getByText("S&P 500", { exact: true }).first()).toBeVisible();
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
        const background = luminance(getComputedStyle(element).backgroundColor);
        const ratio = (color) => (Math.max(color, background) + 0.05) / (Math.min(color, background) + 0.05);
        const tick = element.querySelector(".recharts-yAxis-tick-labels .recharts-cartesian-axis-tick-value");
        const lines = [...element.querySelectorAll(".recharts-line-curve")];
        return { tick: ratio(luminance(getComputedStyle(tick).fill)),
          lines: lines.map((line) => ratio(luminance(getComputedStyle(line).stroke))) };
      });
      assert.ok(contrast.tick >= 4.5);
      assert.equal(contrast.lines.length, 2);
      assert.ok(contrast.lines.every((line) => line >= 3));
      if (artifacts && theme === "dark") await benchmark.screenshot({ path: join(artifacts, "comparacion-390-oscuro.png") });
    }
    await page.emulateMedia({ colorScheme: "light" });
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await page.setViewportSize({ width: 1150, height: 900 });
    await verifyPng(page, benchmark, "benchmark", true);

    const distribution = page.getByTestId("distribution-chart");
    await distribution.getByRole("button", { name: "País" }).click();
    await expect(distribution.getByText("Estados Unidos")).toBeVisible();
    await expect(distribution.locator("[data-chart-legend-item]")).toHaveCount(1);
    await distribution.getByRole("button", { name: "Sector" }).click();
    await expect(distribution.getByText("Tecnología")).toBeVisible();
    await expect(distribution).toContainText("100.00%");
    await verifyPng(page, distribution, "distribucion", true);
    if (artifacts) await distribution.screenshot({ path: join(artifacts, "distribucion-escritorio.png") });

    const data = await page.evaluate(async () => {
      const response = await fetch("/api/v1/dashboard/aggregate?groupBy=year");
      return response.json();
    });
    assert.deepEqual(data.evolution.points.slice(0, 3).map(({ valueUsd }) => valueUsd), [1_500_000, 2_000_000, 2_200_000]);
    assert.deepEqual(data.comparison.points.slice(0, 2).map(({ portfolio }) => portfolio), [100, 100]);
    assert.equal(data.returns.rows[0].adjustedReturnPct, 10);
    process.stdout.write(`${JSON.stringify(Object.fromEntries(downloads))}\n`);
  } finally {
    await preview.close();
  }
});
