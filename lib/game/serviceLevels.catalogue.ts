// Services 2.0 per-level capacity + price profiles (buildit-parity Milestone 1).
//
// ONE authoritative source for "how much capacity does service building X
// provide at upgrade level N, and what does reaching level N cost".
// coverage.ts resolves provider capacity through `serviceCapacityAtLevel`
// before falling back to the static level-1 values on BuildingDef/
// SERVICE_NETWORKS; engine.ts upgradeBuilding uses the same table for
// maxLevel and upgradeCost.
//
// Provenance: every ladder below is `community_reference` — the per-level
// [price, capacity] sequences published in the 19 Nov 2026 Services 2.0
// community chart (UWorld/PlasmaBo chart,
// https://plasma-boy.github.io/services-chart-2.0/, reddit.com/r/SCBuildIt
// post 1y0l4xt "Services Update 2.0 Chart Simoleons Neosimoleons"),
// cross-checked against the namu.moe mirror of namu.wiki's SimCity BuildIt
// facility tables (page last modified 2026-10-14, documenting the
// post-2026-02-18 system). Level-1 prices match the namu.moe base build
// prices exactly (e.g. wind 1,500 / coal 1,000 / small fire 1,700), which
// confirms the chart's price column is the price paid AT that level step:
// level 1 = construction price, level N>1 = upgrade cost into level N.
// These are community references, NOT EA-published values and NOT in-game
// captures; `pnpm test:parity` compares them against the app and real
// captures will supersede them.
//
// Chart rows the runtime does not model are documented but NOT added here:
//   - OMEGA PLANT / OMEGA SEWAGE PLANT / OMEGA RECYCLING / OMEGA 급수탑
//     (NeoSimoleon currency; no corresponding BuildingDef exists)
//   - SALTWATER PLANT (바닷물 처리장, 90~810, 8 levels) and FRESHWATER PLANT
//     (담수 펌프장, 180~1350, 10 levels) — real water buildings per namu.moe
//     but absent from BUILDINGS/SERVICE_NETWORKS; tracked as a catalogue gap
//   - CONTROL-NET / DRONES (NeoSimoleon) and REGIONAL services (REG currency)
//     — different building sets than the runtime control/education networks
//
// Area services (fire/police/health): the chart sequences end at the
// pre-announcement maxima. The publisher's July 14 2026 Area Services
// announcement adds +2 levels to Small, +3 to Basic and +2 to Deluxe
// buildings — those extra levels are appended with null capacity/upgradeCost
// (unpublished) and the post-update maxLevel is `ea_official`. Upgrades into
// unpublished levels stay blocked (null cost) rather than guessing a price.
//
// earthday_solar is an event building with no published ladder; it is
// modelled as a single-level building (maxLevel 1) so upgrades report
// "maximum level" instead of "not upgradeable".

export type ServiceLevelEvidence = "ea_official" | "community_reference" | "ea_capture" | "estimate" | "unsourced"

export interface ServiceLevelProfile {
  /** 1-based upgrade level. */
  level: number
  /**
   * Capacity units at this level (demand units for capacity services; zone
   * demand units inside the coverage rectangle for area services).
   * `null` = unpublished (e.g. the EA-announced extra area-service levels).
   */
  capacity: number | null
  /**
   * Simoleon price paid AT this level step (level 1 = construction price,
   * level N = cost to upgrade into level N). `null` = unpublished.
   */
  upgradeCost?: number | null
}

export interface ServiceBuildingLevelData {
  /** BuildingDef id / SERVICE_NETWORKS building id. */
  buildingId: string
  displayName: string
  /**
   * Highest upgrade level. `community_reference` from the chart sequence
   * length for capacity services; `ea_official` for area services where the
   * July 2026 announcement extends the chart maximum.
   */
  maxLevel: number | null
  /** Evidence class for `maxLevel`. */
  maxLevelSource: ServiceLevelEvidence
  /** community_reference for every capacity-service row in this table. */
  source: ServiceLevelEvidence
  /** Per-level capacity/price sequence as published by the community chart. */
  levels: readonly ServiceLevelProfile[]
}

