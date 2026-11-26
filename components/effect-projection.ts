// Pure projection helpers for Visual_Effect placement (buildit-parity-completion Req 22.1-22.4).
// The 3D scene publishes its camera view-projection matrix; effects are projected from the
// building's world position so they sit over the isometric building instead of a linear tile map.

import { BUILDING_BY_ID, GRID } from "@/lib/game/config"

export interface ScreenPoint {
  /** Percent of the canvas width (0 = left edge). */
  x: number
  /** Percent of the canvas height (0 = top edge). */
  y: number
  /** False when the point is behind the camera or outside the canvas. */
  visible: boolean
}

/** Column-major 4x4 view-projection matrix (the layout of three.js `Matrix4.elements`). */
export type ViewProjection = ArrayLike<number>

/** World coordinate of a tile along x, matching `worldX` in city-scene-3d. */
export function tileWorldX(tile: number): number {
  return tile - (GRID.width - 1) / 2
}

/** World coordinate of a tile along z, matching `worldZ` in city-scene-3d. */
export function tileWorldZ(tile: number): number {
  return tile - (GRID.height - 1) / 2
}

/** Rough height above ground at which an effect floats over a building. */
export const EFFECT_WORLD_HEIGHT = 1

/** World position above the centre of a building footprint. */
export function buildingEffectWorld(b: { type: string; x: number; y: number; rotation?: number }): { x: number; y: number; z: number } {
  const def = BUILDING_BY_ID.get(b.type)
  const swap = b.rotation === 1 || b.rotation === 3
  const w = def ? (swap ? def.height : def.width) : 1
  const h = def ? (swap ? def.width : def.height) : 1
  return {
    x: tileWorldX(b.x + (w - 1) / 2),
    y: EFFECT_WORLD_HEIGHT,
    z: tileWorldZ(b.y + (h - 1) / 2),
  }
}

/** Projects a world point to canvas percentages using a column-major view-projection matrix. */
export function projectToScreen(m: ViewProjection, p: { x: number; y: number; z: number }): ScreenPoint {
  const cx = m[0] * p.x + m[4] * p.y + m[8] * p.z + m[12]
  const cy = m[1] * p.x + m[5] * p.y + m[9] * p.z + m[13]
  const cw = m[3] * p.x + m[7] * p.y + m[11] * p.z + m[15]
  const cz = m[2] * p.x + m[6] * p.y + m[10] * p.z + m[14]
  if (!(cw > 0)) return { x: 50, y: 50, visible: false }
  const nx = cx / cw
  const ny = cy / cw
  const nz = cz / cw
  return {
    x: ((nx + 1) / 2) * 100,
    y: ((1 - ny) / 2) * 100,
    visible: nx >= -1 && nx <= 1 && ny >= -1 && ny <= 1 && nz >= -1 && nz <= 1,
  }
}

/** Linear fallback used before the 3D scene has published a camera (e.g. first paint). */
export function linearTilePercent(b: { x: number; y: number }): ScreenPoint {
  return { x: ((b.x + 0.5) / GRID.width) * 100, y: ((b.y + 0.5) / GRID.height) * 100, visible: true }
}

/** Screen position for a building: projected when a camera is available, linear otherwise. */
export function effectScreenPoint(
  b: { type: string; x: number; y: number; rotation?: number },
  vp: ViewProjection | null,
): ScreenPoint {
  if (!vp) return linearTilePercent(b)
  return projectToScreen(vp, buildingEffectWorld(b))
}

// ---------------------------------------------------------------------------
// Tiny publish/subscribe slot written by the 3D scene each frame, read by the overlay.

let published: ViewProjection | null = null

export function publishViewProjection(m: ViewProjection | null): void {
  published = m
}

export function currentViewProjection(): ViewProjection | null {
  return published
}
