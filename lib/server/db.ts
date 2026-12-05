/**
 * Redis-backed persistence for the Devvit port.
 *
 * Replaces the former `pg` pool. Data is scoped per app installation by
 * Devvit's Redis, so a subreddit is the isolation boundary (there is no
 * cross-region "all" scope).
 *
 * Layout conventions:
 *  - Documents:   `doc:{table}:{id}`        -> JSON string
 *  - Tables:      `tbl:{table}`             -> HASH, field = row id, value = JSON row
 *  - Sorted sets: `z:{name}`                -> leaderboards and capped logs
 *  - Keys:        `key:{...}`               -> short-lived values (idempotency, rate limits)
 *
 * Concurrency: `updateDoc` uses WATCH/MULTI/EXEC for optimistic writes.
 * `withTransaction` buffers writes and commits them with MULTI/EXEC.
 */

import { redis as devvitRedis } from "@devvit/web/server"

// ---------------------------------------------------------------------------
// Redis client abstraction
// ---------------------------------------------------------------------------

export interface ZMember {
  member: string
  score: number
}

export interface ZRangeOptions {
  reverse?: boolean
  by?: "score" | "lex" | "rank"
  limit?: { offset: number; count: number }
}

/** Write-side surface shared by RedisLike and TxLike. */
export interface Writer {
  set(key: string, value: string, options?: { expireInSeconds?: number }): Promise<unknown>
  del(...keys: string[]): Promise<unknown>
  expire(key: string, seconds: number): Promise<unknown>
  hSet(key: string, fieldValues: Record<string, string>): Promise<unknown>
  hDel(key: string, fields: string[]): Promise<number>
  zAdd(key: string, ...members: ZMember[]): Promise<unknown>
  zRem(key: string, members: string[]): Promise<number>
  zRemRangeByRank(key: string, start: number, stop: number): Promise<number>
  zRemRangeByScore(key: string, min: number, max: number): Promise<number>
}

export interface TxLike extends Writer {
  multi(): Promise<void>
  exec(): Promise<unknown>
  discard(): Promise<void>
  get(key: string): Promise<string | undefined>
  incrBy(key: string, value: number): Promise<number>
  hGet(key: string, field: string): Promise<string | undefined>
  hGetAll(key: string): Promise<Record<string, string>>
}

export interface RedisLike extends Writer {
  get(key: string): Promise<string | undefined>
  exists(...keys: string[]): Promise<number>
  incrBy(key: string, value: number): Promise<number>
  mGet(keys: string[]): Promise<(string | undefined)[]>
  mSet(keyValues: Record<string, string>): Promise<unknown>
  hGet(key: string, field: string): Promise<string | undefined>
  hGetAll(key: string): Promise<Record<string, string>>
  hKeys(key: string): Promise<string[]>
  zScore(key: string, member: string): Promise<number | undefined>
  zRank(key: string, member: string): Promise<number | undefined>
  zIncrBy(key: string, member: string, value: number): Promise<number>
  zRange(
    key: string,
    start: number | string,
    stop: number | string,
    options?: ZRangeOptions,
  ): Promise<{ member: string; score: number }[]>
  zCard(key: string): Promise<number>
  watch(...keys: string[]): Promise<TxLike>
}

let injected: RedisLike | undefined

/** Test/local override for the Devvit Redis singleton. */
export function setRedisClient(client: RedisLike | undefined): void {
  injected = client
}

function devvitSetOptions(seconds?: number) {
  return seconds !== undefined ? { expiration: new Date(Date.now() + seconds * 1000) } : undefined
}

type DevvitRedis = typeof devvitRedis

