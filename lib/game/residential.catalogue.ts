import type { StorableId } from "./types"

// ---------------------------------------------------------------------------
// Residential evolution catalogue (buildit-parity Milestone 2)
//
// One ResidentialDefinition per original-game residential building type. Each
// definition owns its own Evolution_Stage ladder: stage 0 is the building as
// placed, stages 1..N-1 are the upgrades a hard hat / Building Plan can request.
// Stage data is explicit per stage — nothing is derived from the previous
// stage at runtime.
//
// Sourced fields (community references, see docs/parity-sources.md):
//   - building roster, max population, service demand (low/medium/high),
//     unlock requirements, footprint (2x2) and tier counts.
//   - per-stage population for Residential Zone, Tokyo Town Zone and
//     Parisian Zone (published upgrade schedules).
// Unsourced fields (per-stage materials, Simoleon costs, construction times,
// per-stage unlock levels, appearance ids) are explicit approximations and are
// recorded as `unverified` in the parity ledger — they must be replaced by
// in-game captures, never presented as original-game data.
// ---------------------------------------------------------------------------

export type ResidentialServiceDemand = "low" | "medium" | "high"

/** Id of a residential definition; also the `BuildingDef.id` used for placement. */
export type ResidentialDefinitionId = string

export interface ResidentialEvolutionStage {
  /** 0-based evolution stage. 0 = the building exactly as placed (no plan needed). */
  stage: number
  /** Original-game building type id shown at this stage (placeholder until captures). */
  buildingTypeId: string
  /** Appearance/model id shown once this stage completes (placeholder until GLB assets exist). */
  appearanceId: string
  /** Materials the player must deliver to start this stage's construction. */
  materials: Partial<Record<StorableId, number>>
  /** Simoleons charged when this stage's construction timer starts. */
  simoleonCost: number
  /** Construction time once every required material is delivered. */
  constructionSeconds: number
  /** Population capacity once this stage completes. */
  populationCapacity: number
  /** City level required before this stage can be constructed. */
  unlockLevel: number
  /** Regional architecture style grouping. */
  regionalStyleId: string
}

export interface ResidentialDefinition {
  id: ResidentialDefinitionId
  name: string
  /** Owning region id, or null for Capital City residential types. */
  regionId: string | null
  /** City level at which the type can be placed (0 = gated by something else). */
  unlockLevel: number
  /**
   * Service demand category. In the original game a residential building
   * requires 1 (low), 2 (medium) or 5 (high) units of each essential service.
   */
  serviceDemand: ResidentialServiceDemand
  /** Simoleons per resident per hour before the demand multiplier (unsourced). */
  taxPerResidentPerHour: number
  /** Tax multiplier on top of `taxPerResidentPerHour` (unsourced). */
  taxMultiplier: number
  /**
   * Evolution stages, index = evolutionStage. Stage 0 is the placed building;
   * stages 1..N-1 are the upgrades. `stages.length - 1` is the final stage.
   */
  stages: readonly ResidentialEvolutionStage[]
}

// ---------------------------------------------------------------------------
// Sourced constants
// ---------------------------------------------------------------------------

/**
 * Service units a residential building demands from each service network,
 * by service-demand category. Sourced: the original game requires 1 unit for
 * low-demand, 2 for medium-demand and 5 for high-demand residential buildings
 * (simcity-buildit.fandom.com/wiki/Residential_Buildings, corroborated by
 * wikiwiki.jp/simcitybuild residential table).
 */
export const RESIDENTIAL_SERVICE_DEMAND_UNITS: Record<ResidentialServiceDemand, number> = {
  low: 1,
  medium: 2,
  high: 5,
}

/** Tax rates per service-demand category (unsourced approximations; preserved from the old tier table). */
const TAX_BY_DEMAND: Record<ResidentialServiceDemand, { perResident: number; multiplier: number }> = {
  low: { perResident: 1, multiplier: 1 },
  medium: { perResident: 1.5, multiplier: 1.25 },
  high: { perResident: 2, multiplier: 1.5 },
}

// ---------------------------------------------------------------------------
// Stage construction data (all unsourced approximations pending in-game capture)
// ---------------------------------------------------------------------------

/** Construction seconds per stage index; truncated/extended per definition. */
const STAGE_SECONDS = [0, 300, 900, 1800, 3600, 7200] as const

/**
 * Approximate material requirements per stage index (0 = as placed, needs
 * nothing). Placeholder item ids until the real per-stage requirements are
 * captured in-game.
 */
const STAGE_MATERIALS: readonly (Partial<Record<StorableId, number>> | null)[] = [
  null,
  { planks: 2, bricks: 1 },
  { planks: 3, bricks: 2, glass: 1 },
  { bricks: 4, cement: 2, tools: 1 },
  { cement: 4, glass: 3, tools: 2 },
  { glass: 5, cement: 4, tools: 3 },
]

