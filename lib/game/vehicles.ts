// Vehicles: pure, deterministic route-based traffic (Req 19).
//
// Vehicles travel a Route (an ordered list of connected road segment ids)
// from an origin building to a destination building. Route cost is travel
// length plus a penalty that grows with Congestion on each segment. The whole
// simulation is a pure function of (buildings, population, elapsed time, seed).

import { BUILDING_BY_ID, ROAD_TYPES, ROAD_TYPE_ORDER, VEHICLES } from "./config"
import { footprintTiles } from "./engine"
import { computeTraffic } from "./traffic"
import type { Building } from "./types"

export interface RoadGraph {
  /** Connected, active road segment ids, sorted. */
  nodes: string[]
  /** Adjacent road segment ids per segment, sorted. */
  neighbours: Map<string, string[]>
  /** Traffic capacity per road segment. */
  capacity: Map<string, number>
}

export interface Route {
  /** Ordered road segment ids; consecutive entries are adjacent. */
  segments: string[]
  cost: number
}

export interface VehiclePosition {
  /** Index into the Vehicle's route segments. */
  segmentIndex: number
  /** Progress 0..1 through the current segment. */
  progress: number
  roadId: string
}

export interface Vehicle {
  id: string
  originId: string
  destinationId: string
  route: string[]
  cost: number
  /** Fraction (0..1) of the trip period at which this Vehicle starts. */
  phase: number
  position: VehiclePosition
  /** Current speed in segments per second, from Congestion on its segment. */
  speed: number
}

export interface UnreachableComplaint {
  type: "unreachable_destination"
  buildingId: string
  destinationId: string
}

export interface VehicleSimulation {
  vehicles: Vehicle[]
  complaints: UnreachableComplaint[]
  /** Congestion (load / capacity) per road segment. */
  congestion: Record<string, number>
}

export interface VehicleSimInput {
  buildings: Building[]
  population: number
  /** Elapsed simulation time in milliseconds. */
  elapsedMs: number
  seed: number
}

// ---- helpers ----

