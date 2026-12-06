import type { StorableId, UnlockCondition } from "./types"

// ---------------------------------------------------------------------------
// Residential evolution catalogue (buildit-parity Milestone 2)
//
// One ResidentialDefinition per original-game residential building type —
// all 15 published types, including OMEGA Zone (unlocked by a completed
// NeoMall, high service demand, max population 2,550). Each definition owns
// its own explicit Evolution_Stage ladder: stage 0 is the building as placed,
// stages 1..N-1 are the upgrades a hard hat / Building Plan can request.
// Every stage carries its own materials, Simoleon cost, construction time,
// population capacity and unlock data — nothing is derived from another stage
// or from shared tables.
//
// Sourced fields (community references, see docs/parity-sources.md):
//   - building roster (15 types), max population, service demand
//     (low/medium/high), unlock requirements, footprint (2x2) and tier counts.
//   - per-stage population for Residential Zone, Tokyo Town Zone and
//     Parisian Zone (published upgrade schedules).
// Unsourced fields (per-stage materials, Simoleon costs, construction times,
// per-stage unlock levels, appearance ids, tax rates and every intermediate
// population value not covered by a published schedule) are explicit values
// recorded as `unverified`/`unsourced` in the parity ledger — they must be
// replaced by in-game captures, never presented as original-game data.
// ---------------------------------------------------------------------------

export type ResidentialServiceDemand = "low" | "medium" | "high"

/** Provenance classes for residential service-demand values (parity ledger vocabulary). */
export type ResidentialDemandSource = "ea_official" | "community_reference" | "ea_capture" | "estimate" | "unsourced"

/** Id of a residential definition; also the `BuildingDef.id` used for placement. */
export type ResidentialDefinitionId = string

export interface ResidentialEvolutionStage {
  /** 0-based evolution stage. 0 = the building exactly as placed (no plan needed). */
  stage: number
  /** Original-game building type id shown at this stage (placeholder until captures). */
  buildingTypeId: string
  /** Appearance/model id shown once this stage completes (placeholder until GLB assets exist). */
  appearanceId: string

  /** Population capacity once this stage completes. */
  populationCapacity: number

  /** Materials the player must deliver to start this stage's construction. */
  materials: Partial<Record<StorableId, number>>
  /** Simoleons charged when this stage's construction timer starts. */
  simoleonCost: number
  /** Construction time once every required material is delivered. */
  constructionSeconds: number

  /** City level required before this stage can be constructed. */
  unlockLevel: number
  /** Structured unlock requirement; when present it is evaluated by `isUnlockConditionSatisfied`. */
  unlockCondition?: UnlockCondition

  /** Regional architecture style grouping. */
  regionalStyleId: string
}

