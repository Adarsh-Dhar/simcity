import { build } from "vite"
await build({
  root: process.cwd(),
  configFile: false,
  resolve: { alias: { "@": process.cwd() } },
  build: { ssr: "src/server/e2e.ts", outDir: "dist/server-e2e", emptyOutDir: true, rollupOptions: { output: { format: "esm" } } },
  logLevel: "error",
}).then(() => console.log("BUILD OK")).catch((e) => { console.error("FAIL", String(e).slice(0, 3000)); process.exit(1) })
