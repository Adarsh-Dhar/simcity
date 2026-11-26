// Streetcars: pure, deterministic rail lines (buildit-parity-completion Req 20).
//
// A Streetcar_Line is a connected group of active Streetcar_Track and
// Streetcar_Stop pieces (touching tiles, 8-way) containing at least two stops.
// One Streetcar runs back and forth along the polyline through the line's
// stops, ordered by distance along the line. A Residential_Zone whose nearest
// stop belongs to an active line has its road demand reduced by the configured
// factor.

import { BUILDING_BY_ID, STREETCARS, type BuildingDef } from "./config"
import type { Building } from "./types"

export interface StreetcarPoint {
  x: number
  y: number
}

export interface StreetcarLine {
  /** Stable id derived from the smallest piece id in the line. */
  id: string
  /** Ids of every track and stop piece in the line, sorted. */
  pieceIds: string[]
  /** Stop building ids ordered along the line (at least two). */
  stopIds: string[]
  /** Stop centres in the same order; the Streetcar travels this polyline. */
  path: StreetcarPoint[]
  /** Total polyline length in tiles. */
  length: number
}

export interface StreetcarState {
  lineId: string
  position: StreetcarPoint
  /** Index of the polyline leg (between stopIds[i] and stopIds[i+1]). */
  legIndex: number
  /** Progress 0..1 along the current leg in the direction of travel. */
  progress: number
  /** +1 travelling toward the last stop, -1 toward the first. */
  direction: 1 | -1
}

function cmp(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

function footprint(def: BuildingDef, b: Building): StreetcarPoint[] {
  const swap = b.rotation === 1 || b.rotation === 3
  const w = swap ? def.height : def.width
  const h = swap ? def.width : def.height
  const tiles: StreetcarPoint[] = []
  for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) tiles.push({ x: b.x + dx, y: b.y + dy })
  return tiles
}

function centreOf(b: Building): StreetcarPoint {
  const def = BUILDING_BY_ID.get(b.type)
  const swap = b.rotation === 1 || b.rotation === 3
  const w = def ? (swap ? def.height : def.width) : 1
  const h = def ? (swap ? def.width : def.height) : 1
  return { x: b.x + w / 2, y: b.y + h / 2 }
}

export function isStreetcarStop(b: Building): boolean {
  return b.type === STREETCARS.stopBuildingId
}

export function isStreetcarTrack(b: Building): boolean {
  return b.type === STREETCARS.trackBuildingId
}

function isActivePiece(b: Building): boolean {
  return (isStreetcarStop(b) || isStreetcarTrack(b)) && b.status === "active" && !b.abandoned && !b.suspended
}

/** Pieces whose footprints touch (including diagonally) are connected. */
function buildAdjacency(pieces: Building[]): Map<string, string[]> {
  const byTile = new Map<string, string>()
  for (const p of pieces) {
    const def = BUILDING_BY_ID.get(p.type)
    if (!def) continue
    for (const t of footprint(def, p)) byTile.set(`${t.x}:${t.y}`, p.id)
  }
  const adj = new Map<string, string[]>()
  for (const p of pieces) {
    const def = BUILDING_BY_ID.get(p.type)
    const set = new Set<string>()
    if (def) {
      for (const t of footprint(def, p)) {
        for (let dx = -1; dx <= 1; dx++) {
          for (let dy = -1; dy <= 1; dy++) {
            const other = byTile.get(`${t.x + dx}:${t.y + dy}`)
            if (other && other !== p.id) set.add(other)
          }
        }
      }
    }
    adj.set(p.id, [...set].sort(cmp))
  }
  return adj
}

function bfs(start: string, adj: Map<string, string[]>): Map<string, number> {
  const dist = new Map<string, number>([[start, 0]])
  const queue = [start]
  for (let i = 0; i < queue.length; i++) {
    const cur = queue[i]
    for (const n of adj.get(cur) ?? []) {
      if (!dist.has(n)) {
        dist.set(n, (dist.get(cur) as number) + 1)
        queue.push(n)
      }
    }
  }
  return dist
}