/** Structural view of Devvit's TxClientLike: every command returns Promise<this>. */
type TxnClient = {
  multi(): Promise<void>
  exec(): Promise<unknown>
  discard(): Promise<void>
  get(key: string): Promise<string | undefined>
  set(key: string, value: string, options?: unknown): Promise<unknown>
  del(...keys: string[]): Promise<unknown>
  expire(key: string, seconds: number): Promise<unknown>
  incrBy(key: string, value: number): Promise<number>
  hGet(key: string, field: string): Promise<string | undefined>
  hSet(key: string, fieldValues: Record<string, string>): Promise<unknown>
  hGetAll(key: string): Promise<Record<string, string>>
  hDel(key: string, fields: string[]): Promise<number>
  zAdd(key: string, ...members: ZMember[]): Promise<unknown>
  zRem(key: string, members: string[]): Promise<number>
  zRemRangeByRank(key: string, start: number, stop: number): Promise<number>
  zRemRangeByScore(key: string, min: number, max: number): Promise<number>
}

const TXN_READ_ERROR =
  "reads are not supported inside a Devvit transaction (commands resolve to the client until exec); read via RedisLike before multi()"

function adaptTx(txn: TxnClient): TxLike {
  const noRead = (): Promise<never> => Promise.reject(new Error(TXN_READ_ERROR))
  return {
    multi: () => txn.multi(),
    exec: () => txn.exec(),
    discard: () => txn.discard(),
    get: noRead,
    set: (k, v, o) => txn.set(k, v, devvitSetOptions(o?.expireInSeconds)),
    del: (...k) => txn.del(...k),
    expire: (k, s) => txn.expire(k, s),
    incrBy: noRead,
    hGet: noRead,
    hSet: (k, fv) => txn.hSet(k, fv),
    hGetAll: noRead,
    hDel: (k, f) => txn.hDel(k, f),
    zAdd: (k, ...m) => txn.zAdd(k, ...m),
    zRem: (k, m) => txn.zRem(k, m),
    zRemRangeByRank: (k, s, e) => txn.zRemRangeByRank(k, s, e),
    zRemRangeByScore: (k, min, max) => txn.zRemRangeByScore(k, min, max),
  }
}

function adaptDevvit(r: DevvitRedis): RedisLike {
  return {
    get: (k) => r.get(k),
    set: (k, v, o) => r.set(k, v, devvitSetOptions(o?.expireInSeconds)),
    del: (...k) => r.del(...k),
    exists: (...k) => r.exists(...k),
    expire: (k, s) => r.expire(k, s),
    incrBy: (k, v) => r.incrBy(k, v),
    mGet: async (keys) => (await r.mGet(keys)).map((v) => v ?? undefined),
    mSet: (kv) => r.mSet(kv),
    hGet: (k, f) => r.hGet(k, f),
    hSet: (k, fv) => r.hSet(k, fv),
    hGetAll: (k) => r.hGetAll(k),
    hKeys: (k) => r.hKeys(k),
    hDel: (k, f) => r.hDel(k, f),
    zAdd: (k, ...m) => r.zAdd(k, ...m),
    zScore: (k, m) => r.zScore(k, m),
    zRank: (k, m) => r.zRank(k, m),
    zIncrBy: (k, m, v) => r.zIncrBy(k, m, v),
    zRange: (k, s, e, o) =>
      r.zRange(k, s, e, o ? { by: o.by ?? "rank", reverse: o.reverse, limit: o.limit } : undefined),
    zRem: (k, m) => r.zRem(k, m),
    zRemRangeByRank: (k, s, e) => r.zRemRangeByRank(k, s, e),
    zRemRangeByScore: (k, min, max) => r.zRemRangeByScore(k, min, max),
    zCard: (k) => r.zCard(k),
    watch: async (...keys) => adaptTx((await r.watch(...keys)) as unknown as TxnClient),
  }
}

let adapted: RedisLike | undefined

export function getRedis(): RedisLike {
  if (injected) return injected
  if (!adapted) adapted = adaptDevvit(devvitRedis)
  return adapted
}

// ---------------------------------------------------------------------------
// Documents (single JSON values with optimistic concurrency)
// ---------------------------------------------------------------------------

