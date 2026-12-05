import { randomUUID } from "node:crypto"
import { CITY_SCHEMA_VERSION } from "../game/config"
import { settle } from "../game/engine"
import { isRetiredRegion, migrateRegion, OFFICIAL_REGIONS, officialRegionId } from "../game/regions"
import { checkSatelliteCreation, createSatelliteCity, regionUnlockStatus, transferItems, type RegionUnlockStatus } from "../game/satellite"
import type { CityState } from "../game/types"
import { ERROR_CODES, type ErrorCode } from "../shared/errorCodes"
import { writeAudit } from "./audit"
import { loadCity } from "./cities"
import { docGet, docSet, getRedis, tableAll, type RedisLike } from "./db"
import { checkReplay, IdempotencyMismatchError, recordAppliedInTxn, type KvStore } from "./idempotency"
import { writeLedger } from "./ledger"
import { commitCity } from "./cities"

/**
 * Satellite_City repository and transfers (Req 26), Redis port.
 * Each satellite is a doc `doc:satellite:{id}` -> {id, accountId, theme, version, state, lastSettledAt}.
 */

export interface SatelliteFailure {
  ok: false
  error: ErrorCode
  fields?: Record<string, string>
}

export interface StoredSatellite {
  id: string
  accountId: string
  theme: string
  version: number
  state: CityState
  lastSettledAt: Date
}

interface SatelliteDoc {
  id: string
  accountId: string
  theme: string
  version: number
  state: CityState
  lastSettledAt: number
}

const TABLE = "satellite"

async function satellitesOf(accountId: string, r: RedisLike = getRedis()): Promise<SatelliteDoc[]> {
  const all = await tableAll<SatelliteDoc>(TABLE, r)
  return all.filter((s) => s.accountId === accountId)
}

function toStored(d: SatelliteDoc): StoredSatellite {
  const theme = officialRegionId(d.theme) ?? d.theme
  let state = migrateRegion(d.state).city
  if (state.satelliteTheme !== undefined && state.satelliteTheme !== theme && !isRetiredRegion(d.theme)) {
    state = { ...state, satelliteTheme: theme }
  }
  return { id: d.id, accountId: d.accountId, theme, version: d.version, state, lastSettledAt: new Date(d.lastSettledAt) }
}

const fail = (error: ErrorCode, fields?: Record<string, string>): SatelliteFailure => ({ ok: false, error, ...(fields ? { fields } : {}) })

/** Founds the Account's Satellite_City in a Themed_Region, one per region (Req 10.2-10.4, 10.6). */
export async function createSatellite(
  accountId: string,
  themeId: string,
  clock: () => number = Date.now,
): Promise<{ ok: true; satellite: StoredSatellite; serverTime: number } | SatelliteFailure> {
  const r = getRedis()
  const main = await loadCity(accountId, { redis: r })
  if (!main.ok) return fail(ERROR_CODES.notFound)
  const now = clock()
  const existing = (await satellitesOf(accountId, r)).map(toStored)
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
  const doc: SatelliteDoc = { id, accountId, theme: themeId, version: 0, state, lastSettledAt: now }
  await docSet(TABLE, id, doc, r)
  await writeAudit(r, accountId, "satellite_created", { satelliteId: id, theme: themeId }, now)
  return { ok: true as const, satellite: toStored(doc), serverTime: now }
}

export interface SatelliteListing {
  satellite: StoredSatellite | null
  city: CityState | null
  satellites: { satellite: StoredSatellite; city: CityState }[]
  regions: RegionUnlockStatus[]
  unmappedRegions: string[]
  serverTime: number
}

/** The Account's Satellite_Cities settled to Server_Time and the region ladder (Req 10.6, 26.9). */
export async function getSatellite(accountId: string, clock: () => number = Date.now): Promise<SatelliteListing> {
  const r = getRedis()
  const serverTime = clock()
  const docs = (await satellitesOf(accountId, r))
    .map(toStored)
    .filter((s) => officialRegionId(s.theme) !== null || OFFICIAL_REGIONS.some((t) => t.id === s.theme))
  const unmapped = (await satellitesOf(accountId, r))
    .map(toStored)
    .filter((s) => officialRegionId(s.theme) === null && !OFFICIAL_REGIONS.some((t) => t.id === s.theme))
    .map((s) => s.theme)
  const main = await loadCity(accountId, { redis: r })
  const mainState = main.ok ? main.city.state : null
  const satellites = docs.map((satellite) => ({ satellite, city: settle(satellite.state, serverTime).state }))
  const totalPopulation = (mainState?.population ?? 0) + docs.reduce((sum, s) => sum + (s.state.population ?? 0), 0)
  const regions = OFFICIAL_REGIONS.flatMap((t) => regionUnlockStatus(t.id, mainState?.level ?? 0, totalPopulation) ?? [])
  return { satellite: satellites[0]?.satellite ?? null, city: satellites[0]?.city ?? null, satellites, regions, unmappedRegions: unmapped, serverTime }
}

