// Traffic: pure per-segment Trip_Load and congestion (Req 10, gap-closure Req 17).
//
// Trips are routed, not averaged. Each active residential zone sends its
// share of the population to the nearest reachable destination (an active,
// connected shop or job building) through `findRoute`, and its load lands only
// on the road segments along that route. The trip is split into
// `TRAFFIC.assignmentChunks` parts; each part is routed against the congestion
// left by the earlier parts, so equally good parallel roads share the load.
// Zones with no reachable destination add no load. Iteration order is sorted
// by id, so the result is deterministic.

import { BUILDING_BY_ID, HOUSING_CAPACITY, ROAD_TYPES, ROAD_TYPE_ORDER, TRAFFIC } from "./config"
import { trafficReductionMultiplier } from "./specializations"
import { streetcarDemandMultiplier } from "./streetcars"
import type { Building, TrafficState } from "./types"
import { accessRoads, buildRoadGraph, findRoute } from "./vehicles"

/** Capacity used for road pieces without a ROAD_TYPES entry (e.g. roundabout). */
const FALLBACK_ROAD_TYPE = "street" as const

export function roadCapacity(b: Building): number {
  const id = ROAD_TYPE_ORDER.find((t) => ROAD_TYPES[t].buildingId === b.type) ?? FALLBACK_ROAD_TYPE
  return ROAD_TYPES[id].trafficCapacity
}

/** Congested if and only if load is strictly greater than capacity. */
export function isCongested(load: number, capacity: number): boolean {
  return load > capacity
}

function byId(a: Building, b: Building): number {
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
}

const isLive = (b: Building) => b.connected && b.status === "active" && !b.abandoned && !b.suspended

export function computeTraffic(buildings: Building[], population: number): TrafficState {
  const roads = buildings.filter((b) => b.connected && BUILDING_BY_ID.get(b.type)?.category === "road")
  if (roads.length === 0) return { load: {}, congested: {} }

  const pop = Math.max(0, population)
  const graph = buildRoadGraph(buildings)
  const homes = buildings.filter((b) => isLive(b) && BUILDING_BY_ID.get(b.type)?.category === "housing").sort(byId)
  const shops = buildings.filter((b) => isLive(b) && BUILDING_BY_ID.get(b.type)?.category === "commercial")
  const destinations = buildings
    .filter((b) => {
      const c = BUILDING_BY_ID.get(b.type)?.category
      return isLive(b) && (c === "commercial" || c === "industry")
    })
    .sort(byId)

  const accessCache = new Map<string, string[]>()
  const access = (b: Building) => {
    let a = accessCache.get(b.id)
    if (!a) {
      a = accessRoads(b, graph, buildings)
      accessCache.set(b.id, a)
    }
    return a
  }
  const destRoads = [...new Set(destinations.flatMap(access))].sort()

  // Each home's weight is its residents (zones) or housing capacity; shares sum to the population.
  const weightOf = (h: Building) => Math.max(0, h.residents ?? (HOUSING_CAPACITY[h.type] ?? 1) * Math.max(1, h.level))
  const totalWeight = homes.reduce((s, h) => s + weightOf(h), 0)
  const commercialLoad = shops.length * TRAFFIC.loadPerCommercialActivity

  // Group homes that enter the road network at the same segments: they share one route.
  const groups = new Map<string, { from: string[]; load: number }>()
  if (totalWeight > 0 && destRoads.length > 0) {
    for (const h of homes) {
      const from = access(h)
      if (from.length === 0) continue
      const frac = weightOf(h) / totalWeight
      const load = (pop * TRAFFIC.loadPerResident * streetcarDemandMultiplier(buildings) + commercialLoad) * frac
      const key = from.join("|")
      const g = groups.get(key)
      if (g) g.load += load
      else groups.set(key, { from, load })
    }
  }

  const raw: Record<string, number> = {}
  const chunks = Math.max(1, TRAFFIC.assignmentChunks)
  const congestion: Record<string, number> = {}
  for (const g of groups.values()) {
    for (let c = 0; c < chunks; c++) {
      const route = findRoute(graph, congestion, g.from, destRoads)
      if (!route) break // unreachable: no load for this zone
      const part = g.load / chunks
      for (const id of route.segments) {
        raw[id] = (raw[id] ?? 0) + part
        congestion[id] = raw[id] / (graph.capacity.get(id) || 1)
      }
    }
  }

  const load: Record<string, number> = {}
  const congested: Record<string, boolean> = {}
  for (const r of roads) {
    const segmentLoad = Math.max(0, (raw[r.id] ?? 0) * trafficReductionMultiplier(r, buildings, population))
    load[r.id] = segmentLoad
    congested[r.id] = isCongested(segmentLoad, roadCapacity(r))
  }
  return { load, congested }
}