export interface LevelEntry {
  /** Chart price paid at this level step (Simoleons -> coins). */
  cost: number | null
  capacity: number | null
}

/**
 * Build a level ladder from the chart's per-level [price, capacity] entries.
 * `entries[i]` describes level i+1. `maxLevel` defaults to the entry count.
 */
function ladder(
  buildingId: string,
  displayName: string,
  entries: readonly LevelEntry[],
  opts: { maxLevel?: number; maxLevelSource?: ServiceLevelEvidence; source?: ServiceLevelEvidence } = {},
): ServiceBuildingLevelData {
  const levels: ServiceLevelProfile[] = entries.map((e, i) => ({
    level: i + 1,
    capacity: e.capacity,
    upgradeCost: e.cost,
  }))
  // EA-announced extension levels beyond the published sequence: keep the
  // level slots (so maxLevel is the verified post-update maximum) but leave
  // capacity and price null — unpublished, never guessed.
  const maxLevel = opts.maxLevel ?? entries.length
  for (let lv = entries.length + 1; lv <= maxLevel; lv++) {
    levels.push({ level: lv, capacity: null, upgradeCost: null })
  }
  return {
    buildingId,
    displayName,
    maxLevel,
    maxLevelSource: opts.maxLevelSource ?? "community_reference",
    source: opts.source ?? "community_reference",
    levels,
  }
}

/** Compact literal helper for chart rows: [price, capacity] per level. */
function chart(costs: readonly (number | null)[], capacities: readonly (number | null)[]): LevelEntry[] {
  return costs.map((cost, i) => ({ cost, capacity: capacities[i] ?? null }))
}

// ---------------------------------------------------------------------------
// Capacity services — Power, Water, Sewage, Garbage (road-network pooled)
// ---------------------------------------------------------------------------

const POWER: readonly ServiceBuildingLevelData[] = [
  ladder("wind_turbine", "Wind Power", chart([1500, 1750, 2000], [6, 12, 20])),
  ladder("power_plant", "Coal Power Plant", chart([1000, 1250, 1500], [10, 25, 35])),
  ladder("deluxe_wind_power", "Deluxe Wind Power Plant", chart([2000, 2250, 2500, 2750, 3000], [15, 30, 55, 75, 90])),
  ladder("solar_farm", "Solar Power Plant", chart([3000, 3500, 4000, 4500, 5000], [20, 55, 70, 90, 180])),
  ladder("oil_power_plant", "Oil Power Plant", chart([2500, 3000, 3500, 4000, 4500], [35, 90, 135, 180, 270])),
  ladder("nuclear_power_plant", "Nuclear Power Plant", chart([5000, 6500, 8000, 9500, 11000, 12500, 14000, 16000], [90, 225, 315, 405, 495, 585, 675, 810])),
  ladder("fusion_power_plant", "Fusion Power Plant", chart([20000, 25000, 30000, 35000, 40000, 45000, 50000, 55000, 60000, 65000], [450, 765, 1080, 1350, 1575, 1710, 1845, 1980, 2070, 2250])),
  // Event building; no published upgrade ladder — treated as single-level.
  {
    buildingId: "earthday_solar",
    displayName: "Earth Day Solar Plant",
    maxLevel: 1,
    maxLevelSource: "unsourced",
    source: "unsourced",
    levels: [{ level: 1, capacity: 28, upgradeCost: null }],
  },
]

const WATER: readonly ServiceBuildingLevelData[] = [
  ladder("water_tower", "Basic Water Tower", chart([4000, 4500, 5000], [10, 30, 70])),
  ladder("water_pump", "Water Pumping Station", chart([7500, 10000, 12500, 15000, 20000], [45, 135, 225, 315, 450])),
]

const SEWAGE: readonly ServiceBuildingLevelData[] = [
  ladder("septic_tank", "Small Sewage Outflow Pipe", chart([3000, 3500, 4500, 5000, 6000], [55, 90, 135, 160, 180])),
  ladder("sewage_outlet", "Basic Sewage Outflow Pipe", chart([4000, 5000, 6500, 8000, 9500, 11000, 12500, 14000], [90, 160, 250, 360, 470, 585, 700, 810])),
  ladder("sewage_plant", "Deluxe Sewage Treatment Plant", chart([16000, 19500, 23000, 26500, 30000, 33500, 37000, 40500, 44000, 45000], [180, 360, 490, 630, 720, 800, 900, 1000, 1100, 1350])),
]

