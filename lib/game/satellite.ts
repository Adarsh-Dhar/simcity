import { ITEM_IDS, MATERIAL_IDS, RESOURCES } from "./config"
import { createInitialCity, storageCapacity, storageUsed } from "./engine"
import { OFFICIAL_REGIONS } from "./regions.catalogue"
import type { CityState, InventoryKey } from "./types"

/**
 * Pure Satellite_City and transfer rules (Req 10, 26.4-26.8).
 * The server (`lib/server/satellite.ts`) applies these functions to rows it has locked.
 */

export type SatelliteCreateRejection = "region_locked" | "limit_reached" | "unknown_theme"

/** What a player must reach to found in a Themed_Region, and how far they are (Req 10.6). */
export interface RegionUnlockStatus {
  themeId: string
  unlocked: boolean
  /** "capital_level" for the first region, "total_population" for later ones (Req 10.3, 10.4). */
  condition: "capital_level" | "total_population"
  required: number
  progress: number
}

export interface SatelliteCreateInput {
  /** Capital_City level. */
  capitalLevel: number
  /** Total Population across all of the Account's Cities. */
  totalPopulation: number
  /** Themed_Region ids that already hold one of the Account's Satellite_Cities. */
  existingThemes: readonly string[]
  themeId: string
}

export type SatelliteCreateCheck =
  | { ok: true }
  | { ok: false; error: "unknown_theme" | "limit_reached" }
  | { ok: false; error: "region_locked"; unlock: RegionUnlockStatus }

/**
 * Unlock state of a region on the Region_Ladder (Req 10.3, 10.4, 10.6). The list, order and gates come from
 * `OFFICIAL_REGIONS` only: a `capital_level` gate needs that Capital_City level, a `population` gate needs that
 * total Population. Monotonic in both inputs. Unknown and legacy ids return undefined.
 */
export function regionUnlockStatus(themeId: string, capitalLevel: number, totalPopulation: number): RegionUnlockStatus | undefined {
  const region = OFFICIAL_REGIONS.find((r) => r.id === themeId)
  if (!region) return undefined
  if (region.gate.kind === "capital_level") {
    return { themeId, unlocked: capitalLevel >= region.gate.level, condition: "capital_level", required: region.gate.level, progress: capitalLevel }
  }
  const required = region.gate.threshold
  return { themeId, unlocked: totalPopulation >= required, condition: "total_population", required, progress: totalPopulation }
}

/** Whether an Account may found a Satellite_City in a region now (Req 10.2, 10.3, 10.4, 10.6). */
export function checkSatelliteCreation(input: SatelliteCreateInput): SatelliteCreateCheck {
  const unlock = regionUnlockStatus(input.themeId, input.capitalLevel, input.totalPopulation)
  if (!unlock) return { ok: false, error: "unknown_theme" }
  if (input.existingThemes.includes(input.themeId)) return { ok: false, error: "limit_reached" }
  if (!unlock.unlocked) return { ok: false, error: "region_locked", unlock }
  return { ok: true }
}

/**
 * A new Satellite_City: its own empty grid, Inventory and settlement time
 * (Req 26.4). It starts at the owner's level with no currency, so founding
 * one grants nothing the main City could not already hold.
 */
export function createSatelliteCity(id: string, accountId: string, themeId: string, ownerLevel: number, now: number): CityState {
  const base = createInitialCity(id, now)
  return {
    ...base,
    level: ownerLevel,
    simoleons: 0,
    cityCash: 0,
    inventory: Object.fromEntries(Object.keys(base.inventory).map((k) => [k, 0])) as CityState["inventory"],
    // Satellite_Cities keep their own empty grid — no starting City Hall.
    buildings: [],
    satelliteOf: accountId,
    satelliteTheme: themeId,
  }
}

export type TransferRejection =
  | { code: "invalid_request"; field: string }
  | { code: "insufficient_input"; field: string }
  | { code: "storage_full"; field: "items" }

export type TransferResult =
  | { ok: true; source: CityState; destination: CityState }
  | ({ ok: false } & TransferRejection)

const TRANSFERABLE: ReadonlySet<string> = new Set<string>([...RESOURCES, ...MATERIAL_IDS, ...ITEM_IDS])

/**
 * Moves items from `source` to `destination` in one step (Req 26.6-26.8).
 * Each quantity must be a positive integer within the source's stock, and the
 * destination may not exceed its Storage_Capacity. All-or-nothing: any
 * rejection returns no new state, so neither Inventory changes.
 * Total quantity per item across both Inventories is conserved (Req 26.10).
 */
export function transferItems(source: CityState, destination: CityState, items: Readonly<Record<string, number>>): TransferResult {
  const entries = Object.entries(items)
  if (entries.length === 0) return { ok: false, code: "invalid_request", field: "items" }
  let total = 0
  for (const [id, qty] of entries) {
    if (!TRANSFERABLE.has(id)) return { ok: false, code: "invalid_request", field: id }
    if (typeof qty !== "number" || !Number.isInteger(qty) || qty <= 0) return { ok: false, code: "invalid_request", field: id }
    if (qty > (source.inventory[id as InventoryKey] ?? 0)) return { ok: false, code: "insufficient_input", field: id }
    total += qty
  }
  if (storageUsed(destination.inventory) + total > storageCapacity(destination)) {
    return { ok: false, code: "storage_full", field: "items" }
  }
  const out = { ...source.inventory }
  const into = { ...destination.inventory }
  for (const [id, qty] of entries) {
    out[id as InventoryKey] = (out[id as InventoryKey] ?? 0) - qty
    into[id as InventoryKey] = (into[id as InventoryKey] ?? 0) + qty
  }
  return { ok: true, source: { ...source, inventory: out }, destination: { ...destination, inventory: into } }
}
