import { readdirSync } from "node:fs"
import path from "node:path"
import type { TestProject } from "vitest/node"
import { runMigrations } from "../migrate"

/**
 * Vitest globalSetup (Req 32.2). Starts one PostgreSQL container, applies the
 * migrations, and exposes the connection string as `DATABASE_URL` and via
 * `provide("databaseUrl")`. The container is removed in teardown, which Vitest
 * runs after the last test whether tests pass or fail.
 *
 * The container is started lazily: only when a DB-backed test file
 * (`*.db.test.ts`) exists. If Docker is unavailable, DB tests are expected to
 * skip when `databaseUrl` is empty; other tests are unaffected.
 */
declare module "vitest" {
  export interface ProvidedContext {
    databaseUrl: string
  }
}

interface Stoppable {
  stop(options?: { remove?: boolean; removeVolumes?: boolean }): Promise<unknown>
}

function hasDbTests(dir: string): boolean {
  let entries
  try {
    entries = readdirSync(dir, { withFileTypes: true })
  } catch {
    return false
  }
  for (const e of entries) {
    if (e.name === "node_modules" || e.name === ".next" || e.name === ".git") continue
    const full = path.join(dir, e.name)
    if (e.isDirectory() ? hasDbTests(full) : e.name.endsWith(".db.test.ts")) return true
  }
  return false
}

let container: Stoppable | undefined

export async function setup(project: TestProject): Promise<void> {
  project.provide("databaseUrl", "")
  if (!hasDbTests(project.config.root)) return
  const external = process.env.TEST_DATABASE_URL
  if (external) {
    // Use an existing database (e.g. a local Postgres) instead of a container.
    await runMigrations({ databaseUrl: external, dir: path.join(project.config.root, "migrations") })
    process.env.DATABASE_URL = external
    project.provide("databaseUrl", external)
    return
  }
  try {
    const { PostgreSqlContainer } = await import("@testcontainers/postgresql")
    const started = await new PostgreSqlContainer("postgres:16-alpine").start()
    container = started
    const url = started.getConnectionUri()
    await runMigrations({ databaseUrl: url, dir: path.join(project.config.root, "migrations") })
    process.env.DATABASE_URL = url
    project.provide("databaseUrl", url)
  } catch (err) {
    await teardown()
    console.warn(
      `[test-db] PostgreSQL container unavailable (is Docker running?). DB-backed tests will be skipped. ${
        err instanceof Error ? err.message : String(err)
      }`,
    )
  }
}

export async function teardown(): Promise<void> {
  const c = container
  container = undefined
  if (c) await c.stop({ remove: true, removeVolumes: true }).catch(() => {})
}
