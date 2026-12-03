import { build } from "vite"
await build({
  root: process.cwd(),
  configFile: false,
  resolve: { alias: { "@": process.cwd() } },
  build: { ssr: "src/server/dev.ts", outDir: "dist/server-dev", emptyOutDir: true, rollupOptions: { output: { format: "esm" } } },
  logLevel: "error",
}).then(()=>console.log("BUILD OK")).catch(e => { console.error("FAIL", String(e).slice(0,1500)) })