/** Streetcar_Lines in a city: connected track/stop groups with at least two stops (Req 20.2). */
export function findStreetcarLines(buildings: Building[]): StreetcarLine[] {
  const pieces = buildings.filter(isActivePiece).sort((a, b) => cmp(a.id, b.id))
  const byId = new Map(pieces.map((p) => [p.id, p]))
  const adj = buildAdjacency(pieces)
  const seen = new Set<string>()
  const lines: StreetcarLine[] = []

  for (const p of pieces) {
    if (seen.has(p.id)) continue
    const comp = bfs(p.id, adj)
    const ids = [...comp.keys()].sort(cmp)
    for (const id of ids) seen.add(id)
    const stops = ids.filter((id) => isStreetcarStop(byId.get(id) as Building))
    if (stops.length < 2) continue

    // Order stops by distance from one end of the line (the farthest piece from an arbitrary start).
    let endA = ids[0]
    let best = -1
    for (const [id, d] of comp) if (d > best || (d === best && id < endA)) ((best = d), (endA = id))
    const fromEnd = bfs(endA, adj)
    const stopIds = [...stops].sort((a, b) => (fromEnd.get(a) as number) - (fromEnd.get(b) as number) || cmp(a, b))
    const path = stopIds.map((id) => centreOf(byId.get(id) as Building))
    let length = 0
    for (let i = 1; i < path.length; i++) length += Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y)
    lines.push({ id: `line-${ids[0]}`, pieceIds: ids, stopIds, path, length })
  }
  return lines
}

/**
 * Position of the line's Streetcar at an elapsed time. It travels the stop
 * polyline back and forth, so it is always on the line between its endpoints.
 */
export function streetcarAt(line: StreetcarLine, elapsedMs: number): StreetcarState {
  const legs = line.path.length - 1
  const lens = Array.from({ length: legs }, (_, i) => Math.hypot(line.path[i + 1].x - line.path[i].x, line.path[i + 1].y - line.path[i].y))
  const total = lens.reduce((a, b) => a + b, 0)
  if (!(total > 0)) return { lineId: line.id, position: { ...line.path[0] }, legIndex: 0, progress: 0, direction: 1 }
  const travelled = (Math.max(0, elapsedMs) / 1000) * STREETCARS.speedTilesPerSecond
  const s = travelled % (2 * total)
  const forward = s <= total
  const d = forward ? s : 2 * total - s
  let rem = d
  let i = 0
  while (i < legs - 1 && rem > lens[i]) {
    rem -= lens[i]
    i++
  }
  const t = lens[i] > 0 ? Math.min(1, Math.max(0, rem / lens[i])) : 0
  const a = line.path[i]
  const b = line.path[i + 1]
  return {
    lineId: line.id,
    position: { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t },
    legIndex: i,
    progress: t,
    direction: forward ? 1 : -1,
  }
}

/** Streetcars running in a city, one per active line (Req 20.2). */
export function simulateStreetcars(buildings: Building[], elapsedMs: number): StreetcarState[] {
  return findStreetcarLines(buildings).map((l) => streetcarAt(l, elapsedMs))
}

/** True when the zone's nearest Streetcar_Stop is on an active line and within the service radius (Req 20.3). */
export function isServedByStreetcar(zone: Building, buildings: Building[], lines: StreetcarLine[] = findStreetcarLines(buildings)): boolean {
  const stopToLine = new Set(lines.flatMap((l) => l.stopIds))
  if (stopToLine.size === 0) return false
  const c = centreOf(zone)
  let nearest: { id: string; d: number } | null = null
  for (const b of buildings) {
    if (!isStreetcarStop(b) || b.status !== "active" || b.abandoned || b.suspended) continue
    const p = centreOf(b)
    const d = Math.hypot(p.x - c.x, p.y - c.y)
    if (!nearest || d < nearest.d || (d === nearest.d && b.id < nearest.id)) nearest = { id: b.id, d }
  }
  return nearest !== null && stopToLine.has(nearest.id) && nearest.d <= STREETCARS.serviceRadius
}

/** A zone's road demand: the unserved demand scaled by the configured factor when served (Req 20.3). */
export function zoneRoadDemand(unservedDemand: number, served: boolean): number {
  return served ? unservedDemand * STREETCARS.demandReductionFactor : unservedDemand
}

/**
 * Multiplier (0..1] on resident road demand: residents of served Residential_Zones
 * count at the reduction factor, everyone else at full weight.
 */
export function streetcarDemandMultiplier(buildings: Building[]): number {
  const lines = findStreetcarLines(buildings)
  if (lines.length === 0) return 1
  let total = 0
  let demand = 0
  for (const b of buildings) {
    if (BUILDING_BY_ID.get(b.type)?.category !== "housing" || b.abandoned) continue
    const residents = Math.max(0, b.residents ?? 0)
    if (residents === 0) continue
    total += residents
    demand += zoneRoadDemand(residents, isServedByStreetcar(b, buildings, lines))
  }
  return total > 0 ? demand / total : 1
}
