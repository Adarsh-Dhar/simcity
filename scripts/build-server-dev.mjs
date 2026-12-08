import { build } from "vite"

// Mirror vite.server.config.ts: bake ADMIN_MODE in from the .env files so the
// local dev server honours the same gate as the playtest bundle.
for (const f of [".env", ".env.local"]) {
  try {
    process.loadEnvFile(f)
  } catch {
    // file absent or unreadable — ignore
  }
}

await build({
  root: process.cwd(),
  configFile: false,
  define: { "process.env.ADMIN_MODE": JSON.stringify(process.env.ADMIN_MODE ?? "") },
  resolve: { alias: { "@": process.cwd() } },
  build: { ssr: "src/server/dev.ts", outDir: "dist/server-dev", emptyOutDir: true, rollupOptions: { output: { format: "esm" } } },
  logLevel: "error",
}).then(()=>console.log("BUILD OK")).catch(e => { console.error("FAIL", String(e).slice(0,1500)) })
