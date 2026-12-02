import { useCallback, useRef, useState } from "react";

const scale = 2;
const svgStyles = ["fill", "stroke", "stroke-width", "stroke-dasharray", "font-family", "font-size", "font-weight", "color"];

function clonePlot(plot: SVGSVGElement) {
  const clone = plot.cloneNode(true) as SVGSVGElement;
  const originals = [plot, ...plot.querySelectorAll<SVGElement>("*")];
  const copies = [clone, ...clone.querySelectorAll<SVGElement>("*")];
  originals.forEach((element, i) => {
    const style = getComputedStyle(element);
    for (const property of svgStyles) {
      const value = style.getPropertyValue(property);
      // Las referencias de gradientes y clips deben quedar dentro del SVG exportado.
      if (value && !value.startsWith("url(")) copies[i].style.setProperty(property, value);
    }
  });
  const rect = plot.getBoundingClientRect();
  clone.setAttribute("width", String(rect.width));
  clone.setAttribute("height", String(rect.height));
  return { clone, rect };
}

async function drawSvg(ctx: CanvasRenderingContext2D, source: SVGSVGElement, x: number, y: number) {
  const { clone, rect } = clonePlot(source);
  const svg = new XMLSerializer().serializeToString(clone);
  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await image.decode();
  ctx.drawImage(image, x, y, rect.width, rect.height);
}

async function renderPng(container: HTMLElement) {
  const plot = container.querySelector<SVGSVGElement>("svg.recharts-surface");
  if (!plot) throw new Error("Missing chart surface");
  const bounds = container.getBoundingClientRect();
  if (bounds.width <= 0 || bounds.height <= 0) throw new Error("Chart is not visible");
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(bounds.width * scale);
  canvas.height = Math.ceil(bounds.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Missing canvas context");
  ctx.scale(scale, scale);
  ctx.fillStyle = getComputedStyle(container.closest("section") ?? container).backgroundColor;
  ctx.fillRect(0, 0, bounds.width, bounds.height);
  const plotRect = plot.getBoundingClientRect();
  await drawSvg(ctx, plot, plotRect.x - bounds.x, plotRect.y - bounds.y);

  for (const item of container.querySelectorAll<HTMLElement>("[data-chart-legend-item]")) {
    const rect = item.getBoundingClientRect();
    const text = item.querySelector<HTMLElement>("[data-chart-legend-text]") ?? item;
    const style = getComputedStyle(text);
    const icon = item.querySelector<SVGSVGElement>("svg");
    const swatch = item.querySelector<HTMLElement>("[data-chart-legend-swatch]");
    const symbol = (icon ?? swatch)?.getBoundingClientRect();
    if (icon && symbol) await drawSvg(ctx, icon, symbol.x - bounds.x, symbol.y - bounds.y);
    if (swatch && symbol) {
      ctx.fillStyle = getComputedStyle(swatch).backgroundColor;
      ctx.fillRect(symbol.x - bounds.x, symbol.y - bounds.y, symbol.width, symbol.height);
    }
    const left = text === item && symbol ? symbol.right + 8 : text.getBoundingClientRect().left;
    ctx.fillStyle = style.color;
    ctx.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    ctx.textBaseline = "middle";
    ctx.fillText(item.innerText.replace(/\s+/g, " ").trim(), left - bounds.x,
      rect.y + rect.height / 2 - bounds.y, Math.max(1, rect.right - left));
  }

  return new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => {
    if (blob) resolve(blob);
    else reject(new Error("Missing PNG blob"));
  }, "image/png"));
}

export function useChartExport(filename: string) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [exporting, setExporting] = useState(false);
  const [failed, setFailed] = useState(false);

  const exportAsPng = useCallback(async () => {
    setExporting(true);
    setFailed(false);
    try {
      if (!containerRef.current) throw new Error("Missing chart container");
      const blob = await renderPng(containerRef.current);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${filename}.png`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 0);
    } catch {
      setFailed(true);
    } finally {
      setExporting(false);
    }
  }, [filename]);

  return { containerRef, exporting, exportAsPng, failed };
}
