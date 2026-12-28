import { availableParallelism } from "node:os";
import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  oxc: false,
  esbuild: {
    jsx: "automatic",
  } as Record<string, unknown>,
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
  test: {
    globals: true,
    // Limit concurrent PGlite startup while leaving a CPU free on smaller hosts.
    pool: "threads",
    maxWorkers: Math.min(4, Math.max(1, availableParallelism() - 1)),
    exclude: ["tests/e2e/**", "node_modules/**", ".opencode/**"],
    coverage: {
      provider: "v8",
      reportOnFailure: true,
      thresholds: {
        statements: 78, branches: 73, functions: 76, lines: 80,
        "src/lib/calculations/twr.ts": { lines: 95 },
        "src/lib/calculations/holdings.ts": { lines: 95 },
        "src/lib/calculations/returns-aggregation.ts": { lines: 95 },
        "src/lib/supabase/middleware.ts": { lines: 95 },
        "src/lib/rate-limit.ts": { lines: 95 },
        "src/app/api/v1/imports/?id?/route.ts": { lines: 95 },
        "src/app/api/v1/imports/history/route.ts": { lines: 95 },
        "src/app/api/v1/imports/csv/preview/route.ts": { lines: 90 },
        "src/app/api/v1/imports/csv/commit/route.ts": { lines: 95 },
      },
      include: ["src/**/*.{ts,tsx}"],
      exclude: ["**/*.d.ts", "**/__tests__/**", "**/*.test.{ts,tsx}"],
      reporter: ["lcov", "text-summary", "json-summary"],
    },
    projects: [
      {
        extends: true,
        test: {
          name: "node",
          environment: "node",
          include: ["src/**/*.test.ts", "tests/**/*.test.ts"],
        },
      },
      {
        extends: true,
        test: {
          name: "dom",
          environment: "jsdom",
          setupFiles: ["./src/__tests__/setup.ts"],
          include: ["src/**/*.test.tsx", "tests/**/*.test.tsx"],
        },
      },
    ],
  },
});