function stagesFor(
  defId: ResidentialDefinitionId,
  regionalStyleId: string,
  capacities: readonly number[],
  unlockLevel: number,
): ResidentialEvolutionStage[] {
  return capacities.map((populationCapacity, i) => ({
    stage: i,
    buildingTypeId: `${defId}_stage${i}`,
    appearanceId: `${defId}_e${i}`,
    materials: i === 0 ? {} : { ...(STAGE_MATERIALS[Math.min(i, STAGE_MATERIALS.length - 1)] ?? {}) },
    simoleonCost: 0,
    constructionSeconds: STAGE_SECONDS[Math.min(i, STAGE_SECONDS.length - 1)] ?? 0,
    populationCapacity,
    unlockLevel,
    regionalStyleId,
  }))
}

function def(input: {
  id: ResidentialDefinitionId
  name: string
  regionId: string | null
  unlockLevel: number
  serviceDemand: ResidentialServiceDemand
  /** Per-stage population capacities, index = evolutionStage (0 = as placed). */
  capacities: readonly number[]
}): ResidentialDefinition {
  const tax = TAX_BY_DEMAND[input.serviceDemand]
  const style = input.regionId ?? "capital"
  return {
    id: input.id,
    name: input.name,
    regionId: input.regionId,
    unlockLevel: input.unlockLevel,
    serviceDemand: input.serviceDemand,
    taxPerResidentPerHour: tax.perResident,
    taxMultiplier: tax.multiplier,
    stages: stagesFor(input.id, style, input.capacities, input.unlockLevel),
  }
}

// ---------------------------------------------------------------------------
// Capital City residential types
// ---------------------------------------------------------------------------

/**
 * Population per evolution stage.
 *
 * Sourced schedules (community references):
 *  - Residential Zone: 52 / 104 / 154 / 313 / 752 / 1836 — namu.wiki facility
 *    list and scbuildit.hubsinfo.net upgrade schedule (the hubsinfo final row
 *    reads 836; namu.wiki and the published 1,836 max population agree on
 *    1,836, which is used here).
 *  - Tokyo Town Zone: 52 / 125 / 185 / 375 / 902 / 2204 — hubsinfo schedule
 *    with the final value corrected to the sourced 2,204 max population.
 *  - Parisian Zone: 52 / 125 / 185 / 375 / 902 / 2019 — hubsinfo schedule.
 * All other ramps are explicit unverified approximations ending at the sourced
 * max population for that type.
 */
const RESIDENTIAL_ZONE_CAPACITIES = [52, 104, 154, 313, 752, 1836] as const
const TOKYO_TOWN_CAPACITIES = [52, 125, 185, 375, 902, 2204] as const
const PARISIAN_ZONE_CAPACITIES = [52, 125, 185, 375, 902, 2019] as const
const LONDON_TOWN_CAPACITIES = [52, 120, 180, 360, 880, 2111] as const
const REGION_ZONE_CAPACITIES = [52, 120, 180, 370, 900, 2347] as const
const LOW_DEMAND_4TIER_CAPACITIES = [52, 400, 900, 1836] as const
const OLD_TOWN_HOUSE_CAPACITIES = [52, 300] as const

