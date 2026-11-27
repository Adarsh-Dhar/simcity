// Pure road-intersection helpers (buildit-parity-completion Req 20.4, 20.7).
// No rendering dependencies so the shape selection can be property tested.

import { BUILDING_BY_ID } from "@/lib/game/config"
import type { Building } from "@/lib/game/types"

/** Direction bits in grid terms: N = y-1, E = x+1, S = y+1, W = x-1. */
export const DIR_N = 1
export const DIR_E = 2
export const DIR_S = 4
export const DIR_W = 8

export type IntersectionShape = "none" | "end" | "straight" | "corner" | "t" | "cross"

export function directionCount(mask: number): number {
  let n = 0
  for (let m = mask & 15; m; m &= m - 1) n++
  return n
}

/**
 * Intersection shape for a bitmask of connected directions.
 * 1 direction is an end, 2 adjacent directions a corner, 3 a T, 4 a cross.
 * 0 directions is "none" and 2 opposite directions is "straight" (a plain road, not an Intersection).
 */
export function intersectionShape(mask: number): IntersectionShape {
  const m = mask & 15
  switch (directionCount(m)) {
    case 0:
      return "none"
    case 1:
      return "end"
    case 2:
      return m === (DIR_N | DIR_S) || m === (DIR_E | DIR_W) ? "straight" : "corner"
    case 3:
      return "t"
    default:
      return "cross"
  }
}

function footprint(b: Building): { x: number; y: number }[] {
  const def = BUILDING_BY_ID.get(b.type)
  const swap = b.rotation === 1 || b.rotation === 3
  const w = def ? (swap ? def.height : def.width) : 1
  const h = def ? (swap ? def.width : def.height) : 1
  const out: { x: number; y: number }[] = []
  for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) out.push({ x: b.x + dx, y: b.y + dy })
  return out
}

/**
 * Connected-direction bitmask per piece id, for pieces accepted by `include`.
 * A side is connected when a tile just outside that side belongs to another included piece.
 * Recomputed from the whole list each call, so upgrading a road updates its neighbours in the same pass.
 */
export function connectedDirections(buildings: readonly Building[], include: (b: Building) => boolean): Map<string, number> {
  const pieces = buildings.filter(include)
  const owner = new Map<string, string>()
  for (const p of pieces) for (const t of footprint(p)) owner.set(`${t.x}:${t.y}`, p.id)
  const result = new Map<string, number>()
  for (const p of pieces) {
    let mask = 0
    for (const t of footprint(p)) {
      const at = (dx: number, dy: number) => {
        const o = owner.get(`${t.x + dx}:${t.y + dy}`)
        return o !== undefined && o !== p.id
      }
      if (at(0, -1)) mask |= DIR_N
      if (at(1, 0)) mask |= DIR_E
      if (at(0, 1)) mask |= DIR_S
      if (at(-1, 0)) mask |= DIR_W
    }
    result.set(p.id, mask)
  }
  return result
}

export function isRoadPiece(b: Building): boolean {
  return BUILDING_BY_ID.get(b.type)?.category === "road"
}

/** Direction masks for every road piece in a city. */
export function roadDirections(buildings: readonly Building[]): Map<string, number> {
  return connectedDirections(buildings, isRoadPiece)
}

export type RoadPieceKind = "straight" | "curve" | "t" | "cross" | "end"
export interface RoadPiecePlacement {
  piece: RoadPieceKind
  /** Clockwise quarter turns (0-3); the model is rotated by rotation * 90 degrees. */
  rotation: 0 | 1 | 2 | 3
}
/** Rotate a direction mask clockwise by `turns` quarter turns (N -> E -> S -> W -> N). */
export function rotateMask(mask: number, turns: number): number {
  let m = mask & 15
  for (let i = 0; i < (((turns % 4) + 4) % 4); i++) m = ((m << 1) | (m >> 3)) & 15
  return m
}
/** Open sides of each piece at rotation 0: straight N+S, curve N+E, T N+E+S, cross all, end N. */
export const ROAD_PIECE_BASE_MASK: Record<RoadPieceKind, number> = {
  straight: DIR_N | DIR_S,
  curve: DIR_N | DIR_E,
  t: DIR_N | DIR_E | DIR_S,
  cross: 15,
  end: DIR_N,
}
/**
 * Piece kind and rotation for a connection mask, so every open edge faces a connected neighbour.
 * An isolated road (mask 0) renders as a straight piece.
 */
export function roadPieceForMask(mask: number): RoadPiecePlacement {
  const m = mask & 15
  const shape = intersectionShape(m)
  const piece: RoadPieceKind = shape === "none" ? "straight" : shape === "corner" ? "curve" : shape
  const base = ROAD_PIECE_BASE_MASK[piece]
  if (shape === "none") return { piece, rotation: 0 }
  for (const rotation of [0, 1, 2, 3] as const) if (rotateMask(base, rotation) === m) return { piece, rotation }
  return { piece, rotation: 0 }
}
