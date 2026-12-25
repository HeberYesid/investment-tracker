import { expect, it, vi } from "vitest";

import { loadDemoEvolution } from "@/lib/dashboard/demo-evolution";

const { context, data, service, project } = vi.hoisted(() => ({
  context: vi.fn(), data: vi.fn(), service: vi.fn(), project: vi.fn(),
}));
vi.mock("@/lib/supabase/auth", () => ({ getPortfolioContext: context }));
vi.mock("@/lib/supabase/server", () => ({ createServiceSupabaseClient: service }));
vi.mock("@/lib/dashboard/loader", () => ({ loadDashboardData: data }));
vi.mock("@/lib/dashboard/history", () => ({ projectEvolution: project }));
vi.mock("@/lib/dashboard/aggregate", () => ({ loadDashboardPage: vi.fn() }));

it("rechaza sesiones activas, fechas inválidas e identificadores antes de abrir el cliente de servicio", async () => {
  context.mockResolvedValue({ kind: "active" });
  await expect(loadDemoEvolution({})).rejects.toThrow();
  context.mockResolvedValue({ kind: "anonymous" });
  await expect(loadDemoEvolution({ from: "2026-02-30" })).rejects.toThrow();
  await expect(loadDemoEvolution({ portfolio_id: "20000000-0000-4000-8000-000000000002" })).rejects.toThrow();
  expect(service).not.toHaveBeenCalled();
});

it("limita la serie anónima al portafolio de demostración", async () => {
  context.mockResolvedValue({ kind: "anonymous" });
  service.mockReturnValue("demo-client");
  data.mockResolvedValue("demo-data");
  project.mockReturnValue({ points: [] });
  expect(await loadDemoEvolution({ from: "2026-02-01" })).toEqual({ points: [] });
  expect(data).toHaveBeenCalledWith("20000000-0000-0000-0000-000000000001", "demo-client");
  expect(project).toHaveBeenCalledWith("demo-data", { from: "2026-02-01", granularity: "monthly" });
});
