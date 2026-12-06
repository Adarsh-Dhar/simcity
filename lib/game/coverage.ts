// Per-network utility & service coverage.
// Replaces the old single city-wide utilityRatio pool: every provider has a
// capacity and a range, and every consumer is assigned to the nearest provider
// with spare capacity. Deterministic — consumers are processed in a stable
// order so results never flicker between ticks.

import { OMEGA_BUILDING_TYPES } from "./omega.catalogue"

import {
  ESSENTIAL_SERVICES,
  REGIONAL_SERVICE_DEMAND,
  UTILITY_ABANDONMENT_DELAY_SECONDS,
  type EssentialServiceId,
  HOUSING_CAPACITY,
  HOUSING_UPGRADES,
  PEOPLE_PER_HOUSEHOLD,
  RESOURCES,
  SERVICE_NETWORKS,
  SERVICE_PENALTIES,
  serviceOf,
  type BuildingDef,
  type NetKind,
} from "./config"
import { defFor, footprintTiles } from "./engine"
import {
  residentialDefinition,
  residentialDefinitionForType,
  residentialServiceDemandUnits,
  residentialStageCapacity,
} from "./residential.catalogue"
import { serviceCapacityAtLevel, serviceLevelDataFor } from "./serviceLevels.catalogue"
import type { Building, CityState } from "./types"

export const NET_KINDS: readonly NetKind[] = ["power", "water", "sewage", "garbage", "fire", "police", "clinic", "school", "transport", "control"]

/** Networks whose providers serve whole Residential_Zones by tile range, nearest first. */
const ZONE_NETS = new Set<NetKind>(["transport"])

/**
 * Capacity services (EA Services 2.0: Power, Water, Sewage, Waste) deliver over
 * the road network: each connected road component pools its providers' capacity.
 */
const CAPACITY_NETS = new Set<NetKind>(["power", "water", "sewage", "garbage"])
/**
 * Area services (EA: Fire, Police, Health) deliver inside a coverage rectangle
 * centred on the provider footprint, optionally capped by residential-zone
 * demand units.
 */
const AREA_NETS = new Set<NetKind>(["fire", "police", "clinic"])

/** Maintenance cost per connected hour, by building type id (from SERVICE_NETWORKS). */
export function maintenancePerHourFor(type: string): number {
  for (const net of Object.values(SERVICE_NETWORKS)) {
    const spec = net.buildings.find((x) => x.id === type)
    if (spec) return spec.maintenancePerHour
  }
  return 0
}

/** Residential definition id driving a zone building, if it is one. */
export function zoneDefinitionId(b: Building): string | undefined {
  if (b.tier !== undefined && residentialDefinition(b.tier)) return b.tier
  if (b.plan !== undefined || b.residents !== undefined) return residentialDefinitionForType(b.type)?.id
  return undefined
}

/** Service-demand units a residential zone requires from each service network (1/2/5, per-stage override pending capture). */
export function zoneServiceDemandUnits(b: Building): number {
  return residentialServiceDemandUnits(zoneDefinitionId(b) ?? b.type, b.evolutionStage ?? 0)
}

/**
 * Demand a zone places on one capacity net. Base = per-family/per-stage demand
 * units (1/2/5); +1 when the zone's region boosts that service
 * (REGIONAL_SERVICE_DEMAND, community_reference).
 */
export function zoneNetDemand(b: Building, def: BuildingDef, kind: NetKind): number {
  const zoneUnits = zoneServiceDemandUnits(b)
  let demand = zoneUnits > 0 ? zoneUnits : houseDemandUnits(b, def)
  const regionId = zoneDefinitionId(b) ? residentialDefinition(zoneDefinitionId(b)!)?.regionId : null
  if (regionId && CAPACITY_NETS.has(kind) && REGIONAL_SERVICE_DEMAND[regionId] === kind) demand += 1
  return Math.max(1, demand)
}

