// Specializations (Req 7): placement gating, operational check, radius-based
// happiness / tax bonuses, once-per-building Population capacity, and the
// Transportation traffic reduction. Pure helpers; `engine.ts` wires them in.

import {
  BUILDING_BY_ID,
  SPECIALIZATIONS,
  SPECIALIZATION_CAPS,
  type SpecializationBonusType,
  type SpecializationBuildingDef,
  type SpecializationDef,
} from "./config"
import { footprintTiles } from "./engine"
import { HOT_SPOT_AREA_BY_LEVEL, HOT_SPOT_BOOST_BY_LEVEL, isHotSpotType } from "./hotspots.catalogue"
import type { Building, CityState, PlacementError } from "./types"

interface Tile {
  x: number
  y: number
}

const SPEC_BY_BUILDING = new Map<string, { spec: SpecializationDef; def: SpecializationBuildingDef }>()
for (const spec of Object.values(SPECIALIZATIONS)) {
  for (const def of spec.buildings) SPEC_BY_BUILDING.set(def.id, { spec, def })
}

/**
 * Hot_Spot boost multiplier for a building level: 1 + the sourced Boost fraction
 * (`HOT_SPOT_BOOST_BY_LEVEL`), so level 1 is 1.15 and level 10 is 1.80. Strictly increasing,
 * held at the max level. The multiplier is applied to the bonus of specialization buildings
 * inside the Hot_Spot's Area — a Hot_Spot is an area booster, not a bonus source itself.
 */
export function hotSpotBonusFactor(level: number): number {
  const i = Math.min(Math.max(1, Math.floor(level)), HOT_SPOT_BOOST_BY_LEVEL.length) - 1
  return 1 + HOT_SPOT_BOOST_BY_LEVEL[i]
}

/** Boost fraction (0.15 to 0.80) a Hot_Spot building grants at its current level. */
function hotSpotBoost(b: Building): number {
  return hotSpotBonusFactor(b.level) - 1
}

/**
 * Rectangular Hot_Spot effect area in tile coordinates at the building's
 * current level, centred on the Hot_Spot's footprint. 2x2 Hot_Spots use the
 * `square` table; any other footprint uses the `wide` (2x3/3x2) table, oriented
 * along the footprint's long axis. Source: `HOT_SPOT_AREA_BY_LEVEL`.
 */
export function hotSpotAreaRect(b: Building): { x0: number; x1: number; y0: number; y1: number } {
  const def = BUILDING_BY_ID.get(b.type)!
  const cls = def.width === 2 && def.height === 2 ? "square" : "wide"
  const table = HOT_SPOT_AREA_BY_LEVEL[cls]
  const a = table[Math.min(Math.max(1, Math.floor(b.level)), table.length) - 1]
  const wideAlongX = def.width >= def.height
  const w = cls === "wide" && !wideAlongX ? a.h : a.w
  const h = cls === "wide" && !wideAlongX ? a.w : a.h
  const cx = b.x + def.width / 2
  const cy = b.y + def.height / 2
  return { x0: cx - w / 2, x1: cx + w / 2, y0: cy - h / 2, y1: cy + h / 2 }
}

/** True when any tile of `target`'s footprint overlaps the Hot_Spot's Area rectangle. */
function inHotSpotArea(spec: Building, target: Building): boolean {
  const r = hotSpotAreaRect(spec)
  return tilesOf(target).some((t) => t.x + 1 > r.x0 && t.x < r.x1 && t.y + 1 > r.y0 && t.y < r.y1)
}

/** Largest boost fraction among operational Hot_Spots whose Area covers `target`. */
function hotSpotBoostFor(target: Building, hotSpots: readonly { b: Building; def: SpecializationBuildingDef }[]): number {
  let best = 0
  for (const { b } of hotSpots) {
    if (inHotSpotArea(b, target)) best = Math.max(best, hotSpotBoost(b))
  }
  return best
}

/** Specialization and bonus definition for a building type, if it is a Specialization building. */
export function specializationFor(buildingType: string): { spec: SpecializationDef; def: SpecializationBuildingDef } | undefined {
  return SPEC_BY_BUILDING.get(buildingType)
}

/** Req 7.2: a Specialization is unlocked once Population reaches its threshold. */
export function isSpecializationUnlocked(population: number, spec: SpecializationDef): boolean {
  return population >= spec.unlockPopulation
}

/**
 * Placement gating in the order of Req 7.3 (Population), 7.4 (level), 7.5
 * (affordability). Returns null for non-Specialization buildings.
 */
export function validateSpecializationPlacement(city: CityState, buildingType: string): PlacementError | null {
  const found = SPEC_BY_BUILDING.get(buildingType)
  if (!found) return null
  const { spec, def } = found
  if (def.retired) {
    return { code: "locked", message: `${def.name} is retired and can no longer be placed.` }
  }
  if (!isSpecializationUnlocked(city.population, spec)) {
    return {
      code: "locked",
      message: `${spec.name} unlocks at population ${spec.unlockPopulation} (current ${Math.floor(city.population)}).`,
    }
  }
  if (city.level < def.unlockLevel) {
    return { code: "locked", message: `${def.name} unlocks at city level ${def.unlockLevel}.` }
  }
  if (def.hotSpot) {
    // Hot_Spots are bought with the native region's Regional_Currency, not Simoleons.
    const region = def.nativeRegion ?? ""
    const regionalCost = def.regionalCost ?? def.cost
    const held = Math.max(0, Math.floor(city.regionalCurrency?.[region] ?? 0))
    if (held < regionalCost) {
      return { code: "unaffordable", message: `${def.name} costs ${regionalCost} ${region} Regional Currency.` }
    }
    return null
  }
  if (city.simoleons < def.cost) {
    return { code: "unaffordable", message: "You can't afford that yet." }
  }
  return null
}

