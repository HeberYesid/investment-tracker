import { GET as historyGet } from "@/app/api/v1/imports/history/route";
import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { DELETE, GET } from "@/app/api/v1/imports/[id]/route";
import { POST as preview } from "@/app/api/v1/imports/csv/preview/route";
import { POST as commit } from "@/app/api/v1/imports/csv/commit/route";
import { CsvImportStateError } from "@/lib/csv/import-rows";

const { auth, read, parse } = vi.hoisted(() => ({ auth: vi.fn(), read: vi.fn(), parse: vi.fn() }));
vi.mock("@/lib/api/auth", () => ({ requireApiUserWithPortfolio: auth }));
vi.mock("@/lib/csv/import-rows", async (original) => ({
  ...await original<typeof import("@/lib/csv/import-rows")>(), readCsvImportRows: read,
}));
vi.mock("@/lib/csv/registry", () => ({ getCsvParser: () => ({ parse }) }));

const id = "11111111-1111-4111-8111-111111111111";
const params = Promise.resolve({ id });
const request = new NextRequest("https://example.test/api/v1/imports/" + id, { method: "DELETE" });
const from = vi.fn();
const rpc = vi.fn();
beforeEach(() => {
  vi.resetAllMocks();
  auth.mockResolvedValue({ portfolio: { portfolioId: "mine" }, supabase: { from, rpc } });
});

it("does not read or delete on access denial", async () => {
  auth.mockResolvedValue({ response: new Response(null, { status: 403 }) });
  expect((await DELETE(request, { params })).status).toBe(403);
  expect(auth).toHaveBeenCalledWith(undefined, { writeAccess: true, request });
  expect((await GET(request, { params })).status).toBe(403);
  expect(read).not.toHaveBeenCalled();
  expect(from).not.toHaveBeenCalled();
});

it("reports missing and malformed IDs without leaking internal errors", async () => {
  const get = (value = id) => GET(new NextRequest(request.url), { params: Promise.resolve({ id: value }) });
  expect((await get("bad")).status).toBe(404);
  expect(read).not.toHaveBeenCalled();
  read.mockResolvedValueOnce(null).mockRejectedValueOnce(new Error("internal database detail"));
  expect((await get()).status).toBe(404);
  expect(read).toHaveBeenCalledWith(expect.anything(), "mine", id);
  const error = await get();
  expect(error.status).toBe(500);
  expect(await error.text()).not.toContain("internal database detail");
});

it.each([
  ["missing", 404], ["COMMITTED", 400], ["PREVIEWED", 204],
  ["race", 404], ["write failure", 500], ["read failure", 500],
] as const)("protects deletion when import is %s", async (state, status) => {
  const query = {
    eq: vi.fn().mockReturnThis(), neq: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(), delete: vi.fn().mockReturnThis(),
    single: vi.fn().mockResolvedValue({ data: state === "missing" ? null : { id, status: state } }),
  };
  if (state === "read failure") query.single.mockRejectedValue(new Error("connection lost"));
  query.select.mockReturnValueOnce(query).mockResolvedValueOnce({
    data: state === "race" ? [] : [{ id }], error: state === "write failure" ? {} : null,
  });
  from.mockReturnValue(query);
  const response = await DELETE(request, { params });
  expect(response.status).toBe(status);
  expect(query.eq).toHaveBeenNthCalledWith(1, "id", id);
  expect(query.eq).toHaveBeenNthCalledWith(2, "portfolio_id", "mine");
  if (["missing", "COMMITTED", "read failure"].includes(state)) {
    expect(query.delete).not.toHaveBeenCalled();
  } else {
    expect(query.delete).toHaveBeenCalledTimes(1);
    expect(query.eq).toHaveBeenNthCalledWith(3, "id", id);
    expect(query.eq).toHaveBeenNthCalledWith(4, "portfolio_id", "mine");
    expect(query.neq).toHaveBeenCalledWith("status", "COMMITTED");
  }
});

it.each([["CI002", 409], ["CI003", 409], ["CI004", 400]] as const)(
  "rejects a changed preview (%s) before confirming", async (code, status) => {
    read.mockRejectedValue(new CsvImportStateError(code));
    const req = new NextRequest(request.url, { method: "POST", body: JSON.stringify({ import_id: id }) });
    expect((await commit(req)).status).toBe(status);
    expect(rpc).not.toHaveBeenCalled();
  },
);

it.each(["oversized", "empty", "invalid", "broken formdata", "offline", "missing broker"])(
  "cannot save a preview with %s input", async (kind) => {
    const form = new FormData();
    const file = new File(["data"], "sample.csv");
    if (kind === "oversized") Object.defineProperty(file, "size", { value: 10485761 });
    form.set("file", file);
    form.set("broker_code", "XTB");
    const req = new NextRequest(request.url, { method: "POST" });
    req.formData = async () => {
      if (kind === "broken formdata" || kind === "offline") throw new Error(kind);
      return form;
    };
    parse.mockImplementation(() => {
      if (kind === "invalid") throw new Error("invalid CSV");
      return kind === "missing broker" ? [{ issue: "missing ticker" }] : [];
    });
    from.mockReturnValue({ select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
      single: async () => ({ data: null }) });
    expect((await preview(req)).status).toBe(kind === "offline" ? 500 : 400);
    if (kind === "oversized") expect(parse).not.toHaveBeenCalled();
    if (kind === "missing broker") expect(from).toHaveBeenCalledWith("brokers");
    expect(rpc).not.toHaveBeenCalled();
  },
);

it.each([["CI001", 409], ["CI002", 409], ["CI003", 409], ["CI004", 400],
  ["CI005", 400], ["P0002", 400], ["42501", 403], ["unknown", 500]] as const)(
  "translates confirmation failures (%s) without retrying the write", async (code, status) => {
    read.mockResolvedValue({ import: { status: "PREVIEWED" }, revision: "first", rows: [] });
    rpc.mockResolvedValue({ error: { code } });
    const req = new NextRequest(request.url, { method: "POST", body: JSON.stringify({ import_id: id }) });
    expect((await commit(req)).status).toBe(status);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("confirm_csv_import", expect.objectContaining({
      p_portfolio_id: "mine", p_import_id: id, p_candidates: { revision: "first", rows: [] },
    }));
  },
);

it("limits import history to the current portfolio and fails closed on database errors", async () => {
  const query = {
    select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(),
    limit: vi.fn().mockResolvedValueOnce({ data: [{ id }] }).mockResolvedValueOnce({ error: {} })
      .mockRejectedValueOnce(new Error("connection lost")),
  };
  from.mockReturnValue(query);
  const req = new NextRequest(request.url);
  expect(await (await historyGet(req)).json()).toEqual({ data: [{ id }] });
  expect(query.eq).toHaveBeenCalledWith("portfolio_id", "mine");
  expect(query.order).toHaveBeenCalledWith("created_at", { ascending: false });
  expect(query.limit).toHaveBeenCalledWith(50);
  expect((await historyGet(req)).status).toBe(500);
  expect((await historyGet(req)).status).toBe(500);
});
