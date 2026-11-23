// Per-network utility & service coverage.
// Replaces the old single city-wide utilityRatio pool: every provider has a
// capacity and a range, and every consumer is assigned to the nearest provider
// with spare capacity. Deterministic — consumers are processed in a stable
// order so results never flicker between ticks.

import {
  HOUSING_CAPACITY,
  HOUSING_UPGRADES,
  PEOPLE_PER_HOUSEHOLD,
  RESOURCES,
  type BuildingDef,
  type NetKind,
} from "./config"
import { defFor } from "./engine"
import type { Building, CityState } from "./types"

export const NET_KINDS: readonly NetKind[] = ["power", "water", "fire", "police", "clinic", "school"]

export interface Coverage {
  /** building id -> set of net kinds it IS served by */
  served: Record<NetKind, Set<string>>
  /** net kind -> ids of connected, finished buildings that need it but got nothing */
  unserved: Record<NetKind, string[]>
  /** provider building id -> load detail */
  load: Record<string, { kind: NetKind; capacity: number; used: number; range: number }>
}

function emptyCoverage(): Coverage {
  const served = {} as Record<NetKind, Set<string>>
  const unserved = {} as Record<NetKind, string[]>
  for (const k of NET_KINDS) { served[k] = new Set(); unserved[k] = [] }
  return { served, unserved, load: {} }
}

function isFinishedConnected(b: Building): boolean {
  return b.status === "active" && b.connected
}

/** Capacity a housing building demands on a utility network, in households. */
export function houseDemandUnits(b: Building, def: BuildingDef): number {
  const base = HOUSING_CAPACITY[def.id] ?? def.needs?.power ?? 1
  const capacity = base * Math.pow(HOUSING_UPGRADES.capacityMultiplierPerLevel, b.level - 1)
  return Math.max(1, Math.ceil(capacity / PEOPLE_PER_HOUSEHOLD))
}

/** Demand a building places on power/water, in units. 0 = doesn't consume. */
export function utilityDemand(b: Building, def: BuildingDef, kind: "power" | "water"): number {
  if (def.category === "road" || def.category === "park") return 0
  if (def.category === "housing") {
    const units = houseDemandUnits(b, def)
    // Houses need both networks in equal measure.
    return kind === "power" ? units : units
  }
  return def.needs?.[kind] ?? 0
}

function center(b: Building, def: BuildingDef): { x: number; y: number } {
  const swap = b.rotation === 1 || b.rotation === 3
  const w = swap ? def.height : def.width
  const h = swap ? def.width : def.height
  return { x: b.x + (w - 1) / 2, y: b.y + (h - 1) / 2 }
}

