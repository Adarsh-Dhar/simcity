import {
  isCityState,
  isCurrentCityState,
  migrateCity,
  runMigrationChain,
  SAVE_VERSION,
  type MigrationLogEntry,
  type SavedCity,
} from "../accounts"
import { BUILDING_BY_ID, CURRENCY, GRID, MAX_LEVEL, PLOTS, SPECIAL_ITEMS, SPECIAL_ITEM_IDS } from "../game/config"
import { createInitialCity, settle, storageCapacity } from "../game/engine"
import type { Building, CityState } from "../game/types"
import { ERROR_CODES } from "../shared/errorCodes"
import { writeAudit } from "./audit"
import { loadCity, updateCity } from "./cities"
import { convertLegacyTradeIn } from "./legacyTrade"
import { withTransaction } from "./db"

/**
 * Save_Migration (Req 12.3 to 12.8, 12.10, 32.5).
 *
 * `prepareLocalSave` is pure: strict shape check, `migrateCity`, removal of the
 * dev grant and client-supplied extras, and capping of every balance, quantity
 * and level. `migrateLocalSave` then replaces the Account City inside one
 * transaction, writing the audit entry in that same transaction.
 */

/** Amount the dev-only one-time grant credits (see `lib/accounts.ts`). */
const DEV_GRANT_COINS = 10_000_000
const DEV_GRANT_RESOURCE = 10_000

export type PrepareResult =
  | { ok: true; city: CityState; messages: string[]; changeLog: MigrationLogEntry[] }
  | { ok: false; error: typeof ERROR_CODES.invalidSave | typeof ERROR_CODES.newerVersion; reason: string }

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v)
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v)
const invalid = (reason: string): PrepareResult => ({ ok: false, error: ERROR_CODES.invalidSave, reason })

function validBuilding(b: unknown): b is Building {
  if (!isRecord(b)) return false
  const def = typeof b.type === "string" ? BUILDING_BY_ID.get(b.type) : undefined
  return (
    typeof b.id === "string" &&
    b.id.length > 0 &&
    def !== undefined &&
    Number.isInteger(b.x) &&
    Number.isInteger(b.y) &&
    (b.x as number) >= 0 &&
    (b.y as number) >= 0 &&
    (b.x as number) < GRID.width &&
    (b.y as number) < GRID.height &&
    (b.jobs === undefined || Array.isArray(b.jobs))
  )
}

/** True when the inventory carries the signature left by the dev grant (every resource at 10,000 or more). */
function hasDevGrantSignature(city: CityState): boolean {
  if (city.simoleons < DEV_GRANT_COINS) return false
  const base = createInitialCity("x", 0).inventory
  return (Object.keys(base) as (keyof typeof base)[]).every((k) => (city.inventory[k] ?? 0) >= DEV_GRANT_RESOURCE)
}