/** Req 7.7: complete, connected to a road, and not suspended for unpaid maintenance. */
export function isSpecializationOperational(b: Building): boolean {
  return b.status === "active" && b.connected && !b.suspended
}

function tilesOf(b: Building): Tile[] {
  const def = BUILDING_BY_ID.get(b.type)
  return def ? footprintTiles(def, b.x, b.y, b.rotation) : []
}

/** Smallest tile-to-tile Euclidean distance between two footprints. */
function minTileDistance(a: readonly Tile[], b: readonly Tile[]): number {
  let best = Infinity
  for (const p of a) for (const q of b) best = Math.min(best, Math.hypot(p.x - q.x, p.y - q.y))
  return best
}

function inRadius(spec: Building, target: Building, radius: number): boolean {
  if (radius <= 0) return false
  return minTileDistance(tilesOf(spec), tilesOf(target)) <= radius
}

/** Operational Specialization buildings (regardless of Population unlock; they could only be placed once unlocked). */
function operationalSpecs(buildings: readonly Building[]) {
  const out: { b: Building; def: SpecializationBuildingDef }[] = []
  for (const b of buildings) {
    const found = SPEC_BY_BUILDING.get(b.type)
    if (found && isSpecializationOperational(b)) out.push({ b, def: found.def })
  }
  return out
}

/**
 * Additive happiness or tax-multiplier bonus applied to `zone` by operational
 * Specialization buildings whose radius covers it (Req 7.8, 7.10), capped at
 * SPECIALIZATION_CAPS. Only complete Residential zones/houses receive it.
 */
export function specializationBonusFor(
  zone: Building,
  buildings: readonly Building[],
  type: "happiness" | "taxMultiplier",
): number {
  if (zone.status !== "active") return 0
  const specs = operationalSpecs(buildings)
  // Req 11.5: a Hot_Spot is an area booster — it multiplies the bonus of specialization
  // buildings inside its sourced Area, it does not add a bonus of its own. Overlapping
  // Hot_Spots apply only the largest boost once.
  const hotSpots = specs.filter(({ b }) => isHotSpotType(b.type))
  let sum = 0
  for (const { b, def } of specs) {
    if (isHotSpotType(b.type)) continue
    if (def.bonusType !== type || def.radius <= 0) continue
    if (!inRadius(b, zone, def.radius)) continue
    sum += def.bonusValue * (1 + hotSpotBoostFor(b, hotSpots))
  }
  return Math.min(sum, SPECIALIZATION_CAPS[type])
}

/** Req 7.9: Population capacity bonus, once per operational building, independent of zones in range. */
export function specializationPopulationCapacity(buildings: readonly Building[]): number {
  const specs = operationalSpecs(buildings)
  const hotSpots = specs.filter(({ b }) => isHotSpotType(b.type))
  let sum = 0
  for (const { b, def } of specs) {
    if (isHotSpotType(b.type)) continue
    if (def.bonusType === ("populationCapacity" satisfies SpecializationBonusType)) {
      sum += def.bonusValue * (1 + hotSpotBoostFor(b, hotSpots))
    }
  }
  return Math.min(sum, SPECIALIZATION_CAPS.populationCapacity)
}

/**
 * Operational Specialization buildings whose coverage radius reaches `zone`,
 * with their Specialization and building defs. Used by Epic Projects to find
 * the Specializations that can sponsor a residential zone.
 */
export function coveringSpecializationBuildings(
  zone: Building,
  buildings: readonly Building[],
): { b: Building; spec: SpecializationDef; def: SpecializationBuildingDef }[] {
  const out: { b: Building; spec: SpecializationDef; def: SpecializationBuildingDef }[] = []
  for (const b of buildings) {
    const found = SPEC_BY_BUILDING.get(b.type)
    if (!found || !isSpecializationOperational(b)) continue
    if (found.def.radius <= 0) continue
    if (inRadius(b, zone, found.def.radius)) out.push({ b, spec: found.spec, def: found.def })
  }
  return out
}

/**
 * Req 7.11: multiplier (0..1) applied to a road segment's traffic load. Only
 * applies once the Transportation Specialization is unlocked; reductions from
 * several buildings add and the result never falls below zero.
 */
export function trafficReductionMultiplier(road: Building, buildings: readonly Building[], population: number): number {
  if (!isSpecializationUnlocked(population, SPECIALIZATIONS.transportation)) return 1
  let reduction = 0
  for (const { b, def } of operationalSpecs(buildings)) {
    if (!def.trafficReduction || def.radius <= 0) continue
    if (inRadius(b, road, def.radius)) reduction += def.trafficReduction
  }
  return Math.max(0, 1 - reduction)
}
