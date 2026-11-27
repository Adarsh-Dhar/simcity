// Regional styles (buildit-mechanics-parity-rebuild Req 19.4).
// Pure data: one material override set and one architectural part set per Official_Region.
// All colours and shapes are original. The scene applies these when instancing a building (task 15.9).
import { OFFICIAL_REGIONS } from "@/lib/game/regions.catalogue"

export interface RegionMaterial {
  /** Stable id, unique across all regions. */
  id: string
  /** Which building surface the material replaces. */
  slot: "wall" | "roof" | "trim"
  color: string
  roughness: number
  metalness: number
}

export type RegionPartShape = "box" | "cone" | "cylinder" | "sphere"

export interface RegionPart {
  /** Stable id, unique across all regions. */
  id: string
  shape: RegionPartShape
  /** Size as fractions of the footprint width (x, z) and of the building height (y). */
  size: readonly [number, number, number]
  /** Offset from the building roof centre, same fractions as `size`. */
  offset: readonly [number, number, number]
  /** Id of the material (from the same region) the part is drawn with. */
  materialId: string
}

export interface RegionStyle {
  regionId: string
  materials: readonly RegionMaterial[]
  parts: readonly RegionPart[]
}

export const REGION_STYLES: Readonly<Record<string, RegionStyle>> = {
  green_valley: {
    regionId: "green_valley",
    materials: [
      { id: "gv_moss_wall", slot: "wall", color: "#8fb98a", roughness: 0.9, metalness: 0 },
      { id: "gv_sod_roof", slot: "roof", color: "#4f8a47", roughness: 1, metalness: 0 },
    ],
    parts: [{ id: "gv_roof_planter", shape: "box", size: [0.7, 0.08, 0.7], offset: [0, 0.04, 0], materialId: "gv_sod_roof" }],
  },
  cactus_canyon: {
    regionId: "cactus_canyon",
    materials: [
      { id: "cc_adobe_wall", slot: "wall", color: "#d49a63", roughness: 0.95, metalness: 0 },
      { id: "cc_rust_trim", slot: "trim", color: "#9a4a2a", roughness: 0.7, metalness: 0.3 },
    ],
    parts: [{ id: "cc_water_tank", shape: "cylinder", size: [0.25, 0.2, 0.25], offset: [0.25, 0.1, -0.2], materialId: "cc_rust_trim" }],
  },
  limestone_cliffs: {
    regionId: "limestone_cliffs",
    materials: [
      { id: "lc_chalk_wall", slot: "wall", color: "#e4dfd0", roughness: 0.85, metalness: 0 },
      { id: "lc_jade_roof", slot: "roof", color: "#3f8f7a", roughness: 0.5, metalness: 0.1 },
    ],
    parts: [{ id: "lc_pagoda_cap", shape: "cone", size: [0.9, 0.18, 0.9], offset: [0, 0.09, 0], materialId: "lc_jade_roof" }],
  },
  frosty_fjords: {
    regionId: "frosty_fjords",
    materials: [
      { id: "ff_slate_wall", slot: "wall", color: "#8a9bb0", roughness: 0.8, metalness: 0.05 },
      { id: "ff_snow_roof", slot: "roof", color: "#f2f6fa", roughness: 0.95, metalness: 0 },
    ],
    parts: [{ id: "ff_chimney_stack", shape: "box", size: [0.15, 0.22, 0.15], offset: [-0.25, 0.11, 0.2], materialId: "ff_slate_wall" }],
  },
  sunny_isles: {
    regionId: "sunny_isles",
    materials: [
      { id: "si_coral_wall", slot: "wall", color: "#f08a7a", roughness: 0.75, metalness: 0 },
      { id: "si_thatch_roof", slot: "roof", color: "#c9a45a", roughness: 1, metalness: 0 },
    ],
    parts: [{ id: "si_thatch_dome", shape: "sphere", size: [0.8, 0.2, 0.8], offset: [0, 0.08, 0], materialId: "si_thatch_roof" }],
  },
}

/** Style for an Official_Region id, or undefined for unknown/retired regions. */
export function regionStyleFor(regionId: string): RegionStyle | undefined {
  return REGION_STYLES[regionId]
}

/** Material override for a surface slot, or undefined when the region does not override it. */
export function regionMaterialFor(regionId: string, slot: RegionMaterial["slot"]): RegionMaterial | undefined {
  return REGION_STYLES[regionId]?.materials.find((m) => m.slot === slot)
}

/** Region id of a regional building id, or undefined for non-regional buildings. */
export function regionOfBuilding(buildingId: string): string | undefined {
  return OFFICIAL_REGIONS.find((r) => r.buildings.includes(buildingId))?.id
}