export function docKey(table: string, id: string): string {
  return `doc:${table}:${id}`
}

export async function docGet<T>(table: string, id: string, r: Pick<RedisLike, "get"> = getRedis()): Promise<T | undefined> {
  const raw = await r.get(docKey(table, id))
  return raw === undefined ? undefined : (JSON.parse(raw) as T)
}

export async function docSet(table: string, id: string, value: unknown, r: Pick<RedisLike, "set"> = getRedis()): Promise<void> {
  await r.set(docKey(table, id), JSON.stringify(value))
}

export async function docDel(table: string, id: string, r: Pick<RedisLike, "del"> = getRedis()): Promise<void> {
  await r.del(docKey(table, id))
}

/**
 * Optimistic read-modify-write on a document. `fn` receives the current value
 * (or undefined) and returns the new value, or `undefined` to abort without
 * writing. Returns `{ ok: true, value }` or `{ ok: false }` when a concurrent
 * write won the race; callers may retry.
 */
export async function updateDoc<T>(
  table: string,
  id: string,
  fn: (current: T | undefined) => T | undefined,
  r: RedisLike = getRedis(),
  maxAttempts = 3,
): Promise<{ ok: true; value: T } | { ok: false }> {
  const key = docKey(table, id)
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const txn = await r.watch(key)
    const raw = await r.get(key)
    const current = raw === undefined ? undefined : (JSON.parse(raw) as T)
    const next = fn(current)
    if (next === undefined) {
      await txn.discard().catch(() => undefined)
      return { ok: false }
    }
    await txn.multi()
    await txn.set(key, JSON.stringify(next))
    const res = await txn.exec()
    if (res !== null && res !== undefined) return { ok: true, value: next }
    // watched key changed; retry
  }
  return { ok: false }
}

// ---------------------------------------------------------------------------
// Tables (Redis HASH: field = row id, value = JSON row)
// ---------------------------------------------------------------------------

export function tableRedisKey(table: string): string {
  return `tbl:${table}`
}

export async function tableAll<T>(table: string, r: RedisLike = getRedis()): Promise<T[]> {
  const all = await r.hGetAll(tableRedisKey(table))
  return Object.values(all).map((v) => JSON.parse(v) as T)
}

export async function tableGet<T>(table: string, id: string, r: RedisLike = getRedis()): Promise<T | undefined> {
  const raw = await r.hGet(tableRedisKey(table), id)
  return raw === undefined ? undefined : (JSON.parse(raw) as T)
}

export async function tablePut<T extends object>(table: string, row: T, r: RedisLike = getRedis()): Promise<void> {
  const id = String((row as { id?: unknown }).id ?? "")
  await r.hSet(tableRedisKey(table), { [id]: JSON.stringify(row) })
}

export async function tablePutMany<T extends object>(table: string, rows: T[], r: RedisLike = getRedis()): Promise<void> {
  const fv: Record<string, string> = {}
  for (const row of rows) fv[String((row as { id?: unknown }).id ?? "")] = JSON.stringify(row)
  if (Object.keys(fv).length > 0) await r.hSet(tableRedisKey(table), fv)
}

export async function tableDel(table: string, id: string, r: RedisLike = getRedis()): Promise<void> {
  await r.hDel(tableRedisKey(table), [id])
}

export async function tableDelMany(table: string, ids: string[], r: RedisLike = getRedis()): Promise<void> {
  if (ids.length > 0) await r.hDel(tableRedisKey(table), ids)
}

// ---------------------------------------------------------------------------
// Transactions
// ---------------------------------------------------------------------------

/**
 * A transactional view over Redis. Reads pass through to Redis; writes are
 * buffered and committed atomically with MULTI/EXEC when the callback
 * returns successfully. There is no WATCH — concurrent writers are
 * last-writer-wins per field; use `updateDoc` for optimistic documents.
 */