export type TransferDirection = "to_satellite" | "to_main"

export interface TransferInput {
  accountId: string
  direction: TransferDirection
  items: Record<string, number>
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

/** Debits one Inventory and credits the other, committing both Cities atomically-ish (Req 26.6-26.9). */
export async function transferBetweenCities(input: TransferInput): Promise<TransferOutcome> {
  const clock = input.clock ?? Date.now
  const r = getRedis()
  const kv: KvStore = r
  const main = await loadCity(input.accountId, { redis: r })
  if (!main.ok) return { ok: false, error: main.error }
  const sats = (await satellitesOf(input.accountId, r)).map(toStored)
  const sat = input.themeId ? sats.find((x) => x.theme === input.themeId) : sats[0]
  if (!sat) return { ok: false, error: ERROR_CODES.notFound, fields: { satellite: "none" } }
  const now = clock()

  let replay
  try {
    replay = await checkReplay(input.accountId, input.idempotencyKey, input.requestHash, kv)
  } catch (e) {
    if (e instanceof IdempotencyMismatchError) return { ok: false, error: ERROR_CODES.invalidRequest, fields: { idempotencyKey: "key_reused_with_different_content" } }
    throw e
  }
  if (replay) return { ok: true, replayed: true, body: replay.result as TransferBody }
  if (main.city.version !== input.cityVersion) {
    return { ok: false, error: ERROR_CODES.versionConflict, conflict: { city: main.city.state, cityVersion: main.city.version, satellite: sat.state, satelliteVersion: sat.version, serverTime: now } }
  }

  const mainSettled = settle(main.city.state, now).state
  const satSettled = settle(sat.state, now).state
  const toSatellite = input.direction === "to_satellite"
  const r2 = transferItems(toSatellite ? mainSettled : satSettled, toSatellite ? satSettled : mainSettled, input.items)
  if (!r2.ok) {
    const error = r2.code === "insufficient_input" ? ERROR_CODES.insufficientFunds : ERROR_CODES.invalidRequest
    return { ok: false, error, fields: { reason: r2.code } }
  }
  const nextMain = toSatellite ? r2.source : r2.destination
  const nextSat = toSatellite ? r2.destination : r2.source

  // Commit the main City first; the satellite doc write follows in the same request.
  const committed = await commitCity(input.accountId, nextMain, main.city.version, {
    redis: r,
    lastSettledAt: new Date(now),
    extra: async (txn) => {
      await writeLedger(txn, input.accountId, main.city.id, main.city.state, nextMain, `satellite_transfer:${input.direction}`, now)
      const satDoc = (await docGet<SatelliteDoc>(TABLE, sat.id, r)) ?? { id: sat.id, accountId: sat.accountId, theme: sat.theme, version: sat.version, state: sat.state, lastSettledAt: sat.lastSettledAt.getTime() }
      satDoc.state = nextSat
      satDoc.version += 1
      satDoc.lastSettledAt = now
      await docSet(TABLE, sat.id, satDoc, r)
      await writeAudit(txn, input.accountId, "satellite_transfer", { direction: input.direction, satelliteId: sat.id }, now)
      const body: TransferBody = { city: nextMain, cityVersion: main.city.version + 1, satellite: nextSat, satelliteVersion: satDoc.version, serverTime: now }
      await recordAppliedInTxn(input.accountId, input.idempotencyKey, input.requestHash, body, txn)
    },
  })
  if (!committed.ok) {
    if (committed.error === ERROR_CODES.versionConflict) {
      return { ok: false, error: ERROR_CODES.versionConflict, conflict: { city: mainSettled, cityVersion: main.city.version, satellite: satSettled, satelliteVersion: sat.version, serverTime: now } }
    }
    return { ok: false, error: committed.error }
  }
  return { ok: true, replayed: false, body: { city: nextMain, cityVersion: main.city.version + 1, satellite: nextSat, satelliteVersion: sat.version + 1, serverTime: now } }
}
