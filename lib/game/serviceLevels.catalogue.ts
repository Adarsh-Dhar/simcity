// Services 2.0 per-level capacity profiles (buildit-parity Milestone 1).
//
// ONE authoritative source for "how much capacity does service building X
// provide at upgrade level N". coverage.ts resolves provider capacity through
// `serviceCapacityAtLevel` before falling back to the static level-1 values on
// BuildingDef/SERVICE_NETWORKS; engine.ts upgradeBuilding uses the same table
// for maxLevel and upgradeCost.
//
// Provenance: every row below is `community_reference` — the per-level
// capacity sequences published in the 19 Nov 2026 Services 2.0 community chart
// (UWorld/PlasmaBo chart, reddit.com/r/SCBuildIt post 1y0l4xt), cross-checked
// against the namu.moe mirror of namu.wiki's SimCity BuildIt facility tables
// (page last modified 2026-10-14, documenting the post-2026-02-18 system).
// These are community references, NOT EA-published values and NOT in-game
// captures; `pnpm test:parity` compares them against the app and real
// captures will supersede them.
//
// Known conflicts with older wikiwiki.jp-derived static capacities are
// recorded in docs/parity-sources.md (e.g. coal plant 12 vs chart 10, small
// sewage pipe 7 vs chart 55). The chart sequences win for the level ladder;
// the static BuildingDef values remain only as the fallback for buildings
// that have no level profile.

export type ServiceLevelEvidence = "ea_official" | "community_reference" | "ea_capture" | "estimate" | "unsourced"

export interface ServiceLevelProfile {
  /** 1-based upgrade level. */
  level: number
  /**
   * Capacity units at this level (demand units for capacity services; zone
   * demand units inside the coverage rectangle for area services).
   */
  capacity: number | null
  /** Simoleon cost of upgrading INTO this level. `null` = unpublished. */
  upgradeCost?: number | null
}

export interface ServiceBuildingLevelData {
  /** BuildingDef id / SERVICE_NETWORKS building id. */
  buildingId: string
  displayName: string
  /** Highest upgrade level (community_reference). `null` = unknown. */
  maxLevel: number | null
  /** community_reference for every row in this table (see header). */
  source: ServiceLevelEvidence
  /** Per-level capacity sequence as published by the community chart. */
  levels: readonly ServiceLevelProfile[]
}

/**
 * Build a level ladder from a published per-level capacity sequence.
 * `capacities[i]` is the capacity at level i+1; `maxLevel` defaults to the
 * sequence length. `upgradeCost` stays null — EA publishes no per-level
 * upgrade prices.
 */
function ladder(buildingId: string, displayName: string, capacities: readonly number[], maxLevel = capacities.length): ServiceBuildingLevelData {
  const levels: ServiceLevelProfile[] = capacities.map((capacity, i) => ({
    level: i + 1,
    capacity,
    upgradeCost: null, // UNSOURCED: upgrade prices unpublished
  }))
  return { buildingId, displayName, maxLevel, source: "community_reference", levels }
}

// ---------------------------------------------------------------------------
// Capacity services — Power, Water, Sewage, Garbage (road-network pooled)
// ---------------------------------------------------------------------------

const POWER: readonly ServiceBuildingLevelData[] = [
  ladder("wind_turbine", "Wind Power", [6, 12, 20]),
  ladder("power_plant", "Coal Power Plant", [10, 25, 35]),
  ladder("deluxe_wind_power", "Deluxe Wind Power Plant", [15, 30, 55, 75, 90]),
  ladder("solar_farm", "Solar Power Plant", [20, 55, 70, 90, 180]),
  ladder("oil_power_plant", "Oil Power Plant", [35, 90, 135, 180, 270]),
  ladder("nuclear_power_plant", "Nuclear Power Plant", [90, 225, 315, 405, 495, 585, 675, 810]),
  ladder("fusion_power_plant", "Fusion Power Plant", [450, 765, 1080, 1350, 1575, 1710, 1845, 1980, 2070, 2250]),
]

const WATER: readonly ServiceBuildingLevelData[] = [
  ladder("water_tower", "Basic Water Tower", [10, 30, 70]),
  ladder("water_pump", "Water Pumping Station", [45, 135, 225, 315, 450]),
]