/** Residents a Residential_Zone (or legacy house) can hold at its current stage/level. */
export function zoneCapacityPeople(b: Building, def: BuildingDef): number {
  const defId = zoneDefinitionId(b)
  if (defId) {
    // Demand tracks the last completed Evolution_Stage; an in-flight plan does
    // not change capacity until its stage timer finishes.
    return residentialStageCapacity(defId, b.evolutionStage ?? 0)
  }
  const base = HOUSING_CAPACITY[def.id] ?? def.needs?.power ?? 1
  return base * Math.pow(HOUSING_UPGRADES.capacityMultiplierPerLevel, b.level - 1)
}

/** Tax multiplier and happiness reduction a zone suffers from unserved sewage/garbage. */
export function unservedPenalty(cov: Coverage, id: string): { taxMultiplier: number; happiness: number } {
  let taxMultiplier = 1
  let happiness = 0
  // Police is excluded: the engine applies its penalty separately (SIMULATION.noPoliceHappinessPenalty).
  for (const svc of ESSENTIAL_SERVICES) {
    if (svc.id === "power" || svc.id === "water" || svc.id === "police") continue
    const p = SERVICE_PENALTIES[svc.id]
    if (p && cov.unserved[svc.net].includes(id)) {
      taxMultiplier *= p.taxMultiplier
      happiness += p.happiness
    }
  }
  return { taxMultiplier, happiness }
}

/** Happiness penalty for each Essential_Service a zone lacks, including police (Req 12.4). */
export function serviceHappinessPenalty(cov: Coverage, id: string): number {
  let total = 0
  for (const svc of ESSENTIAL_SERVICES) {
    const p = SERVICE_PENALTIES[svc.id]
    if (p && cov.unserved[svc.net].includes(id)) total += p.happiness
  }
  return total
}

/**
 * Service_Coverage for one Essential_Service: percentage (0 to 100) of
 * Residential_Zones in `buildings` that the service covers. 0 when there are no zones.
 */
export function serviceCoveragePercent(cov: Coverage, buildings: readonly Building[], service: EssentialServiceId): number {
  const net = ESSENTIAL_SERVICES.find((s) => s.id === service)!.net
  let total = 0
  let covered = 0
  for (const b of buildings) {
    if (b.status !== "active" || defFor(b)?.category !== "housing") continue
    total++
    if (cov.served[net].has(b.id)) covered++
  }
  if (total === 0) return 0
  return Math.min(100, Math.max(0, (covered / total) * 100))
}

/**
 * Coverage for all eight Essential_Services, computed from exactly the given
 * building set. Call it with the post-change set after placing, moving or
 * demolishing a service building so the result is never stale (Req 12.7, 12.8).
 */
export function computeServiceCoverage(buildings: Building[]): Record<EssentialServiceId, number> {
  const cov = computeCoverage(buildings)
  const out = {} as Record<EssentialServiceId, number>
  for (const s of ESSENTIAL_SERVICES) out[s.id] = serviceCoveragePercent(cov, buildings, s.id)
  return out
}

/** True when a zone has had a no_power or no_water Complaint open longer than the abandonment delay. */
export function lacksUtilityBeyondDelay(zone: Building, at: number): boolean {
  const delayMs = UTILITY_ABANDONMENT_DELAY_SECONDS * 1000
  return (zone.complaints ?? []).some((c) => (c.type === "no_power" || c.type === "no_water") && at - c.createdAt > delayMs)
}

/** Abandon a zone that has lacked power or water beyond the configured delay (Req 12.5). */
export function applyUtilityAbandonment(zone: Building, at: number): Building {
  if (zone.abandoned || zone.status !== "active" || zone.residents === undefined) return zone
  return lacksUtilityBeyondDelay(zone, at) ? { ...zone, abandoned: true, residents: 0 } : zone
}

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
  return b.status === "active" && b.connected && !b.damage
}

/** Zones that take part in sewage/garbage/transport allocation. */
function isAllocatableZone(b: Building, def: BuildingDef): boolean {
  // Abandoned zones stay in the allocation so their needs can be met and they can be restored.
  void b
  return def.category === "housing"
}

/**
 * Capacity a service provider delivers at its current upgrade level.
 *
 * Services 2.0: when the building has a level ladder (serviceLevels.catalogue),
 * capacity comes from `serviceCapacityAtLevel` — exact per-level values from
 * the community chart; unpublished level slots resolve to null (never
 * interpolated or treated as unlimited).
 * A building WITH level data whose resolved capacity is null/0 provides
 * nothing — unknown is never treated as unlimited. Buildings without level
 * data fall back to the static BuildingDef values.
 */
