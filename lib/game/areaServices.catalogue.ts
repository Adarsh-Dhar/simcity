// 2026 Area Services update reference (pack buildit-supplemental-2026-11-30/services/)
// plus the Services 2.0 level ladders in serviceLevels.catalogue.ts.
//
// EA announced new Compact/Central Fire, Police and Health building names plus
// additional upgrade levels for existing area-service buildings (July 2026
// announcement, EA_AREA_SERVICES). EA confirms the names and improved service
// capacity but publishes NO numerical specifications — footprint, capacity,
// coverage, cost, unlock and maintenance stay `null` here and the buildings
// are NOT placeable until in-game captures supply values (runtime_eligible
// stays false per the pack).
//
// This file is the authoritative AREA-SERVICE catalogue: building identity,
// service kind, level-ladder linkage and provenance. Numeric level data lives
// in serviceLevels.catalogue.ts (community_reference); placement definitions
// live in config.ts BUILDINGS.

import type { ServiceLevelProfile } from "./serviceLevels.catalogue"

export type AreaServiceKind = "fire" | "police" | "health"

/** New building names announced for the 2026 Area Services update. official_announcement_for_name_only. */
export interface AreaServiceBuildingName {
  id: string
  name: string
  service: AreaServiceKind
}

export const NEW_AREA_SERVICE_BUILDINGS: readonly AreaServiceBuildingName[] = [
  { id: "compact_fire_station", name: "Compact Fire Station", service: "fire" },
  { id: "compact_police_station", name: "Compact Police Station", service: "police" },
  { id: "compact_health_clinic", name: "Compact Health Clinic", service: "health" },
  { id: "central_fire_station", name: "Central Fire Station", service: "fire" },
  { id: "central_police_station", name: "Central Police Station", service: "police" },
  { id: "central_health_clinic", name: "Central Health Clinic", service: "health" },
]

export interface AreaServiceUpgradeExtension {
  /** Existing service building id in config.ts. */
  buildingId: string
  service: AreaServiceKind
  /** Additional upgrade levels announced (official_announcement). */
  additionalLevels: number
}

/** Additional upgrade levels per existing area-service building (official EA announcement). */
export const AREA_SERVICE_UPGRADE_EXTENSIONS: readonly AreaServiceUpgradeExtension[] = [
  { buildingId: "fire_post", service: "fire", additionalLevels: 2 },
  { buildingId: "police_kiosk", service: "police", additionalLevels: 2 },
  { buildingId: "first_aid_post", service: "health", additionalLevels: 2 },
  { buildingId: "fire_station", service: "fire", additionalLevels: 3 },
  { buildingId: "police_station", service: "police", additionalLevels: 3 },
  { buildingId: "clinic", service: "health", additionalLevels: 3 },
  { buildingId: "fire_hq", service: "fire", additionalLevels: 2 },
  { buildingId: "police_hq", service: "police", additionalLevels: 2 },
  { buildingId: "hospital", service: "health", additionalLevels: 2 },
]

// ---------------------------------------------------------------------------
// Authoritative per-building area-service records
// ---------------------------------------------------------------------------

/**
 * Full area-service building record. Every numeric field is nullable: `null`
 * means unpublished — the value must come from an in-game capture before the
 * building can be considered BuildIt-verified. `levels` links to the
 * community_reference ladders in serviceLevels.catalogue.ts where they exist.
 */
export interface AreaServiceBuildingDef {
  /** BuildingDef id (existing runtime id or the announced new-building id). */
  id: string
  name: string
  service: AreaServiceKind
  /** Placement footprint in tiles; null until captured. */
  footprint: { width: number; height: number } | null
  /** Coverage rectangle in tiles; null until captured. */
  coverage: { width: number; height: number } | null
  /** Construction cost in Simoleons; null until captured. */
  cost: number | null
  /** City level required to place; null until captured. */
  unlockLevel: number | null
  /** Population gate; null until captured. */
  unlockPopulation: number | null
  /** Hourly maintenance in Simoleons; null until captured. */
  maintenancePerHour: number | null
  /** Highest upgrade level including announced extensions; null until captured. */
  maxLevel: number | null
  /** Per-level capacity/upgrade-cost profiles; null entries stay unpublished. */
  levels: readonly ServiceLevelProfile[] | null
  /**
   * Reported coverage AREA in tiles (HubsInfo efficiency list,
   * community_reference). An area count is NOT a rectangle — it does not fix
   * width/height orientation; kept separate from `coverage` until an in-game
   * overlay capture supplies the real rectangle.
   */
  coverageAreaTiles?: number | null
  /**
   * Maximum capacity reported by a SINGLE community reply (not a per-level
   * schedule, not EA-authored, not independently corroborated). Recorded for
   * provenance only — it must not drive gameplay until captures confirm it.
   */
  unverifiedCommunityMaxCapacity?: number | null
  /** True when the building is announced but not yet in the runtime BUILDINGS catalogue. */
  announcedOnly: boolean
  /** Evidence class for this record. */
  source: "ea_official" | "community_reference" | "ea_capture" | "estimate" | "unsourced"
  sourceNote: string
}

