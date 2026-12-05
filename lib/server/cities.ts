import type { CityState } from "../game/types"
import { SAVE_VERSION } from "../accounts"
import { CITY_SCHEMA_VERSION } from "../game/config"
import { ERROR_CODES } from "../shared/errorCodes"
import { setMarketplaceEnabled } from "../game/trade"
import {
  docKey,
  getRedis,
  tableGet,
  tablePut,
  tableRedisKey,
  type RedisLike,
} from "./db"

// The Game_Server runs the online Marketplace: no simulated purchases (Req 15.1).
setMarketplaceEnabled(true)

/**
 * City repository over Redis (Req 8.4, 8.5, 8.6, 8.9, 8.10).
 *
 * Each City is a JSON document at `doc:city:{accountId}`; a small denormalized
 * row in the `citymeta` hash (`tbl:citymeta`, field = accountId) carries the
 * repository metadata plus leaderboard/map fields so listings never have to
 * read full City states.
 *
 * Writes are optimistic: `updateCity` only succeeds when the stored `version`
 * equals the caller's expected version, and bumps it by exactly 1. Both keys
 * are WATCHed so the document and its metadata commit atomically.
 */

/** Highest City Schema_Version this server can read (Req 8.9). */
export const MAX_SUPPORTED_SCHEMA_VERSION = Math.max(CITY_SCHEMA_VERSION, SAVE_VERSION)

/** Anything with a pg-style `query`, kept for signature compatibility. */
export interface Queryable {
  query(text: string, params?: unknown[]): Promise<{ rows: any[]; rowCount: number | null }>
}

/** Database row for a City, with `state` as the stored JSON value. */
export interface CityRow {
  id: string
  account_id: string
  region_id: string | null
  schema_version: number
  version: number
  state: unknown
  last_settled_at: Date | string | null
  region_changed_at: Date | string | null
}

/** City plus its repository metadata. */
export interface StoredCity {
  id: string
  accountId: string
  regionId: string | null
  schemaVersion: number
  version: number
  state: CityState
  lastSettledAt: Date
  regionChangedAt: Date | null
}

/** Denormalized metadata row kept in `tbl:citymeta`. */
export interface CityMeta {
  id: string
  accountId: string
  username: string
  regionId: string | null
  schemaVersion: number
  version: number
  level: number
  population: number
  simoleons: number
  cityCash: number
  buildings: number
  achievements: number
  lastSettledAt: string | null
  regionChangedAt: string | null
  updatedAt: number
}

export type CityLoadResult =
  | { ok: true; city: StoredCity }
  | { ok: false; error: typeof ERROR_CODES.notFound | typeof ERROR_CODES.newerVersion }

export type CityUpdateResult =
  | { ok: true; city: StoredCity }
  | { ok: false; error: typeof ERROR_CODES.versionConflict | typeof ERROR_CODES.notFound }

export type CityCreateResult =
  | { ok: true; city: StoredCity }
  | { ok: false; error: typeof ERROR_CODES.cityExists }

/** The writable columns derived from a CityState. */
export interface SerializedCity {
  schema_version: number
  state: string
}

/** CityState to the values stored in `schema_version` and `state` (jsonb text). */
export function serializeCity(state: CityState): SerializedCity {
  return { schema_version: state.schemaVersion, state: JSON.stringify(state) }
}

/** Inverse of `serializeCity`; accepts jsonb as returned by pg (parsed) or as text. */
export function deserializeCity(row: Pick<CityRow, "state" | "schema_version">): CityState {
  const raw = typeof row.state === "string" ? JSON.parse(row.state) : row.state
  return raw as CityState
}

const META_TABLE = "citymeta"
const metaKey = () => tableRedisKey(META_TABLE)
const cityDocKey = (accountId: string) => docKey("city", accountId)

function toDate(v: Date | string | null | undefined): Date | null {
  if (v == null) return null
  return v instanceof Date ? v : new Date(v)
}

function metaFromStored(city: StoredCity, username = ""): CityMeta {
  const s = city.state as unknown as Record<string, unknown>
  const achievements = s.achievements && typeof s.achievements === "object"
    ? Object.values(s.achievements as Record<string, { claimedTiers?: unknown[] }>)
        .reduce((n, a) => n + (Array.isArray(a?.claimedTiers) ? a.claimedTiers.length : 0), 0)
    : 0
  return {
    id: city.id,
    accountId: city.accountId,
    username,
    regionId: city.regionId,
    schemaVersion: city.schemaVersion,
    version: city.version,
    level: Math.floor(Number(s.level ?? 1)),
    population: Math.floor(Number(s.population ?? 0)),
    simoleons: Math.floor(Number(s.simoleons ?? 0)),
    cityCash: Math.floor(Number(s.cityCash ?? 0)),
    buildings: Array.isArray(s.buildings) ? s.buildings.length : 0,
    achievements,
    lastSettledAt: city.lastSettledAt ? city.lastSettledAt.toISOString() : null,
    regionChangedAt: city.regionChangedAt ? city.regionChangedAt.toISOString() : null,
    updatedAt: Date.now(),
  }
}

