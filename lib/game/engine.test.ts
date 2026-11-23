import { describe, expect, it } from "vitest"
import { HOUR_MS } from "./config"
import { createInitialCity, moveBuilding, placeBuilding, settle, simulate } from "./engine"
import type { Building, CityState } from "./types"

const T0 = Date.UTC(2026, 0, 1)

function building(type: string, x: number, y: number, overrides: Partial<Building> = {}): Building {
  return {
    id: `${type}-${x}-${y}`,
    type,
    x,
    y,
    rotation: 0,
    level: 1,
    status: "active",
    endsAt: null,
    buffer: 0,
    connected: false,
    jobs: [],
    ...overrides,
  }
}

// A small founded city on the 32x32 cell grid:
// City Hall (4x4) at 8,8; a street column at x=12 (2 cells wide); resource,
// utility and housing buildings to its east, all touching the road.
function seededCity(id: string, withUtilities = true): CityState {
  const city = createInitialCity(id, T0)
  const buildings = [
    building("city_hall", 8, 8),
    ...Array.from({ length: 8 }, (_, i) => building("street", 12, 8 + i * 2)),
    building("farm", 14, 8),
    building("cottage", 14, 20),
  ]
  if (withUtilities) {
    buildings.push(building("power_plant", 14, 12), building("water_tower", 14, 16))
  }
  return { ...city, buildings: buildings.sort((a, b) => a.y - b.y || a.x - b.x) }
}

function farm(city: CityState): Building {
  const found = city.buildings.find((b) => b.type === "farm")
  if (!found) throw new Error("missing farm")
  return found
}

describe("settle", () => {
  it("starts as a blank canvas and founds connectivity via a placed City Hall", () => {
    const city = createInitialCity("blank", T0)
    expect(city.buildings).toHaveLength(0)

    const first = placeBuilding(city, { type: "city_hall", x: 8, y: 8 }, T0)
    expect(first.ok).toBe(true)
    if (!first.ok) return
    const hall = first.state.buildings.find((b) => b.type === "city_hall")
    expect(hall?.connected).toBe(true)

    const second = placeBuilding(first.state, { type: "city_hall", x: 24, y: 24 }, T0)
    expect(second.ok).toBe(false)
  })

  it("completes construction and only produces after completion", () => {
    const city = seededCity("construction")
    city.buildings.push(building("cottage", 14, 22, { status: "under_construction", endsAt: T0 + 30 * 60_000 }))
    const { state, events } = settle(city, T0 + 2 * HOUR_MS)
    const cottage = state.buildings.find((b) => b.type === "cottage" && b.x === 14 && b.y === 22)
    expect(cottage?.status).toBe("active")
    expect(events.some((e) => e.type === "construction_complete" && e.buildingId === cottage?.id)).toBe(true)
  })

  it("does not produce for disconnected resource buildings", () => {
    const city = seededCity("disconnected")
    city.buildings = city.buildings.map((b) => (b.type === "farm" ? { ...b, x: 26, y: 26 } : b))
    const { state } = settle(city, T0 + HOUR_MS)
    expect(farm(state).buffer).toBe(0)
  })

  it("produces only for the active portion of the settle window", () => {
    const city = seededCity("partial")
    city.buildings = city.buildings.map((b) => (b.type === "farm" ? { ...b, status: "under_construction", endsAt: T0 + 30 * 60_000 } : b))
    const { state } = settle(city, T0 + 2 * HOUR_MS)
    expect(farm(state).buffer).toBeCloseTo(18, 5)
  })

  it("does not operate without utility coverage and caps offline progress", () => {
    const unpowered = seededCity("uncovered", false)
    // Extend the road network east/south and park the farm beyond City Hall's
    // starter supply range (12 cells) so it genuinely has no water.
    unpowered.buildings.push(
      building("street", 12, 24),
      building("street", 12, 26),
      building("street", 12, 28),
      building("street", 14, 28),
    )
    unpowered.buildings = unpowered.buildings.map((b) => (b.type === "farm" ? { ...b, x: 16, y: 26 } : b))
    const dry = settle(unpowered, T0 + HOUR_MS).state
    expect(farm(dry).buffer).toBe(0)

    const city = seededCity("offline")
    const { state } = settle(city, T0 + 48 * HOUR_MS)
    expect(farm(state).buffer).toBe(24)
    const stats = simulate(state)
    expect(state.pendingTaxes).toBeCloseTo(stats.taxPerHour * 24, 5)
    expect(state.lastSettledAt).toBe(T0 + 48 * HOUR_MS)
  })

  it("auto-runs factory jobs and delivers outputs to the warehouse", () => {
    const city = seededCity("autorun")
    city.inventory.timber = 100
    city.buildings.push(building("lumber_mill", 14, 22))
    const { state } = settle(city, T0 + 3 * HOUR_MS)
    const mill = state.buildings.find((b) => b.type === "lumber_mill")
    // 3h / 20min per job = 9 jobs attempted; timber allows 16 jobs (100/6).
    // All inputs come from the starting 100 timber -> 16 jobs * 5 planks.
    expect(state.inventory.planks).toBeGreaterThanOrEqual(70)
    expect(mill?.jobs.filter((j) => j.status === "running").length).toBeLessThanOrEqual(2)
  })

  it("sells shop stock to residents and accumulates coins in the buffer", () => {
    const city = seededCity("shop")
    city.inventory.goods = 50
    city.buildings.push(building("general_store", 14, 22))
    const { state } = settle(city, T0 + HOUR_MS)
    const shop = state.buildings.find((b) => b.type === "general_store")
    expect(shop?.buffer ?? 0).toBeGreaterThan(0)
    expect(state.inventory.goods).toBeLessThan(50)
  })

  it("rolls objectives deterministically for a city and date", () => {
    const a = createInitialCity("same-city", T0)
    const b = createInitialCity("same-city", T0)
    expect(a.objectives).toEqual(b.objectives)
  })
})

