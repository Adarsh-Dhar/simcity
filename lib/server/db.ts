import { Pool, type PoolClient, type QueryResult, type QueryResultRow } from "pg"
import { getConfig } from "./config"

/**
 * Database access. The pool is created lazily on first use so importing this
 * module never connects (or reads configuration). All queries must be
 * parameterized (`$1`, `$2`, ...); never concatenate player-supplied values
 * into query text (Req 7.4).
 */
let pool: Pool | undefined

export function getPool(): Pool {
  if (!pool) {
    const config = getConfig()
    pool = new Pool({ connectionString: config.databaseUrl, max: config.dbPoolMax })
    // An idle client error must not crash the process; the pool discards it.
    pool.on("error", () => {})
  }
  return pool
}

/** Closes the pool (shutdown and tests). A later `getPool()` creates a new one. */
export async function closePool(): Promise<void> {
  const p = pool
  pool = undefined
  if (p) await p.end()
}

export function query<R extends QueryResultRow = QueryResultRow>(
  text: string,
  params: readonly unknown[] = [],
): Promise<QueryResult<R>> {
  return getPool().query<R>(text, params as unknown[])
}

/** SQLSTATE codes that mean the whole transaction can safely be retried. */
const RETRYABLE_CODES = new Set(["40001", "40P01"]) // serialization_failure, deadlock_detected

export function isSerializationFailure(err: unknown): boolean {
  return typeof err === "object" && err !== null && RETRYABLE_CODES.has((err as { code?: string }).code ?? "")
}

export interface TransactionOptions {
  /** Total attempts including the first. Default 3. */
  readonly maxAttempts?: number
  readonly isolationLevel?: "READ COMMITTED" | "REPEATABLE READ" | "SERIALIZABLE"
}

const ISOLATION_SQL = new Set(["READ COMMITTED", "REPEATABLE READ", "SERIALIZABLE"])

/**
 * Runs `fn` inside BEGIN/COMMIT. Any thrown error triggers ROLLBACK and is
 * rethrown. Serialization failures and deadlocks roll back and re-run `fn`
 * from the start on a fresh transaction, up to `maxAttempts` times, so `fn`
 * must be free of side effects outside the database.
 */
export async function withTransaction<T>(
  fn: (client: PoolClient) => Promise<T>,
  options: TransactionOptions = {},
): Promise<T> {
  const maxAttempts = Math.max(1, options.maxAttempts ?? 3)
  const begin = options.isolationLevel && ISOLATION_SQL.has(options.isolationLevel)
    ? `BEGIN ISOLATION LEVEL ${options.isolationLevel}`
    : "BEGIN"
  for (let attempt = 1; ; attempt++) {
    const client = await getPool().connect()
    let release: boolean | Error = false
    try {
      await client.query(begin)
      const result = await fn(client)
      await client.query("COMMIT")
      return result
    } catch (err) {
      try {
        await client.query("ROLLBACK")
      } catch (rollbackErr) {
        // The connection is unusable; make the pool discard it.
        release = rollbackErr instanceof Error ? rollbackErr : new Error("rollback failed")
      }
      if (attempt < maxAttempts && isSerializationFailure(err)) continue
      throw err
    } finally {
      client.release(release)
    }
  }
}
