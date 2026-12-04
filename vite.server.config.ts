import { defineConfig } from "vite"
import path from "node:path"

export default defineConfig({
  resolve: {
    alias: { "@": path.resolve(__dirname, ".") },
  },
  plugins: [
    {
      name: "devvit-server-package-type",
      // The root package.json has no "type": "module", but the Devvit runtime
      // loads the server entry via ESM `import()`. Emit a package.json so
      // dist/server/index.js is treated as an ES module.
      generateBundle() {
        this.emitFile({ type: "asset", fileName: "package.json", source: '{"type":"module"}' })
      },
    },
  ],
  ssr: {
    // Devvit uploads only dist/server and runs it in a sandbox with no
    // node_modules, so every dependency (including @devvit/*) must be bundled.
    noExternal: true,
  },
  build: {
    ssr: "src/server/main.ts",
    outDir: "dist/server",
    rollupOptions: { output: { format: "esm" } },
  },
})
