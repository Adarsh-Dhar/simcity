// Original landscaping, park/plaza, water and terrain descriptors (Req 21).
// Pure data and helpers authored for this project; no third-party assets.
// Wiring into the scene is done separately (task 15.9).
import { OFFICIAL_REGIONS } from "@/lib/game/regions.catalogue"
import { effectsEnabled } from "@/lib/game/visuals"

export interface LandscapePart {
  shape: "box" | "cone" | "sphere" | "cylinder"
  /** Size [x, y, z] in tile units. */
  size: [number, number, number]
  /** Centre offset from the model origin (y up). */
  position: [number, number, number]
  color: string
}

/** Role of a part inside a park or plaza (Req 21.2). */
export type ParkRole = "path" | "planting" | "furniture"
export interface ParkPart extends LandscapePart { role: ParkRole }

// ---------------------------------------------------------------- trees (21.1)

export interface TreeSpecies {
  id: string
  regionId: string
  name: string
  /** Base height of the medium variant, in tile units. */
  baseHeight: number
  trunkColor: string
  foliageColor: string
  crown: "cone" | "sphere" | "box"
}
export type TreeSize = "small" | "medium" | "large"
export const TREE_SIZES: readonly TreeSize[] = ["small", "medium", "large"]
/** Height multiplier per variant. Large/small = 2.0, i.e. 100% apart (>= 20% required). */
export const TREE_SIZE_SCALE: Readonly<Record<TreeSize, number>> = { small: 0.6, medium: 1, large: 1.2 }

export const TREE_SPECIES: readonly TreeSpecies[] = [
  { id: "gv_oak", regionId: "green_valley", name: "Oak", baseHeight: 0.8, trunkColor: "#6b4a2b", foliageColor: "#4f9a43", crown: "sphere" },
  { id: "gv_birch", regionId: "green_valley", name: "Birch", baseHeight: 0.75, trunkColor: "#d8d4c8", foliageColor: "#79b85a", crown: "sphere" },
  { id: "gv_maple", regionId: "green_valley", name: "Maple", baseHeight: 0.7, trunkColor: "#5d4228", foliageColor: "#c8692c", crown: "sphere" },
  { id: "cc_saguaro", regionId: "cactus_canyon", name: "Saguaro", baseHeight: 0.7, trunkColor: "#4c8a4a", foliageColor: "#4c8a4a", crown: "box" },
  { id: "cc_joshua", regionId: "cactus_canyon", name: "Joshua tree", baseHeight: 0.65, trunkColor: "#7a6140", foliageColor: "#8aa04f", crown: "sphere" },
  { id: "cc_mesquite", regionId: "cactus_canyon", name: "Mesquite", baseHeight: 0.55, trunkColor: "#6a5236", foliageColor: "#9aa65a", crown: "sphere" },
  { id: "lc_cypress", regionId: "limestone_cliffs", name: "Cypress", baseHeight: 0.9, trunkColor: "#5a4630", foliageColor: "#2f6a3f", crown: "cone" },
  { id: "lc_olive", regionId: "limestone_cliffs", name: "Olive", baseHeight: 0.6, trunkColor: "#74644a", foliageColor: "#8a9a6a", crown: "sphere" },
  { id: "lc_pine", regionId: "limestone_cliffs", name: "Stone pine", baseHeight: 0.85, trunkColor: "#6a4c34", foliageColor: "#3d7a4a", crown: "cone" },
  { id: "ff_spruce", regionId: "frosty_fjords", name: "Spruce", baseHeight: 0.95, trunkColor: "#5b4330", foliageColor: "#2d5a46", crown: "cone" },
  { id: "ff_fir", regionId: "frosty_fjords", name: "Snowy fir", baseHeight: 0.85, trunkColor: "#5b4330", foliageColor: "#e8f0f2", crown: "cone" },
  { id: "ff_larch", regionId: "frosty_fjords", name: "Larch", baseHeight: 0.8, trunkColor: "#6b5340", foliageColor: "#b8c46a", crown: "cone" },
  { id: "si_palm", regionId: "sunny_isles", name: "Palm", baseHeight: 1.0, trunkColor: "#9a7a52", foliageColor: "#3fa35a", crown: "cone" },
  { id: "si_coconut", regionId: "sunny_isles", name: "Coconut palm", baseHeight: 0.95, trunkColor: "#a68660", foliageColor: "#4cb36a", crown: "cone" },
  { id: "si_banana", regionId: "sunny_isles", name: "Banana plant", baseHeight: 0.6, trunkColor: "#7a9a4a", foliageColor: "#6cc04a", crown: "box" },
]

