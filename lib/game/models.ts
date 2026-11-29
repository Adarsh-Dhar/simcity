/**
 * Procedural_Models and Evolution_Stages (buildit-parity-completion Req 18.3 - 18.6).
 * Every model is generated from code parameters (dimensions, palette, counts) derived
 * from the catalogue entry; no mesh, texture, icon, sound or text is imported.
 * Pure and three.js-free so it can be tested; the scene renders the returned parts.
 */
import { HOUSING_UPGRADES, type BuildingDef } from "./config"
import { residentialDefinition } from "./residential.catalogue"
import type { Building } from "./types"
import { variantForBuilding } from "./visuals"

export type PartShape = "box" | "cylinder" | "cone" | "sphere"

export interface ModelPart {
  shape: PartShape
  color: string
  /** box: [x,y,z]; cylinder: [rTop,rBottom,height]; cone: [radius,height,segments]; sphere: [radius]. */
  size: number[]
  position: [number, number, number]
}

/** Number of distinct Evolution_Stages every residential type exposes (Req 18.5). */
export const EVOLUTION_STAGE_COUNT = 4

/**
 * Evolution_Stage index (0-based) for an upgrade level. Non-decreasing in level and
 * spread over EVOLUTION_STAGE_COUNT stages: levels 1..N map to stages 0..3, clamped.
 * `levelSpan` is the number of upgrade levels the stage range is stretched across.
 */
export function evolutionStage(level: number, levelSpan: number = EVOLUTION_STAGE_COUNT): number {
  if (!Number.isFinite(level)) return 0
  const lvl = Math.max(1, Math.floor(level))
  const span = Math.max(EVOLUTION_STAGE_COUNT, Math.floor(levelSpan))
  const t = Math.min(1, (lvl - 1) / (span - 1))
  return Math.min(EVOLUTION_STAGE_COUNT - 1, Math.floor(t * (EVOLUTION_STAGE_COUNT - 1) + 1e-9))
}

/** Stage reached at the engine's current housing level cap. */
export const MAX_REACHABLE_STAGE = evolutionStage(HOUSING_UPGRADES.maxLevel, HOUSING_UPGRADES.maxLevel)

const box = (color: string, sx: number, sy: number, sz: number, x = 0, y = 0, z = 0): ModelPart => ({
  shape: "box", color, size: [sx, sy, sz], position: [x, y, z],
})
const cyl = (color: string, rt: number, rb: number, h: number, x = 0, y = 0, z = 0): ModelPart => ({
  shape: "cylinder", color, size: [rt, rb, h], position: [x, y, z],
})
const cone = (color: string, r: number, h: number, x = 0, y = 0, z = 0, seg = 4): ModelPart => ({
  shape: "cone", color, size: [r, h, seg], position: [x, y, z],
})
const ball = (color: string, r: number, x = 0, y = 0, z = 0): ModelPart => ({
  shape: "sphere", color, size: [r], position: [x, y, z],
})

function hash(id: string): number {
  let h = 0
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0
  return h
}

/** Extra parts that make each Evolution_Stage visually distinct (stage 0 adds none). */
export function evolutionParts(stage: number, w: number, h: number, bodyHeight: number, accent: string): ModelPart[] {
  const parts: ModelPart[] = []
  if (stage >= 1) parts.push(box("#8a6f55", w * 0.2, 0.12, 0.2, 0, 0.06, h * 0.5)) // porch step
  if (stage >= 2) parts.push(box("#cfe3f2", w * 0.5, 0.14, 0.06, 0, bodyHeight * 0.55, h * 0.45)) // window band
  if (stage >= 3) {
    parts.push(box(accent, w * 0.2, bodyHeight * 0.3, h * 0.2, -w * 0.3, bodyHeight + bodyHeight * 0.15, 0)) // tower
    parts.push(ball("#6fae58", 0.14, w * 0.32, 0.14, h * 0.4)) // garden
  }
  return parts
}

const PALETTES: Record<string, [string, string]> = {
  housing: ["#e8d3b0", "#b5523b"],
  resource: ["#8d8578", "#c9a06a"],
  commercial: ["#d9c9a8", "#8a7a5f"],
  industry: ["#b98d5f", "#8a6a45"],
  utility: ["#7d8a94", "#cfd6da"],
  service: ["#d9b878", "#b8925a"],
  park: ["#7fbf6a", "#e8e4d4"],
  storage: ["#c9a97e", "#8a6f4d"],
  road: ["#59636d", "#d9d4c4"],
}

