import { MARKET } from "./config"
import { duplicateAction, storageFree, withIdempotencyKey } from "./engine"
import {
  OFFICIAL_REGIONS,
  RETIRED_REGION_MAP,
  type OfficialRegionDef,
  type RegionalGoodDef,
} from "./regions.catalogue"
import { debitRegionalCurrency, regionalCurrencyBalance, type StoreResult } from "./store"
import type { CityState, Inventory } from "./types"

export { OFFICIAL_REGIONS, RETIRED_REGION_MAP }
export type { OfficialRegionDef, RegionalGoodDef }

/**
 * Pure Region assignment and change rules (Req 19.1, 19.2, 19.6, 19.7, 19.8).
 * The server (`lib/server/regions.ts`) applies the same functions to rows it
 * has locked, so the cap holds under both.
 */

/** Minimum time between two Region changes of one City (Req 19.6). */
export const REGION_CHANGE_COOLDOWN_MS = 30 * 24 * 60 * 60 * 1000

export interface RegionCount {
  id: string
  cityCount: number
}

/**
 * The Region a new City joins: the first Region (in the given order) holding
 * fewer than `max` Cities, or null when every Region is full (Req 19.1, 19.2).
 */
export function pickRegionForNewCity(regions: readonly RegionCount[], max: number = MARKET.regionMaxCities): string | null {
  for (const r of regions) if (r.cityCount < max) return r.id
  return null
}

/** Adds one City to `regions`, creating a Region (id from `newId`) when all are full. */
export function assignNewCity(
  regions: readonly RegionCount[],
  newId: () => string,
  max: number = MARKET.regionMaxCities,
): { regions: RegionCount[]; regionId: string } {
  const picked = pickRegionForNewCity(regions, max)
  const regionId = picked ?? newId()
  const base = picked === null ? [...regions, { id: regionId, cityCount: 0 }] : regions
  return { regions: base.map((r) => (r.id === regionId ? { ...r, cityCount: r.cityCount + 1 } : r)), regionId }
}

export type RegionChangeRejection = "region_cooldown" | "region_full" | "not_found" | "same_region"

export type RegionChangeCheck = { ok: true } | { ok: false; error: RegionChangeRejection }

/**
 * Whether a City may move to the target Region now (Req 19.6, 19.7).
 * `lastChangedAt` is null when the City never changed Region.
 * `target` is null when the target Region does not exist.
 */
export function checkRegionChange(input: {
  currentRegionId: string | null
  target: RegionCount | null
  lastChangedAt: number | null
  now: number
  max?: number
}): RegionChangeCheck {
  const { currentRegionId, target, lastChangedAt, now, max = MARKET.regionMaxCities } = input
  if (!target) return { ok: false, error: "not_found" }
  if (target.id === currentRegionId) return { ok: false, error: "same_region" }
  if (lastChangedAt !== null && now - lastChangedAt < REGION_CHANGE_COOLDOWN_MS) return { ok: false, error: "region_cooldown" }
  if (target.cityCount >= max) return { ok: false, error: "region_full" }
  return { ok: true }
}

/** Moves one City between Regions in a count table. The caller has already checked the move. */
export function applyRegionChange(regions: readonly RegionCount[], from: string | null, to: string): RegionCount[] {
  return regions.map((r) => (r.id === to ? { ...r, cityCount: r.cityCount + 1 } : r.id === from ? { ...r, cityCount: r.cityCount - 1 } : r))
}

// ---------------------------------------------------------------------------
// Official_Regions (buildit-mechanics-parity-rebuild Req 2)

/** Whether the player meets the region's gate; both comparisons are `>=` (Req 2.2). */
export function regionGateMet(region: OfficialRegionDef, capitalLevel: number, totalPopulation: number): boolean {
  return region.gate.kind === "capital_level" ? capitalLevel >= region.gate.level : totalPopulation >= region.gate.threshold
}

export function officialRegionById(id: string): OfficialRegionDef | undefined {
  return activeCatalogue.find((r) => r.id === id)
}

/** True for a previous custom region that has no Official_Region; it stays resolvable by its old id (Req 2.5). */
export function isRetiredRegion(id: string): boolean {
  return Object.prototype.hasOwnProperty.call(RETIRED_REGION_MAP, id) && RETIRED_REGION_MAP[id] === null
}

export interface RegionMigrationEntry {
  previousRegionId: string
  mappedRegionId: string
}

/**
 * Remaps a city whose region is a previous custom id to its Official_Region, once (Req 2.4).
 * Only `satelliteTheme` and the `regionMigratedAt` marker change. A city with no mapping, an
 * unknown region or an already-set marker is returned as the same object, with no entry (Req 2.5).
 */