/** Placeholder tree shown when a species is unavailable (Req 21.7). */
export const PLACEHOLDER_TREE: TreeSpecies = { id: "placeholder_tree", regionId: "", name: "Placeholder tree", baseHeight: 0.7, trunkColor: "#6b5a44", foliageColor: "#7fae6a", crown: "sphere" }

export function treeSpeciesForRegion(regionId: string): TreeSpecies[] {
  return TREE_SPECIES.filter((s) => s.regionId === regionId)
}

export interface TreeResolution { species: TreeSpecies; placeholder: boolean; missingId?: string }
/** Look up a species; an unknown id yields the placeholder and names the missing id (Req 21.7). */
export function resolveTreeSpecies(speciesId: string): TreeResolution {
  const found = TREE_SPECIES.find((s) => s.id === speciesId)
  return found ? { species: found, placeholder: false } : { species: PLACEHOLDER_TREE, placeholder: true, missingId: speciesId }
}

export function treeHeight(species: TreeSpecies, size: TreeSize): number {
  return species.baseHeight * TREE_SIZE_SCALE[size]
}

/** Trunk plus crown parts for one tree variant. */
export function treeParts(species: TreeSpecies, size: TreeSize): LandscapePart[] {
  const h = treeHeight(species, size)
  const trunkH = h * 0.4
  const crownH = h * 0.7
  const crownShape: LandscapePart["shape"] = species.crown === "cone" ? "cone" : species.crown === "box" ? "box" : "sphere"
  const w = h * 0.45
  return [
    { shape: "cylinder", size: [h * 0.08, trunkH, h * 0.08], position: [0, trunkH / 2, 0], color: species.trunkColor },
    { shape: crownShape, size: [w, crownH, w], position: [0, trunkH + crownH / 2 - h * 0.05, 0], color: species.foliageColor },
  ]
}

// ---------------------------------------------------------------- parks and plazas (21.2)

export interface ParkModel { id: string; kind: "park" | "plaza"; parts: readonly ParkPart[] }

export const PARK_MODELS: readonly ParkModel[] = [
  {
    id: "park_garden", kind: "park",
    parts: [
      { role: "path", shape: "box", size: [0.9, 0.02, 0.18], position: [0, 0.03, 0], color: "#cfc3a4" },
      { role: "planting", shape: "sphere", size: [0.3, 0.3, 0.3], position: [-0.28, 0.17, 0.28], color: "#4f9a43" },
      { role: "planting", shape: "sphere", size: [0.24, 0.24, 0.24], position: [0.3, 0.14, -0.3], color: "#d86a8a" },
      { role: "furniture", shape: "box", size: [0.2, 0.08, 0.07], position: [0.2, 0.08, 0.2], color: "#8a5a34" },
    ],
  },
  {
    id: "park_pond", kind: "park",
    parts: [
      { role: "path", shape: "box", size: [0.18, 0.02, 0.9], position: [0.3, 0.03, 0], color: "#cfc3a4" },
      { role: "planting", shape: "cone", size: [0.28, 0.4, 0.28], position: [-0.3, 0.22, -0.28], color: "#2f6a3f" },
      { role: "planting", shape: "cylinder", size: [0.4, 0.03, 0.4], position: [-0.1, 0.04, 0.2], color: "#3f8fc4" },
      { role: "furniture", shape: "box", size: [0.07, 0.1, 0.07], position: [0.18, 0.1, -0.3], color: "#3d3d44" },
    ],
  },
  {
    id: "plaza_fountain", kind: "plaza",
    parts: [
      { role: "path", shape: "box", size: [0.95, 0.02, 0.95], position: [0, 0.03, 0], color: "#d9d3c4" },
      { role: "planting", shape: "sphere", size: [0.18, 0.18, 0.18], position: [-0.38, 0.12, -0.38], color: "#5aa850" },
      { role: "furniture", shape: "cylinder", size: [0.3, 0.14, 0.3], position: [0, 0.1, 0], color: "#9fb4c4" },
    ],
  },
  {
    id: "plaza_market", kind: "plaza",
    parts: [
      { role: "path", shape: "box", size: [0.95, 0.02, 0.95], position: [0, 0.03, 0], color: "#c9b99a" },
      { role: "planting", shape: "cone", size: [0.2, 0.3, 0.2], position: [0.38, 0.17, 0.38], color: "#3d7a4a" },
      { role: "furniture", shape: "box", size: [0.3, 0.16, 0.14], position: [0, 0.11, 0], color: "#d9483b" },
      { role: "furniture", shape: "box", size: [0.14, 0.07, 0.07], position: [-0.3, 0.07, 0.3], color: "#8a5a34" },
    ],
  },
]
export const PLACEHOLDER_PARK: ParkModel = { id: "placeholder_park", kind: "park", parts: [{ role: "path", shape: "box", size: [0.9, 0.02, 0.9], position: [0, 0.03, 0], color: "#b8b8b0" }] }