export function providerCapacityAtLevel(b: Building, def: BuildingDef, kind: NetKind): number {
  // The building must actually provide this kind before its level ladder
  // applies — a sewage plant's ladder is not power capacity.
  const providesKind =
    kind === "power" || kind === "water" ? def.provides?.[kind] !== undefined : serviceOf(def, kind) !== undefined
  if (!providesKind) return 0
  if (serviceLevelDataFor(b.type)) {
    return serviceCapacityAtLevel(b.type, b.level) ?? 0
  }
  if (kind === "power" || kind === "water") return def.provides?.[kind] ?? 0
  return serviceOf(def, kind)?.capacity ?? 0
}

/** Capacity a legacy (non-zone) housing building demands on a utility network, in households. */
export function houseDemandUnits(b: Building, def: BuildingDef): number {
  const base = HOUSING_CAPACITY[def.id] ?? def.needs?.power ?? 1
  const capacity = base * Math.pow(HOUSING_UPGRADES.capacityMultiplierPerLevel, b.level - 1)
  return Math.max(1, Math.ceil(capacity / PEOPLE_PER_HOUSEHOLD))
}

/** Demand a building places on power/water, in units. 0 = doesn't consume. */
export function utilityDemand(b: Building, def: BuildingDef, kind: "power" | "water"): number {
  if (def.category === "road" || def.category === "park") return 0
  if (def.category === "housing") {
    // Residential zones demand their flat service-demand units (1/2/5); legacy
    // houses (e.g. OMEGA residences) keep the household-derived demand.
    const zoneUnits = zoneServiceDemandUnits(b)
    return zoneUnits > 0 ? zoneUnits : houseDemandUnits(b, def)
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

const SERVICE_KINDS = new Set<NetKind>(["fire", "police", "clinic", "school", "sewage", "garbage", "transport", "control"])

function footprintOrigin(b: Building, def: BuildingDef): { x: number; y: number; w: number; h: number } {
  const swap = b.rotation === 1 || b.rotation === 3
  return { x: b.x, y: b.y, w: swap ? def.height : def.width, h: swap ? def.width : def.height }
}

/** Distance from a point to the nearest tile of a building's footprint. */
function distToFootprint(p: { x: number; y: number }, b: Building, def: BuildingDef): number {
  const f = footprintOrigin(b, def)
  const dx = Math.max(f.x - p.x, 0, p.x - (f.x + f.w - 1))
  const dy = Math.max(f.y - p.y, 0, p.y - (f.y + f.h - 1))
  return Math.hypot(dx, dy)
}

// ---- road-network service components -------------------------------------
//
// Capacity services are delivered over the road network (EA Services 2.0):
// buildings only receive power/water/sewage/waste when they share a road
// component with a provider that has spare pooled capacity. Components are
// connected components of road tiles (4-neighbour adjacency), seeded the same
// way `computeConnected` floods the network. When a city has no road pieces at
// all (degenerate/test cities) every connected building shares component 0.

const ROAD_DIRS: readonly (readonly [number, number])[] = [[1, 0], [-1, 0], [0, 1], [0, -1]]

function serviceComponents(buildings: Building[], defs: Map<string, BuildingDef>): Map<string, number> | null {
  const roads = buildings.filter((b) => isFinishedConnected(b) && defs.get(b.id)?.category === "road")
  if (roads.length === 0) return null
  const parent = roads.map((_, i) => i)
  const find = (i: number): number => {
    while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i] }
    return i
  }
  const union = (a: number, b: number) => { const ra = find(a), rb = find(b); if (ra !== rb) parent[rb] = ra }

  const roadTiles = roads.map((r) => footprintTiles(defs.get(r.id)!, r.x, r.y, r.rotation))
  const byTile = new Map<string, number[]>()
  roadTiles.forEach((tiles, i) => {
    for (const t of tiles) {
      const k = `${t.x}:${t.y}`
      const list = byTile.get(k)
      if (list) list.push(i); else byTile.set(k, [i])
    }
  })
  for (const [k, idxs] of byTile) {
    const [x, y] = k.split(":").map(Number)
    for (const [dx, dy] of ROAD_DIRS) {
      const n = byTile.get(`${x + dx}:${y + dy}`)
      if (n) for (const a of idxs) for (const b2 of n) if (a !== b2) union(a, b2)
    }
  }
  const roadComp = new Map<number, number>()
  roads.forEach((_, i) => roadComp.set(i, find(i)))

  const compOf = new Map<string, number>()
  for (const b of buildings) {
    if (!isFinishedConnected(b)) continue
    const def = defs.get(b.id)
    if (!def || def.category === "road") continue
    let comp = -1
    outer: for (const t of footprintTiles(def, b.x, b.y, b.rotation)) {
      for (const [dx, dy] of ROAD_DIRS) {
        const owners = byTile.get(`${t.x + dx}:${t.y + dy}`)
        if (owners?.length) { comp = roadComp.get(owners[0])!; break outer }
      }
    }
    if (comp >= 0) compOf.set(b.id, comp)
  }
  return compOf
}

