// One-time Future District -> OMEGA save migration (buildit-mechanics-parity-rebuild Req 6.9, 6.10).
//
// Pure function over CityState: it returns either the migrated city with a conversion log, or a
// typed MigrationFailure and never a partially migrated city. The caller commits the result inside
// a transaction (task 13.2 registers the step), so a failure leaves the stored save untouched and
// the migration can be re-run.
import { CURRENCY } from "./config"
import { OMEGA_RESIDENTIAL_TYPES } from "./omega.catalogue"
import type { CityState, MigrationFailure } from "./types"

/** One Change_Log row: a source item, its quantity and either its result or the reason it could not convert. */
export interface ConversionLogEntry {
  source: string
  quantity: number
  /** What the item became (conversions only). */
  result?: string
  /** Why the item could not convert (unconvertible items only). */
  reason?: string
}

export interface FutureDistrictMigrationResult {
  ok: true
  city: CityState
  conversions: ConversionLogEntry[]
  unconvertible: ConversionLogEntry[]
}

/** Future District buildings that no longer exist in the OMEGA model. */
const RETIRED_BUILDING_TYPES: readonly string[] = [
  "neo_exchange",
  "neo_vault",
  "neo_bank",
  "courier_drone",
  "omega_alloy_factory",
  "omega_crystal_factory",
  "omega_workshop",
]

/** Generic OMEGA products that were replaced by Lab components and Research Center items. */
const RETIRED_INVENTORY_KEYS: readonly string[] = ["omega_alloy", "omega_crystal", "omega_cell", "omega_core"]

function failure(reason: string): MigrationFailure {
  return { ok: false, error: "omega_migration_failed", reason }
}

/**
 * Convert Future District data to the OMEGA model.
 *
 * - Neo Credits become NeoSimoleons 1:1 (capped at the currency cap; any excess is logged as unconvertible).
 * - OMEGA residences are registered in the OMEGA level registry at their current level.
 * - Retired Future District buildings and generic OMEGA products have no equivalent; they are
 *   removed and logged as unconvertible with a reason.
 *
 * Guarded by `omegaMigratedAt`: a city that already carries the marker is returned unchanged.
 */
export function migrateFutureDistrict(
  city: CityState,
  now: number = Date.now(),
): FutureDistrictMigrationResult | MigrationFailure {
  if (city.omegaMigratedAt !== undefined) return { ok: true, city, conversions: [], unconvertible: [] }
  try {
    const credits = city.neoCredits ?? 0
    if (!Number.isFinite(credits) || credits < 0) return failure(`Invalid Neo Credits value: ${String(credits)}.`)

    const conversions: ConversionLogEntry[] = []
    const unconvertible: ConversionLogEntry[] = []
    const omega = {
      buildings: {} as Record<string, { level: number }>,
      neoSimoleons: 0,
      neoBankAccrual: 0,
      skyBridges: [],
      drones: [],
      ...city.omega,
    }
    const omegaBuildings: Record<string, { level: number }> = { ...omega.buildings }
    omega.buildings = omegaBuildings

    // Neo Credits -> NeoSimoleons.
    const wholeCredits = Math.floor(credits)
    if (wholeCredits > 0) {
      const total = Math.min(CURRENCY.cap, omega.neoSimoleons + wholeCredits)
      const converted = total - omega.neoSimoleons
      omega.neoSimoleons = total
      if (converted > 0) conversions.push({ source: "neoCredits", quantity: converted, result: "omega.neoSimoleons" })
      if (converted < wholeCredits) {
        unconvertible.push({ source: "neoCredits", quantity: wholeCredits - converted, reason: "Exceeds the NeoSimoleon balance cap." })
      }
    }

    // OMEGA residences and retired buildings.
    const residential = OMEGA_RESIDENTIAL_TYPES as readonly string[]
    const kept = []
    for (const b of city.buildings) {
      if (RETIRED_BUILDING_TYPES.includes(b.type)) {
        unconvertible.push({
          source: b.type,
          quantity: 1,
          reason: "No equivalent in the OMEGA model; the building was removed.",
        })
        continue
      }
      if (residential.includes(b.type) && !omegaBuildings[b.id]) {
        omegaBuildings[b.id] = { level: b.level }
        conversions.push({ source: b.type, quantity: 1, result: `omega.buildings level ${b.level}` })
      }
      kept.push(b)
    }

    // Generic OMEGA products.
    const inventory: Record<string, number> = { ...city.inventory }
    for (const key of RETIRED_INVENTORY_KEYS) {
      const qty = inventory[key]
      if (qty === undefined) continue
      delete inventory[key]
      if (qty > 0) {
        unconvertible.push({ source: key, quantity: qty, reason: "Generic OMEGA product replaced by Lab components and research items." })
      }
    }

    const { neoCredits: _removed, ...rest } = city
    void _removed
    const migrated: CityState = {
      ...rest,
      buildings: kept,
      inventory: inventory as CityState["inventory"],
      omega,
      omegaMigratedAt: now,
    }
    return { ok: true, city: migrated, conversions, unconvertible }
  } catch (error) {
    return failure(error instanceof Error ? error.message : "Unexpected error during OMEGA migration.")
  }
}