export interface ParkResolution { model: ParkModel; placeholder: boolean; missingId?: string }
export function resolveParkModel(id: string): ParkResolution {
  const found = PARK_MODELS.find((m) => m.id === id)
  return found ? { model: found, placeholder: false } : { model: PLACEHOLDER_PARK, placeholder: true, missingId: id }
}
export function parkHasRoles(model: ParkModel): boolean {
  const roles = new Set(model.parts.map((p) => p.role))
  return roles.has("path") && roles.has("planting") && roles.has("furniture")
}

// ---------------------------------------------------------------- water (21.3)

/** One full visible movement cycle of the surface (Req 21.3: within 10 s). */
export const WATER_CYCLE_SECONDS = 6
/** Shoreline blend zone width in tiles (Req 21.3: at least 1). */
export const SHORE_BLEND_TILES = 1

export interface WaterShading {
  waterColor: string
  landColor: string
  /** Water is smoother (lower roughness) and more metallic than land, so shading differs. */
  waterRoughness: number
  waterMetalness: number
  landRoughness: number
  landMetalness: number
  /** Animated scroll speed in cycles per second. */
  flowSpeed: number
  /** Whether the animated reflection/shimmer is applied. */
  reflections: boolean
}
export const STANDARD_WATER: WaterShading = {
  waterColor: "#3f8fc4", landColor: "#b9ab8c",
  waterRoughness: 0.15, waterMetalness: 0.2, landRoughness: 0.9, landMetalness: 0,
  flowSpeed: 1 / WATER_CYCLE_SECONDS, reflections: true,
}
export const LOW_POWER_WATER: WaterShading = { ...STANDARD_WATER, waterRoughness: 0.5, waterMetalness: 0, flowSpeed: 1 / WATER_CYCLE_SECONDS, reflections: false }

/** Water-surface offset in [0, 1) that repeats every `WATER_CYCLE_SECONDS`. */
export function waterFlowPhase(timeSeconds: number, reducedMotion = false): number {
  if (reducedMotion) return 0
  const p = (timeSeconds / WATER_CYCLE_SECONDS) % 1
  return p < 0 ? p + 1 : p
}

/** Blend factor 0 (land) to 1 (water) by distance in tiles from the shoreline; negative distance is on water. */
export function shorelineBlend(distanceFromWaterTiles: number): number {
  const d = Math.min(Math.max(distanceFromWaterTiles, 0), SHORE_BLEND_TILES)
  return 1 - d / SHORE_BLEND_TILES
}

export interface ShoreTile { x: number; z: number; blend: number }
/** Land tiles within the blend zone of a water tile, with their blend factors. */
export function shoreTiles(water: ReadonlySet<string>, width: number, height: number): ShoreTile[] {
  const out: ShoreTile[] = []
  for (let x = 0; x < width; x++) {
    for (let z = 0; z < height; z++) {
      if (water.has(`${x},${z}`)) continue
      const near = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dz]) => water.has(`${x + dx},${z + dz}`))
      if (near) out.push({ x, z, blend: shorelineBlend(0.5) })
    }
  }
  return out
}

// ---------------------------------------------------------------- terrain (21.4)

export interface TerrainMaterial {
  regionId: string
  /** Base ground colour. */
  ground: string
  /** Secondary patch colour. */
  patch: string
  roughness: number
  /** Whether the detailed (patch) layer is drawn; dropped by the low-power profile. */
  detailLayer: boolean
}
export const TERRAIN_MATERIALS: readonly TerrainMaterial[] = [
  { regionId: "green_valley", ground: "#6fae55", patch: "#5a9a45", roughness: 0.95, detailLayer: true },
  { regionId: "cactus_canyon", ground: "#d2a56a", patch: "#b98a52", roughness: 0.98, detailLayer: true },
  { regionId: "limestone_cliffs", ground: "#cfcab8", patch: "#aaa690", roughness: 0.9, detailLayer: true },
  { regionId: "frosty_fjords", ground: "#e6eef0", patch: "#c4d4da", roughness: 0.8, detailLayer: true },
  { regionId: "sunny_isles", ground: "#e8d8a0", patch: "#7cc07a", roughness: 0.92, detailLayer: true },
]
export const PLACEHOLDER_TERRAIN: TerrainMaterial = { regionId: "", ground: "#9a9a92", patch: "#8a8a82", roughness: 1, detailLayer: false }

