// Property tests for route-based Vehicles. Requirements: 19.2, 19.3, 19.4, 19.6, 19.8, 19.9, 19.10
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { VEHICLES } from "./config"
import type { Building } from "./types"
import {
  buildRoadGraph,
  findRoute,
  rerouteVehicle,
  routeCost,
  segmentCost,
  simulateVehicles,
  vehicleCount,
  type RoadGraph,
  type Vehicle,
} from "./vehicles"

const RUNS = { numRuns: 100 }

type Cell = "empty" | "road" | "badroad" | "house" | "park"

function mk(id: string, type: string, cx: number, cy: number, connected = true): Building {
  return {
    id,
    type,
    x: cx * 2,
    y: cy * 2,
    rotation: 0,
    level: 1,
    status: "active",
    endsAt: null,
    buffer: 0,
    connected,
    jobs: [],
  }
}

/** Lay out a grid of 2x2 cells as buildings. */
function layout(cells: Cell[], cols: number): Building[] {
  const out: Building[] = []
  cells.forEach((c, i) => {
    const cx = i % cols
    const cy = Math.floor(i / cols)
    if (c === "road") out.push(mk(`r${i}`, "street", cx, cy))
    else if (c === "badroad") out.push(mk(`r${i}`, "street", cx, cy, false))
    else if (c === "house") out.push(mk(`h${i}`, "cottage", cx, cy))
    else if (c === "park") out.push(mk(`p${i}`, "park", cx, cy))
  })
  return out
}

const cellArb = fc.constantFrom<Cell>("road", "road", "road", "badroad", "house", "park", "empty")
const gridArb = (cols: number, rows: number) => fc.array(cellArb, { minLength: cols * rows, maxLength: cols * rows })

const congestionArb = fc.array(fc.double({ min: 0, max: 3, noNaN: true }), { minLength: 12, maxLength: 12 })

function congestionMap(graph: RoadGraph, values: number[]): Record<string, number> {
  const map: Record<string, number> = {}
  graph.nodes.forEach((id, i) => (map[id] = values[i % values.length]))
  return map
}

/** Exhaustive minimum node-weighted simple-path cost, or null when unreachable. */
function bruteMin(graph: RoadGraph, congestion: Record<string, number>, from: string, to: string): number | null {
  let best: number | null = null
  const visited = new Set<string>([from])
  const dfs = (node: string, cost: number) => {
    if (best !== null && cost >= best) return
    if (node === to) {
      best = cost
      return
    }
    for (const n of graph.neighbours.get(node) ?? []) {
      if (visited.has(n)) continue
      visited.add(n)
      dfs(n, cost + segmentCost(congestion[n] ?? 0))
      visited.delete(n)
    }
  }
  dfs(from, segmentCost(congestion[from] ?? 0))
  return best
}