async function metaFor(accountId: string, r: RedisLike): Promise<CityMeta | undefined> {
  return tableGet<CityMeta>(META_TABLE, accountId, r)
}

function storedFromParts(accountId: string, state: CityState, meta: CityMeta | undefined): StoredCity {
  return {
    id: meta?.id ?? `city-${accountId}`,
    accountId,
    regionId: meta?.regionId ?? null,
    schemaVersion: state.schemaVersion ?? meta?.schemaVersion ?? 0,
    version: meta?.version ?? 0,
    state,
    lastSettledAt: toDate(meta?.lastSettledAt) ?? new Date(0),
    regionChangedAt: toDate(meta?.regionChangedAt),
  }
}

/**
 * Loads an Account's City. A row whose schema_version exceeds the supported
 * maximum is reported as `newer_version` (Req 8.9).
 */
export async function loadCity(
  accountId: string,
  _opts: { db?: Queryable; forUpdate?: boolean; redis?: RedisLike } = {},
): Promise<CityLoadResult> {
  const r = _opts.redis ?? getRedis()
  const raw = await r.get(cityDocKey(accountId))
  if (raw === undefined) return { ok: false, error: ERROR_CODES.notFound }
  const state = JSON.parse(raw) as CityState
  const meta = await metaFor(accountId, r)
  if ((state.schemaVersion ?? meta?.schemaVersion ?? 0) > MAX_SUPPORTED_SCHEMA_VERSION) {
    return { ok: false, error: ERROR_CODES.newerVersion }
  }
  return { ok: true, city: storedFromParts(accountId, state, meta) }
}

/** All City metadata rows (for region maps and leaderboard refresh). */
export async function allCityMeta(r: RedisLike = getRedis()): Promise<CityMeta[]> {
  const all = await r.hGetAll(metaKey())
  return Object.values(all).map((v) => JSON.parse(v) as CityMeta)
}

export async function cityMeta(accountId: string, r: RedisLike = getRedis()): Promise<CityMeta | undefined> {
  return metaFor(accountId, r)
}

/**
 * Creates the Account's City at version 0; returns `city_exists` if one exists.
 * Writes the state document and its metadata row in one MULTI.
 */
export async function createCity(
  accountId: string,
  state: CityState,
  opts: { db?: Queryable; regionId?: string | null; username?: string; redis?: RedisLike } = {},
): Promise<CityCreateResult> {
  const r = opts.redis ?? getRedis()
  const key = cityDocKey(accountId)
  const txn = await r.watch(key, metaKey())
  const existing = await r.get(key)
  if (existing !== undefined) {
    await txn.discard().catch(() => undefined)
    return { ok: false, error: ERROR_CODES.cityExists }
  }
  const regionId = opts.regionId ?? null
  const now = new Date()
  const doc: StoredCity = {
    id: `city-${accountId}`,
    accountId,
    regionId,
    schemaVersion: state.schemaVersion,
    version: 0,
    state,
    lastSettledAt: now,
    regionChangedAt: null,
  }
  const meta = metaFromStored(doc, opts.username ?? "")
  await txn.multi()
  await txn.set(key, JSON.stringify(state))
  await txn.hSet(metaKey(), { [accountId]: JSON.stringify(meta) })
  const res = await txn.exec()
  if (res === null || res === undefined) return { ok: false, error: ERROR_CODES.cityExists }
  return { ok: true, city: doc }
}

/**
 * Writes `state` only if the stored version equals `expectedVersion`, and
 * increments the version by exactly 1 (Req 8.5). On mismatch nothing is
 * written and `version_conflict` is returned (Req 8.6).
 */
export async function updateCity(
  accountId: string,
  state: CityState,
  expectedVersion: number,
  opts: { db?: Queryable; lastSettledAt?: Date; redis?: RedisLike } = {},
): Promise<CityUpdateResult> {
  const r = opts.redis ?? getRedis()
  const key = cityDocKey(accountId)
  const maxAttempts = 5
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const txn = await r.watch(key, metaKey())
    const raw = await r.get(key)
    if (raw === undefined) {
      await txn.discard().catch(() => undefined)
      return { ok: false, error: ERROR_CODES.notFound }
    }
    const meta = await metaFor(accountId, r)
    const currentVersion = meta?.version ?? 0
    if (currentVersion !== expectedVersion) {
      await txn.discard().catch(() => undefined)
      return { ok: false, error: ERROR_CODES.versionConflict }
    }
    const lastSettledAt = opts.lastSettledAt ?? (meta?.lastSettledAt ? new Date(meta.lastSettledAt) : new Date())
    const next: StoredCity = {
      id: meta?.id ?? `city-${accountId}`,
      accountId,
      regionId: meta?.regionId ?? null,
      schemaVersion: state.schemaVersion,
      version: currentVersion + 1,
      state,
      lastSettledAt,
      regionChangedAt: toDate(meta?.regionChangedAt),
    }
    const nextMeta = metaFromStored(next, meta?.username ?? "")
    await txn.multi()
    await txn.set(key, JSON.stringify(state))
    await txn.hSet(metaKey(), { [accountId]: JSON.stringify(nextMeta) })
    const res = await txn.exec()
    if (res !== null && res !== undefined) return { ok: true, city: next }
    // watched key changed; retry
  }
  return { ok: false, error: ERROR_CODES.versionConflict }
}