export function migrateRegion(city: CityState, now: number = Date.now()): { city: CityState; changeLogEntry?: RegionMigrationEntry } {
  if (city.regionMigratedAt !== undefined) return { city }
  const previous = city.satelliteTheme
  if (previous === undefined || !Object.prototype.hasOwnProperty.call(RETIRED_REGION_MAP, previous)) return { city }
  const mapped = RETIRED_REGION_MAP[previous]
  if (mapped === null) return { city }
  return { city: { ...city, satelliteTheme: mapped, regionMigratedAt: now }, changeLogEntry: { previousRegionId: previous, mappedRegionId: mapped } }
}

const URL_RE = /^https?:\/\/\S+$/
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

export interface CatalogueError {
  regionId: string
  /** The unsourced (or missing) item id; "" when the region has none of a kind. */
  itemId: string
  kind: "building" | "resource" | "good"
  message: string
}

export type CatalogueValidation =
  | { ok: true; catalogue: readonly OfficialRegionDef[] }
  | { ok: false; catalogue: readonly OfficialRegionDef[]; error: CatalogueError }

/**
 * Validates a candidate catalogue (Req 2.6). On the first region holding a building, resource or
 * good without an http(s) source and a YYYY-MM-DD date, returns an error naming the region and the
 * item together with `previous` as the catalogue to keep in effect.
 */
export function validateCatalogue(candidate: readonly OfficialRegionDef[], previous: readonly OfficialRegionDef[] = activeCatalogue): CatalogueValidation {
  for (const region of candidate) {
    const kinds: { kind: CatalogueError["kind"]; ids: readonly string[] }[] = [
      { kind: "building", ids: region.buildings },
      { kind: "resource", ids: region.resources },
      { kind: "good", ids: region.regionalGoods.map((g) => g.id) },
    ]
    for (const { kind, ids } of kinds) {
      if (ids.length === 0) {
        return { ok: false, catalogue: previous, error: { regionId: region.id, itemId: "", kind, message: `Region ${region.id} has no ${kind}.` } }
      }
      for (const itemId of ids) {
        const ref = region.sources[itemId]
        if (!ref || !URL_RE.test(ref.url) || !DATE_RE.test(ref.retrieved)) {
          return { ok: false, catalogue: previous, error: { regionId: region.id, itemId, kind, message: `Region ${region.id}: ${kind} ${itemId} has no source.` } }
        }
      }
    }
  }
  return { ok: true, catalogue: candidate }
}

let activeCatalogue: readonly OfficialRegionDef[] = OFFICIAL_REGIONS

/** The catalogue in effect: the last candidate that passed validation, else `OFFICIAL_REGIONS`. */
export function currentCatalogue(): readonly OfficialRegionDef[] {
  return activeCatalogue
}

/** Validates `candidate` and makes it current only when valid; otherwise the previous catalogue stays (Req 2.6). */
export function applyCandidateCatalogue(candidate: readonly OfficialRegionDef[]): CatalogueValidation {
  const result = validateCatalogue(candidate, activeCatalogue)
  if (result.ok) activeCatalogue = result.catalogue
  return result
}

/**
 * Buys `qty` units of a Regional_Good with the region's currency (Req 2.9, 2.10). The debit goes
 * through `debitRegionalCurrency`; the good is added to the inventory in the same state
 * transition. Any rejection returns the error and leaves the city untouched.
 */
export function purchaseRegionalGood(
  city: CityState,
  regionId: string,
  goodId: string,
  qty = 1,
  idempotencyKey?: string,
): StoreResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate && duplicate.ok) return { ok: true, state: duplicate.state, lines: [] }
  const region = officialRegionById(regionId)
  const good = region?.regionalGoods.find((g) => g.id === goodId)
  if (!region || !good) return { ok: false, error: { code: "not_found", message: "Unknown region or Regional Good." } }
  if (!Number.isInteger(qty) || qty < 1) return { ok: false, error: { code: "invalid_state", message: "Quantity must be a whole number of at least 1." } }
  const cost = good.price * qty
  if (regionalCurrencyBalance(city, region.id) < cost) {
    return { ok: false, error: { code: "insufficient_funds", message: "Not enough Regional Currency." } }
  }
  if (qty > storageFree(city)) return { ok: false, error: { code: "storage_full", message: "Storage is full. Make room first." } }
  const debited = debitRegionalCurrency(city, region.id, cost)
  if (!debited.ok) return debited
  const held = (debited.state.inventory as Record<string, number | undefined>)[good.id] ?? 0
  const inventory = { ...debited.state.inventory, [good.id]: held + qty } as Inventory
  return {
    ok: true,
    state: withIdempotencyKey({ ...debited.state, inventory }, idempotencyKey),
    lines: debited.lines,
  }
}