export function prepareLocalSave(save: { v?: number; city: Record<string, unknown> }, now: number): PrepareResult {
  const v = save.v ?? 1
  if (!Number.isInteger(v) || v < 1) return invalid("v")
  const claimed = save.city.schemaVersion
  if (v > SAVE_VERSION || (Number.isInteger(claimed) && (claimed as number) > SAVE_VERSION)) {
    return { ok: false, error: ERROR_CODES.newerVersion, reason: "newer_version" }
  }
  // Strict shape check (Req 12.5): v5 saves need the full current shape.
  if (v === SAVE_VERSION ? !isCurrentCityState(save.city) : !isCityState(save.city)) return invalid("shape")
  if (!isRecord(save.city.inventory) || !Array.isArray(save.city.buildings)) return invalid("shape")

  let migrated: CityState
  let messages: string[]
  let changeLog: MigrationLogEntry[]
  try {
    // A Local_Save has no server-side permanent VIP points, so the VIP step converts 0.
    const r = migrateCity({ city: save.city as unknown as CityState, v }, { now })
    migrated = r.saved.city
    messages = r.messages
    changeLog = r.changeLog ?? []
  } catch {
    return invalid("migration_failed")
  }

  // Keep only known City fields: unknown keys, including any grant flags, are dropped (Req 12.6).
  const defaults = createInitialCity(typeof migrated.id === "string" && migrated.id ? migrated.id : "city", now)
  // The migration markers (and the VIP state the chain wrote) are the only chain outputs kept; client-supplied
  // rail, OMEGA and mass-transit data stays dropped like every other unknown key.
  const allowed = new Set([
    ...Object.keys(defaults),
    "taxCarry",
    "maintenanceCarryMs",
    "regionMigratedAt",
    "railMigratedAt",
    "omegaMigratedAt",
    "vipMigratedAt",
    "vip",
    "manualProductionMigratedAt",
    "omegaResearchMigratedAt",
    "timeOfDayMigratedAt",
    "economicFocus",
    "focusChangedAt",
    "tech",
    "municipalDaily",
  ])
  const picked: Record<string, unknown> = {}
  for (const [k, val] of Object.entries(migrated)) if (allowed.has(k)) picked[k] = val
  const city = { ...defaults, ...picked, idempotencyKeys: [] } as CityState

  if (typeof city.id !== "string" || city.id.length === 0) return invalid("id")
  for (const f of ["simoleons", "cityCash", "xp", "level", "pendingTaxes", "warehouseCapacity", "lastSettledAt", "population", "rerollsUsed"] as const) {
    if (!isNum(city[f]) || city[f] < 0) return invalid(f)
  }
  if (city.level < 1) return invalid("level")
  for (const f of ["buildings", "objectives", "ledger", "unlockedPlots", "tradeListings", "globalOffers"] as const) {
    if (!Array.isArray(city[f])) return invalid(f)
  }
  if (typeof city.objectivesDate !== "string") return invalid("objectivesDate")
  if (!isRecord(city.inventory) || !isRecord(city.specialItems) || !isRecord(city.achievements) || !isRecord(city.tradeReturnQueue)) {
    return invalid("shape")
  }
  const ids = new Set<string>()
  for (const b of city.buildings) {
    if (!validBuilding(b) || ids.has(b.id)) return invalid("buildings")
    ids.add(b.id)
  }
  const plotIds = new Set(PLOTS.map((p) => p.id))
  if (!city.unlockedPlots.every((p) => typeof p === "string" && plotIds.has(p))) return invalid("unlockedPlots")
  const inventory: Record<string, number> = {}
  for (const [k, q] of Object.entries(city.inventory)) {
    if (!isNum(q) || q < 0) return invalid("inventory")
    inventory[k] = Math.floor(q)
  }
  // Saves written before the catalogue grew lack the newer ids; treat a missing id as 0.
  city.specialItems = { ...city.specialItems }
  for (const id of SPECIAL_ITEM_IDS) {
    if (city.specialItems[id] === undefined) city.specialItems[id] = 0
    const q = city.specialItems[id]
    if (!isNum(q) || q < 0) return invalid("specialItems")
  }

  // Remove the dev grant (Req 12.6).
  let simoleons = city.simoleons
  if (hasDevGrantSignature(city)) simoleons -= DEV_GRANT_COINS

  // Cap balances, levels and quantities (Req 12.5).
  city.simoleons = Math.min(CURRENCY.cap, Math.max(0, Math.floor(simoleons)))
  city.cityCash = Math.min(CURRENCY.cap, Math.floor(city.cityCash))
  city.level = Math.min(MAX_LEVEL, Math.floor(city.level))
  city.xp = Math.floor(city.xp)
  city.pendingTaxes = Math.min(CURRENCY.cap, Math.max(0, Math.floor(city.pendingTaxes)))
  for (const id of SPECIAL_ITEM_IDS) city.specialItems[id] = Math.min(SPECIAL_ITEMS[id].maxHeld, Math.floor(city.specialItems[id]))
  city.lastSettledAt = Math.min(now, Math.floor(city.lastSettledAt))
  let free = storageCapacity({ buildings: city.buildings })
  for (const k of Object.keys(inventory).sort()) {
    inventory[k] = Math.min(inventory[k], free)
    free -= inventory[k]
  }
  city.inventory = inventory as CityState["inventory"]
  city.schemaVersion = SAVE_VERSION
  return { ok: true, city, messages, changeLog }
}

/** One `save_migration_conversion` audit row per Change_Log conversion, in the caller's transaction (Req 3.10, 6.9, 14.10). */
export async function writeConversionAudits(
  client: Parameters<typeof writeAudit>[0],
  accountId: string,
  log: readonly MigrationLogEntry[],
): Promise<void> {
  for (const entry of log) await writeAudit(client, accountId, "save_migration_conversion", { step: entry.step, ...entry.detail })
}

export type MigrateOutcome =
  | { kind: "migrated"; city: CityState; cityVersion: number; serverTime: number; messages: string[] }
  | { kind: "city_exists"; city: CityState; cityVersion: number; serverTime: number }
  | { kind: "invalid_save"; reason: string }
  | { kind: "newer_version" }
  | { kind: "not_found" }