/** Sets the Region id on a City's metadata row (region lives outside the state document). */
export async function setCityRegionId(accountId: string, regionId: string | null, r: RedisLike = getRedis()): Promise<void> {
  const meta = await metaFor(accountId, r)
  if (!meta) return
  meta.regionId = regionId
  meta.updatedAt = Date.now()
  await r.hSet(metaKey(), { [accountId]: JSON.stringify(meta) })
}

/** Sets region_changed_at on a City's metadata row. */
export async function setCityRegionChangedAt(accountId: string, at: Date | null, r: RedisLike = getRedis()): Promise<void> {
  const meta = await metaFor(accountId, r)
  if (!meta) return
  meta.regionChangedAt = at ? at.toISOString() : null
  meta.updatedAt = Date.now()
  await r.hSet(metaKey(), { [accountId]: JSON.stringify(meta) })
}

/**
 * Atomic City commit with extra writes. Like `updateCity`, but `extra` runs
 * inside the same WATCH/MULTI/EXEC as the state document and metadata row, so
 * ledger entries, idempotency records and side tables commit with the City.
 * `extra` receives the transaction writer.
 */
export async function commitCity(
  accountId: string,
  state: CityState,
  expectedVersion: number,
  opts: {
    lastSettledAt?: Date
    redis?: RedisLike
    extra?: (txn: import("./db").TxLike) => Promise<void>
    /** Extra keys WATCHed together with the City (e.g. a player document written in `extra`). */
    watchKeys?: string[]
    /**
     * Runs after WATCH and the version check, before MULTI. Reads made here are covered by the
     * watch, so a concurrent write to a watched key aborts the commit. Return false to abort
     * with `version_conflict` (the caller retries on fresh state).
     */
    guard?: (redis: RedisLike) => Promise<boolean>
  } = {},
): Promise<CityUpdateResult> {
  const r = opts.redis ?? getRedis()
  const key = cityDocKey(accountId)
  for (let attempt = 0; attempt < 5; attempt++) {
    const txn = await r.watch(key, metaKey(), ...(opts.watchKeys ?? []))
    const raw = await r.get(key)
    if (raw === undefined) {
      await txn.discard().catch(() => undefined)
      return { ok: false, error: ERROR_CODES.notFound }
    }
    const meta = await metaFor(accountId, r)
    const currentVersion = meta?.version ?? 0
    if (currentVersion !== expectedVersion) {
      await txn.discard().catch(() => undefined)
      return { ok: false, error: ERROR_CODES.versionConflict }
    }
    if (opts.guard && !(await opts.guard(r))) {
      await txn.discard().catch(() => undefined)
      return { ok: false, error: ERROR_CODES.versionConflict }
    }
    const lastSettledAt = opts.lastSettledAt ?? (meta?.lastSettledAt ? new Date(meta.lastSettledAt) : new Date())
    const next: StoredCity = {
      id: meta?.id ?? `city-${accountId}`,
      accountId,
      regionId: meta?.regionId ?? null,
      schemaVersion: state.schemaVersion,
      version: currentVersion + 1,
      state,
      lastSettledAt,
      regionChangedAt: toDate(meta?.regionChangedAt),
    }
    const nextMeta = metaFromStored(next, meta?.username ?? "")
    await txn.multi()
    await txn.set(key, JSON.stringify(state))
    await txn.hSet(metaKey(), { [accountId]: JSON.stringify(nextMeta) })
    if (opts.extra) await opts.extra(txn)
    const res = await txn.exec()
    if (res !== null && res !== undefined) return { ok: true, city: next }
  }
  return { ok: false, error: ERROR_CODES.versionConflict }
}

/**
 * Unlocked variant of `updateCity` for flows that already serialized on the
 * document (e.g. inside `withTransaction`). Still version-checked.
 */
export async function writeCityState(
  accountId: string,
  state: CityState,
  expectedVersion: number,
  opts: { lastSettledAt?: Date; redis?: RedisLike } = {},
): Promise<CityUpdateResult> {
  return updateCity(accountId, state, expectedVersion, opts)
}
