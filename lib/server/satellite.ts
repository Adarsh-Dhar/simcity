import { randomUUID } from "node:crypto"
import { CITY_SCHEMA_VERSION } from "../game/config"
import { settle } from "../game/engine"
import { isRetiredRegion, migrateRegion, OFFICIAL_REGIONS, officialRegionId } from "../game/regions"
import { checkSatelliteCreation, createSatelliteCity, regionUnlockStatus, transferItems, type RegionUnlockStatus } from "../game/satellite"
import type { CityState } from "../game/types"
import { ERROR_CODES, type ErrorCode } from "../shared/errorCodes"
import { writeAudit } from "./audit"
import { loadCity, type Queryable } from "./cities"
import { query, withTransaction } from "./db"
import { checkReplay, IdempotencyMismatchError, recordApplied } from "./idempotency"
import { writeLedger } from "./ledger"

/**
 * Satellite_City repository and transfers (Req 26).
 *
 * The Satellite_City is a row of `satellite_cities` with its own `state`,
 * `version` and `last_settled_at`. Every operation that touches both Cities
 * locks the main City row first, then the satellite row, so concurrent
 * transfers serialize and cannot deadlock.
 */

export interface SatelliteFailure {
  ok: false
  error: ErrorCode
  fields?: Record<string, string>
}

interface SatelliteRow {
  id: string
  account_id: string
  theme: string
  schema_version: number
  version: number
  state: unknown
  last_settled_at: Date
}

const COLUMNS = "id, account_id, theme, schema_version, version, state, last_settled_at"

export interface StoredSatellite {
  id: string
  accountId: string
  theme: string
  version: number
  state: CityState
  lastSettledAt: Date
}

/**
 * Reads a row. A legacy region id is replaced with its official id in memory before the Region_Ladder is
 * evaluated (Req 3.4); the stored row changes only when the Satellite_City is next written. A legacy id with no
 * official counterpart is left as it is (Req 3.5) and filtered out by `loadSatelliteRows`.
 */
function toStored(row: SatelliteRow): StoredSatellite {
  const raw = (typeof row.state === "string" ? JSON.parse(row.state) : row.state) as CityState
  const theme = officialRegionId(row.theme) ?? row.theme
  let state = migrateRegion(raw).city
  if (state.satelliteTheme !== undefined && state.satelliteTheme !== theme && !isRetiredRegion(row.theme)) state = { ...state, satelliteTheme: theme }
  return { id: row.id, accountId: row.account_id, theme, version: row.version, state, lastSettledAt: row.last_settled_at }
}

/**
 * All of the Account's Satellite_Cities, oldest first, without the ones in a legacy region that has no official
 * counterpart. Their stored rows are not modified; their ids come back in `unmapped` (Req 3.5).
 */
async function loadSatelliteRowsWithUnmapped(db: Queryable, accountId: string, forUpdate: boolean): Promise<{ usable: StoredSatellite[]; unmapped: string[] }> {
  const res = await db.query(`SELECT ${COLUMNS} FROM satellite_cities WHERE account_id = $1 ORDER BY created_at, id${forUpdate ? " FOR UPDATE" : ""}`, [accountId])
  const rows = res.rows as SatelliteRow[]
  return {
    usable: rows.filter((r) => !isRetiredRegion(r.theme)).map(toStored),
    unmapped: [...new Set(rows.filter((r) => isRetiredRegion(r.theme)).map((r) => r.theme))],
  }
}

async function loadSatelliteRows(db: Queryable, accountId: string, forUpdate: boolean): Promise<StoredSatellite[]> {
  return (await loadSatelliteRowsWithUnmapped(db, accountId, forUpdate)).usable
}

async function writeSatellite(db: Queryable, satelliteId: string, state: CityState, expectedVersion: number, settledAt: number, theme: string): Promise<StoredSatellite> {
  const res = await db.query(
    `UPDATE satellite_cities
        SET state = $1::jsonb, schema_version = $2, version = version + 1,
            last_settled_at = to_timestamp($5::float8 / 1000.0), theme = $6
      WHERE id = $3 AND version = $4
      RETURNING ${COLUMNS}`,
    [JSON.stringify(state), state.schemaVersion, satelliteId, expectedVersion, settledAt, theme],
  )
  if (!res.rows[0]) throw new Error("satellite update rejected")
  return toStored(res.rows[0] as SatelliteRow)
}