const EXISTING: readonly { id: string; name: string; service: AreaServiceKind; sourceNote: string }[] = [
  { id: "fire_post", name: "Small Fire Station", service: "fire", sourceNote: "Existing runtime building; level ladder community_reference (namu.moe facilities)." },
  { id: "fire_station", name: "Fire Station", service: "fire", sourceNote: "Existing runtime building; level ladder community_reference (namu.moe facilities)." },
  { id: "fire_hq", name: "Deluxe Fire Station", service: "fire", sourceNote: "Existing runtime building; level ladder community_reference (namu.moe facilities)." },
  { id: "police_kiosk", name: "Small Police Station", service: "police", sourceNote: "Existing runtime building; level ladder community_reference (namu.moe facilities)." },
  { id: "police_station", name: "Police Station", service: "police", sourceNote: "Existing runtime building; level ladder community_reference (namu.moe facilities)." },
  { id: "police_hq", name: "Police Precinct", service: "police", sourceNote: "Existing runtime building; level ladder community_reference (namu.moe facilities)." },
  { id: "first_aid_post", name: "Small Health Clinic", service: "health", sourceNote: "Existing runtime building; level ladder community_reference (namu.moe facilities)." },
  { id: "clinic", name: "Health Clinic", service: "health", sourceNote: "Existing runtime building; level ladder community_reference (namu.moe facilities)." },
  { id: "hospital", name: "Hospital", service: "health", sourceNote: "Existing runtime building; level ladder community_reference (namu.moe facilities)." },
]

/**
 * All nine existing area-service buildings. Footprint/coverage/cost/unlock/
 * maintenance mirror the runtime BUILDINGS defs (community_reference or
 * approximation per docs/parity-sources.md); `levels`/`maxLevel` come from the
 * Services 2.0 ladders. The announced +2/+3 upgrade extensions are NOT yet
 * folded into maxLevel — the community ladder already reflects the
 * post-announcement system and the extension counts are kept as reference
 * data in AREA_SERVICE_UPGRADE_EXTENSIONS until captures confirm them.
 */
/** HubsInfo reported coverage-area tile counts (community_reference; area, not rectangle). */
const COVERAGE_AREA_TILES: Record<string, number> = {
  fire_post: 48, // 6x8
  fire_station: 120, // 10x12
  fire_hq: 484, // 22x22
  police_kiosk: 48, // 6x8
  police_station: 144, // 12x12
  police_hq: 576, // 24x24
  first_aid_post: 64, // 8x8
  clinic: 144, // 12x12
  hospital: 576, // 24x24
}

export const AREA_SERVICE_BUILDINGS: readonly AreaServiceBuildingDef[] = EXISTING.map((b) => ({
  id: b.id,
  name: b.name,
  service: b.service,
  coverageAreaTiles: COVERAGE_AREA_TILES[b.id] ?? null,
  footprint: null, // resolved from BUILDINGS at runtime; kept null here to avoid a second footprint source
  coverage: null, // resolved from ServiceEntry.coverageWidth/Height at runtime
  cost: null, // see SERVICE_NETWORKS / BUILDINGS for the placed-building cost
  unlockLevel: null,
  unlockPopulation: null,
  maintenancePerHour: null,
  maxLevel: null, // resolved from serviceLevels.catalogue at runtime
  levels: null, // resolved from serviceLevels.catalogue at runtime
  announcedOnly: false,
  source: "community_reference",
  sourceNote: b.sourceNote,
}))

/**
 * The six buildings announced for the 2026 Area Services update. Names are
 * official (EA announcement); EVERY numeric field is null — no footprint,
 * capacity, coverage, cost, unlock or maintenance is published, so these
 * records must not be treated as playable definitions.
 */
export const ANNOUNCED_AREA_SERVICE_BUILDINGS: readonly AreaServiceBuildingDef[] = NEW_AREA_SERVICE_BUILDINGS.map((b) => ({
  id: b.id,
  name: b.name,
  service: b.service,
  footprint: null,
  coverage: null,
  cost: null,
  unlockLevel: null,
  unlockPopulation: null,
  maintenancePerHour: null,
  maxLevel: null,
  levels: null,
  // Single-reply community max capacities (reddit r/SCBuildIt, July 14 2026
  // announcement thread). Low confidence — provenance only, not playable data.
  unverifiedCommunityMaxCapacity:
    b.id === "compact_fire_station" ? 450
    : b.id === "compact_police_station" || b.id === "compact_health_clinic" ? 600
    : null,
  announcedOnly: true,
  source: "ea_official",
  sourceNote: "EA Area Services announcement (name + improved capacity only); all numeric fields unpublished — pending in-game capture.",
}))

/** Every area-service building record (existing + announced). */
export const ALL_AREA_SERVICE_BUILDINGS: readonly AreaServiceBuildingDef[] = [
  ...AREA_SERVICE_BUILDINGS,
  ...ANNOUNCED_AREA_SERVICE_BUILDINGS,
]

/** Record for one area-service building id, or undefined. */
export function areaServiceBuilding(id: string): AreaServiceBuildingDef | undefined {
  return ALL_AREA_SERVICE_BUILDINGS.find((b) => b.id === id)
}
