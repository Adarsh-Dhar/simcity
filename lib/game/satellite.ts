import { ITEM_IDS, MATERIAL_IDS, RESOURCES, SATELLITE_UNLOCK_LEVEL } from "./config"
import { createInitialCity, storageCapacity, storageUsed } from "./engine"
import { themedRegionById } from "./themes"
import type { CityState, InventoryKey } from "./types"

/**
 * Pure Satellite_City and transfer rules (Req 26.1-26.8).
 * The server (`lib/server/satellite.ts`) applies these functions to rows it has locked.
 */

export type SatelliteCreateRejection = "level_requirement_not_met" | "limit_reached" | "unknown_theme"

export type SatelliteCreateCheck = { ok: true } | { ok: false; error: SatelliteCreateRejection }

/** Whether an Account may found a Satellite_City now (Req 26.1, 26.2, 26.3). */
export function checkSatelliteCreation(input: { level: number; existingSatellites: number; themeId: string }): SatelliteCreateCheck {
  if (!themedRegionById(input.themeId)) return { ok: false, error: "unknown_theme" }
  if (input.level < SATELLITE_UNLOCK_LEVEL) return { ok: false, error: "level_requirement_not_met" }
  if (input.existingSatellites >= 1) return { ok: false, error: "limit_reached" }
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
