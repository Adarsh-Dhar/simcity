import { createHash } from "node:crypto"
import type { QueryResult, QueryResultRow } from "pg"
import { query as poolQuery } from "./db"

/**
 * Idempotency_Key storage (Req 9.11, 9.12, 10.7, 10.8). Keys are scoped to an
 * Account. Each key stores a hash of the normalized request body, so replaying
 * the same key with the same content returns the stored result, and reusing
 * the key with different content is rejected.
 *
 * Call `recordApplied` with the transaction client so the key is committed in
 * the same transaction as the City update and Ledger entries; a rolled-back
 * Action therefore never consumes its key (Req 9.7).
 */

/** Minimum retention of an applied key (Req 9.12). */
export const IDEMPOTENCY_RETENTION_MS = 24 * 60 * 60 * 1000

/** Anything with a pg-style `query` (a PoolClient inside a transaction, or the pool). */
export interface Queryable {
  query<R extends QueryResultRow = QueryResultRow>(text: string, params?: unknown[]): Promise<QueryResult<R>>
}

const defaultExecutor: Queryable = {
  query: (text, params) => poolQuery(text, params ?? []) as Promise<QueryResult<never>>,
}

export interface AppliedRecord {
  readonly requestHash: string
  readonly result: unknown
  readonly appliedAt: Date
}

/** Thrown when a key was already used by the same Account for different content (Req 10.8). */
export class IdempotencyMismatchError extends Error {
  readonly code = "idempotency_key_reuse"
  constructor() {
    super("Idempotency key was already used with different request content")
    this.name = "IdempotencyMismatchError"
  }
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize)
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {}
    for (const k of Object.keys(value as object).sort()) {
      const v = (value as Record<string, unknown>)[k]
      if (v !== undefined) out[k] = canonicalize(v)
    }
    return out
  }
  return value
}

/** SHA-256 over the key-order-independent JSON of the request body. */
export function hashRequest(body: unknown): string {
  return createHash("sha256").update(JSON.stringify(canonicalize(body) ?? null)).digest("hex")
}

interface Row extends QueryResultRow {
  request_hash: string
  result: unknown
  applied_at: Date
}

/** Returns the stored record for (account, key), or null when the key was never applied. */
export async function findApplied(
  accountId: string,
  key: string,
  db: Queryable = defaultExecutor,
): Promise<AppliedRecord | null> {
  const res = await db.query<Row>(
    "SELECT request_hash, result, applied_at FROM idempotency_keys WHERE account_id = $1 AND key = $2",
    [accountId, key],
  )
  const row = res.rows[0]
  return row ? { requestHash: row.request_hash, result: row.result, appliedAt: row.applied_at } : null
}

/**
 * Looks up a key for an incoming request. Returns `null` for a new key, the
 * stored record for an identical replay, and throws `IdempotencyMismatchError`
 * when the key exists with a different request hash.
 */
export async function checkReplay(
  accountId: string,
  key: string,
  requestHash: string,
  db: Queryable = defaultExecutor,
): Promise<AppliedRecord | null> {
  const found = await findApplied(accountId, key, db)
  if (!found) return null
  if (found.requestHash !== requestHash) throw new IdempotencyMismatchError()
  return found
}

/**
 * Records a key as applied. If the key already exists with the same hash, the
 * stored result is returned and nothing is overwritten. If it exists with a
 * different hash, throws `IdempotencyMismatchError`. Returns the effective
 * (stored) result.
 */
export async function recordApplied(
  accountId: string,
  key: string,
  requestHash: string,
  result: unknown,
  db: Queryable = defaultExecutor,
): Promise<unknown> {
  const ins = await db.query<Row>(
    `INSERT INTO idempotency_keys (account_id, key, request_hash, result)
     VALUES ($1, $2, $3, $4::jsonb)
     ON CONFLICT (account_id, key) DO NOTHING
     RETURNING request_hash, result, applied_at`,
    [accountId, key, requestHash, JSON.stringify(result ?? null)],
  )
  if (ins.rows.length > 0) return ins.rows[0].result
  const existing = await findApplied(accountId, key, db)
  if (!existing) throw new Error("idempotency key vanished during insert")
  if (existing.requestHash !== requestHash) throw new IdempotencyMismatchError()
  return existing.result
}

/** Deletes keys older than the retention window. Returns the number removed. */
export async function purgeExpired(now: Date = new Date(), db: Queryable = defaultExecutor): Promise<number> {
  const cutoff = new Date(now.getTime() - IDEMPOTENCY_RETENTION_MS)
  const res = await db.query("DELETE FROM idempotency_keys WHERE applied_at < $1", [cutoff])
  return res.rowCount ?? 0
}
