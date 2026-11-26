#!/usr/bin/env node
// Playwright webServer entry (Task 27.1). Provides a disposable PostgreSQL database,
// applies migrations, builds the app for production (unless E2E_SKIP_BUILD=1) and serves it.
//
// Database: E2E_DATABASE_URL uses an existing empty database; otherwise a postgres:16-alpine
// testcontainer is started and removed when this process exits.
import { spawn, spawnSync } from "node:child_process"
import { mkdirSync, writeFileSync } from "node:fs"
import path from "node:path"
import { Client } from "pg"
import { runner } from "node-pg-migrate"

const root = process.cwd()
const port = process.env.E2E_PORT || "3100"
let container

async function stopContainer() {
  const c = container
  container = undefined
  if (c) await c.stop({ remove: true, removeVolumes: true }).catch(() => {})
}

async function databaseUrl() {
  if (process.env.E2E_DATABASE_URL) return process.env.E2E_DATABASE_URL
  const { PostgreSqlContainer } = await import("@testcontainers/postgresql")
  container = await new PostgreSqlContainer("postgres:16-alpine").start()
  return container.getConnectionUri()
}

async function migrate(url) {
  const client = new Client({ connectionString: url })
  await client.connect()
  try {
    await runner({
      dbClient: client,
      dir: path.join(root, "migrations"),
      direction: "up",
      migrationsTable: "pgmigrations",
      checkOrder: true,
      singleTransaction: false,
      logger: { debug() {}, info() {}, warn() {}, error() {} },
    })
  } finally {
    await client.end().catch(() => {})
  }
}

async function main() {
  const url = await databaseUrl()
  await migrate(url)
  // Lets specs reach the disposable database for state the API cannot produce (e2e/db.ts).
  mkdirSync(path.join(root, "test-results"), { recursive: true })
  writeFileSync(path.join(root, "test-results", "e2e-database-url.txt"), url)
  const env = {
    ...process.env,
    DATABASE_URL: url,
    SESSION_SIGNING_KEY: process.env.SESSION_SIGNING_KEY || "e2e-signing-key-e2e-signing-key-0123456789",
    ALLOWED_ORIGIN: `http://127.0.0.1:${port}`,
    NODE_ENV: "production",
    PORT: port,
  }
  if (process.env.E2E_SKIP_BUILD !== "1") {
    const build = spawnSync("pnpm", ["exec", "next", "build"], { stdio: "inherit", cwd: root, env })
    if (build.status !== 0) throw new Error("next build failed")
  }
  const server = spawn("pnpm", ["exec", "next", "start", "-p", port, "-H", "127.0.0.1"], {
    stdio: "inherit",
    cwd: root,
    env,
  })
  const shutdown = async (code) => {
    server.kill("SIGTERM")
    await stopContainer()
    process.exit(code)
  }
  process.on("SIGINT", () => shutdown(0))
  process.on("SIGTERM", () => shutdown(0))
  server.on("exit", (code) => shutdown(code ?? 0))
}

main().catch(async (err) => {
  console.error(`[e2e-server] ${err instanceof Error ? err.message : String(err)}`)
  await stopContainer()
  process.exit(1)
})
