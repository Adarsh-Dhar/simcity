import type { CityState } from "../game/types"
import { SAVE_VERSION } from "../accounts"
import { CITY_SCHEMA_VERSION } from "../game/config"
import { ERROR_CODES } from "../shared/errorCodes"
import { setMarketplaceEnabled } from "../game/trade"
import { query } from "./db"

// The Game_Server runs the online Marketplace: no simulated purchases (Req 15.1).
setMarketplaceEnabled(true)

/**
 * City repository over the `cities` table (Req 8.4, 8.5, 8.6, 8.9, 8.10).
 * Writes are optimistic: `updateCity` only succeeds when the stored
 * `version` equals the caller's expected version, and bumps it by exactly 1.
 */

/** Highest City Schema_Version this server can read (Req 8.9). */
export const MAX_SUPPORTED_SCHEMA_VERSION = Math.max(CITY_SCHEMA_VERSION, SAVE_VERSION)

/** Anything with a pg-style `query`, so callers can pass a transaction client. */
export interface Queryable {
  query(text: string, params?: unknown[]): Promise<{ rows: any[]; rowCount: number | null }>
}

const defaultDb: Queryable = { query: (text, params = []) => query(text, params) }

/** Database row for a City, with `state` as the jsonb value. */
export interface CityRow {
  id: string
  account_id: string
  region_id: string | null
  schema_version: number
  version: number
  state: unknown
  last_settled_at: Date
  region_changed_at: Date | null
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

function toStored(row: CityRow): StoredCity {
  return {
    id: row.id,
    accountId: row.account_id,
    regionId: row.region_id,
    schemaVersion: row.schema_version,
    version: row.version,
    state: deserializeCity(row),
    lastSettledAt: row.last_settled_at,
    regionChangedAt: row.region_changed_at,
  }
}

const COLUMNS =
  "id, account_id, region_id, schema_version, version, state, last_settled_at, region_changed_at"

/**
 * Loads an Account's City. A row whose schema_version exceeds the supported
 * maximum is left untouched and reported as `newer_version` (Req 8.9).
 * Pass `forUpdate` inside a transaction to lock the row.
 */
export async function loadCity(
  accountId: string,
  opts: { db?: Queryable; forUpdate?: boolean } = {},
): Promise<CityLoadResult> {
  const db = opts.db ?? defaultDb
  const res = await db.query(
    `SELECT ${COLUMNS} FROM cities WHERE account_id = $1${opts.forUpdate ? " FOR UPDATE" : ""}`,
    [accountId],
  )
  const row = res.rows[0] as CityRow | undefined
  if (!row) return { ok: false, error: ERROR_CODES.notFound }
  if (row.schema_version > MAX_SUPPORTED_SCHEMA_VERSION) return { ok: false, error: ERROR_CODES.newerVersion }
  return { ok: true, city: toStored(row) }
}

/** Creates the Account's City at version 0; returns `city_exists` if one exists. */
export async function createCity(
  accountId: string,
  state: CityState,
  opts: { db?: Queryable; regionId?: string | null } = {},
): Promise<CityCreateResult> {
  const db = opts.db ?? defaultDb
  const s = serializeCity(state)
  const res = await db.query(
    `INSERT INTO cities (account_id, region_id, schema_version, version, state)
     VALUES ($1, $2, $3, 0, $4::jsonb)
     ON CONFLICT (account_id) DO NOTHING
     RETURNING ${COLUMNS}`,
    [accountId, opts.regionId ?? null, s.schema_version, s.state],
  )
  const row = res.rows[0] as CityRow | undefined
  if (!row) return { ok: false, error: ERROR_CODES.cityExists }
  return { ok: true, city: toStored(row) }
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
  opts: { db?: Queryable; lastSettledAt?: Date } = {},
): Promise<CityUpdateResult> {
  const db = opts.db ?? defaultDb
  const s = serializeCity(state)
  const res = await db.query(
    `UPDATE cities
        SET state = $1::jsonb,
            schema_version = $2,
            version = version + 1,
            last_settled_at = COALESCE($5, last_settled_at)
      WHERE account_id = $3 AND version = $4
      RETURNING ${COLUMNS}`,
    [s.state, s.schema_version, accountId, expectedVersion, opts.lastSettledAt ?? null],
  )
  const row = res.rows[0] as CityRow | undefined
  if (row) return { ok: true, city: toStored(row) }
  const exists = await db.query("SELECT 1 FROM cities WHERE account_id = $1", [accountId])
  return { ok: false, error: exists.rows.length > 0 ? ERROR_CODES.versionConflict : ERROR_CODES.notFound }
}