function dist(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

interface Provider {
  id: string
  kind: NetKind
  capacity: number
  used: number
  range: number
  x: number
  y: number
}

interface Consumer {
  id: string
  kind: NetKind
  demand: number
  priority: number
  x: number
  y: number
}

const SERVICE_KINDS = new Set<NetKind>(["fire", "police", "clinic", "school"])

/**
 * Assign every consumer to the nearest provider with spare capacity.
 * Power is resolved before water so providers that need power (Pump Station)
 * only count once the power network is known.
 */
export function computeCoverage(buildings: Building[]): Coverage {
  const cov = emptyCoverage()
  const defs = new Map<string, BuildingDef>()
  const finished = buildings.filter(isFinishedConnected)
  for (const b of finished) {
    const d = defFor(b)
    if (d) defs.set(b.id, d)
  }

  const resolveNet = (kind: NetKind) => {
    const providers: Provider[] = []
    const consumers: Consumer[] = []

    for (const b of finished) {
      const def = defs.get(b.id)
      if (!def) continue
      const c = center(b, def)

      // Providers
      if (kind === "power" || kind === "water") {
        const amount = def.provides?.[kind] ?? 0
        if (amount > 0) {
          // A provider that itself needs this network can't serve it
          // (e.g. nothing — kept for symmetry with service nets below).
          providers.push({ id: b.id, kind, capacity: amount, used: 0, range: def.provides!.range, x: c.x, y: c.y })
        }
      } else if (def.service?.kind === kind && def.service.capacity) {
        providers.push({ id: b.id, kind, capacity: def.service.capacity, used: 0, range: def.service.radius, x: c.x, y: c.y })
      }

      // Consumers
      if (kind === "power" || kind === "water") {
        const demand = utilityDemand(b, def, kind)
        if (demand > 0) {
          const priority = def.category === "service" || b.type === "city_hall" ? 0 : def.category === "housing" ? 1 : def.category === "commercial" ? 2 : 3
          consumers.push({ id: b.id, kind, demand, priority, x: c.x, y: c.y })
        }
      } else if (def.category === "housing") {
        consumers.push({
          id: b.id,
          kind,
          demand: houseDemandUnits(b, def),
          priority: 0,
          x: c.x,
          y: c.y,
        })
      }
    }

    // Providers with unmet power/water needs can't operate (e.g. Pump Station).
    const activeProviders = providers.filter((p) => {
      const b = buildings.find((x) => x.id === p.id)
      const def = b ? defs.get(b.id) : undefined
      if (!b || !def) return false
      if (kind === "water" && def.needs?.power && !cov.served.power.has(b.id)) return false
      if (kind === "power" && def.needs?.water && !cov.served.water.has(b.id)) return false
      return true
    })

    // Stable consumer order: priority, then id.
    consumers.sort((a, b2) => a.priority - b2.priority || a.id.localeCompare(b2.id))

    for (const consumer of consumers) {
      let best: Provider | null = null
      let bestDist = Infinity
      for (const p of activeProviders) {
        if (p.used + consumer.demand > p.capacity) continue
        const d = dist(consumer, p)
        if (d <= p.range && d < bestDist) {
          best = p
          bestDist = d
        }
      }
      if (best) {
        best.used += consumer.demand
        cov.served[kind].add(consumer.id)
        cov.load[best.id] = { kind, capacity: best.capacity, used: best.used, range: best.range }
      } else {
        cov.unserved[kind].push(consumer.id)
      }
    }

    // Record load for providers that ended partially used.
    for (const p of activeProviders) {
      if (!cov.load[p.id]) cov.load[p.id] = { kind, capacity: p.capacity, used: p.used, range: p.range }
    }
  }

  // power first, then water (water providers may need power), then services.
  resolveNet("power")
  resolveNet("water")
  resolveNet("fire")
  resolveNet("police")
  resolveNet("clinic")
  resolveNet("school")

  return cov
}

/** True when the building may actually work this tick. */
export function isOperational(b: Building, def: BuildingDef, cov: Coverage): boolean {
  if (b.status !== "active" || !b.connected) return false
  if (def.needs?.power && !cov.served.power.has(b.id)) return false
  if (def.needs?.water && !cov.served.water.has(b.id)) return false
  return true
}

/**
 * Why a building is idle, for UI diagnostics. Returns null when fine.
 */
export function diagnose(b: Building, def: BuildingDef, cov: Coverage, city: Pick<CityState, "inventory">): string | null {
  if (b.status !== "active") return "Under construction"
  if (!b.connected) return "No road"
  if (def.needs?.power && !cov.served.power.has(b.id)) return "No power"
  if (def.needs?.water && !cov.served.water.has(b.id)) return "No water"
  if (def.recipe) {
    if (def.autoRun === false) return null
    for (const r of RESOURCES) {
      const need = def.recipe.inputs[r] ?? 0
      if (need > 0 && city.inventory[r] < need) return `Waiting for ${r} (${need} needed)`
    }
  }
  if (def.sells) {
    const hasStock = def.sells.resources.some((r) => (city.inventory[r] ?? 0) >= 1)
    if (!hasStock) return "No stock to sell"
  }
  return null
}

export { SERVICE_KINDS }
