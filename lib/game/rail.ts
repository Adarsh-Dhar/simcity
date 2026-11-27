// Rail: pure, deterministic line discovery (buildit-parity-gap-closure Req 5).
//
// A Rail_Line is a connected group of active train_track and train_station
// pieces (touching tiles, 8-way) containing at least two stations. Generalized
// from the line walk in streetcars.ts, which is left unchanged. A station with
// no joined track path to another station forms no line.

import { BUILDING_BY_ID, type BuildingDef } from "./config"
import { TRAINS } from "./tuning"
import type { Building } from "./types"

export interface RailPoint {
  x: number
  y: number
}

export interface RailLine {
  /** Stable id derived from the smallest piece id in the line. */
  id: string
  /** Ids of every track and station piece in the line, sorted. */
  pieceIds: string[]
  /** Station building ids ordered along the line (at least two). */
  stationIds: string[]
  /** Station centres in the same order; trains travel this polyline. */
  path: RailPoint[]
  /** Total polyline length in tiles. */
  length: number
}

function cmp(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

function footprint(def: BuildingDef, b: Building): RailPoint[] {
  const swap = b.rotation === 1 || b.rotation === 3
  const w = swap ? def.height : def.width
  const h = swap ? def.width : def.height
  const tiles: RailPoint[] = []
  for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) tiles.push({ x: b.x + dx, y: b.y + dy })
  return tiles
}

function centreOf(b: Building): RailPoint {
  const def = BUILDING_BY_ID.get(b.type)
  const swap = b.rotation === 1 || b.rotation === 3
  const w = def ? (swap ? def.height : def.width) : 1
  const h = def ? (swap ? def.width : def.height) : 1
  return { x: b.x + w / 2, y: b.y + h / 2 }
}

export function isRailStation(b: Building): boolean {
  return b.type === TRAINS.stationBuildingId
}

export function isRailTrack(b: Building): boolean {
  return b.type === TRAINS.trackBuildingId
}

function isActivePiece(b: Building): boolean {
  return (isRailStation(b) || isRailTrack(b)) && b.status === "active" && !b.abandoned && !b.suspended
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

/** Rail_Lines in a city: connected track/station groups with at least two stations (Req 5.3, 5.4). */
export function findRailLines(buildings: Building[]): RailLine[] {
  const pieces = buildings.filter(isActivePiece).sort((a, b) => cmp(a.id, b.id))
  const byId = new Map(pieces.map((p) => [p.id, p]))
  const adj = buildAdjacency(pieces)
  const seen = new Set<string>()
  const lines: RailLine[] = []

  for (const p of pieces) {
    if (seen.has(p.id)) continue
    const comp = bfs(p.id, adj)
    const ids = [...comp.keys()].sort(cmp)
    for (const id of ids) seen.add(id)
    const stations = ids.filter((id) => isRailStation(byId.get(id) as Building))
    if (stations.length < 2) continue

    // Order stations by distance from one end of the line (the farthest piece from an arbitrary start).
    let endA = ids[0]
    let best = -1
    for (const [id, d] of comp) if (d > best || (d === best && id < endA)) ((best = d), (endA = id))
    const fromEnd = bfs(endA, adj)
    const stationIds = [...stations].sort((a, b) => (fromEnd.get(a) as number) - (fromEnd.get(b) as number) || cmp(a, b))
    const path = stationIds.map((id) => centreOf(byId.get(id) as Building))
    let length = 0
    for (let i = 1; i < path.length; i++) length += Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y)
    lines.push({ id: `rail-${ids[0]}`, pieceIds: ids, stationIds, path, length })
  }
  return lines
}