const SEWAGE: readonly ServiceBuildingLevelData[] = [
  ladder("septic_tank", "Small Sewage Outflow Pipe", [55, 90, 135, 160, 180]),
  ladder("sewage_outlet", "Basic Sewage Outflow Pipe", [90, 160, 250, 360, 470, 585, 700, 810]),
  ladder("sewage_plant", "Deluxe Sewage Treatment Plant", [180, 360, 490, 630, 720, 800, 900, 1000, 1100, 1350]),
]

const GARBAGE: readonly ServiceBuildingLevelData[] = [
  ladder("compost_site", "Small Garbage Dump", [55, 90, 135, 160, 180]),
  ladder("garbage_dump", "Garbage Dump", [135, 315, 430, 540, 675]),
  ladder("garbage_incinerator", "Garbage Incinerator", [110, 340, 430, 520, 610, 700, 790, 900]),
  ladder("recycling_center", "Recycling Center", [450, 765, 1080, 1350, 1575, 1710, 1845, 1980, 2070, 2250]),
]

// ---------------------------------------------------------------------------
// Area services — Fire, Police, Health (coverage rectangle + capacity)
// ---------------------------------------------------------------------------

const FIRE: readonly ServiceBuildingLevelData[] = [
  ladder("fire_post", "Small Fire Station", [50, 125, 200]),
  ladder("fire_station", "Fire Station", [100, 175, 250, 350, 500]),
  ladder("fire_hq", "Deluxe Fire Station", [200, 500, 750, 1000, 1250, 1500, 1750, 2000]),
]

const POLICE: readonly ServiceBuildingLevelData[] = [
  ladder("police_kiosk", "Small Police Station", [100, 150, 200]),
  ladder("police_station", "Police Station", [200, 300, 400, 500, 600]),
  ladder("police_hq", "Police Precinct", [250, 750, 1000, 1250, 1500, 1750, 2000, 2500]),
]

const HEALTH: readonly ServiceBuildingLevelData[] = [
  ladder("first_aid_post", "Small Health Clinic", [100, 150, 200]),
  ladder("clinic", "Health Clinic", [200, 300, 400, 500, 600]),
  ladder("hospital", "Hospital", [250, 750, 1000, 1250, 1500, 1750, 2000, 2500]),
]

/** Every service building with a Services 2.0 level ladder (community_reference). */
export const SERVICE_LEVEL_DATA: readonly ServiceBuildingLevelData[] = [
  ...POWER,
  ...WATER,
  ...SEWAGE,
  ...GARBAGE,
  ...FIRE,
  ...POLICE,
  ...HEALTH,
]

export const SERVICE_LEVELS_BY_ID: Readonly<Record<string, ServiceBuildingLevelData>> = Object.fromEntries(
  SERVICE_LEVEL_DATA.map((d) => [d.buildingId, d]),
)

/** Level data for a building id, or undefined when it has no Services 2.0 ladder. */
export function serviceLevelDataFor(buildingId: string): ServiceBuildingLevelData | undefined {
  return SERVICE_LEVELS_BY_ID[buildingId]
}

/** Highest upgrade level for a building, or null when unknown / no ladder. */
export function serviceMaxLevel(buildingId: string): number | null {
  return serviceLevelDataFor(buildingId)?.maxLevel ?? null
}

/**
 * Capacity of a service building at a 1-based level.
 *
 * - Exact per-level value from the community chart sequence.
 * - Levels beyond the published sequence clamp to the nearest known anchor —
 *   bounded, never unlimited.
 * - `null` when the building has no level data at all (caller falls back to
 *   the static BuildingDef capacity).
 */
export function serviceCapacityAtLevel(buildingId: string, level: number): number | null {
  const data = serviceLevelDataFor(buildingId)
  if (!data) return null
  const lv = Math.max(1, Math.floor(level))
  const profile = data.levels.find((p) => p.level === lv)
  if (profile?.capacity != null) return profile.capacity
  // Beyond the published range: clamp to the nearest anchor (bounded).
  const known = data.levels.filter((p) => p.capacity != null)
  if (known.length === 0) return null
  if (lv < known[0].level) return known[0].capacity
  return known[known.length - 1].capacity
}

/** Upgrade cost into a level, or null when unpublished / no ladder. */
export function serviceUpgradeCostAtLevel(buildingId: string, level: number): number | null {
  const data = serviceLevelDataFor(buildingId)
  if (!data) return null
  const lv = Math.max(1, Math.floor(level))
  const profile = data.levels.find((p) => p.level === lv)
  return profile?.upgradeCost ?? null
}