describe("vehicles properties", () => {
  // Feature: buildit-parity-completion, Property 61: Vehicle routing is cost-minimal
  it("Property 61: Vehicle routing is cost-minimal", () => {
    // **Validates: Requirements 19.2**
    fc.assert(
      fc.property(gridArb(3, 3), congestionArb, fc.nat(8), fc.nat(8), (cells, cv, a, b) => {
        const graph = buildRoadGraph(layout(cells, 3))
        fc.pre(graph.nodes.length > 0)
        const congestion = congestionMap(graph, cv)
        const from = graph.nodes[a % graph.nodes.length]
        const to = graph.nodes[b % graph.nodes.length]
        const route = findRoute(graph, congestion, [from], [to])
        const min = bruteMin(graph, congestion, from, to)
        if (min === null) {
          expect(route).toBeNull()
        } else {
          expect(route).not.toBeNull()
          expect(route!.cost).toBeCloseTo(min, 9)
          expect(routeCost(route!.segments, congestion)).toBeCloseTo(route!.cost, 9)
        }
      }),
      RUNS,
    )
  })

  // Feature: buildit-parity-completion, Property 62: Rerouting only happens when strictly cheaper
  it("Property 62: Rerouting only happens when strictly cheaper", () => {
    // **Validates: Requirements 19.3**
    fc.assert(
      fc.property(gridArb(4, 3), congestionArb, fc.nat(11), fc.nat(11), fc.nat(11), (cells, cv, a, b, k) => {
        const graph = buildRoadGraph(layout(cells, 4))
        fc.pre(graph.nodes.length > 0)
        const from = graph.nodes[a % graph.nodes.length]
        const to = graph.nodes[b % graph.nodes.length]
        const initial = findRoute(graph, {}, [from], [to])
        fc.pre(initial !== null)
        const route = initial!.segments
        const idx = k % route.length
        const vehicle: Vehicle = {
          id: "v",
          originId: "o",
          destinationId: "d",
          route,
          cost: initial!.cost,
          phase: 0,
          position: { segmentIndex: idx, progress: 0, roadId: route[idx] },
          speed: 1,
        }
        const congestion = congestionMap(graph, cv)
        const result = rerouteVehicle(vehicle, graph, congestion, [to])
        const ahead = route.slice(idx + 1)
        if (!ahead.some((s) => (congestion[s] ?? 0) > VEHICLES.rerouteCongestion)) {
          expect(result).toBe(vehicle)
        } else if (result !== vehicle) {
          expect(routeCost(result.route, congestion)).toBeLessThan(routeCost(route.slice(idx), congestion))
        }
      }),
      RUNS,
    )
  })

  // Feature: buildit-parity-completion, Property 63: Disconnected destinations record a Complaint
  it("Property 63: Disconnected destinations record a Complaint", () => {
    // **Validates: Requirements 19.4**
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 3 }),
        fc.integer({ min: 1, max: 3 }),
        fc.integer({ min: 1, max: 3 }),
        fc.integer({ min: 20, max: 2000 }),
        fc.integer({ min: 0, max: 2 ** 31 }),
        (left, gap, right, population, seed) => {
          const buildings: Building[] = []
          for (let c = 0; c < left; c++) buildings.push(mk(`rl${c}`, "street", c, 0))
          const rightStart = left + gap
          for (let c = 0; c < right; c++) buildings.push(mk(`rr${c}`, "street", rightStart + c, 0))
          buildings.push(mk("house", "cottage", 0, 1))
          buildings.push(mk("park", "park", rightStart + right - 1, 1))
          const sim = simulateVehicles({ buildings, population, elapsedMs: 0, seed })
          expect(sim.vehicles).toHaveLength(0)
          expect(sim.complaints.map((c) => c.buildingId)).toContain("house")
          expect(sim.complaints.every((c) => c.type === "unreachable_destination")).toBe(true)
          const graph = buildRoadGraph(buildings)
          expect(findRoute(graph, {}, ["rl0"], [`rr${right - 1}`])).toBeNull()
        },
      ),
      RUNS,
    )
  })

  // Feature: buildit-parity-completion, Property 64: Vehicle count never exceeds the configured cap
  it("Property 64: Vehicle count never exceeds the configured cap", () => {
    // **Validates: Requirements 19.6**
    fc.assert(
      fc.property(
        fc.integer({ min: -10, max: 1_000_000 }),
        gridArb(4, 3),
        fc.integer({ min: 0, max: 2 ** 31 }),
        (population, cells, seed) => {
          expect(vehicleCount(population)).toBeLessThanOrEqual(VEHICLES.maxVehicles)
          const sim = simulateVehicles({ buildings: layout(cells, 4), population, elapsedMs: 0, seed })
          expect(sim.vehicles.length).toBeLessThanOrEqual(VEHICLES.maxVehicles)
        },
      ),
      RUNS,
    )
  })

  // Feature: buildit-parity-completion, Property 65: Vehicle simulation is deterministic
  it("Property 65: Vehicle simulation is deterministic", () => {
    // **Validates: Requirements 19.8, 19.10**
    fc.assert(
      fc.property(
        gridArb(4, 3),
        fc.integer({ min: 0, max: 5000 }),
        fc.integer({ min: 0, max: 10_000_000 }),
        fc.integer({ min: 0, max: 2 ** 31 }),
        (cells, population, elapsedMs, seed) => {
          const input = { buildings: layout(cells, 4), population, elapsedMs, seed }
          const a = simulateVehicles(input)
          const b = simulateVehicles({ ...input, buildings: layout(cells, 4) })
          expect(b).toEqual(a)
          expect(b.vehicles.map((v) => v.position)).toEqual(a.vehicles.map((v) => v.position))
        },
      ),
      RUNS,
    )
  })

  // Feature: buildit-parity-completion, Property 66: Routes use only connected road segments
  it("Property 66: Routes use only connected road segments", () => {
    // **Validates: Requirements 19.9**
    fc.assert(
      fc.property(
        gridArb(4, 3),
        fc.integer({ min: 50, max: 3000 }),
        fc.integer({ min: 0, max: 2 ** 31 }),
        (cells, population, seed) => {
          const buildings = layout(cells, 4)
          const graph = buildRoadGraph(buildings)
          const connectedRoads = new Set(buildings.filter((b) => b.type === "street" && b.connected).map((b) => b.id))
          const sim = simulateVehicles({ buildings, population, elapsedMs: 1234, seed })
          for (const v of sim.vehicles) {
            expect(v.route.length).toBeGreaterThan(0)
            for (const s of v.route) {
              expect(graph.capacity.has(s)).toBe(true)
              expect(connectedRoads.has(s)).toBe(true)
            }
            for (let i = 1; i < v.route.length; i++) {
              expect(graph.neighbours.get(v.route[i - 1])).toContain(v.route[i])
            }
          }
        },
      ),
      RUNS,
    )
  })
})