export interface TerrainResolution { material: TerrainMaterial; placeholder: boolean; missingId?: string }
export function resolveTerrain(regionId: string): TerrainResolution {
  const found = TERRAIN_MATERIALS.find((m) => m.regionId === regionId)
  return found ? { material: found, placeholder: false } : { material: PLACEHOLDER_TERRAIN, placeholder: true, missingId: regionId }
}

// ---------------------------------------------------------------- Festival of Lights (21.5)

export interface FestivalElement { id: string; parts: readonly LandscapePart[] }
export const FESTIVAL_ELEMENTS: readonly FestivalElement[] = [
  {
    id: "festival_canal",
    parts: [
      { shape: "box", size: [1, 0.04, 0.4], position: [0, 0.04, 0], color: "#2f6fa8" },
      { shape: "box", size: [1, 0.12, 0.08], position: [0, 0.08, 0.24], color: "#a89a7c" },
      { shape: "box", size: [1, 0.12, 0.08], position: [0, 0.08, -0.24], color: "#a89a7c" },
    ],
  },
  {
    id: "festival_shore",
    parts: [
      { shape: "box", size: [1, 0.05, 0.3], position: [0, 0.03, -0.35], color: "#e3cf9a" },
      { shape: "box", size: [1, 0.03, 0.4], position: [0, 0.03, 0.2], color: "#3f8fc4" },
    ],
  },
  {
    id: "festival_lantern",
    parts: [
      { shape: "cylinder", size: [0.03, 0.4, 0.03], position: [0, 0.2, 0], color: "#4a3a2a" },
      { shape: "sphere", size: [0.14, 0.16, 0.14], position: [0, 0.46, 0], color: "#ffb347" },
    ],
  },
  {
    id: "festival_floating_lights",
    parts: [
      { shape: "cylinder", size: [0.1, 0.03, 0.1], position: [-0.2, 0.07, 0], color: "#ffd77a" },
      { shape: "cylinder", size: [0.1, 0.03, 0.1], position: [0.2, 0.07, 0.1], color: "#ff9a6a" },
    ],
  },
]
export const PLACEHOLDER_FESTIVAL: FestivalElement = { id: "placeholder_festival", parts: [{ shape: "box", size: [0.4, 0.2, 0.4], position: [0, 0.1, 0], color: "#c9a96a" }] }

export interface FestivalResolution { element: FestivalElement; placeholder: boolean; missingId?: string }
export function resolveFestivalElement(id: string): FestivalResolution {
  const found = FESTIVAL_ELEMENTS.find((e) => e.id === id)
  return found ? { element: found, placeholder: false } : { element: PLACEHOLDER_FESTIVAL, placeholder: true, missingId: id }
}

// ---------------------------------------------------------------- low-power profile (21.6)

export interface LandscapeProfile {
  lowPower: boolean
  /** Fraction of decorative trees drawn per view (placement of all trees is unchanged). */
  treeDrawFraction: number
  water: WaterShading
  /** Whether terrain uses the detail layer. */
  terrainDetail: boolean
}
export const STANDARD_PROFILE: LandscapeProfile = { lowPower: false, treeDrawFraction: 1, water: STANDARD_WATER, terrainDetail: true }
export const LOW_POWER_PROFILE: LandscapeProfile = { lowPower: true, treeDrawFraction: 0.5, water: LOW_POWER_WATER, terrainDetail: false }

/**
 * Profile from the scene's existing quality level (the QualityGovernor output, where
 * `effectsEnabled(level)` turns false on low-power devices).
 */
export function profileForQuality(qualityLevel: number): LandscapeProfile {
  return effectsEnabled(qualityLevel) ? STANDARD_PROFILE : LOW_POWER_PROFILE
}

export interface TreePlacement { id: string; x: number; z: number; speciesId: string; size: TreeSize }
/** Which tree ids to draw. Positions are never changed; only the drawn subset shrinks, deterministically by index. */
export function visibleTrees(trees: readonly TreePlacement[], profile: LandscapeProfile): TreePlacement[] {
  if (profile.treeDrawFraction >= 1) return [...trees]
  return trees.filter((_, i) => Math.floor((i + 1) * profile.treeDrawFraction) > Math.floor(i * profile.treeDrawFraction))
}

/** Terrain material for the profile; the low-power profile drops the detail layer only. */
export function terrainForProfile(regionId: string, profile: LandscapeProfile): TerrainResolution {
  const r = resolveTerrain(regionId)
  return profile.terrainDetail ? r : { ...r, material: { ...r.material, detailLayer: false } }
}

/** Official region ids covered by this module (used by tests and the scene). */
export const LANDSCAPE_REGION_IDS: readonly string[] = OFFICIAL_REGIONS.map((r) => r.id)
