import { BUILDING_BY_ID, MARKET } from "./config"
import { duplicateAction, isTierZone, storageFree, withIdempotencyKey } from "./engine"
import {
  OFFICIAL_REGIONS,
  RETIRED_REGION_MAP,
  type OfficialRegionDef,
  type RegionalGoodDef,
} from "./regions.catalogue"
import { creditRegionalCurrency, debitRegionalCurrency, regionalCurrencyBalance, type StoreResult } from "./store"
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

/**
 * Residential population standing in `regionId` within this City, summed over
 * the residents of its housing buildings. A Satellite_City counts only for its
 * own themed region (legacy ids are mapped to Official_Region ids first); the
 * Capital City (no `satelliteTheme`) counts toward every region.
 */
export function regionPopulation(city: CityState, regionId: string): number {
  const theme = city.satelliteTheme
  if (theme !== undefined) {
    const mapped = RETIRED_REGION_MAP[theme] ?? theme
    if (mapped !== (RETIRED_REGION_MAP[regionId] ?? regionId)) return 0
  }
  return city.buildings.reduce((sum, b) => {
    if (!isTierZone(b) || b.abandoned || BUILDING_BY_ID.get(b.type)?.category !== "housing") return sum
    return sum + (b.residents ?? 0)
  }, 0)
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

const hasOwn = (o: object, k: string): boolean => Object.prototype.hasOwnProperty.call(o, k)

/** The Official_Region id for a legacy id, the id itself when it is not a legacy id, or null when the legacy id has no counterpart. */
export function officialRegionId(id: string): string | null {
  return hasOwn(RETIRED_REGION_MAP, id) ? RETIRED_REGION_MAP[id] : id
}

/** Re-keys a record whose keys are region ids. Legacy keys with a counterpart move to the official id (summed with an existing value); unmapped keys stay as they are. */
function rekeyRegions(rec: Readonly<Record<string, number>>, merge: (a: number, b: number) => number): { rec: Record<string, number>; renamed: [string, string][] } {
  const out: Record<string, number> = {}
  const renamed: [string, string][] = []
  for (const [k, v] of Object.entries(rec)) {
    const target = hasOwn(RETIRED_REGION_MAP, k) ? RETIRED_REGION_MAP[k] : null
    const key = target ?? k
    if (target !== null) renamed.push([k, target])
    out[key] = hasOwn(out, key) ? merge(out[key], v) : v
  }
  return { rec: out, renamed }
}

/**
 * Remaps a city's legacy region ids to Official_Region ids, once (Req 2.4; audit-remediation Req 3.4).
 * Covers `satelliteTheme`, the `regionalCurrency` balance keys and the `regionTimeSettings` keys, then sets the
 * `regionMigratedAt` marker. A legacy id with no counterpart (`tech`, Req 3.5) is left as it is: the city is not
 * modified for it and the caller reports the id. A city with nothing to remap, or with the marker set, is returned
 * as the same object with no entry. The entry names the first conversion (the theme, else a currency or time key).
 */
export function migrateRegion(city: CityState, now: number = Date.now()): { city: CityState; changeLogEntry?: RegionMigrationEntry } {
  if (city.regionMigratedAt !== undefined) return { city }
  const renamed: [string, string][] = []
  let next: CityState = city
  const previous = city.satelliteTheme
  if (previous !== undefined && hasOwn(RETIRED_REGION_MAP, previous) && RETIRED_REGION_MAP[previous] !== null) {
    renamed.push([previous, RETIRED_REGION_MAP[previous] as string])
    next = { ...next, satelliteTheme: RETIRED_REGION_MAP[previous] as string }
  }
  if (city.regionalCurrency) {
    const r = rekeyRegions(city.regionalCurrency, (a, b) => a + b)
    if (r.renamed.length > 0) {
      renamed.push(...r.renamed)
      next = { ...next, regionalCurrency: r.rec }
    }
  }
  if (city.regionTimeSettings) {
    const r = rekeyRegions(city.regionTimeSettings, (a) => a)
    if (r.renamed.length > 0) {
      renamed.push(...r.renamed)
      next = { ...next, regionTimeSettings: r.rec }
    }
  }
  if (renamed.length === 0) return { city }
  const [previousRegionId, mappedRegionId] = renamed[0]
  return { city: { ...next, regionMigratedAt: now }, changeLogEntry: { previousRegionId, mappedRegionId } }
}

/**
 * Legacy region ids a city still references that have no Official_Region (Req 3.5). The caller loads the city
 * without those regions, leaves the stored data as it is and shows the ids in an error message.
 */
export function unmappedRegionIds(city: Pick<CityState, "satelliteTheme" | "regionalCurrency" | "regionTimeSettings">): string[] {
  const ids = [city.satelliteTheme, ...Object.keys(city.regionalCurrency ?? {}), ...Object.keys(city.regionTimeSettings ?? {})]
  return [...new Set(ids.filter((id): id is string => id !== undefined && isRetiredRegion(id)))]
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
  if (good.price === null) {
    return { ok: false, error: { code: "invalid_state", message: "That Regional Good has no published price." } }
  }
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

// ---------------------------------------------------------------------------
// Export HQ (regional export of the Regional_Good for Regional_Currency)

const EXPORT_HQ_SUFFIX = "_export_hq"

/** Region id when `type` is that region's Export HQ building id, else null. */
export function exportHqRegionId(type: string): string | null {
  if (!type.endsWith(EXPORT_HQ_SUFFIX)) return null
  const regionId = type.slice(0, -EXPORT_HQ_SUFFIX.length)
  return OFFICIAL_REGIONS.some((r) => r.id === regionId) ? regionId : null
}

/**
 * Sells `qty` units of the region's Regional_Good at the Export HQ for the
 * region's Regional_Currency (per-unit price from the region catalogue; goods
 * with a null price cannot be exported). The
 * HQ must be active and the City must be that region's Satellite_City. The
 * Regional_Good leaves the inventory and the currency is credited in the same
 * state transition; rejections leave the city untouched.
 */
export function exportRegionalGood(
  city: CityState,
  buildingId: string,
  qty = 1,
  idempotencyKey?: string,
): StoreResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate && duplicate.ok) return { ok: true, state: duplicate.state, lines: [] }
  const building = city.buildings.find((b) => b.id === buildingId)
  if (!building) return { ok: false, error: { code: "not_found", message: "Building not found." } }
  const regionId = exportHqRegionId(building.type)
  if (!regionId) return { ok: false, error: { code: "invalid_state", message: "That building is not an Export HQ." } }
  if (building.status !== "active") return { ok: false, error: { code: "under_construction", message: "The Export HQ is still under construction." } }
  if (city.satelliteTheme !== regionId) {
    return { ok: false, error: { code: "invalid_state", message: "The Export HQ only operates in its own region." } }
  }
  const region = officialRegionById(regionId)!
  const good = region.regionalGoods[0]
  if (!good) return { ok: false, error: { code: "invalid_state", message: "This region has no Regional Good." } }
  if (!Number.isInteger(qty) || qty < 1) return { ok: false, error: { code: "invalid_state", message: "Quantity must be a whole number of at least 1." } }
  const held = (city.inventory as Record<string, number | undefined>)[good.id] ?? 0
  if (held < qty) return { ok: false, error: { code: "insufficient_input", message: `Not enough ${good.id}.` } }
  const inventory = { ...city.inventory, [good.id]: held - qty } as Inventory
  if (good.price === null) {
    return { ok: false, error: { code: "invalid_state", message: "That Regional Good has no published price." } }
  }
  const credited = creditRegionalCurrency({ ...city, inventory }, regionId, good.price * qty)
  if (!credited.ok) return credited
  return { ok: true, state: withIdempotencyKey(credited.state, idempotencyKey), lines: credited.lines }
}