function tileKey(x: number, y: number): string {
  return `${x}:${y}`
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function cmp(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

function isRoad(b: Building): boolean {
  return BUILDING_BY_ID.get(b.type)?.category === "road"
}

function roadCapacityOf(b: Building): number {
  const id = ROAD_TYPE_ORDER.find((t) => ROAD_TYPES[t].buildingId === b.type) ?? "street"
  return ROAD_TYPES[id].trafficCapacity
}

function tilesOf(b: Building): { x: number; y: number }[] {
  const def = BUILDING_BY_ID.get(b.type)
  return def ? footprintTiles(def, b.x, b.y, b.rotation) : []
}

const DELTAS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
] as const

/** Cost of travelling one road segment at the given Congestion (length 1 + penalty). */
export function segmentCost(congestion: number): number {
  return 1 + VEHICLES.congestionPenalty * Math.max(0, congestion)
}

/** Speed in segments per second for a segment at the given Congestion. */
export function vehicleSpeed(congestion: number): number {
  const factor = Math.max(VEHICLES.minSpeedFraction, 1 / (1 + Math.max(0, congestion)))
  return VEHICLES.baseSpeed * factor
}

/** Road graph over connected, active road segments only (Req 19.9). */
export function buildRoadGraph(buildings: Building[]): RoadGraph {
  const roads = buildings.filter((b) => isRoad(b) && b.connected && b.status === "active").sort((a, b) => cmp(a.id, b.id))
  const byTile = new Map<string, string[]>()
  const capacity = new Map<string, number>()
  for (const r of roads) {
    capacity.set(r.id, roadCapacityOf(r))
    for (const t of tilesOf(r)) {
      const k = tileKey(t.x, t.y)
      const list = byTile.get(k)
      if (list) list.push(r.id)
      else byTile.set(k, [r.id])
    }
  }
  const neighbours = new Map<string, string[]>()
  for (const r of roads) {
    const set = new Set<string>()
    for (const t of tilesOf(r)) {
      for (const [dx, dy] of DELTAS) {
        for (const id of byTile.get(tileKey(t.x + dx, t.y + dy)) ?? []) if (id !== r.id) set.add(id)
      }
    }
    neighbours.set(r.id, [...set].sort(cmp))
  }
  return { nodes: roads.map((r) => r.id), neighbours, capacity }
}

/** Road segments a building can enter from (touching its footprint). */
export function accessRoads(building: Building, graph: RoadGraph, buildings: Building[]): string[] {
  const roadsByTile = new Map<string, string[]>()
  const ids = new Set(graph.nodes)
  for (const r of buildings) {
    if (!ids.has(r.id)) continue
    for (const t of tilesOf(r)) {
      const k = tileKey(t.x, t.y)
      const list = roadsByTile.get(k)
      if (list) list.push(r.id)
      else roadsByTile.set(k, [r.id])
    }
  }
  const out = new Set<string>()
  for (const t of tilesOf(building)) {
    for (const [dx, dy] of DELTAS) for (const id of roadsByTile.get(tileKey(t.x + dx, t.y + dy)) ?? []) out.add(id)
  }
  return [...out].sort(cmp)
}

/** Total cost of a list of segments under a Congestion map. */
export function routeCost(segments: readonly string[], congestion: Record<string, number>): number {
  let total = 0
  for (const s of segments) total += segmentCost(congestion[s] ?? 0)
  return total
}

/**
 * Lowest-cost Route from any of `from` to any of `to` (Dijkstra, node-weighted,
 * ties broken by segment id). Returns null when no connected path exists.
 */
export function findRoute(
  graph: RoadGraph,
  congestion: Record<string, number>,
  from: readonly string[],
  to: readonly string[],
): Route | null {
  const targets = new Set(to)
  const dist = new Map<string, number>()
  const prev = new Map<string, string>()
  const done = new Set<string>()
  for (const s of from) {
    if (!graph.capacity.has(s)) continue
    dist.set(s, segmentCost(congestion[s] ?? 0))
  }
  for (;;) {
    let best: string | null = null
    let bestD = Infinity
    for (const [id, d] of dist) {
      if (done.has(id)) continue
      if (d < bestD || (d === bestD && best !== null && id < best)) {
        best = id
        bestD = d
      }
    }
    if (best === null) return null
    done.add(best)
    if (targets.has(best)) {
      const segments: string[] = [best]
      let cur = best
      while (prev.has(cur)) {
        cur = prev.get(cur) as string
        segments.unshift(cur)
      }
      return { segments, cost: bestD }
    }
    for (const n of graph.neighbours.get(best) ?? []) {
      if (done.has(n)) continue
      const nd = bestD + segmentCost(congestion[n] ?? 0)
      const cur = dist.get(n)
      if (cur === undefined || nd < cur) {
        dist.set(n, nd)
        prev.set(n, best)
      }
    }
  }
}

/** Position of a Vehicle on its route at an elapsed time (looping trips). */
export function vehiclePositionAt(
  route: readonly string[],
  phase: number,
  elapsedMs: number,
  congestion: Record<string, number>,
): { position: VehiclePosition; speed: number } {
  const times = route.map((s) => 1 / vehicleSpeed(congestion[s] ?? 0))
  const period = times.reduce((a, b) => a + b, 0)
  let t = period > 0 ? (((phase * period + Math.max(0, elapsedMs) / 1000) % period) + period) % period : 0
  for (let i = 0; i < route.length; i++) {
    if (t < times[i] || i === route.length - 1) {
      const progress = Math.min(1, Math.max(0, t / times[i]))
      return { position: { segmentIndex: i, progress, roadId: route[i] }, speed: 1 / times[i] }
    }
    t -= times[i]
  }
  return { position: { segmentIndex: 0, progress: 0, roadId: route[0] }, speed: 0 }
}

/**
 * Reroute a Vehicle that has not yet entered a segment whose Congestion is
 * above the threshold. The alternative replaces the route only when strictly
 * cheaper than the remaining cost (Req 19.3).
 */
export function rerouteVehicle(
  vehicle: Vehicle,
  graph: RoadGraph,
  congestion: Record<string, number>,
  destinationRoads: readonly string[],
): Vehicle {
  const idx = vehicle.position.segmentIndex
  const ahead = vehicle.route.slice(idx + 1)
  if (!ahead.some((s) => (congestion[s] ?? 0) > VEHICLES.rerouteCongestion)) return vehicle
  const current = vehicle.route[idx]
  const remaining = vehicle.route.slice(idx)
  const remainingCost = routeCost(remaining, congestion)
  // Alternatives start from the segment the Vehicle is on, or an adjacent one.
  const starts = [current, ...(graph.neighbours.get(current) ?? [])]
  const alt = findRoute(graph, congestion, [current], destinationRoads)
  const viaNeighbour = starts.length > 1 ? findRoute(graph, congestion, starts.slice(1), destinationRoads) : null
  const best = [alt, viaNeighbour].filter((r): r is Route => r !== null).sort((a, b) => a.cost - b.cost)[0]
  if (!best || best.cost >= remainingCost) return vehicle
  // Keep the current segment as the first step so the Vehicle stays on connected road.
  const segments = best.segments[0] === current ? best.segments : [current, ...best.segments]
  const cost = routeCost(segments, congestion)
  if (cost >= remainingCost) return vehicle
  return { ...vehicle, route: segments, cost, position: { segmentIndex: 0, progress: vehicle.position.progress, roadId: current } }
}

/** Number of Vehicles simulated for a population: scaled, then capped (Req 19.6). */
export function vehicleCount(population: number): number {
  if (!(population > 0)) return 0
  return Math.min(VEHICLES.maxVehicles, Math.ceil(population / VEHICLES.residentsPerVehicle))
}

/** Run the deterministic Vehicle simulation (Req 19.1, 19.8, 19.10). */
export function simulateVehicles(input: VehicleSimInput): VehicleSimulation {
  const { buildings, population, elapsedMs, seed } = input
  const graph = buildRoadGraph(buildings)
  const active = (b: Building) => b.status === "active" && !b.abandoned && !b.suspended
  const origins = buildings.filter((b) => BUILDING_BY_ID.get(b.type)?.category === "housing" && active(b)).sort((a, b) => cmp(a.id, b.id))
  const destinations = buildings
    .filter((b) => {
      const c = BUILDING_BY_ID.get(b.type)?.category
      return active(b) && (c === "commercial" || c === "industry" || c === "service" || c === "resource" || c === "park")
    })
    .sort((a, b) => cmp(a.id, b.id))

  // Baseline Congestion from the aggregate demand model.
  const baseTraffic = computeTraffic(buildings, population)
  let congestion: Record<string, number> = {}
  for (const id of graph.nodes) congestion[id] = (baseTraffic.load[id] ?? 0) / (graph.capacity.get(id) || 1)

  const complaints: UnreachableComplaint[] = []
  const complained = new Set<string>()
  const count = origins.length > 0 && destinations.length > 0 ? vehicleCount(population) : 0
  const rng = mulberry32(seed)
  const accessCache = new Map<string, string[]>()
  const access = (b: Building) => {
    let a = accessCache.get(b.id)
    if (!a) {
      a = accessRoads(b, graph, buildings)
      accessCache.set(b.id, a)
    }
    return a
  }

  type Draft = { id: string; origin: Building; dest: Building; route: Route; phase: number }
  const drafts: Draft[] = []
  for (let i = 0; i < count; i++) {
    const origin = origins[Math.floor(rng() * origins.length)]
    const dest = destinations[Math.floor(rng() * destinations.length)]
    const phase = rng()
    const route = findRoute(graph, congestion, access(origin), access(dest))
    if (!route) {
      if (!complained.has(origin.id)) {
        complained.add(origin.id)
        complaints.push({ type: "unreachable_destination", buildingId: origin.id, destinationId: dest.id })
      }
      continue
    }
    drafts.push({ id: `veh-${i}`, origin, dest, route, phase })
  }

  // Vehicle-induced load: each Vehicle stands for an equal share of resident demand.
  if (drafts.length > 0) {
    const perVehicle = (Math.max(0, population) * 0.1) / drafts.length
    const loads: Record<string, number> = {}
    for (const d of drafts) for (const s of d.route.segments) loads[s] = (loads[s] ?? 0) + perVehicle
    const next: Record<string, number> = {}
    // Keep the routed Trip_Load: it is the floor, so loaded segments cost more and slow vehicles (Req 17.7).
    for (const id of graph.nodes) next[id] = Math.max(congestion[id] ?? 0, (loads[id] ?? 0) / (graph.capacity.get(id) || 1))
    congestion = next
  }

  const vehicles: Vehicle[] = []
  for (const d of drafts) {
    const placed = vehiclePositionAt(d.route.segments, d.phase, elapsedMs, congestion)
    let v: Vehicle = {
      id: d.id,
      originId: d.origin.id,
      destinationId: d.dest.id,
      route: d.route.segments,
      cost: routeCost(d.route.segments, congestion),
      phase: d.phase,
      position: placed.position,
      speed: placed.speed,
    }
    v = rerouteVehicle(v, graph, congestion, access(d.dest))
    const re = vehiclePositionAt(v.route, v.phase, 0, congestion)
    if (v.route !== d.route.segments) v = { ...v, speed: re.speed }
    vehicles.push(v)
  }

  return { vehicles, complaints, congestion }
}
