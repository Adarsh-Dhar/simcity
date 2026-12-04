import { defineConfig } from "vite"
import path from "node:path"

export default defineConfig({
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
})
