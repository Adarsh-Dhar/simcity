import { randomUUID } from "node:crypto"
import { CITY_SCHEMA_VERSION } from "../game/config"
import { settle } from "../game/engine"
import { checkSatelliteCreation, createSatelliteCity, transferItems } from "../game/satellite"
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

function toStored(row: SatelliteRow): StoredSatellite {
  const state = (typeof row.state === "string" ? JSON.parse(row.state) : row.state) as CityState
  return { id: row.id, accountId: row.account_id, theme: row.theme, version: row.version, state, lastSettledAt: row.last_settled_at }
}

async function loadSatelliteRow(db: Queryable, accountId: string, forUpdate: boolean): Promise<StoredSatellite | null> {
  const res = await db.query(`SELECT ${COLUMNS} FROM satellite_cities WHERE account_id = $1${forUpdate ? " FOR UPDATE" : ""}`, [accountId])
  return res.rows[0] ? toStored(res.rows[0] as SatelliteRow) : null
}

async function writeSatellite(db: Queryable, accountId: string, state: CityState, expectedVersion: number, settledAt: number): Promise<StoredSatellite> {
  const res = await db.query(
    `UPDATE satellite_cities
        SET state = $1::jsonb, schema_version = $2, version = version + 1,
            last_settled_at = to_timestamp($5::float8 / 1000.0)
      WHERE account_id = $3 AND version = $4
      RETURNING ${COLUMNS}`,
    [JSON.stringify(state), state.schemaVersion, accountId, expectedVersion, settledAt],
  )
  if (!res.rows[0]) throw new Error("satellite update rejected")
  return toStored(res.rows[0] as SatelliteRow)
}

const fail = (error: ErrorCode, fields?: Record<string, string>): SatelliteFailure => ({ ok: false, error, ...(fields ? { fields } : {}) })

/** Founds the Account's Satellite_City in a Themed_Region (Req 26.1, 26.2, 26.3, 26.4). */
export async function createSatellite(
  accountId: string,
  themeId: string,
  clock: () => number = Date.now,
): Promise<{ ok: true; satellite: StoredSatellite; serverTime: number } | SatelliteFailure> {
  return withTransaction(async (client) => {
    const main = await loadCity(accountId, { db: client, forUpdate: true })
    if (!main.ok) return fail(ERROR_CODES.notFound)
    const now = clock()
    const existing = await loadSatelliteRow(client, accountId, true)
    const check = checkSatelliteCreation({ level: main.city.state.level, existingSatellites: existing ? 1 : 0, themeId })
    if (!check.ok) {
      if (check.error === "limit_reached") return fail(ERROR_CODES.limitExceeded, { satellite: "limit_reached" })
      if (check.error === "level_requirement_not_met") return fail(ERROR_CODES.forbidden, { level: "level_requirement_not_met" })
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

/** The Satellite_City settled to Server_Time (not persisted), or null when none exists (Req 26.9). */
export async function getSatellite(
  accountId: string,
  clock: () => number = Date.now,
): Promise<{ satellite: StoredSatellite | null; city: CityState | null; serverTime: number }> {
  const res = await query(`SELECT ${COLUMNS} FROM satellite_cities WHERE account_id = $1`, [accountId])
  const serverTime = clock()
  if (!res.rows[0]) return { satellite: null, city: null, serverTime }
  const satellite = toStored(res.rows[0] as SatelliteRow)
  return { satellite, city: settle(satellite.state, serverTime).state, serverTime }
}

export type TransferDirection = "to_satellite" | "to_main"

export interface TransferInput {
  accountId: string
  direction: TransferDirection
  items: Record<string, number>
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
    const sat = await loadSatelliteRow(client, input.accountId, true)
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
    const updatedSat = await writeSatellite(client, input.accountId, nextSat, sat.version, now)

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
