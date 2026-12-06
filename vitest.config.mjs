import { fileURLToPath } from "node:url"
import { defineConfig } from "vitest/config"

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL(".", import.meta.url)) },
  },
  test: {
    // Starts one PostgreSQL container only when a *.db.test.ts file exists (Req 32.2).
    globalSetup: ["./lib/server/__tests__/setup.ts"],
    hookTimeout: 120_000,
    // Heavy fast-check property tests (e.g. idempotency, Vu launch, Pass season,
    // Premium+ boost) exceed the 5s default when the whole suite runs in parallel.
    testTimeout: 30_000,
    // DB-backed files share one database, so they run one at a time.
    // Non-DB files stay parallel via the separate project below.
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          include: ["**/*.test.{ts,tsx}"],
          exclude: ["**/node_modules/**", "**/.next/**", "**/e2e/**", "**/*.db.test.{ts,tsx}", "tests/buildit-parity/**", "buildit-parity-suite/**"],
        },
      },
      {
        extends: true,
        test: {
          name: "db",
          include: ["**/*.db.test.{ts,tsx}"],
          exclude: ["**/node_modules/**", "**/.next/**", "**/e2e/**", "tests/buildit-parity/**", "buildit-parity-suite/**"],
          fileParallelism: false,
        },
      },
    ],
  },
})
