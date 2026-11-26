// Traffic: pure per-segment load and congestion (Req 10).
//
// Demand is the sum of resident load (population * loadPerResident) and
// commercial load (active, connected Commercial_Buildings *
// loadPerCommercialActivity). It is shared equally across the connected road
// segments, so a larger road network spreads the same demand more thinly.

import { BUILDING_BY_ID, ROAD_TYPES, ROAD_TYPE_ORDER, TRAFFIC } from "./config"
import { trafficReductionMultiplier } from "./specializations"
import { streetcarDemandMultiplier } from "./streetcars"
import type { Building, TrafficState } from "./types"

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

export function computeTraffic(buildings: Building[], population: number): TrafficState {
  const roads = buildings.filter((b) => b.connected && BUILDING_BY_ID.get(b.type)?.category === "road")
  if (roads.length === 0) return { load: {}, congested: {} }

  const commercial = buildings.filter(
    (b) =>
      b.connected &&
      b.status === "active" &&
      !b.abandoned &&
      !b.suspended &&
      BUILDING_BY_ID.get(b.type)?.category === "commercial",
  ).length
  const demand = Math.max(0, population) * TRAFFIC.loadPerResident * streetcarDemandMultiplier(buildings) + commercial * TRAFFIC.loadPerCommercialActivity
  const perSegment = demand / roads.length

  const load: Record<string, number> = {}
  const congested: Record<string, boolean> = {}
  for (const r of roads) {
    const segmentLoad = Math.max(0, perSegment * trafficReductionMultiplier(r, buildings, population))
    load[r.id] = segmentLoad
    congested[r.id] = isCongested(segmentLoad, roadCapacity(r))
  }
  return { load, congested }
}
