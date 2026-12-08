import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";
import { XtbParser } from "@/lib/csv/parsers/xtb";
import { xtbCashOperations, type XtbRow } from "../../../tests/fixtures/files/xtb-cash-operations";
import { loadDashboardAggregate } from "@/lib/dashboard/aggregate";
import { buildDashboardValuation } from "@/lib/dashboard/current";
import { loadDashboardData } from "@/lib/dashboard/loader";
import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath, revalidateTag } from "next/cache";

const mockSupabase = {
  auth: {
    getUser: vi.fn(),
  },
  from: vi.fn(),
  rpc: vi.fn(),
};

vi.mock("@/lib/supabase/server", () => ({
  createUserSupabaseClient: () => Promise.resolve(mockSupabase),
  createServiceSupabaseClient: () => mockSupabase,
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn(), cacheTag: vi.fn(), cacheLife: vi.fn() }));

const mockGetCurrentPortfolio = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/auth", () => ({
  resolvePortfolioContext: async () => {
    const portfolio = await mockGetCurrentPortfolio();
    return portfolio ? { kind: "active", portfolio } : { kind: "no-membership" };
  },
}));

import { POST as previewPost } from "@/app/api/v1/imports/csv/preview/route";
import { POST as commitPost } from "@/app/api/v1/imports/csv/commit/route";
import { GET as detailGet } from "@/app/api/v1/imports/[id]/route";
import { POST as tradePost } from "@/app/api/v1/trades/route";

const TEST_BROKER_ID = "33333333-3333-4333-8333-333333333333";
const TEST_IMPORT_ID = "11111111-1111-4111-8111-111111111111";

function previewHeader(rows: Array<{ validation_status: string }>, fileName = "xtb.xlsx") {
  const valid = rows.filter((row) => row.validation_status === "VALID").length;
  return {
    id: TEST_IMPORT_ID, portfolio_id: "p1", broker_id: TEST_BROKER_ID, file_name: fileName,
    status: "PREVIEWED", total_rows: rows.length, valid_rows: valid, invalid_rows: rows.length - valid,
    created_at: "2025-01-18T00:00:00Z",
  };
}

type MultipartField =
  | { name: string; value: string }
  | { name: string; fileName: string; content: string; contentType: string };

function buildMultipartRequest(
  url: string,
  fields: MultipartField[],
): NextRequest {
  const boundary = `----formdata-test-${Math.random().toString(36).slice(2)}`;
  const parts: Buffer[] = [];
  for (const field of fields) {
    if ("value" in field) {
      parts.push(
        Buffer.from(
          `--${boundary}\r\nContent-Disposition: form-data; name="${field.name}"\r\n\r\n${field.value}\r\n`,
          "utf-8",
        ),
      );
    } else {
      parts.push(
        Buffer.from(
          `--${boundary}\r\nContent-Disposition: form-data; name="${field.name}"; filename="${field.fileName}"\r\nContent-Type: ${field.contentType}\r\n\r\n${field.content}\r\n`,
          "utf-8",
        ),
      );
    }
  }
  parts.push(Buffer.from(`--${boundary}--\r\n`, "utf-8"));
  const body = Buffer.concat(parts);

  // Construct a NextRequest and override formData() to bypass the
  // undici multipart parser (which fails in some Node versions for
  // hand-crafted bodies that are not produced by the browser).
  const formData = new FormData();
  for (const field of fields) {
    if ("value" in field) {
      formData.append(field.name, field.value);
    } else {
      formData.append(
        field.name,
        new File([field.content], field.fileName, { type: field.contentType }),
      );
    }
  }
  const request = new NextRequest(url, {
    method: "POST",
    headers: {
      "Content-Type": `multipart/form-data; boundary=${boundary}`,
    },
    body,
  });
  request.formData = () => Promise.resolve(formData);
  return request;
}

beforeEach(() => {
  mockSupabase.from.mockReset();
  mockSupabase.rpc.mockReset();
  mockSupabase.auth.getUser.mockResolvedValue({
    data: { user: { id: "u1" } },
    error: null,
  });
  mockGetCurrentPortfolio.mockResolvedValue({
    portfolioId: "p1",
    role: "OWNER",
    portfolio: { id: "p1", name: "Test", base_currency: "USD" },
  });
});