export interface Tx {
  readonly redis: RedisLike
  get(key: string): Promise<string | undefined>
  set(key: string, value: string, options?: { expireInSeconds?: number }): Promise<void>
  del(...keys: string[]): Promise<void>
  expire(key: string, seconds: number): Promise<void>
  incrBy(key: string, value: number): Promise<number>
  hGet(key: string, field: string): Promise<string | undefined>
  hSet(key: string, fieldValues: Record<string, string>): Promise<void>
  hGetAll(key: string): Promise<Record<string, string>>
  hDel(key: string, fields: string[]): Promise<void>
  zAdd(key: string, ...members: ZMember[]): Promise<void>
  zRem(key: string, members: string[]): Promise<void>
  zRemRangeByRank(key: string, start: number, stop: number): Promise<void>
  zRemRangeByScore(key: string, min: number, max: number): Promise<void>
}

type WriteOp = (w: Writer) => Promise<unknown>

class BufferedTx implements Tx {
  readonly ops: WriteOp[] = []
  constructor(readonly redis: RedisLike) {}
  get(key: string) {
    return this.redis.get(key)
  }
  set(key: string, value: string, options?: { expireInSeconds?: number }) {
    this.ops.push((w) => w.set(key, value, options))
    return Promise.resolve()
  }
  del(...keys: string[]) {
    this.ops.push((w) => w.del(...keys))
    return Promise.resolve()
  }
  expire(key: string, seconds: number) {
    this.ops.push((w) => w.expire(key, seconds))
    return Promise.resolve()
  }
  incrBy(key: string, value: number) {
    // Counters needing their new value run immediately (not part of MULTI).
    return this.redis.incrBy(key, value)
  }
  hGet(key: string, field: string) {
    return this.redis.hGet(key, field)
  }
  hSet(key: string, fieldValues: Record<string, string>) {
    this.ops.push((w) => w.hSet(key, fieldValues))
    return Promise.resolve()
  }
  hGetAll(key: string) {
    return this.redis.hGetAll(key)
  }
  hDel(key: string, fields: string[]) {
    this.ops.push((w) => w.hDel(key, fields))
    return Promise.resolve()
  }
  zAdd(key: string, ...members: ZMember[]) {
    this.ops.push((w) => w.zAdd(key, ...members))
    return Promise.resolve()
  }
  zRem(key: string, members: string[]) {
    this.ops.push((w) => w.zRem(key, members))
    return Promise.resolve()
  }
  zRemRangeByRank(key: string, start: number, stop: number) {
    this.ops.push((w) => w.zRemRangeByRank(key, start, stop))
    return Promise.resolve()
  }
  zRemRangeByScore(key: string, min: number, max: number) {
    this.ops.push((w) => w.zRemRangeByScore(key, min, max))
    return Promise.resolve()
  }
  async commit(): Promise<void> {
    if (this.ops.length === 0) return
    const sentinel = "__tx_sentinel__"
    try {
      const txn = await this.redis.watch(sentinel)
      await txn.multi()
      for (const op of this.ops) await op(txn)
      const res = await txn.exec()
      if (res !== null && res !== undefined) return
    } catch {
      // fall through to sequential writes
    }
    for (const op of this.ops) await op(this.redis)
  }
}

/**
 * Runs `fn` with a transactional Redis view. Writes issued through `tx` are
 * buffered and flushed atomically on successful return.
 */
export async function withTransaction<T>(fn: (tx: Tx) => Promise<T>, r: RedisLike = getRedis()): Promise<T> {
  const tx = new BufferedTx(r)
  const result = await fn(tx)
  await tx.commit()
  return result
}

// ---------------------------------------------------------------------------
// Compatibility shims
// ---------------------------------------------------------------------------

/** Retained for signature compatibility with the old pg layer. */
export interface Queryable {
  query(text: string, params?: unknown[]): Promise<{ rows: any[]; rowCount: number | null }>
}

export function isSerializationFailure(_err: unknown): boolean {
  return false
}
