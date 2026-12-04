#!/usr/bin/env node
// Playwright webServer entry. Builds the client and the e2e server bundle
// (unless E2E_SKIP_BUILD=1) and serves them via e2e/serve.mjs.
import { spawn, spawnSync } from "node:child_process"

const root = process.cwd()
if (process.env.E2E_SKIP_BUILD !== "1") {
  const build = spawnSync("pnpm", ["build"], { stdio: "inherit", cwd: root })
  if (build.status !== 0) throw new Error("client build failed")
  const srv = spawnSync("node", ["scripts/build-server-e2e.mjs"], { stdio: "inherit", cwd: root })
  if (srv.status !== 0) throw new Error("e2e server build failed")
}
const server = spawn("node", ["e2e/serve.mjs"], { stdio: "inherit", cwd: root })
const shutdown = (code) => { server.kill("SIGTERM"); process.exit(code) }
process.on("SIGINT", () => shutdown(0))
process.on("SIGTERM", () => shutdown(0))
server.on("exit", (code) => shutdown(code ?? 0))