describe("integridad de filas al reabrir una importación", () => {
  const id = "11111111-1111-4111-8111-111111111111";
  const rows = Array.from({ length: 1002 }, (_, index) => ({
    id: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
    import_id: id,
    row_number: index + 1,
    raw_data_json: { ticker: "ACME" },
    parsed_data_json: index === 400 ? null : {
      ticker: "ACME", trade_date: "2025-01-18", trade_type: "BUY", quantity: 1,
      price_original: 100, commission_original: 0, currency_original: "USD", fx_rate_to_usd: 1,
    },
    validation_status: index === 400 ? "INVALID" : "VALID",
    validation_error: index === 400 ? "Fila ilegible" : null,
  }));
  const importRecord = {
    id, portfolio_id: "p1", broker_id: "33333333-3333-4333-8333-333333333333",
    status: "PREVIEWED", total_rows: 1002, valid_rows: 1001, invalid_rows: 1,
    file_name: "legado.xlsx", created_at: "2025-01-18T00:00:00Z",
    brokers: { name: "XTB", code: "XTB" },
  };
  const requestDetail = () => detailGet(new NextRequest(`http://localhost/api/v1/imports/${id}`), { params: Promise.resolve({ id }) });

  it("devuelve 1.001 válidas y la inválida aunque una lectura tabular se corte en 1.000", async () => {
    const chain = {
      select: () => chain, eq: () => chain,
      single: async () => ({ data: importRecord, error: null }),
      order: async () => ({ data: rows.slice(0, 1000), error: null }),
    };
    mockSupabase.from.mockReturnValue(chain);
    mockSupabase.rpc.mockResolvedValue({ data: { import: importRecord, rows, revision: "a".repeat(64) }, error: null });

    const response = await requestDetail();
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.import).toEqual(importRecord);
    expect(body.rows.map(({ id }: { id: string }) => id)).toEqual(rows.map(({ id }) => id));
    expect(body.rows[400]).toMatchObject({ row_number: 401, validation_status: "INVALID", validation_error: "Fila ilegible" });
  });

  it.each([1001, 1000])("contabiliza las 1.001 candidatas con %s decisiones", async (decided) => {
    const validRows = rows.filter(({ validation_status }) => validation_status === "VALID");
    const asset_references = Object.fromEntries(validRows.slice(0, decided).map(({ id }) =>
      [id, { kind: "existing", asset_id: "44444444-4444-4444-8444-444444444444" }],
    ));
    mockSupabase.rpc.mockImplementation(async (name, args) => {
      if (name === "read_csv_import_rows") return { data: { import: importRecord, rows, revision: "a".repeat(64) }, error: null };
      if (name !== "confirm_csv_import") throw new Error(`RPC inesperada: ${name}`);
      const { rows: candidates } = args.p_candidates as { rows: Array<{ id: string; error?: string }> };
      expect(candidates.map((candidate) => candidate.id)).toEqual(validRows.map((row) => row.id));
      const batches = args.p_asset_batches as Array<Array<{ row_ids: string[] }>>;
      expect(batches.map((batch) => batch.flatMap(({ row_ids }) => row_ids).length)).toEqual(decided === 1001 ? [500, 500, 1] : [500, 500]);
      const errors = candidates.flatMap((candidate) => candidate.error ? [`Fila ${validRows.find((row) => row.id === candidate.id)?.row_number}: ${candidate.error}`] : []);
      return { data: { import_id: id, status: "COMMITTED", imported: decided, errors }, error: null };
    });

    const response = await commitPost(new NextRequest("http://localhost/api/v1/imports/csv/commit", {
      method: "POST", body: JSON.stringify({ import_id: id, asset_references }),
    }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ import_id: id, status: "COMMITTED", imported: decided,
      errors: decided === 1001 ? [] : [expect.stringMatching(/^Fila 1002:/)],
    });
  });

  it.each([["CI002", 409, "CSV_IMPORT_RECONCILIATION"], ["CI003", 409, "CSV_IMPORT_COMMITTED"], ["42501", 403, "FORBIDDEN"], ["XX000", 500, "INTERNAL_ERROR"]] as const)(
    "distingue el fallo transaccional %s y no invalida la caché", async (code, status, expected) => {
      mockSupabase.rpc.mockResolvedValueOnce({ data: { import: importRecord, rows, revision: "a".repeat(64) }, error: null });
      mockSupabase.rpc.mockResolvedValueOnce({ data: null, error: { code, message: "detalle interno" } });
      const response = await commitPost(new NextRequest("http://localhost/api/v1/imports/csv/commit", {
        method: "POST", body: JSON.stringify({ import_id: id }),
      }));
      expect(response.status).toBe(status);
      expect(await response.json()).toMatchObject({ error: { code: expected, message: expect.not.stringContaining("detalle interno") } });
      expect(mockSupabase.rpc.mock.calls.map(([name]) => name)).toEqual(["read_csv_import_rows", "confirm_csv_import"]);
      expect(revalidatePath).not.toHaveBeenCalled();
      expect(revalidateTag).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["fila ausente", rows.slice(0, 1000)],
    ["UUID repetido", [...rows.slice(0, -1), { ...rows.at(-1), id: rows[0].id }]],
    ["ordinal repetido", [...rows.slice(0, -1), { ...rows.at(-1), row_number: 1001 }]],
    ["conteos incoherentes", rows.map((row, index) => index === 400 ? { ...row, validation_status: "VALID" } : row)],
  ])("rechaza un detalle o confirmación con %s", async (_, storedRows) => {
    const chain = {
      select: () => chain, eq: () => chain,
      single: async () => ({ data: importRecord, error: null }),
      order: async () => ({ data: storedRows, error: null }),
    };
    mockSupabase.from.mockReturnValue(chain);
    mockSupabase.rpc.mockResolvedValue({ data: { import: importRecord, rows: storedRows, revision: "a".repeat(64) }, error: null });

    const detail = await requestDetail();
    expect(detail.status).toBe(409);
    expect(await detail.json()).toMatchObject({ error: { code: "CSV_IMPORT_INTEGRITY" } });

    const confirmation = await commitPost(new NextRequest("http://localhost/api/v1/imports/csv/commit", {
      method: "POST", body: JSON.stringify({ import_id: id }),
    }));
    expect(confirmation.status).toBe(409);
    expect(await confirmation.json()).toMatchObject({ error: { code: "CSV_IMPORT_INTEGRITY" } });
    expect(mockSupabase.rpc.mock.calls.every(([name]) => name === "read_csv_import_rows")).toBe(true);
  });
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("cierre_con_fee_persistido_muestra_18_por_dos_entradas", () => {
  const sources = ["MANUAL", "CSV"] as const;

  async function projectAfterFee(source: (typeof sources)[number] | "LEGADO", scenario = "cierre") {
    const brokerId = "33333333-3333-4333-8333-333333333333";
    const assetId = "44444444-4444-4444-8444-444444444444";
    const importId = "11111111-1111-4111-8111-111111111111";
    const common = { asset_id: assetId, broker_id: brokerId, portfolio_id: "p1", deleted_at: null, commission_usd: 0,
      assets: { ticker: "ACME", name: "ACME", sector: null, country: null, exchange: null, currency: "USD", yahoo_symbol: null }, brokers: { code: "XTB", name: "XTB" } };
    const trades: Record<string, unknown>[] = [
      { ...common, id: "77777777-7777-4777-8777-777777777777", trade_type: "BUY", trade_date: "2025-01-16", quantity: 1, price_usd: 100, total_invested_usd: 100 },
      ...(scenario === "abierta" ? [] : [{ ...common, id: "88888888-8888-4888-8888-888888888888", trade_type: "SELL", trade_date: "2025-01-17", quantity: 1, price_usd: 120, total_invested_usd: 120 }]),
    ];
    const date = scenario === "empate" ? "2025-01-17" : "2025-01-18";
    let preview: Array<{ id: string; validation_status: string; parsed_data_json: Record<string, unknown> }> = [];
    let importRecord: Record<string, unknown> | undefined;
    mockSupabase.rpc.mockImplementation((name, args) => {
      let data: unknown = [];
      if (name === "save_csv_import_preview") {
        preview = args.p_rows;
        importRecord = previewHeader(preview, args.p_file_name);
        data = importRecord;
      } else if (name === "read_csv_import_rows") {
        data = { import: { ...importRecord, brokers: { name: "XTB", code: "XTB" } }, revision: "a".repeat(64),
          rows: preview.map((row) => ({ ...row, import_id: importId })) };
      } else if (name === "confirm_csv_import") {
        const candidate = args.p_candidates.rows[0];
        const sourceRow = preview.find((row) => row.id === candidate.id);
        expect(candidate.ready).toBe(true);
        const usd = { price_usd: 0, commission_usd: 2, total_invested_usd: 2 };
        trades.push({ ...common, ...sourceRow?.parsed_data_json, ...usd, source: "CSV",
          id: "66666666-6666-4666-8666-666666666666", created_at: "2025-01-18", updated_at: "2025-01-18" });
        data = { import_id: importId, status: "COMMITTED", imported: 1, errors: [] };
      } else if (name === "resolve_asset_references") {
        data = args.p_items.map(({ key }: { key: string }) => ({ key, status: "resolved", asset_id: assetId }));
      } else if (name === "read_dashboard_trades") {
        data = { count: trades.length, rows: trades.map((row) => ({ ...row, quantity: String(row.quantity),
          price_usd: String(row.price_usd), commission_usd: String(row.commission_usd), total_invested_usd: String(row.total_invested_usd) })) };
      } else if (name === "read_dashboard_latest_prices" || name === "read_dashboard_price_history") {
        data = { count: 0, rows: [] };
      }
      const response = Promise.resolve({ error: null, data });
      return Object.assign(response, { select: () => response });
    });
    mockSupabase.from.mockImplementation((table: string) => {
      let result: unknown = { data: [], error: null };
      if (table === "trades") result = { data: trades, error: null };
      if (table === "brokers") result = { data: { id: brokerId }, error: null };
      if (table === "assets") result = { data: null, error: null };
      const chain = {
        select: () => chain, eq: () => chain, is: () => chain, or: () => chain,
        in: () => chain, limit: () => chain, gte: () => chain, lte: () => chain, order: () => chain,
        single: async () => result, maybeSingle: async () => result,
        insert: (data: Record<string, unknown> | Record<string, unknown>[]) => {
          if (table === "trades") {
            const inserted = (Array.isArray(data) ? data : [data]).map((row) => ({ ...common, ...row,
              id: "66666666-6666-4666-8666-666666666666", created_at: "2025-01-18", updated_at: "2025-01-18" }));
            trades.push(...inserted);
            result = { data: inserted[0], error: null };
          }
          return chain;
        },
        then: (resolve: (response: unknown) => unknown) => resolve(result),
      };
      return chain;
    });
    const supabase = mockSupabase as unknown as SupabaseClient;
    const before = await loadDashboardAggregate("p1", supabase);
    expect.soft(before.summary).toMatchObject({ realizedPnlUsd: scenario === "abierta" ? "0" : "20", holdingsCount: scenario === "abierta" ? 1 : 0 });
    const decision = { kind: "existing", asset_id: assetId };
    if (source === "MANUAL") {
      const response = await tradePost(new NextRequest("http://localhost/api/v1/trades", { method: "POST", body: JSON.stringify({
        trade_type: "FEE", ticker: "ACME", broker_code: "XTB", trade_date: date, quantity: 0,
        price_original: "0", currency_original: "USD", commission_original: "2", fx_rate_to_usd: "1", asset_reference: decision,
      }) }));
      expect(response.status).toBe(201);
    } else if (source === "CSV") {
      const form = new FormData();
      form.set("file", new File([xtbCashOperations([["SEC fee", "ACME.US", date, -2]])], "xtb.xlsx"));
      form.set("broker_code", "XTB");
      const upload = new NextRequest("http://localhost/api/v1/imports/csv/preview", { method: "POST" });
      upload.formData = async () => form;
      const response = await previewPost(upload);
      expect(response.status).toBe(200);
      const body = await response.json();
      const confirmation = await commitPost(new NextRequest("http://localhost/api/v1/imports/csv/commit", { method: "POST", body: JSON.stringify({
        import_id: importId, asset_references: { [body.rows[0].id]: decision },
      }) }));
      expect(confirmation.status).toBe(200);
      expect(await confirmation.json()).toMatchObject({ status: "COMMITTED", imported: 1, errors: [] });
    } else {
      trades.push({ ...common, id: "66666666-6666-4666-8666-666666666666", quantity: 1, price_usd: 0, commission_usd: 2,
        total_invested_usd: 2, trade_type: "FEE", trade_date: date, source });
    }
    expect(trades).toHaveLength(scenario === "abierta" ? 2 : 3);
    const fee = { asset_id: assetId, broker_id: brokerId, quantity: source === "LEGADO" ? 1 : 0, commission_usd: 2, trade_type: "FEE", trade_date: date, source };
    expect(trades.at(-1)).toMatchObject(fee);
    const stock = await loadDashboardAggregate("p1", supabase);
    const broker = await loadDashboardAggregate("p1", supabase, "full", { returnsGroupBy: "broker" });
    const [position] = buildDashboardValuation(await loadDashboardData("p1", supabase)).positions;
    expect(trades.at(-1)).toMatchObject(fee);
    return { ...stock, broker: broker.returns, position };
  }

  it.each(sources)("la ruta %s proyecta USD 18 y la fila cerrada", async (source) => {
    const projected = await projectAfterFee(source);
    expect(projected.position.balance).toMatchObject({ quantity: 0n, cost: 0n });
    const amounts = { realizedPnlUsd: "18", investedUsd: "0", unrealizedPnlUsd: "0", totalPnlUsd: "18", ledgerStatus: "complete" };
    expect.soft(projected.summary).toMatchObject({ ...amounts, equityUsd: "0", holdingsCount: 0, hasActiveTrades: true, ledgerIssues: [] });
    expect.soft(projected.returns?.rows).toMatchObject([{ ...amounts, label: "ACME", actualUsd: "0" }]);
    expect.soft(projected.broker?.rows).toMatchObject([{ ...amounts, label: "XTB", actualUsd: "0" }]);
    expect.soft(projected.distribution).toMatchObject({ totalUsd: "0", ledgerStatus: "complete", slices: [] });
  });

  it("capitaliza el cargo al mantener abierta la posición", async () => {
    const { summary, returns, distribution, position } = await projectAfterFee("MANUAL", "abierta");
    expect(position.balance?.quantity).toBe(100_000_000n);
    expect(summary).toMatchObject({ investedUsd: "102", equityUsd: "102", realizedPnlUsd: "0", holdingsCount: 1 });
    expect(returns?.rows).toMatchObject([{ investedUsd: "102", actualUsd: "102", realizedPnlUsd: "0" }]);
    expect(distribution).toMatchObject({ totalUsd: "102", slices: [{ valueUsd: "102", percent: 100 }] });
  });

  it.each([
    ["LEGADO", "cierre", "INVALID_TRADE", "2025-01-18"],
    ["MANUAL", "empate", "AMBIGUOUS_DAY_ORDER", "2025-01-17"],
  ] as const)("no publica un total conciliado para %s/%s", async (source, scenario, code, tradeDate) => {
    const { summary, returns, broker, distribution, position } = await projectAfterFee(source, scenario);
    expect(position).toMatchObject({ balance: null, issue: { code, tradeDate } });
    const status = { ledgerStatus: "unavailable", ledgerIssues: [{ code, tradeDate }] };
    const amounts = { investedUsd: null, realizedPnlUsd: null, unrealizedPnlUsd: null, totalPnlUsd: null, returnPct: null };
    expect(summary).toMatchObject({ ...status, ...amounts, equityUsd: null, holdingsCount: null });
    for (const table of [returns, broker]) {
      expect(table).toMatchObject({ ...status, rows: [{ ...amounts, actualUsd: null, ledgerStatus: "unavailable" }] });
    }
    expect(distribution).toMatchObject({ ...status, totalUsd: null, slices: [] });
  });
});

describe("POST /api/v1/imports/csv/preview", () => {
  describe("TRM de extractos en COP", () => {
    const brokers = [
      {
        code: "TRII",
        file: "trii.csv",
        content: "Fecha y hora,Símbolo de la acción,Tipo de orden,Estado,Acciones completadas,Precio por acción,Valor comisión\n14 may 2026,ECO,Compra,Aprobado,1,40000,0",
      },
      {
        code: "ETRADING_BANCOLOMBIA",
        file: "etrading.xls",
        content: "<table><tr><th>Especie</th><th>Cant Total</th><th>Precio Promedio</th></tr><tr><td>ECO</td><td>1</td><td>40.000</td></tr></table>",
      },
    ];

    function upload(broker: (typeof brokers)[number], rate: string | null) {
      const form = new FormData();
      form.set("file", new File([broker.content], broker.file));
      form.set("broker_code", broker.code);
      form.set("purchase_date", "2026-05-14");
      if (rate !== null) form.set("fx_rate_to_usd", rate);
      return previewPost(new NextRequest("http://localhost/api/v1/imports/csv/preview", {
        method: "POST",
        body: form,
      }));
    }

    beforeEach(() => {
      mockSupabase.from.mockReturnValue({
        select: () => ({ eq: () => ({ single: async () => ({ data: { id: TEST_BROKER_ID } }) }) }),
      });
      mockSupabase.rpc.mockImplementation(async (_name, args) => ({
        data: previewHeader(args.p_rows),
        error: null,
      }));
    });

    it.each(brokers)("en $code conserva COP 40.000 y aplica USD 10 con TRM 4000", async (broker) => {
      const response = await upload(broker, "4000");
      expect(response.status).toBe(200);
      const { rows: [row] } = await response.json();
      expect(row).toMatchObject({
        valid: true,
        parsed: { price_original: 40000, currency_original: "COP", fx_rate_to_usd: 0.00025 },
      });
      expect(row.parsed.price_original * row.parsed.fx_rate_to_usd).toBe(10);
      expect(mockSupabase.rpc).toHaveBeenCalledWith("save_csv_import_preview", expect.objectContaining({
        p_rows: [expect.objectContaining({ parsed_data_json: row.parsed, validation_status: "VALID" })],
      }));
    });

    it.each(brokers)("en $code rechaza 4.000 antes de guardar la vista previa", async (broker) => {
      const response = await upload(broker, "4.000");
      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({ error: { message: expect.stringContaining("4000") } });
      expect(mockSupabase.rpc).not.toHaveBeenCalled();
    });

    it.each(["4,000", "4000abc", "1", "1000000000", null])("rechaza la TRM inválida %s antes de guardar", async (rate) => {
      const response = await upload(brokers[0], rate);
      expect(response.status).toBe(400);
      expect(mockSupabase.rpc).not.toHaveBeenCalled();
    });

    it.each(["4000,25", "4000.25"])("admite la TRM con decimales %s", async (rate) => {
      const response = await upload(brokers[0], rate);
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({
        rows: [expect.objectContaining({ valid: true, parsed: expect.objectContaining({ fx_rate_to_usd: 0.00024998 }) })],
      });
    });
  });

  it("si falla el segundo lote de 1.001 candidatas no publica un encabezado confirmable", async () => {
    const rows = Array.from({ length: 1001 }, (_, index): XtbRow => ["SEC fee", "ACME.US", "2025-01-18", -(index + 1)]);
    const form = new FormData();
    form.set("file", new File([xtbCashOperations(rows)], "xtb.xlsx"));
    form.set("broker_code", "XTB");
    const request = new NextRequest("http://localhost/api/v1/imports/csv/preview", { method: "POST" });
    request.formData = async () => form;
    const published: string[] = [];
    mockSupabase.from.mockImplementation((table: string) => {
      if (table === "brokers") return { select: () => ({ eq: () => ({ single: async () => ({ data: { id: "broker" } }) }) }) };
      if (table === "csv_imports") return { insert: () => {
        published.push("PREVIEWED");
        return { select: () => ({ single: async () => ({ data: { id: "import" } }) }) };
      } };
      return { insert: async () => ({ error: { message: "detalle interno" } }) };
    });
    mockSupabase.rpc.mockResolvedValue({ data: null, error: { code: "XX000", message: "detalle interno" } });

    const response = await previewPost(request);
    expect(response.status).toBe(500);
    expect(published).toEqual([]);
    expect(await response.text()).not.toContain("detalle interno");
    expect(mockSupabase.rpc).toHaveBeenCalledWith("save_csv_import_preview", expect.objectContaining({
      p_rows: expect.arrayContaining([expect.objectContaining({ row_number: 1001, validation_status: "VALID" })]),
    }));
  });

  describe("xtb_no_oculta_cargos_reconocidos", () => {
    const date = "2025-01-18";
    const valid: XtbRow[] = [
      ["Withholding tax", "ACME.US", date, -2],
      ["SEC fee", "ACME.US", "19/01/2025", "-3.50"],
    ];
    const invalid: XtbRow[] = [
      ["SEC fee", "", date, -2],
      ["SEC fee", "UNKNOWN.US", date, -2],
      ...[2, "-2.00 USD", "-2.3.4", "", 0, -0.004].map((amount): XtbRow => ["SEC fee", "ACME.US", date, amount]),
      ["Withholding tax", "ACME.US", "2025-02-30", -2],
      ["Withholding tax", "ACME.US", "2025-01-18Tilegible", -2],
      ["Withholding tax", "ACME.US", "", -2],
    ];
    const fee = { trade_type: "FEE", quantity: 0, price_original: 0, currency_original: "USD", fx_rate_to_usd: 1, ticker: "ACME", source_symbol: "ACME.US" };

    it("conserva ambos débitos y los motivos estructurados en el orden del parser", () => {
      const rows = new XtbParser().parse("xtb.xlsx", xtbCashOperations([valid[0], ...invalid, valid[1]]));
      expect(rows[0]).toMatchObject({ ...fee, trade_date: date, commission_original: 2 });
      expect(rows.at(-1)).toMatchObject({ ...fee, trade_date: "2025-01-19", commission_original: 3.5 });
      expect(rows.slice(1, -1)).toMatchObject([
        ...Array.from({ length: 2 }, () => ({ issue: "XTB_FEE_SYMBOL" })),
        ...Array.from({ length: 6 }, () => ({ issue: "XTB_FEE_AMOUNT" })),
        ...Array.from({ length: 3 }, () => ({ issue: "XTB_FEE_DATE" })),
      ]);
    });

    it.each([true, false])("persiste incidencias sin candidata tanto con válidas (%s) como sin ellas", async (mixed) => {
      const workbook = xtbCashOperations(mixed ? [valid[0], ...invalid, valid[1]] : invalid);
      const form = new FormData();
      form.set("file", new File([workbook], "xtb.xlsx"));
      form.set("broker_code", "XTB");
      const request = new NextRequest("http://localhost/api/v1/imports/csv/preview", { method: "POST" });
      request.formData = async () => form;
      mockSupabase.from.mockImplementation((table: string) => {
        if (table === "brokers") return { select: () => ({ eq: () => ({ single: async () => ({ data: { id: TEST_BROKER_ID } }) }) }) };
        throw new Error(`Tabla inesperada: ${table}`);
      });
      mockSupabase.rpc.mockImplementation(async (name, args) => {
        expect(name).toBe("save_csv_import_preview");
        return { data: previewHeader(args.p_rows), error: null };
      });
      const response = await previewPost(request);
      expect(response.status).toBe(200);
      const body = await response.json();
      const validCount = mixed ? 2 : 0;
      const total = invalid.length + validCount;
      expect(body.summary).toEqual({ total, valid: validCount, invalid: invalid.length });
      expect(body.import).toMatchObject({ total_rows: total, valid_rows: validCount, invalid_rows: invalid.length });
      expect(body.rows.filter((row: { valid: boolean }) => row.valid)).toHaveLength(validCount);
      if (mixed) expect(body.rows[0]).toMatchObject({ valid: true, parsed: { ...fee, commission_original: 2 } });
      const invalidAmountRows = body.rows.slice(mixed ? 3 : 2, mixed ? 9 : 8);
      expect(invalidAmountRows).toHaveLength(6);
      for (const row of invalidAmountRows) {
        expect(row).toMatchObject({
          valid: false,
          parsed: null,
          error: "Revisa la columna Amount del cargo XTB: debe contener un número negativo (por ejemplo, -2.50), sin texto de moneda, que no se redondee a cero.",
        });
      }
      const byRow = mockSupabase.rpc.mock.calls[0][1].p_rows;
      for (const [index, row] of body.rows.entries()) {
        expect(row.row_number).toBe(index + 1);
        expect(byRow[index]).toMatchObject({ id: row.id, row_number: row.row_number, validation_error: row.error, parsed_data_json: row.parsed });
        if (!row.valid) {
          expect(row.parsed).toBeNull();
          expect(row.error).toMatch(/símbolo|Amount|fecha/);
          expect(byRow[index]).toMatchObject({ validation_status: "INVALID", raw_data_json: expect.objectContaining({ Type: expect.any(String) }) });
        }
      }
      expect(mockSupabase.from.mock.calls).toEqual([["brokers"]]);
    });
  });

  it("returns 401 when no user is authenticated", async () => {
    mockSupabase.auth.getUser.mockResolvedValueOnce({
      data: { user: null },
      error: null,
    });

    const request = buildMultipartRequest(
      "http://localhost/api/v1/imports/csv/preview",
      [
        { name: "broker_code", value: "ETORO" },
        { name: "file", fileName: "test.xlsx", content: "", contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
      ],
    );

    const response = await previewPost(request);
    expect(response.status).toBe(401);
  });

  it("returns 400 when portfolio is not found", async () => {
    mockGetCurrentPortfolio.mockResolvedValueOnce(null);

    const request = buildMultipartRequest(
      "http://localhost/api/v1/imports/csv/preview",
      [
        { name: "broker_code", value: "ETORO" },
        { name: "file", fileName: "test.xlsx", content: "", contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
      ],
    );

    const response = await previewPost(request);
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error.message).toContain("portafolio");
  });

  it("returns 400 when file is missing", async () => {
    const request = buildMultipartRequest(
      "http://localhost/api/v1/imports/csv/preview",
      [{ name: "broker_code", value: "ETORO" }],
    );

    const response = await previewPost(request);
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error.message).toContain("archivo");
  });

  it("returns 400 when broker_code is missing", async () => {
    const request = buildMultipartRequest(
      "http://localhost/api/v1/imports/csv/preview",
      [
        { name: "file", fileName: "test.xlsx", content: "dummy", contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
      ],
    );

    const response = await previewPost(request);
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error.message).toContain("broker_code");
  });

  it("returns 400 when broker is not supported", async () => {
    const request = buildMultipartRequest(
      "http://localhost/api/v1/imports/csv/preview",
      [
        { name: "broker_code", value: "UNSUPPORTED" },
        { name: "file", fileName: "test.xlsx", content: "dummy", contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
      ],
    );

    const response = await previewPost(request);
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error.message).toContain("no soportado");
  });

  it("returns 400 when portfolio_id mismatches", async () => {
    const request = buildMultipartRequest(
      "http://localhost/api/v1/imports/csv/preview",
      [
        { name: "broker_code", value: "ETORO" },
        { name: "file", fileName: "test.xlsx", content: "dummy", contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
        { name: "portfolio_id", value: "wrong-id" },
      ],
    );

    const response = await previewPost(request);
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error.message).toContain("no coincide");
  });

  it("returns 400 when portfolio_id is not a valid UUID", async () => {
    const request = buildMultipartRequest(
      "http://localhost/api/v1/imports/csv/preview",
      [
        { name: "broker_code", value: "ETORO" },
        { name: "file", fileName: "test.xlsx", content: "dummy", contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
        { name: "portfolio_id", value: "550e8400-e29b-41d4-a716-446655440000" },
      ],
    );

    const response = await previewPost(request);
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error.message).toContain("no coincide");
  });
});

describe("POST /api/v1/imports/csv/commit", () => {
  it("returns 401 when no user is authenticated", async () => {
    mockSupabase.auth.getUser.mockResolvedValueOnce({
      data: { user: null },
      error: null,
    });

    const request = new NextRequest("http://localhost/api/v1/imports/csv/commit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ import_id: "123e4567-e89b-12d3-a456-426614174000" }),
    });

    const response = await commitPost(request);
    expect(response.status).toBe(401);
  });

  it("returns 400 when portfolio is not found", async () => {
    mockGetCurrentPortfolio.mockResolvedValueOnce(null);

    const request = new NextRequest("http://localhost/api/v1/imports/csv/commit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ import_id: "123e4567-e89b-12d3-a456-426614174000" }),
    });

    const response = await commitPost(request);
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error.message).toContain("portafolio");
  });

  it("returns 422 when import_id is missing", async () => {
    const request = new NextRequest("http://localhost/api/v1/imports/csv/commit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });

    const response = await commitPost(request);
    expect(response.status).toBe(422);
  });

  it("returns 422 when import_id is not a valid UUID", async () => {
    const request = new NextRequest("http://localhost/api/v1/imports/csv/commit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ import_id: "not-a-uuid" }),
    });

    const response = await commitPost(request);
    expect(response.status).toBe(422);
  });

  it("returns 400 when import is not found", async () => {
    mockSupabase.rpc.mockResolvedValueOnce({ data: null, error: null });

    const request = new NextRequest("http://localhost/api/v1/imports/csv/commit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ import_id: "123e4567-e89b-12d3-a456-426614174000" }),
    });

    const response = await commitPost(request);
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error.message).toContain("no encontrada");
  });

  it("returns 409 when import is already committed", async () => {
    mockSupabase.rpc.mockResolvedValueOnce({ data: {
      import: { ...previewHeader([]), id: "123e4567-e89b-12d3-a456-426614174000", status: "COMMITTED", brokers: { name: "XTB", code: "XTB" } },
      rows: [], revision: "a".repeat(64),
    }, error: null });

    const request = new NextRequest("http://localhost/api/v1/imports/csv/commit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ import_id: "123e4567-e89b-12d3-a456-426614174000" }),
    });

    const response = await commitPost(request);
    expect(response.status).toBe(409);
    const body = await response.json();
    expect(body.error.message).toContain("ya fue confirmada");
  });

  it("returns 400 when import has failed status", async () => {
    mockSupabase.rpc.mockResolvedValueOnce({ data: {
      import: { ...previewHeader([]), id: "123e4567-e89b-12d3-a456-426614174000", status: "FAILED", brokers: { name: "XTB", code: "XTB" } },
      rows: [], revision: "a".repeat(64),
    }, error: null });

    const request = new NextRequest("http://localhost/api/v1/imports/csv/commit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ import_id: "123e4567-e89b-12d3-a456-426614174000" }),
    });

    const response = await commitPost(request);
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error.message).toContain("falló");
  });
});
