import { existsSync, readFileSync } from "node:fs"
import path from "node:path"
import { Pool } from "pg"

/** Connection string of the disposable e2e database (env override, else written by scripts/e2e-server.mjs). */
export function e2eDatabaseUrl(): string | undefined {
  if (process.env.E2E_DATABASE_URL) return process.env.E2E_DATABASE_URL
  const file = path.join(process.cwd(), "test-results", "e2e-database-url.txt")
  return existsSync(file) ? readFileSync(file, "utf8").trim() : undefined
}

/** Runs `fn` with a short-lived pool on the e2e database; for state the HTTP API cannot produce (round timing, card grants). */
export async function withE2eDb<T>(fn: (q: Pool["query"]) => Promise<T>): Promise<T> {
  const url = e2eDatabaseUrl()
  if (!url) throw new Error("e2e database URL is not available")
  const pool = new Pool({ connectionString: url, max: 1 })
  try {
    return await fn(pool.query.bind(pool) as Pool["query"])
  } finally {
    await pool.end()
  }
}