const fail = (error: ErrorCode, fields?: Record<string, string>): SatelliteFailure => ({ ok: false, error, ...(fields ? { fields } : {}) })

/** Founds the Account's Satellite_City in a Themed_Region, one per region (Req 10.2-10.4, 10.6). */
export async function createSatellite(
  accountId: string,
  themeId: string,
  clock: () => number = Date.now,
): Promise<{ ok: true; satellite: StoredSatellite; serverTime: number } | SatelliteFailure> {
  return withTransaction(async (client) => {
    const main = await loadCity(accountId, { db: client, forUpdate: true })
    if (!main.ok) return fail(ERROR_CODES.notFound)
    const now = clock()
    const existing = await loadSatelliteRows(client, accountId, true)
    const totalPopulation = main.city.state.population + existing.reduce((sum, e) => sum + (e.state.population ?? 0), 0)
    const check = checkSatelliteCreation({
      capitalLevel: main.city.state.level,
      totalPopulation,
      existingThemes: existing.map((e) => e.theme),
      themeId,
    })
    if (!check.ok) {
      if (check.error === "limit_reached") return fail(ERROR_CODES.limitExceeded, { satellite: "limit_reached" })
      if (check.error === "region_locked") {
        const { condition, required, progress } = check.unlock
        return fail(ERROR_CODES.forbidden, { region: "region_locked", condition, required: String(required), progress: String(progress) })
      }
      return fail(ERROR_CODES.invalidRequest, { themeId: "unknown_theme" })
    }
    const id = randomUUID()
    const state = createSatelliteCity(id, accountId, themeId, main.city.state.level, now)
    const res = await client.query(
      `INSERT INTO satellite_cities (id, account_id, theme, schema_version, version, state, last_settled_at)
       VALUES ($1, $2, $3, $4, 0, $5::jsonb, to_timestamp($6::float8 / 1000.0))
       RETURNING ${COLUMNS}`,
      [id, accountId, themeId, CITY_SCHEMA_VERSION, JSON.stringify(state), now],
    )
    await writeAudit(client, accountId, "satellite_created", { satelliteId: id, theme: themeId })
    return { ok: true as const, satellite: toStored(res.rows[0] as SatelliteRow), serverTime: now }
  })
}

export interface SatelliteListing {
  /** The oldest Satellite_City, or null; kept for single-satellite callers. */
  satellite: StoredSatellite | null
  city: CityState | null
  /** Every Satellite_City with its state settled in memory to Server_Time. */
  satellites: { satellite: StoredSatellite; city: CityState }[]
  /** Unlock status of each Official_Region against the Account's current progress (Req 10.6). */
  regions: RegionUnlockStatus[]
  /** Legacy region ids in stored Satellite_Cities that have no official region. Those cities are left out and stay unmodified in storage (Req 3.5). */
  unmappedRegions: string[]
  serverTime: number
}

/** The Account's Satellite_Cities settled to Server_Time (not persisted) and the region ladder (Req 10.6, 26.9). */
export async function getSatellite(accountId: string, clock: () => number = Date.now): Promise<SatelliteListing> {
  const serverTime = clock()
  const { usable: rows, unmapped } = await loadSatelliteRowsWithUnmapped({ query }, accountId, false)
  const mainRes = await query("SELECT state FROM cities WHERE account_id = $1", [accountId])
  const mainState = mainRes.rows[0] ? ((typeof mainRes.rows[0].state === "string" ? JSON.parse(mainRes.rows[0].state) : mainRes.rows[0].state) as CityState) : null
  const satellites = rows.map((satellite) => ({ satellite, city: settle(satellite.state, serverTime).state }))
  const totalPopulation = (mainState?.population ?? 0) + rows.reduce((sum, r) => sum + (r.state.population ?? 0), 0)
  const regions = OFFICIAL_REGIONS.flatMap((t) => regionUnlockStatus(t.id, mainState?.level ?? 0, totalPopulation) ?? [])
  return { satellite: satellites[0]?.satellite ?? null, city: satellites[0]?.city ?? null, satellites, regions, unmappedRegions: unmapped, serverTime }
}