/**
 * Migrates `save` into the Account's City. Replaces the City only when it is
 * unmodified (version 0) and the Account has no earlier successful migration.
 * Every outcome writes one `save_migration` audit row; on any failure the
 * City is left untouched.
 */
export async function migrateLocalSave(
  accountId: string,
  save: { v?: number; city: Record<string, unknown> },
  clock: () => number = Date.now,
): Promise<MigrateOutcome> {
  const now = clock()
  const prepared = prepareLocalSave(save, now)
  return withTransaction(async (client): Promise<MigrateOutcome> => {
    const audit = (outcome: "success" | "failure", code: string, extra: Record<string, unknown> = {}) =>
      writeAudit(client, accountId, "save_migration", { outcome, code, fromVersion: save.v ?? 1, ...extra })

    if (!prepared.ok) {
      await audit("failure", prepared.error, { reason: prepared.reason })
      return prepared.error === ERROR_CODES.newerVersion ? { kind: "newer_version" } : { kind: "invalid_save", reason: prepared.reason }
    }
    const loaded = await loadCity(accountId, { db: client, forUpdate: true })
    if (!loaded.ok) {
      await audit("failure", loaded.error)
      return loaded.error === ERROR_CODES.newerVersion ? { kind: "newer_version" } : { kind: "not_found" }
    }
    // A successful migration bumps the City past version 0, so "once per
    // Account" is enforced by the unmodified check below (Req 12.3, 12.4).
    const stored = loaded.city
    if (stored.version !== 0) {
      await audit("failure", ERROR_CODES.cityExists)
      return {
        kind: "city_exists",
        city: settle(stored.state, now).state,
        cityVersion: stored.version,
        serverTime: now,
      }
    }
    const updated = await updateCity(accountId, prepared.city, stored.version, { db: client, lastSettledAt: new Date(prepared.city.lastSettledAt) })
    if (!updated.ok) throw new Error(`city update rejected: ${updated.error}`)
    await audit("success", "ok", { buildings: prepared.city.buildings.length, level: prepared.city.level })
    await writeConversionAudits(client, accountId, prepared.changeLog)
    // Open simulated trade becomes Marketplace state (Req 15.8, 15.9).
    await convertLegacyTradeIn(client, accountId, now)
    const converted = await loadCity(accountId, { db: client })
    const final = converted.ok ? converted.city : updated.city
    return { kind: "migrated", city: final.state, cityVersion: final.version, serverTime: now, messages: prepared.messages }
  })
}

export type ChainOutcome =
  | { kind: "migrated"; city: CityState; cityVersion: number; conversions: number }
  | { kind: "already_migrated"; city: CityState; cityVersion: number }
  | { kind: "failed"; step: string; reason: string }
  | { kind: "not_found" }
  | { kind: "newer_version" }

/**
 * Runs the region, train, Future District and VIP chain on an Account's stored City. Permanent VIP points are
 * read from `vip_points` in the same transaction. The City is written only when every step returned ok, with one
 * `save_migration_conversion` audit row per conversion; any step failure or database error leaves the City
 * unchanged (a thrown error rolls the whole transaction back, audit rows included) (Req 3.11, 6.10).
 */
export async function migrateStoredCity(accountId: string, clock: () => number = Date.now): Promise<ChainOutcome> {
  const now = clock()
  return withTransaction(async (client): Promise<ChainOutcome> => {
    const loaded = await loadCity(accountId, { db: client, forUpdate: true })
    if (!loaded.ok) return loaded.error === ERROR_CODES.newerVersion ? { kind: "newer_version" } : { kind: "not_found" }
    const stored = loaded.city
    const vipRow = await client.query("SELECT points FROM vip_points WHERE account_id = $1", [accountId])
    const permanentVipPoints = Number(vipRow.rows[0]?.points ?? 0)

    const chain = runMigrationChain(stored.state, { now, permanentVipPoints })
    if (!chain.ok) {
      await writeAudit(client, accountId, "save_migration", { outcome: "failure", code: chain.error, step: chain.step, reason: chain.reason })
      return { kind: "failed", step: chain.step, reason: chain.reason }
    }
    if (chain.city === stored.state) return { kind: "already_migrated", city: stored.state, cityVersion: stored.version }
    const updated = await updateCity(accountId, chain.city, stored.version, { db: client })
    if (!updated.ok) throw new Error(`city update rejected: ${updated.error}`)
    await writeConversionAudits(client, accountId, chain.log)
    return { kind: "migrated", city: updated.city.state, cityVersion: updated.city.version, conversions: chain.log.length }
  })
}

export type { SavedCity }
