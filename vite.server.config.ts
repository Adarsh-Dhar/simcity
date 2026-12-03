import { defineConfig } from "vite"
import path from "node:path"

export default defineConfig({
  resolve: {
    alias: { "@": path.resolve(__dirname, ".") },
  },
  build: {
    ssr: "src/server/index.ts",
    outDir: "dist/server",
    rollupOptions: { output: { format: "esm" } },
  },
})