const GARBAGE: readonly ServiceBuildingLevelData[] = [
  ladder("compost_site", "Small Garbage Dump", chart([3000, 3500, 4500, 5000, 6000], [55, 90, 135, 160, 180])),
  ladder("garbage_dump", "Garbage Dump", chart([8000, 11000, 14000, 17000, 20000], [135, 315, 430, 540, 675])),
  ladder("garbage_incinerator", "Garbage Incinerator", chart([16000, 20000, 24000, 28000, 32000, 36000, 40000, 44000], [110, 340, 430, 520, 610, 700, 790, 900])),
  ladder("recycling_center", "Recycling Center", chart([35000, 40000, 45000, 50000, 55000, 60000, 65000, 70000, 75000, 80000], [450, 765, 1080, 1350, 1575, 1710, 1845, 1980, 2070, 2250])),
]

// ---------------------------------------------------------------------------
// Area services — Fire, Police, Health (coverage rectangle + capacity)
//
// The publisher's July 14 2026 announcement (Area Services improvements)
// adds upgrade levels on top of the chart sequences: Small +2, Basic +3,
// Deluxe +2. The extra levels have unpublished capacity and price, so they
// are appended as null entries and maxLevel becomes the officially
// confirmed post-update maximum.
// ---------------------------------------------------------------------------

const AREA_EXTRA_LEVELS: Record<string, number> = {
  fire_post: 2,
  police_kiosk: 2,
  first_aid_post: 2,
  fire_station: 3,
  police_station: 3,
  clinic: 3,
  fire_hq: 2,
  police_hq: 2,
  hospital: 2,
}

function areaLadder(buildingId: string, displayName: string, costs: readonly number[], capacities: readonly number[]): ServiceBuildingLevelData {
  const extra = AREA_EXTRA_LEVELS[buildingId] ?? 0
  return ladder(buildingId, displayName, chart(costs, capacities), {
    maxLevel: costs.length + extra,
    maxLevelSource: "ea_official",
  })
}

const FIRE: readonly ServiceBuildingLevelData[] = [
  areaLadder("fire_post", "Small Fire Station", [1700, 2250, 2750], [50, 125, 200]),
  areaLadder("fire_station", "Fire Station", [2250, 2500, 2750, 3000, 3250], [100, 175, 250, 350, 500]),
  areaLadder("fire_hq", "Deluxe Fire Station", [5000, 5250, 5500, 5750, 6000, 6250, 6500, 7000], [200, 500, 750, 1000, 1250, 1500, 1750, 2000]),
]

const POLICE: readonly ServiceBuildingLevelData[] = [
  areaLadder("police_kiosk", "Small Police Station", [3000, 3500, 4500], [100, 150, 200]),
  areaLadder("police_station", "Police Station", [4000, 4250, 4500, 4750, 5000], [200, 300, 400, 500, 600]),
  areaLadder("police_hq", "Police Precinct", [8000, 8500, 9000, 9500, 10000, 10500, 11000, 12500], [250, 750, 1000, 1250, 1500, 1750, 2000, 2500]),
]

const HEALTH: readonly ServiceBuildingLevelData[] = [
  areaLadder("first_aid_post", "Small Health Clinic", [4000, 4600, 5400], [100, 150, 200]),
  areaLadder("clinic", "Health Clinic", [5000, 5200, 5400, 5600, 6000], [200, 300, 400, 500, 600]),
  areaLadder("hospital", "Hospital", [8000, 8300, 8600, 8900, 9200, 9500, 9800, 10000], [250, 750, 1000, 1250, 1500, 1750, 2000, 2500]),
]

/** Every service building with a Services 2.0 level ladder. */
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
 * - A level slot that exists but has `capacity: null` (e.g. an EA-announced
 *   area-service extension level) returns `null` — unknown is never
 *   treated as unlimited or guessed.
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
  if (profile) return profile.capacity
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