/**
 * Assign every consumer to capacity. Power/water/sewage/garbage pool provider
 * capacity per road component; fire/police/clinic cover zones inside their
 * rectangle; school/control keep the range model; transport keeps tile range.
 */
export function computeCoverage(buildings: Building[]): Coverage {
  const cov = emptyCoverage()
  const defs = new Map<string, BuildingDef>()
  const finished = buildings.filter(isFinishedConnected)
  for (const b of finished) {
    const d = defFor(b)
    if (d) defs.set(b.id, d)
  }
  const comps = serviceComponents(buildings, defs)
  const compOf = (id: string): number => (comps === null ? 0 : comps.get(id) ?? -1)

  // ---- capacity nets: pooled per road component ----
  const resolveCapacityNet = (kind: NetKind) => {
    interface Prov { id: string; cap: number; used: number }
    interface Cons { id: string; demand: number; priority: number; comp: number }
    const providers: Prov[] = []
    const consumers: Cons[] = []
    for (const b of finished) {
      const def = defs.get(b.id)
      if (!def) continue
      const comp = compOf(b.id)
      if (comp < 0) continue
      if (!b.suspended) {
        const cap = providerCapacityAtLevel(b, def, kind)
        if (cap > 0) providers.push({ id: b.id, cap, used: 0 })
      }
      if (kind === "power" || kind === "water") {
        let demand = 0
        if (def.category === "housing") {
          demand = zoneNetDemand(b, def, kind)
        } else if (def.category !== "road" && def.category !== "park") {
          demand = def.needs?.[kind] ?? 0
        }
        if (demand > 0) {
          const priority = def.category === "service" || b.type === "city_hall" ? 0 : def.category === "housing" ? 1 : def.category === "commercial" ? 2 : 3
          consumers.push({ id: b.id, demand, priority, comp })
        }
      } else if (isAllocatableZone(b, def)) {
        consumers.push({ id: b.id, demand: zoneNetDemand(b, def, kind), priority: 0, comp })
      }
    }
    // Providers that need an unserved utility can't operate.
    const activeProviders = providers.filter((p) => {
      const b = buildings.find((x) => x.id === p.id)
      const def = b ? defs.get(b.id) : undefined
      if (!b || !def) return false
      if (kind === "water" && def.needs?.power && !cov.served.power.has(b.id)) return false
      if (kind === "power" && def.needs?.water && !cov.served.water.has(b.id)) return false
      return true
    })
    const provByComp = new Map<number, Prov[]>()
    for (const p of activeProviders.sort((a, b2) => (a.id < b2.id ? -1 : a.id > b2.id ? 1 : 0))) {
      const comp = compOf(p.id)
      const list = provByComp.get(comp)
      if (list) list.push(p); else provByComp.set(comp, [p])
    }
    const remaining = new Map<number, number>()
    for (const [comp, ps] of provByComp) remaining.set(comp, ps.reduce((s, p) => s + p.cap, 0))
    consumers.sort((a, b2) => a.priority - b2.priority || a.id.localeCompare(b2.id))
    for (const c of consumers) {
      const pool = remaining.get(c.comp) ?? 0
      if (pool < c.demand) { cov.unserved[kind].push(c.id); continue }
      remaining.set(c.comp, pool - c.demand)
      cov.served[kind].add(c.id)
      let left = c.demand
      for (const p of provByComp.get(c.comp) ?? []) {
        const take = Math.min(p.cap - p.used, left)
        if (take <= 0) continue
        p.used += take
        left -= take
        if (left <= 0) break
      }
    }
    for (const [comp, ps] of provByComp) {
      for (const p of ps) cov.load[p.id] = { kind, capacity: p.cap, used: p.used, range: 0 }
      void comp
    }
  }

  // ---- area nets: coverage rectangle + optional capacity ----
  const resolveAreaNet = (kind: NetKind) => {
    interface Prov { id: string; cap: number; used: number; x0: number; y0: number; x1: number; y1: number; cx: number; cy: number }
    const providers: Prov[] = []
    const zones: { b: Building; def: BuildingDef; demand: number; tiles: { x: number; y: number }[]; c: { x: number; y: number } }[] = []
    for (const b of finished) {
      const def = defs.get(b.id)
      if (!def) continue
      if (isAllocatableZone(b, def)) {
        zones.push({ b, def, demand: zoneNetDemand(b, def, kind), tiles: footprintTiles(def, b.x, b.y, b.rotation), c: center(b, def) })
      }
      if (b.suspended) continue
      const svc = serviceOf(def, kind)
      if (!svc) continue
      const covW = svc.coverageWidth ?? (svc.radius > 0 ? svc.radius * 2 : 0)
      const covH = svc.coverageHeight ?? covW
      if (covW <= 0 || covH <= 0) continue
      const cap = providerCapacityAtLevel(b, def, kind)
      // A building with a Services 2.0 level ladder whose capacity resolves to
      // zero provides nothing — unknown is never silently unlimited. Legacy
      // buildings without level data keep the historical cap-0 = unlimited.
      if (serviceLevelDataFor(b.type) && cap <= 0) continue
      const c = center(b, def)
      providers.push({
        id: b.id, cap, used: 0,
        x0: c.x - covW / 2, y0: c.y - covH / 2, x1: c.x + covW / 2, y1: c.y + covH / 2,
        cx: c.x, cy: c.y,
      })
    }
    providers.sort((a, b2) => (a.id < b2.id ? -1 : a.id > b2.id ? 1 : 0))
    const covers = (p: Prov, z: (typeof zones)[number]) =>
      z.tiles.some((t) => t.x + 1 > p.x0 && t.x < p.x1 && t.y + 1 > p.y0 && t.y < p.y1)
    const covered = new Set<string>()
    const orderedZones = [...zones].sort((a, b2) => (a.b.id < b2.b.id ? -1 : a.b.id > b2.b.id ? 1 : 0))
    for (const p of providers) {
      const inRange = zones
        .filter((z) => !covered.has(z.b.id) && covers(p, z))
        .map((z) => ({ z, d: dist({ x: p.cx, y: p.cy }, z.c) }))
        .sort((a, b2) => a.d - b2.d || (a.z.b.id < b2.z.b.id ? -1 : a.z.b.id > b2.z.b.id ? 1 : 0))
      for (const { z } of inRange) {
        if (p.cap > 0 && p.used + z.demand > p.cap) continue
        p.used += z.demand
        covered.add(z.b.id)
      }
      cov.load[p.id] = { kind, capacity: p.cap, used: p.used, range: 0 }
    }
    for (const z of orderedZones) {
      if (covered.has(z.b.id)) cov.served[kind].add(z.b.id)
      else cov.unserved[kind].push(z.b.id)
    }
  }

  // ---- range nets: school (resolveNet) and transport (resolveZoneNet) ----
  const resolveNet = (kind: NetKind) => {
    const providers: Provider[] = []
    const consumers: Consumer[] = []

    for (const b of finished) {
      const def = defs.get(b.id)
      if (!def) continue
      const c = center(b, def)

      // Providers
      if (kind === "power" || kind === "water") {
        const amount = b.suspended ? 0 : (def.provides?.[kind] ?? 0)
        if (amount > 0) {
          // A provider that itself needs this network can't serve it
          // (e.g. nothing — kept for symmetry with service nets below).
          providers.push({ id: b.id, kind, capacity: amount, used: 0, range: def.provides!.range, x: c.x, y: c.y })
        }
      } else {
        const svc = serviceOf(def, kind)
        if (svc?.capacity && !b.suspended) {
          providers.push({ id: b.id, kind, capacity: svc.capacity, used: 0, range: svc.radius, x: c.x, y: c.y })
        }
      }

      // Consumers
      if (kind === "power" || kind === "water") {
        const demand = utilityDemand(b, def, kind)
        if (demand > 0) {
          const priority = def.category === "service" || b.type === "city_hall" ? 0 : def.category === "housing" ? 1 : def.category === "commercial" ? 2 : 3
          consumers.push({ id: b.id, kind, demand, priority, x: c.x, y: c.y })
        }
      } else if (kind === "control") {
        // Every OMEGA building consumes ControlNet coverage (Req 7.6, 7.7).
        if (OMEGA_BUILDING_TYPES.includes(b.type)) consumers.push({ id: b.id, kind, demand: 1, priority: 0, x: c.x, y: c.y })
      } else if (def.category === "housing") {
        consumers.push({
          id: b.id,
          kind,
          demand: zoneServiceDemandUnits(b) || houseDemandUnits(b, def),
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
      // A Control_Grid provider only works while it is powered (Req 8.12, 8.13).
      if (kind === "control" && def.needs?.power && !cov.served.power.has(b.id)) return false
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

  // Transport stays a range-delivered specialization net (app-specific model).
  const resolveZoneNet = (kind: NetKind) => {
    const providers: Provider[] = []
    const zones: { b: Building; def: BuildingDef; demand: number; c: { x: number; y: number } }[] = []
    for (const b of finished) {
      const def = defs.get(b.id)
      if (!def) continue
      const svc = serviceOf(def, kind)
      if (svc?.capacity && !b.suspended) {
        const c = center(b, def)
        providers.push({ id: b.id, kind, capacity: svc.capacity, used: 0, range: svc.radius, x: c.x, y: c.y })
      }
      if (isAllocatableZone(b, def)) zones.push({ b, def, demand: zoneNetDemand(b, def, kind), c: center(b, def) })
    }
    providers.sort((a, b2) => (a.id < b2.id ? -1 : a.id > b2.id ? 1 : 0))
    const served = new Set<string>()
    for (const p of providers) {
      const inRange = zones
        .filter((z) => !served.has(z.b.id) && distToFootprint(p, z.b, z.def) <= p.range)
        .map((z) => ({ z, d: dist(p, z.c) }))
        .sort((a, b2) => a.d - b2.d || (a.z.b.id < b2.z.b.id ? -1 : a.z.b.id > b2.z.b.id ? 1 : 0))
      for (const { z } of inRange) {
        if (p.used + z.demand > p.capacity) continue
        p.used += z.demand
        served.add(z.b.id)
      }
      cov.load[p.id] = { kind, capacity: p.capacity, used: p.used, range: p.range }
    }
    const ordered = [...zones].sort((a, b2) => (a.b.id < b2.b.id ? -1 : a.b.id > b2.b.id ? 1 : 0))
    for (const z of ordered) {
      if (served.has(z.b.id)) cov.served[kind].add(z.b.id)
      else cov.unserved[kind].push(z.b.id)
    }
  }

  // Capacity nets first (power before water: providers may need power), then
  // area services, then the range-delivered specialization nets.
  for (const k of NET_KINDS) if (CAPACITY_NETS.has(k)) resolveCapacityNet(k)
  for (const k of NET_KINDS) if (AREA_NETS.has(k)) resolveAreaNet(k)
  resolveNet("school")
  resolveNet("control")
  for (const k of NET_KINDS) if (ZONE_NETS.has(k)) resolveZoneNet(k)

  return cov
}

/** True when the building may actually work this tick. */
export function isOperational(b: Building, def: BuildingDef, cov: Coverage): boolean {
  if (b.status !== "active" || !b.connected) return false
  if (b.suspended || b.damage) return false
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
