import { fileURLToPath } from "node:url"
import { defineConfig } from "vitest/config"

// Standalone config for the BuildIt parity suite. It deliberately has no
// globalSetup (the main config starts a PostgreSQL container), so parity runs
// need nothing but Node.
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL(".", import.meta.url)) } },
  test: {
    include: ["tests/buildit-parity/**/*.test.ts"],
    exclude: ["**/node_modules/**"],
    testTimeout: 30_000,
  },
})
