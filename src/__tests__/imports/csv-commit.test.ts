import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { revalidatePath, revalidateTag } from "next/cache";
import { POST } from "@/app/api/v1/imports/csv/commit/route";
import type { ReferenceItem } from "@/lib/asset-catalog/resolve-references";

const rpc = vi.hoisted(() => vi.fn());
const requirePortfolio = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api/auth", () => ({ requireApiUserWithPortfolio: requirePortfolio }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }));

const importId = "11111111-1111-4111-8111-111111111111";
const portfolioId = "22222222-2222-4222-8222-222222222222";
const assetId = "44444444-4444-4444-8444-444444444444";
const revision = "a".repeat(64);
const rowId = (i: number) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`;
const existing = { kind: "existing", asset_id: assetId };
const create = { kind: "new", exchange: "BVC", currency: "COP", asset_type: "STOCK" };
const buy = {
  ticker: "ALFA", trade_date: "2025-02-10", trade_type: "BUY", quantity: 1,
  price_original: 100, currency_original: "USD", commission_original: 0, fx_rate_to_usd: 1,
};
const fee = { ...buy, trade_type: "FEE", quantity: 0, price_original: 0, commission_original: 2 };
const invalid = [
  { ...fee, quantity: 1 }, { ...buy, quantity: 0 }, { ...buy, quantity: 1e-9 },
  { ...buy, trade_type: "OTHER" }, { trade_type: "FEE", ticker: "ALFA" },
  { ...fee, quantity: "0" }, null, { ...fee, quantity: null },
];

function snapshot(parsedRows: unknown[], status = "PREVIEWED") {
  const rows = parsedRows.map((parsed_data_json, index) => ({
    id: rowId(index + 1), import_id: importId, raw_data_json: {}, row_number: index + 1,
    validation_status: "VALID", validation_error: null, parsed_data_json,
  }));
  rpc.mockResolvedValueOnce({ error: null, data: { rows, revision, import: {
    id: importId, broker_id: "33333333-3333-4333-8333-333333333333", file_name: "legado.csv",
    portfolio_id: portfolioId, status, created_at: "2025-02-10T00:00:00Z",
    total_rows: rows.length, valid_rows: rows.length, invalid_rows: 0, brokers: { name: "XTB", code: "XTB" },
  } } });
}

function confirm(choices: Record<string, unknown> = {}, id = importId) {
  return POST(new NextRequest("http://localhost/api/v1/imports/csv/commit", {
    method: "POST", body: JSON.stringify({ import_id: id, asset_references: choices }),
  }));
}

describe("POST /api/v1/imports/csv/commit", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    rpc.mockReset();
    requirePortfolio.mockResolvedValue({ supabase: { rpc }, portfolio: { portfolioId } });
  });

  it("envía FEE cero y compra como procesables, con un descarte explícito por candidata ilegible", async () => {
    snapshot([fee, buy, ...invalid]);
    const result = { import_id: importId, status: "COMMITTED", imported: 2, errors: ["Resultado duradero de la RPC"] };
    rpc.mockResolvedValueOnce({ data: { ...result, internal: true }, error: null });
    const assetReferences = Object.fromEntries([fee, buy, ...invalid].map((_, index) => [rowId(index + 1), index < 2 ? existing : create]));

    const response = await confirm(assetReferences);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(result);
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(rpc).toHaveBeenLastCalledWith("confirm_csv_import", {
      p_portfolio_id: portfolioId, p_import_id: importId,
      p_candidates: { revision, rows: [
        { id: rowId(1), ready: true },
        { id: rowId(2), ready: true },
        ...invalid.map((_, index) => ({ id: rowId(index + 3), error: expect.any(String) })),
      ] },
      p_asset_batches: [[{ key: "1", ticker: "ALFA", decision: existing, row_ids: [rowId(1), rowId(2)] }]],
    });
    expect(requirePortfolio).toHaveBeenCalledWith(undefined, { writeAccess: true, request: expect.any(NextRequest) });
    expect(revalidatePath).toHaveBeenCalledWith("/");
    expect(revalidatePath).toHaveBeenCalledWith("/avanzado");
    expect(revalidateTag).toHaveBeenCalledWith("market-prices", "max");
  });

  it("reporta FAILED sin llamadas al catálogo cuando se descartan todas las candidatas", async () => {
    snapshot([buy]);
    const result = { import_id: importId, status: "FAILED", imported: 0, errors: ["Fila 1: falta decisión"] };
    rpc.mockResolvedValueOnce({ error: null, data: result });
    const response = await confirm();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(result);
    expect(rpc).toHaveBeenLastCalledWith("confirm_csv_import", expect.objectContaining({
      p_asset_batches: [], p_candidates: { revision, rows: [{ id: rowId(1), error: expect.any(String) }] },
    }));
  });

  it("rechaza decisiones ajenas a la importación", async () => {
    snapshot([buy]);
    expect((await confirm({ [rowId(99)]: existing })).status).toBe(400);
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("mantiene el 400 sin válidas y comprueba el legado bajo bloqueo", async () => {
    snapshot([]);
    rpc.mockResolvedValueOnce({ error: { code: "CI005" }, data: null });
    const response = await confirm();
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: { message: expect.stringContaining("No hay filas válidas") } });
    expect(rpc).toHaveBeenCalledTimes(2);
  });

  it("conserva las referencias por mercado para las filas del mismo ticker", async () => {
    snapshot([buy, buy, buy]);
    rpc.mockResolvedValueOnce({ error: null, data: {
      import_id: importId, status: "COMMITTED", imported: 2, errors: ["Fila 3: falta decisión"],
    } });
    const response = await confirm({ [rowId(1)]: existing, [rowId(2)]: create });
    expect(await response.json()).toMatchObject({ status: "COMMITTED", imported: 2, errors: [expect.stringMatching(/^Fila 3:/)] });
    const [batch] = rpc.mock.calls[1][1].p_asset_batches as ReferenceItem[][];
    expect(batch).toMatchObject([
      { decision: existing, row_ids: [rowId(1)] }, { decision: create, row_ids: [rowId(2)] },
    ]);
  });

  it.each([["COMMITTED", 409], ["FAILED", 400]] as const)("no vuelve a escribir un import en %s", async (status, code) => {
    snapshot([buy], status);
    expect((await confirm()).status).toBe(code);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it.each([["CI003", "CSV_IMPORT_COMMITTED"], ["CI002", "CSV_IMPORT_RECONCILIATION"]])(
    "da prioridad al conflicto %s al preparar una confirmación con filas incoherentes", async (code, expected) => {
      rpc.mockImplementationOnce((_name, args) => Promise.resolve({ data: null,
        error: { code: args.p_for_confirmation ? code : "CI001" } }));
      const response = await confirm();
      expect(response.status).toBe(409);
      expect(await response.json()).toMatchObject({ error: { code: expected } });
      expect(rpc).toHaveBeenCalledTimes(1);
      expect(revalidateTag).not.toHaveBeenCalled();
    },
  );

  it("falla si la respuesta no acredita un cierre coherente", async () => {
    snapshot([buy]);
    rpc.mockResolvedValueOnce({ error: null, data: { import_id: importId, status: "COMMITTED", imported: 0, errors: [] } });
    expect((await confirm({ [rowId(1)]: existing })).status).toBe(500);
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it("conserva la denegación para el rol de solo lectura", async () => {
    requirePortfolio.mockResolvedValueOnce({ response: new Response(null, { status: 403 }) });
    expect((await confirm()).status).toBe(403);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("devuelve errores de validación para un identificador inválido", async () => {
    const response = await confirm({}, "no-es-uuid");
    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({ error: { code: "VALIDATION_ERROR" } });
    expect(rpc).not.toHaveBeenCalled();
  });
});