export type TransferDirection = "to_satellite" | "to_main"

export interface TransferInput {
  accountId: string
  direction: TransferDirection
  items: Record<string, number>
  /** Themed_Region of the Satellite_City to use; defaults to the oldest one. */
  themeId?: string
  cityVersion: number
  idempotencyKey: string
  requestHash: string
  clock?: () => number
}

export interface TransferBody {
  city: CityState
  cityVersion: number
  satellite: CityState
  satelliteVersion: number
  serverTime: number
}

export type TransferOutcome =
  | { ok: true; replayed: boolean; body: TransferBody }
  | { ok: false; error: ErrorCode; fields?: Record<string, string>; conflict?: TransferBody }

/**
 * Debits one Inventory and credits the other in one transaction (Req 26.6).
 * Each City is settled from its own last settlement time and persisted with
 * its own version (Req 26.9). A rejection writes nothing (Req 26.7, 26.8).
 */
export async function transferBetweenCities(input: TransferInput): Promise<TransferOutcome> {
  const clock = input.clock ?? Date.now
  return withTransaction(async (client): Promise<TransferOutcome> => {
    const loaded = await loadCity(input.accountId, { db: client, forUpdate: true })
    if (!loaded.ok) return { ok: false, error: loaded.error }
    const main = loaded.city
    const sats = await loadSatelliteRows(client, input.accountId, true)
    const sat = input.themeId ? sats.find((x) => x.theme === input.themeId) : sats[0]
    if (!sat) return { ok: false, error: ERROR_CODES.notFound, fields: { satellite: "none" } }
    const now = clock()

    let replay
    try {
      replay = await checkReplay(input.accountId, input.idempotencyKey, input.requestHash, client)
    } catch (e) {
      if (e instanceof IdempotencyMismatchError) {
        return { ok: false, error: ERROR_CODES.invalidRequest, fields: { idempotencyKey: "key_reused_with_different_content" } }
      }
      throw e
    }
    if (replay) return { ok: true, replayed: true, body: replay.result as TransferBody }

    const mainSettled = settle(main.state, now).state
    const satSettled = settle(sat.state, now).state
    if (main.version !== input.cityVersion) {
      return {
        ok: false,
        error: ERROR_CODES.versionConflict,
        conflict: { city: mainSettled, cityVersion: main.version, satellite: satSettled, satelliteVersion: sat.version, serverTime: now },
      }
    }

    const toSat = input.direction === "to_satellite"
    const moved = toSat ? transferItems(mainSettled, satSettled, input.items) : transferItems(satSettled, mainSettled, input.items)
    if (!moved.ok) {
      if (moved.code === "storage_full") return { ok: false, error: ERROR_CODES.storageFull }
      const error = moved.code === "insufficient_input" ? ERROR_CODES.insufficientInput : ERROR_CODES.invalidRequest
      return { ok: false, error, fields: { [moved.field]: moved.code === "insufficient_input" ? "insufficient_quantity" : "invalid_quantity" } }
    }
    const nextMain = toSat ? moved.source : moved.destination
    const nextSat = toSat ? moved.destination : moved.source

    const updatedMain = await client.query(
      `UPDATE cities SET state = $1::jsonb, schema_version = $2, version = version + 1,
              last_settled_at = to_timestamp($4::float8 / 1000.0)
        WHERE account_id = $3 AND version = $5 RETURNING version`,
      [JSON.stringify(nextMain), nextMain.schemaVersion, input.accountId, now, main.version],
    )
    if (!updatedMain.rows[0]) throw new Error("city update rejected")
    const updatedSat = await writeSatellite(client, sat.id, nextSat, sat.version, now, sat.theme)

    await writeLedger(client, input.accountId, main.id, main.state, nextMain, `satellite_transfer_${input.direction}`)
    await writeLedger(client, input.accountId, sat.id, sat.state, nextSat, `satellite_transfer_${input.direction}`)

    const body: TransferBody = {
      city: nextMain,
      cityVersion: updatedMain.rows[0].version,
      satellite: updatedSat.state,
      satelliteVersion: updatedSat.version,
      serverTime: now,
    }
    await recordApplied(input.accountId, input.idempotencyKey, input.requestHash, body, client)
    return { ok: true, replayed: false, body }
  })
}
