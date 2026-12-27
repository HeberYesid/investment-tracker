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
      thresholds: { statements: 78, branches: 73, functions: 76, lines: 80 },
      include: ["src/**/*.{ts,tsx}"],
      exclude: ["**/*.d.ts", "**/__tests__/**", "**/*.test.{ts,tsx}"],
      reporter: ["text-summary", "json-summary"],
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
