import { createHash, randomBytes } from "node:crypto"
import { getRedis, type RedisLike } from "./db"

/**
 * Idempotency_Key storage (Req 9.11, 9.12, 10.7, 10.8). Keys are scoped to an
 * Account. Each key stores a hash of the normalized request body, so replaying
 * the same key with the same content returns the stored result, and reusing
 * the key with different content is rejected.
 *
 * Keys live in Redis as `idem:{accountId}:{key}` with a 25-hour expiry
 * (retention is >= the required 24h). Pass a `Tx` as `store` to have the write
 * commit with the surrounding transaction.
 */

/** Minimum retention of an applied key (Req 9.12). */
export const IDEMPOTENCY_RETENTION_MS = 24 * 60 * 60 * 1000
const RETENTION_SECONDS = Math.ceil(IDEMPOTENCY_RETENTION_MS / 1000) + 3600

/** Minimal key/value surface satisfied by both RedisLike and Tx. */
export interface KvStore {
  get(key: string): Promise<string | undefined>
  set(key: string, value: string, options?: { expireInSeconds?: number }): Promise<unknown>
}

export interface AppliedRecord {
  readonly requestHash: string
  readonly result: unknown
  readonly appliedAt: number
}

/** Thrown when a key was already used by the same Account for different content (Req 10.8). */
export class IdempotencyMismatchError extends Error {
  readonly code = "idempotency_key_reuse"
  constructor() {
    super("Idempotency key was already used with different request content")
    this.name = "IdempotencyMismatchError"
  }
}

function idemKey(accountId: string, key: string): string {
  return `idem:${accountId}:${key}`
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

/** Random idempotency key for clients that do not supply one. */
export function newIdempotencyKey(): string {
  return randomBytes(16).toString("base64url")
}

/** Returns the stored record for (account, key), or null when the key was never applied. */
export async function findApplied(
  accountId: string,
  key: string,
  store: KvStore = getRedis(),
): Promise<AppliedRecord | null> {
  const raw = await store.get(idemKey(accountId, key))
  if (raw === undefined) return null
  const parsed = JSON.parse(raw) as { requestHash: string; result: unknown; appliedAt: number }
  return { requestHash: parsed.requestHash, result: parsed.result, appliedAt: parsed.appliedAt }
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
  store: KvStore = getRedis(),
): Promise<AppliedRecord | null> {
  const found = await findApplied(accountId, key, store)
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
  store: KvStore = getRedis(),
): Promise<unknown> {
  const k = idemKey(accountId, key)
  const existing = await findApplied(accountId, key, store)
  if (existing) {
    if (existing.requestHash !== requestHash) throw new IdempotencyMismatchError()
    return existing.result
  }
  return writeApplied(accountId, key, requestHash, result, store)
}

/**
 * Write-only variant of `recordApplied` for use inside a commit transaction
 * (TxLike). Devvit's transaction client queues every command until EXEC and
 * resolves reads to the client itself, so `findApplied` cannot run there —
 * callers must have already run `checkReplay` against a RedisLike store.
 */
export async function recordAppliedInTxn(
  accountId: string,
  key: string,
  requestHash: string,
  result: unknown,
  store: KvStore,
): Promise<unknown> {
  return writeApplied(accountId, key, requestHash, result, store)
}

async function writeApplied(
  accountId: string,
  key: string,
  requestHash: string,
  result: unknown,
  store: KvStore,
): Promise<unknown> {
  const record: AppliedRecord = { requestHash, result, appliedAt: Date.now() }
  // SET NX semantics are not exposed; the read-then-write race is benign
  // because identical replays carry identical content.
  await store.set(idemKey(accountId, key), JSON.stringify(record), { expireInSeconds: RETENTION_SECONDS })
  return result
}

/** No-op kept for API compatibility; Redis keys expire on their own. */
export async function purgeExpired(_now: Date = new Date(), _r?: RedisLike): Promise<number> {
  return 0
}