export const RESIDENTIAL_DEFINITIONS: Record<ResidentialDefinitionId, ResidentialDefinition> = {
  // Unlocked at level 1, no requirements. Max population 1,836, low demand.
  residential_zone: def({
    id: "residential_zone",
    name: "Residential Zone",
    regionId: null,
    unlockLevel: 1,
    serviceDemand: "low",
    capacities: RESIDENTIAL_ZONE_CAPACITIES,
  }),
  // Level 6 residential types, low demand, max population 1,836 (4 tiers each
  // except Old Town House). Unlocked via Mayor's Pass seasons / updates.
  old_town_house: def({
    id: "old_town_house",
    name: "Old Town House",
    regionId: null,
    unlockLevel: 6,
    serviceDemand: "low",
    capacities: OLD_TOWN_HOUSE_CAPACITIES,
  }),
  latin_america_zone: def({
    id: "latin_america_zone",
    name: "Latin America Zone",
    regionId: null,
    unlockLevel: 6,
    serviceDemand: "low",
    capacities: LOW_DEMAND_4TIER_CAPACITIES,
  }),
  kyoto_house: def({
    id: "kyoto_house",
    name: "Kyoto House",
    regionId: null,
    unlockLevel: 6,
    serviceDemand: "low",
    capacities: LOW_DEMAND_4TIER_CAPACITIES,
  }),
  florentine_zone: def({
    id: "florentine_zone",
    name: "Florentine Zone",
    regionId: null,
    unlockLevel: 6,
    serviceDemand: "low",
    capacities: LOW_DEMAND_4TIER_CAPACITIES,
  }),
  art_nouveau_zone: def({
    id: "art_nouveau_zone",
    name: "Art Nouveau Zone",
    regionId: null,
    unlockLevel: 6,
    serviceDemand: "low",
    capacities: LOW_DEMAND_4TIER_CAPACITIES,
  }),
  // Airport-gated Capital types (medium demand). Catalogue entries only — the
  // original game unlocks them through Airport deliveries, which the placement
  // catalogue cannot express yet, so they are not placeable BUILDINGS.
  parisian_zone: def({
    id: "parisian_zone",
    name: "Parisian Zone",
    regionId: null,
    unlockLevel: 0,
    serviceDemand: "medium",
    capacities: PARISIAN_ZONE_CAPACITIES,
  }),
  london_town_zone: def({
    id: "london_town_zone",
    name: "London Town Zone",
    regionId: null,
    unlockLevel: 0,
    serviceDemand: "medium",
    capacities: LONDON_TOWN_CAPACITIES,
  }),
  tokyo_town_zone: def({
    id: "tokyo_town_zone",
    name: "Tokyo Town Zone",
    regionId: null,
    unlockLevel: 0,
    serviceDemand: "medium",
    capacities: TOKYO_TOWN_CAPACITIES,
  }),
  // Regional residential zones: unlocked with their region (capital level 25
  // gate per community sources), medium demand, max population 2,347.
  green_valley_zone: def({
    id: "green_valley_zone",
    name: "Green Valley Zone",
    regionId: "green_valley",
    unlockLevel: 25,
    serviceDemand: "medium",
    capacities: REGION_ZONE_CAPACITIES,
  }),
  cactus_canyon_zone: def({
    id: "cactus_canyon_zone",
    name: "Cactus Canyon Zone",
    regionId: "cactus_canyon",
    unlockLevel: 25,
    serviceDemand: "medium",
    capacities: REGION_ZONE_CAPACITIES,
  }),
  sunny_isles_zone: def({
    id: "sunny_isles_zone",
    name: "Sunny Isles Zone",
    regionId: "sunny_isles",
    unlockLevel: 25,
    serviceDemand: "medium",
    capacities: REGION_ZONE_CAPACITIES,
  }),
  frosty_fjords_zone: def({
    id: "frosty_fjords_zone",
    name: "Frosty Fjords Zone",
    regionId: "frosty_fjords",
    unlockLevel: 25,
    serviceDemand: "medium",
    capacities: REGION_ZONE_CAPACITIES,
  }),
  limestone_cliffs_zone: def({
    id: "limestone_cliffs_zone",
    name: "Limestone Cliffs Zone",
    regionId: "limestone_cliffs",
    unlockLevel: 25,
    serviceDemand: "medium",
    capacities: REGION_ZONE_CAPACITIES,
  }),
}

export const RESIDENTIAL_DEFINITION_IDS: readonly ResidentialDefinitionId[] = Object.keys(RESIDENTIAL_DEFINITIONS)

export function residentialDefinition(id: ResidentialDefinitionId | undefined): ResidentialDefinition | undefined {
  return id === undefined ? undefined : RESIDENTIAL_DEFINITIONS[id]
}

/** Definition whose placed building type is `buildingId`, if any. */
export function residentialDefinitionForType(buildingId: string): ResidentialDefinition | undefined {
  return RESIDENTIAL_DEFINITION_IDS.map((id) => RESIDENTIAL_DEFINITIONS[id]).find((d) => d.id === buildingId)
}

/** Final-stage population capacity of a definition (its published max population). */
export function residentialMaxPopulation(defId: ResidentialDefinitionId): number {
  const d = RESIDENTIAL_DEFINITIONS[defId]
  return d.stages[d.stages.length - 1]?.populationCapacity ?? 0
}

/** Population capacity at a 0-based evolution stage, clamped to the ladder. */
export function residentialStageCapacity(defId: ResidentialDefinitionId, evolutionStage: number): number {
  const d = RESIDENTIAL_DEFINITIONS[defId]
  const idx = Math.max(0, Math.min(d.stages.length - 1, Math.floor(evolutionStage)))
  return d.stages[idx]?.populationCapacity ?? 0
}

/** Stage data for a 0-based evolution stage index, or undefined when out of range. */
export function residentialStage(defId: ResidentialDefinitionId, stage: number): ResidentialEvolutionStage | undefined {
  return RESIDENTIAL_DEFINITIONS[defId]?.stages[stage]
}

// ---------------------------------------------------------------------------
// Lifecycle constants — disabled until measured in-game (unsourced).
// ---------------------------------------------------------------------------

/**
 * Minimum time between moves of a residential zone. DISABLED: the real
 * BuildIt move cooldown has not been measured, so no cooldown is enforced
 * until verified in-game data replaces this `null`.
 */
export const RESIDENTIAL_ZONE_MOVE_COOLDOWN_MS: number | null = null

/**
 * How long a zone's undelivered material requirements stay valid before the
 * plan refreshes (re-rolls) them. DISABLED: the real refresh rule has not
 * been measured (the original lets the player manually refresh or transfer a
 * hard hat, each taking ~30 minutes — that flow is not modelled yet), so plans
 * never expire and materials are never re-rolled until verified data replaces
 * this `null`.
 */
export const RESIDENTIAL_PLAN_TTL_MS: number | null = null
