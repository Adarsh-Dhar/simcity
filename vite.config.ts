import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"
import path from "node:path"

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { "@": path.resolve(__dirname, ".") },
  },
  build: {
    outDir: "dist/client",
    rollupOptions: {
      input: {
        index: path.resolve(__dirname, "src/client/index.html"),
        splash: path.resolve(__dirname, "src/client/splash.html"),
      },
    },
  },
})
