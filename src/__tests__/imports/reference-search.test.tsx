import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ReferenceSearch } from "@/features/asset-catalog/reference-choice";

afterEach(() => vi.unstubAllGlobals());

it("consulta hasta cuatro lotes a la vez y conserva el orden sin repetir símbolos", async () => {
  const tickers = Array.from({ length: 201 }, (_, i) => "ABC" + i);
  const pending = Promise.withResolvers<void>();
  const fetch = vi.fn(async (url: string) => {
    const batch = new URL(url, location.href).searchParams.getAll("ticker");
    if (batch[0] === tickers[0]) await pending.promise;
    return Response.json({ data: batch.map(ticker => ({ ticker, candidates: [], truncated: false })) });
  });
  vi.stubGlobal("fetch", fetch);
  const onLoad = vi.fn();
  render(<ReferenceSearch tickers={[...tickers, tickers[0]]} onLoad={onLoad} />);
  fireEvent.click(screen.getByRole("button"));
  expect(fetch).toHaveBeenCalledTimes(4);
  expect(onLoad).not.toHaveBeenCalled();
  await act(async () => pending.resolve());
  expect(fetch).toHaveBeenCalledTimes(5);
  expect(onLoad).toHaveBeenCalledExactlyOnceWith(tickers.map(ticker => ({ ticker, candidates: [], truncated: false })));
});

it("descarta los resultados parciales si falla un lote", async () => {
  const fetch = vi.fn().mockResolvedValueOnce(Response.json({ data: [] }))
    .mockResolvedValueOnce(new Response(null, { status: 503 }));
  vi.stubGlobal("fetch", fetch);
  const onLoad = vi.fn();
  render(<ReferenceSearch tickers={Array.from({ length: 51 }, (_, i) => "T" + i)} onLoad={onLoad} />);
  fireEvent.click(screen.getByRole("button"));
  expect(await screen.findByRole("alert")).toBeVisible();
  expect(onLoad).not.toHaveBeenCalled();
});
