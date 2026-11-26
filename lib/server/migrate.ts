import fs from "node:fs"
import path from "node:path"
import { runner } from "node-pg-migrate"
import { Client } from "pg"

/**
 * Applies ordered SQL migrations from `/migrations` (Req 8.7). node-pg-migrate
 * records applied migrations in `pgmigrations`, runs each exactly once in
 * ascending name order, and runs each in its own transaction, so a failing
 * migration is rolled back and earlier ones stay applied (Req 8.8).
 */
export class MigrationError extends Error {
  readonly version: string | undefined
  /** Each migration runs in its own transaction, so the failing step is always rolled back. */
  readonly rolledBack = true
  constructor(version: string | undefined, cause: unknown) {
    super(`Migration failed${version ? ` at version ${version}` : ""}; the step was rolled back`, { cause })
    this.name = "MigrationError"
    this.version = version
  }
}

export interface MigrateOptions {
  readonly databaseUrl: string
  readonly dir?: string
}

/** Runs all pending migrations. Throws MigrationError naming the failed version. */
export async function runMigrations(options: MigrateOptions): Promise<string[]> {
  const dir = options.dir ?? path.join(process.cwd(), "migrations")
  const client = new Client({ connectionString: options.databaseUrl })
  const applied: string[] = []
  let current: string | undefined
  await client.connect()
  try {
    const result = await runner({
      dbClient: client,
      dir,
      direction: "up",
      migrationsTable: "pgmigrations",
      checkOrder: true,
      singleTransaction: false,
      logger: {
        debug: () => {},
        info: (msg: string) => {
          const m = /^### MIGRATION (\S+) \(UP\) ###/.exec(msg)
          if (m) current = m[1]
        },
        warn: () => {},
        error: () => {},
      },
    })
    for (const m of result) applied.push(m.name)
    return applied
  } catch (err) {
    throw new MigrationError(current, err)
  } finally {
    await client.end().catch(() => {})
  }
}

/** Names (without extension) of the migration files in `dir`, ascending. */
export function listMigrationNames(dir: string = path.join(process.cwd(), "migrations")): string[] {
  return fs
    .readdirSync(dir)
    .filter((f) => /\.(sql|js|ts|cjs|mjs)$/.test(f))
    .map((f) => f.replace(/\.[^.]+$/, ""))
    .sort()
}

/**
 * True when every migration file has been applied (Req 28.4). `runQuery`
 * reads the `pgmigrations` table; a missing table means not current.
 */
export async function isSchemaCurrent(
  runQuery: (sql: string) => Promise<{ rows: { name: string }[] }>,
  dir?: string,
): Promise<boolean> {
  const expected = listMigrationNames(dir)
  try {
    const { rows } = await runQuery("SELECT name FROM pgmigrations")
    const applied = new Set(rows.map((r) => r.name))
    return expected.every((n) => applied.has(n))
  } catch {
    return false
  }
}

/**
 * Startup hook: migrate, and on failure log only the failed version (never
 * connection details) and exit non-zero so no requests are served (Req 8.8).
 */
export async function migrateOrExit(databaseUrl: string): Promise<void> {
  try {
    await runMigrations({ databaseUrl })
  } catch (err) {
    const version = err instanceof MigrationError ? err.version : undefined
    console.error(`[migrate] FATAL: migration failed${version ? ` at version ${version}` : ""}. Exiting.`)
    process.exit(1)
  }
}
