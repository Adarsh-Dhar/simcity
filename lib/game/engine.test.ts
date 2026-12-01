import { describe, expect, it } from "vitest"
import { BUILDING_BY_ID, CURRENCY, GRID, HOUR_MS, SPECIAL_ITEMS, STORAGE } from "./config"
import {
  addCurrency,
  addSpecialItem,
  createInitialCity,
  discardItem,
  moveBuilding,
  placeBuilding,
  settle,
  simulate,
  spendCityCashSpeedup,
  storageCapacity,
  tryAddToInventory,
  validatePlacement,
} from "./engine"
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
  it("starts with a connected City Hall in the middle of the grid", () => {
    const city = createInitialCity("blank", T0)
    expect(city.buildings).toHaveLength(1)
    const hall = city.buildings[0]
    expect(hall.type).toBe("city_hall")
    expect(hall.connected).toBe(true)
    expect(hall.status).toBe("active")
    const def = BUILDING_BY_ID.get("city_hall")!
    expect(hall.x).toBe(Math.floor((GRID.width - def.width) / 2))
    expect(hall.y).toBe(Math.floor((GRID.height - def.height) / 2))

    const second = placeBuilding(city, { type: "city_hall", x: 8, y: 8 }, T0)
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
    city.buildings.push(building("lumber_mill", 14, 22, { autoRun: true }))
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
    expect(second.state.simoleons).toBe(first.state.simoleons)
    expect(second.state.ledger.at(-1)?.at).toBe(T0)
    expect(second.state.ledger.at(-1)?.idempotencyKey).toBe("road-key")
  })

  it("connects road segments that only touch at a corner", () => {
    const city = { ...createInitialCity("corner", T0), buildings: [] }
    const hall = placeBuilding(city, { type: "city_hall", x: 10, y: 10 }, T0)
    if (!hall.ok) throw new Error("hall placement failed")
    // Street east of the hall (tiles x14-15, y10-11), then a segment that only
    // corner-touches it (tiles x16-17, y12-13) — drag-painted diagonal runs
    // produce this shape and must still count as connected.
    const first = placeBuilding(hall.state, { type: "street", x: 14, y: 10 }, T0)
    if (!first.ok) throw new Error("street placement failed")
    const second = placeBuilding(first.state, { type: "street", x: 16, y: 12 }, T0)
    if (!second.ok) throw new Error("corner street placement failed")
    const segment = second.state.buildings.find((b) => b.x === 16 && b.y === 12)
    expect(segment?.connected).toBe(true)
    expect(validatePlacement(second.state, { type: "cottage", x: 16, y: 14 })?.code ?? "ok").toBe("ok")
  })

  it("rejects buildings that touch only the City Hall — the hall is not a road", () => {
    const city = seededCity("hall-adjacent")
    // (8,12) sits directly below the City Hall footprint and far from the street column.
    expect(validatePlacement(city, { type: "cottage", x: 8, y: 12 })?.code).toBe("no_road")
    // The same cottage one column east touches the street and is fine.
    expect(validatePlacement(city, { type: "cottage", x: 14, y: 24 })?.code ?? "ok").toBe("ok")
  })

  it("keeps pre-laid roads unconnected until City Hall is placed", () => {
    const city = { ...createInitialCity("roads-first", T0), buildings: [] }
    const road = placeBuilding(city, { type: "street", x: 12, y: 10 }, T0)
    expect(road.ok).toBe(true)
    if (!road.ok) return

    const before = validatePlacement(road.state, { type: "cottage", x: 14, y: 10 })
    expect(before?.code).toBe("no_road")
    expect(before?.message).toContain("City Hall")

    const hall = placeBuilding(road.state, { type: "city_hall", x: 8, y: 8 }, T0)
    expect(hall.ok).toBe(true)
    if (!hall.ok) return
    const segment = hall.state.buildings.find((b) => b.type === "street")
    expect(segment?.connected).toBe(true)
    expect(validatePlacement(hall.state, { type: "cottage", x: 14, y: 10 })?.code ?? "ok").toBe("ok")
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

describe("currency, storage and speed-ups", () => {
  it("starts with simoleons, city cash and storage covering the starting stock", () => {
    const city = createInitialCity("start", T0)
    expect(city.simoleons).toBe(CURRENCY.startingSimoleons)
    expect(city.cityCash).toBe(CURRENCY.startingCityCash)
    expect(storageCapacity(city)).toBeGreaterThanOrEqual(Object.values(city.inventory).reduce((a, b) => a + b, 0))
  })

  it("clamps currency awards at the cap and ledgers the amount actually credited", () => {
    const city = { ...createInitialCity("cap", T0), simoleons: CURRENCY.cap - 5 }
    const { state, entry } = addCurrency(city, "simoleons", 100, "test", T0)
    expect(state.simoleons).toBe(CURRENCY.cap)
    expect(entry.delta).toBe(5)
    expect(entry.balance).toBe(CURRENCY.cap)
    expect(state.ledger.at(-1)).toBe(entry)
  })

  it("caps special items at their configured maximum", () => {
    const city = createInitialCity("special", T0)
    const { state, entry } = addSpecialItem(city, "key", 1000, "test", T0)
    expect(state.specialItems.key).toBe(SPECIAL_ITEMS.key.maxHeld)
    expect(entry.delta).toBe(SPECIAL_ITEMS.key.maxHeld)
  })

  it("rejects additions beyond storage with storage_full and leaves inventory unchanged", () => {
    const city = createInitialCity("full", T0)
    const free = STORAGE.startingCapacity - Object.values(city.inventory).reduce((a, b) => a + b, 0)
    const over = tryAddToInventory(city, "food", free + 1)
    expect(over.ok).toBe(false)
    if (!over.ok) expect(over.error.code).toBe("storage_full")
    const fits = tryAddToInventory(city, "food", free)
    expect(fits.ok).toBe(true)
  })

  it("discards a bounded quantity and rejects invalid quantities", () => {
    const city: CityState = { ...createInitialCity("discard", T0), inventory: { ...createInitialCity("discard", T0).inventory, timber: 100 } }
    const held = city.inventory.timber
    for (const bad of [0, -1, 1.5, held + 1]) {
      const r = discardItem(city, "timber", bad, T0)
      expect(r.ok).toBe(false)
      if (!r.ok) expect(r.error.code).toBe("invalid_state")
    }
    const ok = discardItem(city, "timber", 10, T0)
    expect(ok.ok).toBe(true)
    if (ok.ok) expect(ok.state.inventory.timber).toBe(held - 10)
  })

  it("spends city cash to finish a construction timer, or rejects as unaffordable", () => {
    const base = seededCity("speedup")
    const city: CityState = {
      ...base,
      buildings: base.buildings.map((b) =>
        b.type === "cottage" ? { ...b, status: "under_construction" as const, endsAt: T0 + 90 * 60 * 1000 } : b,
      ),
    }
    const hall = city.buildings.find((b) => b.type === "cottage")!

    const broke = spendCityCashSpeedup({ ...city, cityCash: 0 }, hall.id, T0 + 1000)
    expect(broke.ok).toBe(false)
    if (!broke.ok) expect(broke.error.code).toBe("unaffordable")

    const sped = spendCityCashSpeedup(city, hall.id, T0 + 1000)
    expect(sped.ok).toBe(true)
    if (!sped.ok) return
    const done = sped.state.buildings.find((b) => b.id === hall.id)!
    expect(done.status).toBe("active")
    expect(done.endsAt).toBeNull()
    expect(sped.state.cityCash).toBe(city.cityCash - 2)
    expect(sped.state.ledger.at(-1)?.kind).toBe("speedup")
  })
})

describe("spendCityCashSpeedup on plan stages and jobs (Req 12.5)", () => {
  it("finishes a running plan stage timer and a running job timer for City_Cash", () => {
    const base = { ...seededCity("speedup-plan"), cityCash: 50 }
    const hall = base.buildings.find((b) => b.type === "cottage")!
    const running = {
      ...hall,
      plan: {
        tier: "low",
        stage: 1,
        stages: [{ materials: { wood: 1 }, delivered: { wood: 1 }, durationSeconds: 3600, startedAt: T0, endsAt: T0 + 3600_000, remainingMs: null }],
      },
    } as typeof hall
    const withPlan = { ...base, buildings: base.buildings.map((b) => (b.id === hall.id ? running : b)) }
    const res = spendCityCashSpeedup(withPlan, hall.id, T0 + 1000, undefined, { kind: "plan" })
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.state.buildings.find((b) => b.id === hall.id)!.plan!.stages[0]!.endsAt).toBe(T0 + 1000)
    expect(res.state.cityCash).toBeLessThan(50)
    const none = spendCityCashSpeedup(base, hall.id, T0 + 1000, undefined, { kind: "job", jobId: "nope" })
    expect(none.ok).toBe(false)
  })
})
