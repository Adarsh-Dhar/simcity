// 2026 Area Services update reference (pack buildit-supplemental-2026-11-30/services/).
//
// EA announced new Compact/Central Fire, Police and Health building names plus
// additional upgrade levels for existing area-service buildings. Every numeric
// field (footprint, capacity, coverage, cost, unlock) is unpublished — kept absent
// here per the pack's runtime_eligible=false until in-game captures supply them.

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
  { buildingId: "small_fire_station", service: "fire", additionalLevels: 2 },
  { buildingId: "small_police_station", service: "police", additionalLevels: 2 },
  { buildingId: "small_clinic", service: "health", additionalLevels: 2 },
  { buildingId: "basic_fire_station", service: "fire", additionalLevels: 3 },
  { buildingId: "basic_police_station", service: "police", additionalLevels: 3 },
  { buildingId: "health_clinic", service: "health", additionalLevels: 3 },
  { buildingId: "deluxe_fire_station", service: "fire", additionalLevels: 2 },
  { buildingId: "police_precinct", service: "police", additionalLevels: 2 },
  { buildingId: "hospital", service: "health", additionalLevels: 2 },
]