/**
 * Generate the Procedural_Model for any catalogue building. Total: never throws and always
 * returns at least one part. Parameters come from the def (footprint, category, id hash).
 */
export function generateProceduralModel(
  def: Pick<BuildingDef, "id" | "category" | "width" | "height">,
  opts: { level?: number; seed?: string; wall?: string; roof?: string } = {},
): ModelPart[] {
  const w = Math.max(1, Number.isFinite(def.width) ? def.width : 2)
  const h = Math.max(1, Number.isFinite(def.height) ? def.height : 2)
  const hs = hash(opts.seed ?? def.id)
  const level = Math.max(1, Math.floor(opts.level ?? 1))
  const [baseWall, baseAccent] = PALETTES[def.category] ?? ["#8fb7df", "#5d7290"]
  const wall = opts.wall ?? baseWall
  const accent = opts.roof ?? baseAccent
  // id-derived parameters: a hue shift in body height, roof kind and ornament count
  const bodyH = 0.4 + (hs % 5) * 0.08 + Math.min(level, 6) * 0.04 + (def.category === "housing" ? 0.1 : 0)
  const roofKind = (hs >> 3) % 3
  const ornaments = 1 + ((hs >> 5) % 3)

  if (def.category === "road") return [box(baseWall, w * 0.96, 0.1, h * 0.96, 0, 0.05, 0), box(baseAccent, w * 0.9, 0.11, 0.12, 0, 0.055, 0)]
  if (def.category === "park") {
    const parts = [box(baseWall, w * 0.94, 0.1, h * 0.94, 0, 0.05, 0)]
    for (let i = 0; i < ornaments + 1; i++) {
      const x = (((hs >> i) % 7) / 7 - 0.5) * w * 0.6
      const z = (((hs >> (i + 3)) % 7) / 7 - 0.5) * h * 0.6
      parts.push(cyl("#6d4c2f", 0.05, 0.07, 0.4, x, 0.25, z), cone("#6fae58", 0.3, 0.6, x, 0.8, z, 6))
    }
    parts.push(box(accent, w * 0.2, 0.14, h * 0.2, 0, 0.17, 0))
    return parts
  }

  const parts: ModelPart[] = [box(wall, w * 0.8, bodyH, h * 0.8, 0, bodyH / 2, 0), box(accent, w * 0.86, 0.12, h * 0.86, 0, bodyH, 0)]
  if (roofKind === 0) parts.push(cone(accent, Math.max(w, h) * 0.45, 0.45, 0, bodyH + 0.3, 0, 4))
  else if (roofKind === 1) parts.push(cyl(baseAccent, 0.16, 0.2, 0.5, w * 0.2, bodyH + 0.3, -h * 0.2))
  else parts.push(ball(baseAccent, Math.min(w, h) * 0.22, 0, bodyH + 0.1, 0))
  for (let i = 0; i < ornaments; i++) parts.push(box("#f5e9c9", w * 0.18, bodyH * 0.4, 0.05, (i - (ornaments - 1) / 2) * w * 0.25, bodyH * 0.45, h * 0.41))
  return parts
}

/** Model for a placed building, including the residential variant and Evolution_Stage. */
export function modelForBuilding(def: BuildingDef, b: Pick<Building, "id" | "type" | "tier" | "level" | "evolutionStage">): ModelPart[] {
  if (def.category !== "housing") return generateProceduralModel(def, { level: b.level, seed: b.id })
  const v = variantForBuilding(b)
  // Residential zones track completed Evolution_Stages directly (0-based,
  // clamped to the definition's ladder); legacy houses map their upgrade
  // level onto the same 0..EVOLUTION_STAGE_COUNT-1 range.
  const zoneStageCount = b.tier !== undefined ? (residentialDefinition(b.tier)?.stages.length ?? 0) : 0
  const stageCap = zoneStageCount > 0 ? zoneStageCount : EVOLUTION_STAGE_COUNT
  const stage = Math.min(
    stageCap - 1,
    b.evolutionStage !== undefined ? Math.max(0, b.evolutionStage) : evolutionStage(b.level),
  )
  const base = generateProceduralModel(def, { level: b.level, seed: def.id, wall: v?.color, roof: v?.roofColor })
  const bodyH = (base[0]?.size[1] ?? 0.5) * (v?.heightScale ?? 1)
  return [...base, ...evolutionParts(stage, def.width, def.height, bodyH, v?.roofColor ?? "#b5523b")]
}