export interface ResidentialDefinition {
  id: ResidentialDefinitionId
  name: string
  /** Owning region id, or null for Capital City residential types. */
  regionId: string | null
  /**
   * Documented city-level gate for the type. The authoritative placement gate
   * is `unlockCondition`; `unlockLevel` mirrors it for display and for
   * BuildingDef.unlockLevel compatibility.
   */
  unlockLevel: number
  /**
   * Structured unlock requirement evaluated by `isUnlockConditionSatisfied`
   * (lib/game/unlocks.ts) in the placement validator, the build menu and the
   * server action layer.
   */
  unlockCondition: UnlockCondition
  /**
   * Service demand category. In the original game a residential building
   * requires 1 (low), 2 (medium) or 5 (high) units of each essential service.
   */
  serviceDemand: ResidentialServiceDemand
  /**
   * Optional per-stage service-demand override (index = evolutionStage).
   * Services 2.0 demand varies by building family AND evolution tier.
   * `null` entries are explicitly unpublished — the stage falls back to the
   * flat `serviceDemand` class units (1/2/5) until an in-game capture or the
   * community Services 2.0 chart supplies the per-tier value. See
   * `RESIDENTIAL_DEMAND_PROFILES` for the per-family provenance table.
   */
  demandByStage?: readonly (number | null)[]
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

// ---------------------------------------------------------------------------
// Explicit per-stage construction data
// ---------------------------------------------------------------------------
//
// Every stage below is an individual literal. Materials, Simoleon costs and
// construction times are UNSOURCED approximations pending in-game capture;
// they are recorded per stage in docs/parity-sources.md. Population
// capacities are sourced only where a published schedule exists (noted per
// definition); all other intermediate values are UNSOURCED approximations
// that end at the type's sourced maximum population.

const CAPITAL = "capital"

/** Stage-0 shell shared shape; each literal still spells out its own values. */
function st0(
  defId: string,
  capacity: number,
  style: string,
  unlockLevel = 1,
): ResidentialEvolutionStage {
  return {
    stage: 0,
    buildingTypeId: `${defId}_stage0`,
    appearanceId: `${defId}_e0`,
    populationCapacity: capacity,
    materials: {},
    simoleonCost: 0,
    constructionSeconds: 0,
    unlockLevel,
    regionalStyleId: style,
  }
}

/**
 * Explicit upgrade-stage literal. `materials`, `simoleonCost`,
 * `constructionSeconds`, `unlockLevel` and `populationCapacity` are written
 * per call site — this helper only avoids repeating the id/style boilerplate.
 */
function up(
  defId: string,
  stage: number,
  capacity: number,
  seconds: number,
  materials: Partial<Record<StorableId, number>>,
  unlockLevel: number,
  style: string,
): ResidentialEvolutionStage {
  return {
    stage,
    buildingTypeId: `${defId}_stage${stage}`,
    appearanceId: `${defId}_e${stage}`,
    populationCapacity: capacity,
    materials,
    simoleonCost: 0, // UNSOURCED: mechanism exists (coinsCost), value pending capture
    constructionSeconds: seconds,
    unlockLevel,
    regionalStyleId: style,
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
 * max population for that type; no published intermediate schedule exists for
 * them, so each stage is recorded separately as UNSOURCED.
 */
export const RESIDENTIAL_DEFINITIONS: Record<ResidentialDefinitionId, ResidentialDefinition> = {
  // Unlocked at level 1, no requirements. Max population 1,836, low demand.
  residential_zone: {
    id: "residential_zone",
    name: "Residential Zone",
    regionId: null,
    unlockLevel: 1,
    unlockCondition: { type: "city_level", level: 1 },
    serviceDemand: "low",
    taxPerResidentPerHour: 1, // UNSOURCED
    taxMultiplier: 1, // UNSOURCED
    stages: [
      st0("residential_zone", 52, CAPITAL),
      up("residential_zone", 1, 104, 300, { planks: 2, bricks: 1 }, 1, CAPITAL),
      up("residential_zone", 2, 154, 900, { planks: 3, bricks: 2, glass: 1 }, 1, CAPITAL),
      up("residential_zone", 3, 313, 1800, { bricks: 4, cement: 2, hammer: 1 }, 1, CAPITAL),
      up("residential_zone", 4, 752, 3600, { cement: 4, glass: 3, hammer: 2 }, 1, CAPITAL),
      up("residential_zone", 5, 1836, 7200, { glass: 5, cement: 4, hammer: 3 }, 1, CAPITAL),
    ],
  },
  // Level 6 residential types, low demand. Old Town House max population 300
  // (sourced); the style houses/zones max 1,836 (sourced). Intermediate stage
  // populations are UNSOURCED approximations.
  old_town_house: {
    id: "old_town_house",
    name: "Old Town House",
    regionId: null,
    unlockLevel: 6,
    unlockCondition: { type: "city_level", level: 6 },
    serviceDemand: "low",
    taxPerResidentPerHour: 1, // UNSOURCED
    taxMultiplier: 1, // UNSOURCED
    stages: [
      st0("old_town_house", 52, CAPITAL, 6),
      up("old_town_house", 1, 300, 1800, { planks: 4, bricks: 2 }, 6, CAPITAL),
    ],
  },
  latin_america_zone: {
    id: "latin_america_zone",
    name: "Latin America Zone",
    regionId: null,
    unlockLevel: 6,
    unlockCondition: { type: "city_level", level: 6 },
    serviceDemand: "low",
    taxPerResidentPerHour: 1, // UNSOURCED
    taxMultiplier: 1, // UNSOURCED
    stages: [
      st0("latin_america_zone", 52, CAPITAL, 6),
      up("latin_america_zone", 1, 400, 300, { planks: 2, bricks: 1 }, 6, CAPITAL),
      up("latin_america_zone", 2, 900, 900, { planks: 3, bricks: 2, glass: 1 }, 6, CAPITAL),
      up("latin_america_zone", 3, 1836, 1800, { bricks: 4, cement: 2, hammer: 1 }, 6, CAPITAL),
    ],
  },
  kyoto_house: {
    id: "kyoto_house",
    name: "Kyoto House",
    regionId: null,
    unlockLevel: 6,
    unlockCondition: { type: "city_level", level: 6 },
    serviceDemand: "low",
    taxPerResidentPerHour: 1, // UNSOURCED
    taxMultiplier: 1, // UNSOURCED
    stages: [
      st0("kyoto_house", 52, CAPITAL, 6),
      // Stage populations 104/313 are ea_official (EA staff post, Kyoto
      // announcement); construction costs remain UNSOURCED approximations.
      up("kyoto_house", 1, 104, 300, { planks: 2, bricks: 1 }, 6, CAPITAL),
      up("kyoto_house", 2, 313, 900, { planks: 3, bricks: 2, glass: 1 }, 6, CAPITAL),
      up("kyoto_house", 3, 1836, 1800, { bricks: 4, cement: 2, hammer: 1 }, 6, CAPITAL),
    ],
  },
  florentine_zone: {
    id: "florentine_zone",
    name: "Florentine Zone",
    regionId: null,
    unlockLevel: 6,
    unlockCondition: { type: "city_level", level: 6 },
    serviceDemand: "low",
    taxPerResidentPerHour: 1, // UNSOURCED
    taxMultiplier: 1, // UNSOURCED
    stages: [
      st0("florentine_zone", 52, CAPITAL, 6),
      up("florentine_zone", 1, 400, 300, { planks: 2, bricks: 1 }, 6, CAPITAL),
      up("florentine_zone", 2, 900, 900, { planks: 3, bricks: 2, glass: 1 }, 6, CAPITAL),
      up("florentine_zone", 3, 1836, 1800, { bricks: 4, cement: 2, hammer: 1 }, 6, CAPITAL),
    ],
  },
  art_nouveau_zone: {
    id: "art_nouveau_zone",
    name: "Art Nouveau Zone",
    regionId: null,
    unlockLevel: 6,
    unlockCondition: { type: "city_level", level: 6 },
    serviceDemand: "low",
    taxPerResidentPerHour: 1, // UNSOURCED
    taxMultiplier: 1, // UNSOURCED
    stages: [
      st0("art_nouveau_zone", 52, CAPITAL, 6),
      up("art_nouveau_zone", 1, 400, 300, { planks: 2, bricks: 1 }, 6, CAPITAL),
      up("art_nouveau_zone", 2, 900, 900, { planks: 3, bricks: 2, glass: 1 }, 6, CAPITAL),
      up("art_nouveau_zone", 3, 1836, 1800, { bricks: 4, cement: 2, hammer: 1 }, 6, CAPITAL),
    ],
  },
  // Airport-gated Capital types (medium demand). Parisian Zone unlocks with a
  // completed Airport; London Town and Tokyo Town need 3 completed deliveries
  // to their destination (sourced requirements, community tables).
  parisian_zone: {
    id: "parisian_zone",
    name: "Parisian Zone",
    regionId: null,
    unlockLevel: 1,
    unlockCondition: { type: "airport_built" },
    serviceDemand: "medium",
    taxPerResidentPerHour: 1.5, // UNSOURCED
    taxMultiplier: 1.25, // UNSOURCED
    stages: [
      st0("parisian_zone", 52, CAPITAL, 1),
      up("parisian_zone", 1, 125, 300, { planks: 2, bricks: 1 }, 1, CAPITAL),
      up("parisian_zone", 2, 185, 900, { planks: 3, bricks: 2, glass: 1 }, 1, CAPITAL),
      up("parisian_zone", 3, 375, 1800, { bricks: 4, cement: 2, hammer: 1 }, 1, CAPITAL),
      up("parisian_zone", 4, 902, 3600, { cement: 4, glass: 3, hammer: 2 }, 1, CAPITAL),
      up("parisian_zone", 5, 2019, 7200, { glass: 5, cement: 4, hammer: 3 }, 1, CAPITAL),
    ],
  },
  london_town_zone: {
    id: "london_town_zone",
    name: "London Town Zone",
    regionId: null,
    unlockLevel: 1,
    unlockCondition: { type: "airport_delivery_count", count: 3, destinationId: "london" },
    serviceDemand: "medium",
    taxPerResidentPerHour: 1.5, // UNSOURCED
    taxMultiplier: 1.25, // UNSOURCED
    stages: [
      st0("london_town_zone", 52, CAPITAL, 1),
      up("london_town_zone", 1, 120, 300, { planks: 2, bricks: 1 }, 1, CAPITAL),
      up("london_town_zone", 2, 180, 900, { planks: 3, bricks: 2, glass: 1 }, 1, CAPITAL),
      up("london_town_zone", 3, 360, 1800, { bricks: 4, cement: 2, hammer: 1 }, 1, CAPITAL),
      up("london_town_zone", 4, 880, 3600, { cement: 4, glass: 3, hammer: 2 }, 1, CAPITAL),
      up("london_town_zone", 5, 2111, 7200, { glass: 5, cement: 4, hammer: 3 }, 1, CAPITAL),
    ],
  },
  tokyo_town_zone: {
    id: "tokyo_town_zone",
    name: "Tokyo Town Zone",
    regionId: null,
    unlockLevel: 1,
    unlockCondition: { type: "airport_delivery_count", count: 3, destinationId: "tokyo" },
    serviceDemand: "medium",
    taxPerResidentPerHour: 1.5, // UNSOURCED
    taxMultiplier: 1.25, // UNSOURCED
    stages: [
      st0("tokyo_town_zone", 52, CAPITAL, 1),
      up("tokyo_town_zone", 1, 125, 300, { planks: 2, bricks: 1 }, 1, CAPITAL),
      up("tokyo_town_zone", 2, 185, 900, { planks: 3, bricks: 2, glass: 1 }, 1, CAPITAL),
      up("tokyo_town_zone", 3, 375, 1800, { bricks: 4, cement: 2, hammer: 1 }, 1, CAPITAL),
      up("tokyo_town_zone", 4, 902, 3600, { cement: 4, glass: 3, hammer: 2 }, 1, CAPITAL),
      up("tokyo_town_zone", 5, 2204, 7200, { glass: 5, cement: 4, hammer: 3 }, 1, CAPITAL),
    ],
  },
  // OMEGA Zone — the 15th residential type (sourced: max population 2,550,
  // high service demand, unlocked by a completed NeoMall). Intermediate
  // population values are UNSOURCED approximations.
  omega_zone: {
    id: "omega_zone",
    name: "OMEGA Zone",
    regionId: null,
    unlockLevel: 30,
    unlockCondition: { type: "building_completed", buildingId: "neomall" },
    serviceDemand: "high",
    taxPerResidentPerHour: 2, // UNSOURCED
    taxMultiplier: 1.5, // UNSOURCED
    stages: [
      st0("omega_zone", 52, CAPITAL, 30),
      up("omega_zone", 1, 300, 600, { planks: 3, bricks: 2, glass: 1 }, 30, CAPITAL),
      up("omega_zone", 2, 800, 1200, { bricks: 4, cement: 2, hammer: 1 }, 30, CAPITAL),
      up("omega_zone", 3, 1400, 2400, { cement: 4, glass: 3, hammer: 2 }, 30, CAPITAL),
      up("omega_zone", 4, 2000, 4800, { glass: 5, cement: 4, hammer: 3 }, 30, CAPITAL),
      up("omega_zone", 5, 2550, 7200, { glass: 6, cement: 5, hammer: 4 }, 30, CAPITAL),
    ],
  },
  // Regional residential zones: unlocked with their region (the satellite
  // city whose satelliteTheme matches regionId), medium demand, max
  // population 2,347 (sourced). Intermediate values UNSOURCED approximations.
  green_valley_zone: {
    id: "green_valley_zone",
    name: "Green Valley Zone",
    regionId: "green_valley",
    unlockLevel: 1,
    unlockCondition: { type: "region_owned", regionId: "green_valley" },
    serviceDemand: "medium",
    taxPerResidentPerHour: 1.5, // UNSOURCED
    taxMultiplier: 1.25, // UNSOURCED
    stages: [
      st0("green_valley_zone", 52, "green_valley", 1),
      up("green_valley_zone", 1, 120, 300, { planks: 2, bricks: 1 }, 1, "green_valley"),
      up("green_valley_zone", 2, 180, 900, { planks: 3, bricks: 2, glass: 1 }, 1, "green_valley"),
      up("green_valley_zone", 3, 370, 1800, { bricks: 4, cement: 2, hammer: 1 }, 1, "green_valley"),
      up("green_valley_zone", 4, 900, 3600, { cement: 4, glass: 3, hammer: 2 }, 1, "green_valley"),
      up("green_valley_zone", 5, 2347, 7200, { glass: 5, cement: 4, hammer: 3 }, 1, "green_valley"),
    ],
  },
  cactus_canyon_zone: {
    id: "cactus_canyon_zone",
    name: "Cactus Canyon Zone",
    regionId: "cactus_canyon",
    unlockLevel: 1,
    unlockCondition: { type: "region_owned", regionId: "cactus_canyon" },
    serviceDemand: "medium",
    taxPerResidentPerHour: 1.5, // UNSOURCED
    taxMultiplier: 1.25, // UNSOURCED
    stages: [
      st0("cactus_canyon_zone", 52, "cactus_canyon", 1),
      up("cactus_canyon_zone", 1, 120, 300, { planks: 2, bricks: 1 }, 1, "cactus_canyon"),
      up("cactus_canyon_zone", 2, 180, 900, { planks: 3, bricks: 2, glass: 1 }, 1, "cactus_canyon"),
      up("cactus_canyon_zone", 3, 370, 1800, { bricks: 4, cement: 2, hammer: 1 }, 1, "cactus_canyon"),
      up("cactus_canyon_zone", 4, 900, 3600, { cement: 4, glass: 3, hammer: 2 }, 1, "cactus_canyon"),
      up("cactus_canyon_zone", 5, 2347, 7200, { glass: 5, cement: 4, hammer: 3 }, 1, "cactus_canyon"),
    ],
  },
  sunny_isles_zone: {
    id: "sunny_isles_zone",
    name: "Sunny Isles Zone",
    regionId: "sunny_isles",
    unlockLevel: 1,
    unlockCondition: { type: "region_owned", regionId: "sunny_isles" },
    serviceDemand: "medium",
    taxPerResidentPerHour: 1.5, // UNSOURCED
    taxMultiplier: 1.25, // UNSOURCED
    stages: [
      st0("sunny_isles_zone", 52, "sunny_isles", 1),
      up("sunny_isles_zone", 1, 120, 300, { planks: 2, bricks: 1 }, 1, "sunny_isles"),
      up("sunny_isles_zone", 2, 180, 900, { planks: 3, bricks: 2, glass: 1 }, 1, "sunny_isles"),
      up("sunny_isles_zone", 3, 370, 1800, { bricks: 4, cement: 2, hammer: 1 }, 1, "sunny_isles"),
      up("sunny_isles_zone", 4, 900, 3600, { cement: 4, glass: 3, hammer: 2 }, 1, "sunny_isles"),
      up("sunny_isles_zone", 5, 2347, 7200, { glass: 5, cement: 4, hammer: 3 }, 1, "sunny_isles"),
    ],
  },
  frosty_fjords_zone: {
    id: "frosty_fjords_zone",
    name: "Frosty Fjords Zone",
    regionId: "frosty_fjords",
    unlockLevel: 1,
    unlockCondition: { type: "region_owned", regionId: "frosty_fjords" },
    serviceDemand: "medium",
    taxPerResidentPerHour: 1.5, // UNSOURCED
    taxMultiplier: 1.25, // UNSOURCED
    stages: [
      st0("frosty_fjords_zone", 52, "frosty_fjords", 1),
      up("frosty_fjords_zone", 1, 120, 300, { planks: 2, bricks: 1 }, 1, "frosty_fjords"),
      up("frosty_fjords_zone", 2, 180, 900, { planks: 3, bricks: 2, glass: 1 }, 1, "frosty_fjords"),
      up("frosty_fjords_zone", 3, 370, 1800, { bricks: 4, cement: 2, hammer: 1 }, 1, "frosty_fjords"),
      up("frosty_fjords_zone", 4, 900, 3600, { cement: 4, glass: 3, hammer: 2 }, 1, "frosty_fjords"),
      up("frosty_fjords_zone", 5, 2347, 7200, { glass: 5, cement: 4, hammer: 3 }, 1, "frosty_fjords"),
    ],
  },
  limestone_cliffs_zone: {
    id: "limestone_cliffs_zone",
    name: "Limestone Cliffs Zone",
    regionId: "limestone_cliffs",
    unlockLevel: 1,
    unlockCondition: { type: "region_owned", regionId: "limestone_cliffs" },
    serviceDemand: "medium",
    taxPerResidentPerHour: 1.5, // UNSOURCED
    taxMultiplier: 1.25, // UNSOURCED
    stages: [
      st0("limestone_cliffs_zone", 52, "limestone_cliffs", 1),
      up("limestone_cliffs_zone", 1, 120, 300, { planks: 2, bricks: 1 }, 1, "limestone_cliffs"),
      up("limestone_cliffs_zone", 2, 180, 900, { planks: 3, bricks: 2, glass: 1 }, 1, "limestone_cliffs"),
      up("limestone_cliffs_zone", 3, 370, 1800, { bricks: 4, cement: 2, hammer: 1 }, 1, "limestone_cliffs"),
      up("limestone_cliffs_zone", 4, 900, 3600, { cement: 4, glass: 3, hammer: 2 }, 1, "limestone_cliffs"),
      up("limestone_cliffs_zone", 5, 2347, 7200, { glass: 5, cement: 4, hammer: 3 }, 1, "limestone_cliffs"),
    ],
  },
}

/**
 * Service-demand units a residential zone requires from each capacity service
 * (power/water/sewage/garbage): the per-family/per-stage Services 2.0 profile
 * value (community_reference chart) when published for that stage, else the
 * flat low/medium/high class value (1/2/5).
 */
export function residentialServiceDemandUnits(typeId: string, evolutionStage = 0): number {
  const d = residentialDefinition(typeId) ?? residentialDefinitionForType(typeId)
  if (!d) return 0
  const idx = Math.max(0, Math.min(d.stages.length - 1, Math.floor(evolutionStage)))
  // The per-family Services 2.0 profile table is authoritative; a definition's
  // own demandByStage is a legacy override. Null slots fall back to class units.
  const perStage = RESIDENTIAL_DEMAND_PROFILES[d.id]?.demandByStage[idx] ?? d.demandByStage?.[idx]
  return perStage ?? RESIDENTIAL_SERVICE_DEMAND_UNITS[d.serviceDemand]
}

/**
 * Cozy Homes — its own four-tier residential progression (community_reference:
 * 4 upgrade tiers, max population 1,836, low service demand, normally
 * event-limited in the original). Stage populations other than the sourced
 * maximum are UNSOURCED approximations — they are NOT the Residential Zone
 * ladder. Unlock is event-gated (approximation: the original distributes it
 * through limited-time events/building plans).
 */
RESIDENTIAL_DEFINITIONS["cozy_homes"] = {
  id: "cozy_homes",
  name: "Cozy Homes",
  regionId: null,
  unlockLevel: 1, // UNSOURCED: event-limited in the original; level gate unknown
  unlockCondition: { type: "event_reward", rewardId: "cozy_homes" }, // UNSOURCED approximation
  serviceDemand: "low",
  demandByStage: [1, 2, 5, 30], // UNSOURCED approximation (assumed Old World curve); the Services 2.0 chart does NOT publish Cozy Homes — profile table is authoritative
  taxPerResidentPerHour: 1, // UNSOURCED
  taxMultiplier: 1, // UNSOURCED
  stages: [
    st0("cozy_homes", 48, CAPITAL, 1), // UNSOURCED stage-0 capacity
    up("cozy_homes", 1, 360, 600, { planks: 2, bricks: 1 }, 1, CAPITAL), // UNSOURCED
    up("cozy_homes", 2, 950, 1800, { planks: 3, bricks: 2, glass: 1 }, 1, CAPITAL), // UNSOURCED
    up("cozy_homes", 3, 1836, 3600, { bricks: 4, cement: 2, hammer: 1 }, 1, CAPITAL), // max population community_reference
  ],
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
// Services 2.0 residential demand profiles
// ---------------------------------------------------------------------------
//
// The November 19 Services 2.0 community chart (r/SCBuildIt) publishes demand
// by residential family and evolution tier. Its per-tier values are now
// transcribed into DEMAND_BY_ID below as `community_reference` — pending
// in-game capture they are the best available schedule; `residentialServiceDemandUnits`
// prefers a non-null per-stage entry and only falls back to the flat
// low/medium/high class units for stages the chart does not cover.
//
// Verified against the chart's embedded data (2026-12-07): Cozy Homes has NO
// row in either chart table, so its profile is `unsourced` — the [1,2,5,30]
// values are an explicit approximation, not chart data. The chart's Old World
// family also lists a "Cycladic" member with no runtime counterpart; see
// RESIDENTIAL_ROSTER_RECONCILIATION below.
//
// `source` records where the family's demand CLASSIFICATION comes from; the
// per-stage values stay `unsourced` until captured.

export interface ResidentialDemandProfile {
  buildingId: ResidentialDefinitionId
  /** Residential family grouping used by the Services 2.0 demand chart. */
  family: string
  source: ResidentialDemandSource
  /** Per-stage demand units (index = evolutionStage); null = unpublished. */
  demandByStage: readonly (number | null)[]
}

const REGULAR = "regular"
const WORLD_CAPITALS = "world_capitals" // Parisian, London Town, Tokyo Town
const REGIONAL = "regional" // Green Valley, Cactus Canyon, Sunny Isles, Frosty Fjords, Limestone Cliffs
const OLD_WORLD_STYLES = "old_world_styles" // Florentine, Kyoto, Art Nouveau, Latin America, Cycladic

/**
 * Per-stage Services 2.0 demand units (index = evolutionStage). Chart-backed
 * families are community_reference; `cozy_homes` is unsourced — the chart has
 * no Cozy Homes row, so its values are an explicit approximation pending an
 * in-game capture (see RESIDENTIAL_ROSTER_RECONCILIATION).
 */
const DEMAND_BY_ID: Record<ResidentialDefinitionId, readonly number[]> = {
  residential_zone: [1, 2, 3, 5, 15, 35],
  parisian_zone: [1, 2, 5, 10, 15, 40],
  london_town_zone: [1, 2, 5, 10, 15, 40],
  tokyo_town_zone: [1, 2, 5, 10, 15, 40],
  green_valley_zone: [1, 2, 3, 5, 20, 45],
  cactus_canyon_zone: [1, 2, 3, 5, 20, 45],
  sunny_isles_zone: [1, 2, 3, 5, 20, 45],
  frosty_fjords_zone: [1, 2, 3, 5, 20, 45],
  limestone_cliffs_zone: [1, 2, 3, 5, 20, 45],
  florentine_zone: [1, 2, 5, 30],
  kyoto_house: [1, 2, 5, 30],
  art_nouveau_zone: [1, 2, 5, 30],
  latin_america_zone: [1, 2, 5, 30],
  cozy_homes: [1, 2, 5, 30],
  old_town_house: [1, 2],
  omega_zone: [1, 2, 5, 10, 20, 50],
}

/** Definitions whose demand values are NOT chart-backed (explicit approximations). */
const UNSOURCED_DEMAND_IDS: ReadonlySet<ResidentialDefinitionId> = new Set(["cozy_homes"])

function demandProfile(id: ResidentialDefinitionId, family: string, stages: number): ResidentialDemandProfile {
  const values = DEMAND_BY_ID[id] ?? []
  return {
    buildingId: id,
    family,
    source: UNSOURCED_DEMAND_IDS.has(id) ? "unsourced" : "community_reference",
    demandByStage: Array.from({ length: stages }, (_, i) => values[i] ?? null),
  }
}

const PROFILE_FAMILY: Record<ResidentialDefinitionId, string> = {
  residential_zone: REGULAR,
  old_town_house: "old_town",
  latin_america_zone: OLD_WORLD_STYLES,
  kyoto_house: OLD_WORLD_STYLES,
  florentine_zone: OLD_WORLD_STYLES,
  art_nouveau_zone: OLD_WORLD_STYLES,
  parisian_zone: WORLD_CAPITALS,
  london_town_zone: WORLD_CAPITALS,
  tokyo_town_zone: WORLD_CAPITALS,
  omega_zone: "omega",
  green_valley_zone: REGIONAL,
  cactus_canyon_zone: REGIONAL,
  sunny_isles_zone: REGIONAL,
  frosty_fjords_zone: REGIONAL,
  limestone_cliffs_zone: REGIONAL,
  cozy_homes: "cozy_homes", // seasonal building absent from the chart; own family label, values are an approximation
}

/**
 * Per-family/per-stage Services 2.0 demand table (community_reference values
 * from the November 19 chart; in-game captures will supersede them).
 */
export const RESIDENTIAL_DEMAND_PROFILES: Record<ResidentialDefinitionId, ResidentialDemandProfile> = Object.fromEntries(
  RESIDENTIAL_DEFINITION_IDS.map((id) => [
    id,
    demandProfile(id, PROFILE_FAMILY[id] ?? REGULAR, RESIDENTIAL_DEFINITIONS[id].stages.length),
  ]),
) as Record<ResidentialDefinitionId, ResidentialDemandProfile>

// ---------------------------------------------------------------------------
// Residential roster reconciliation (2026-12-07)
// ---------------------------------------------------------------------------
//
// External sources name residential buildings the runtime catalogue does not
// model one-for-one. These records document the relationship WITHOUT asserting
// identity: an unverified alias is a candidate for capture, never a merged
// definition. Verified against the Services 2.0 chart's embedded data and the
// EA Greek Islands announcement (EA official news post, 2026-08-18).

export type RosterReconciliationStatus =
  /** Same building confirmed by an official source. */
  | "confirmed"
  /** Names plausibly refer to the same building; not proven. */
  | "unverified_candidate"
  /** External name has no counterpart in the chart or the catalogue. */
  | "no_counterpart"

export interface ResidentialRosterReconciliation {
  /** Name used by the external source (chart family label, store copy, wiki). */
  externalLabel: string
  /** Source the label comes from. */
  externalSource: string
  /** Runtime definition the label may correspond to, or null when unmatched. */
  candidateDefinitionId: ResidentialDefinitionId | null
  /** A full ResidentialDefinition exists for the candidate in this catalogue. */
  runtimeDefinitionExists: boolean
  status: RosterReconciliationStatus
  note: string
}

export const RESIDENTIAL_ROSTER_RECONCILIATION: readonly ResidentialRosterReconciliation[] = [
  {
    externalLabel: "Cycladic",
    externalSource: "Services 2.0 community chart demand matrix — Old World family column 'Florentine, Kyoto, Art Nouveau, Latin America, Cycladic' (plasma-boy.github.io/services-chart-2.0)",
    candidateDefinitionId: null,
    runtimeDefinitionExists: false,
    status: "unverified_candidate",
    note: "The chart's Old World demand family lists 'Cycladic' as a fifth member but no runtime definition carries that label. EA's Greek Islands Mayor's Pass season (announcement 2026-08-18, season 2026-08-19 to 2026-09-16) introduced 'Greek Homes' — a four-level residential building unlocking at city level 6 — and EA's own store copy calls them 'Cycladic Homes'. That is suggestive, NOT proof the chart label and the building are identical. No ResidentialDefinition is added: max population, service-demand class and per-stage populations are unpublished. A definition awaits in-game captures.",
  },
  {
    externalLabel: "Greek Homes",
    externalSource: "EA Greek Islands season announcement (EA official news post, 2026-08-18)",
    candidateDefinitionId: null,
    runtimeDefinitionExists: false,
    status: "unverified_candidate",
    note: "Officially announced residential building: four building levels, ten designs, city-level-6 unlock, seasonal (Mayor's Pass) availability. Whether it is the chart's 'Cycladic' family member is unverified — do not merge the names without a capture. All numeric fields (population per stage, max population, service demand) are unpublished.",
  },
  {
    externalLabel: "Cozy Homes",
    externalSource: "EA Cozy Winter season (App Store 1.73.1 notes, Jan 2026) and EA forums",
    candidateDefinitionId: "cozy_homes",
    runtimeDefinitionExists: true,
    status: "no_counterpart",
    note: "Cozy Homes IS a runtime definition (4 stages, seasonal/event-gated), but it has NO row in the Services 2.0 chart's demand matrix or max-demand table — verified against the chart's embedded data 2026-12-07. Its demandByStage [1,2,5,30] is therefore an unsourced approximation (assumed Old World curve), NOT community_reference chart data. The four former 'chart' reference observations were retracted to evidence 'none'.",
  },
  {
    externalLabel: "Old Town",
    externalSource: "Services 2.0 community chart demand matrix — 'Old Town' column (two tiers only)",
    candidateDefinitionId: "old_town_house",
    runtimeDefinitionExists: true,
    status: "confirmed",
    note: "The chart's two-tier Old Town column matches old_town_house's two-stage ladder and [1,2] demand values; max population 300 is community-sourced.",
  },
]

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
