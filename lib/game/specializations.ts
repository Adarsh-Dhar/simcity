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
import { HOT_SPOT_BONUS_BY_LEVEL } from "./hotspots.catalogue"
import type { Building, CityState, PlacementError } from "./types"

interface Tile {
  x: number
  y: number
}

const SPEC_BY_BUILDING = new Map<string, { spec: SpecializationDef; def: SpecializationBuildingDef }>()
for (const spec of Object.values(SPECIALIZATIONS)) {
  for (const def of spec.buildings) SPEC_BY_BUILDING.set(def.id, { spec, def })
}

/** Hot_Spot bonus multiplier for a building level, read from `HOT_SPOT_BONUS_BY_LEVEL`; strictly increasing, held at the max level. */
export function hotSpotBonusFactor(level: number): number {
  const i = Math.min(Math.max(1, Math.floor(level)), HOT_SPOT_BONUS_BY_LEVEL.length) - 1
  return HOT_SPOT_BONUS_BY_LEVEL[i]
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
  let sum = 0
  // Req 11.5: overlapping Hot_Spots of the same bonus type apply only the larger bonus once.
  let hotSpotMax = 0
  for (const { b, def } of operationalSpecs(buildings)) {
    if (def.bonusType !== type || def.radius <= 0) continue
    if (!inRadius(b, zone, def.radius)) continue
    if (SPEC_BY_BUILDING.get(b.type)?.spec.id === "hot_spots") hotSpotMax = Math.max(hotSpotMax, def.bonusValue * hotSpotBonusFactor(b.level))
    else sum += def.bonusValue
  }
  return Math.min(sum + hotSpotMax, SPECIALIZATION_CAPS[type])
}

/** Req 7.9: Population capacity bonus, once per operational building, independent of zones in range. */
export function specializationPopulationCapacity(buildings: readonly Building[]): number {
  let sum = 0
  for (const { def } of operationalSpecs(buildings)) {
    if (def.bonusType === ("populationCapacity" satisfies SpecializationBonusType)) sum += def.bonusValue
  }
  return Math.min(sum, SPECIALIZATION_CAPS.populationCapacity)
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
