import { defineConfig, loadEnv } from "vite"
import path from "node:path"

export default defineConfig(({ mode }) => {
  // Bake ADMIN_MODE in from .env/.env.local so the Devvit sandbox (which has
  // no access to the project's env files) sees the same value.
  const env = loadEnv(mode, __dirname, "")
  return {
    define: {
      "process.env.ADMIN_MODE": JSON.stringify(env.ADMIN_MODE ?? ""),
    },
    resolve: {
      alias: { "@": path.resolve(__dirname, ".") },
    },
    ssr: {
      // Devvit uploads only dist/server and runs it in a sandbox with no
      // node_modules, so every dependency (including @devvit/*) must be bundled.
      noExternal: true,
    },
    build: {
      ssr: "src/server/main.ts",
      outDir: "dist/server",
      rollupOptions: {
        output: {
          format: "cjs",
          entryFileNames: "main.cjs",
        },
      },
    },
  }
})