describe("actions", () => {
  it("is idempotent and stamps ledger entries with the action timestamp", () => {
    const city = createInitialCity("idem", T0)
    const first = placeBuilding(city, { type: "street", x: 20, y: 20 }, T0, "road-key")
    expect(first.ok).toBe(true)
    if (!first.ok) return
    const second = placeBuilding(first.state, { type: "street", x: 20, y: 20 }, T0 + 1000, "road-key")
    expect(second.ok).toBe(true)
    if (!second.ok) return
    expect(second.state.buildings).toHaveLength(first.state.buildings.length)
    expect(second.state.coins).toBe(first.state.coins)
    expect(second.state.ledger.at(-1)?.at).toBe(T0)
    expect(second.state.ledger.at(-1)?.idempotencyKey).toBe("road-key")
  })

  it("snaps roads to even coordinates", () => {
    const city = createInitialCity("snap", T0)
    const placed = placeBuilding(city, { type: "street", x: 21, y: 23 }, T0)
    expect(placed.ok).toBe(true)
    if (!placed.ok) return
    const road = placed.state.buildings[0]
    expect(road.x % 2).toBe(0)
    expect(road.y % 2).toBe(0)
  })

  it("moves buildings through the same validation path as placement", () => {
    const city = seededCity("move")
    const cottage = city.buildings.find((b) => b.type === "cottage")
    expect(cottage).toBeTruthy()
    const moved = moveBuilding(city, cottage!.id, 14, 22, cottage!.rotation, T0, "move-key")
    expect(moved.ok).toBe(true)
    if (!moved.ok) return
    const next = moved.state.buildings.find((b) => b.id === cottage!.id)
    expect(next?.x).toBe(14)
    expect(next?.y).toBe(22)
    expect(next?.connected).toBe(true)
  })
})
