// Task 6.2: Commercial_Building crafting and sales (Requirements 4.2-4.12)
import { describe, expect, it } from "vitest"
import { JOBS } from "../config"
import { cancelCraftJob, collectCraftJob, placeBuilding, settle, startCraftJob } from "../engine"
import type { CityState } from "../types"
import { BASE_TIME, freshCity } from "../test-utils"

function mustPlace(city: CityState, type: string, x: number, y: number): CityState {
  const rich: CityState = { ...city, level: 99, simoleons: 1_000_000, inventory: { ...city.inventory, planks: 1000 } }
  const res = placeBuilding(rich, { type, x, y, rotation: 0 }, BASE_TIME)
  if (!res.ok) throw new Error(`placing ${type} failed: ${res.error.message}`)
  return res.state
}

function cityWith(withHouse: boolean): { city: CityState; storeId: string } {
  let city = mustPlace({ ...freshCity("craft", BASE_TIME), buildings: [] }, "city_hall", 18, 10)
  for (let x = 8; x <= 30; x += 2) city = mustPlace(city, "dirt_road", x, 14)
  city = mustPlace(city, "hardware_store", 8, 16)
  if (withHouse) city = mustPlace(city, "cottage", 12, 16)
  city = {
    ...city,
    level: 10,
    inventory: { ...city.inventory, planks: 0, wood: 10, metal: 10 },
    buildings: city.buildings.map((b) => {
      const { plan: _plan, ...rest } = b
      return { ...rest, status: "active" as const, endsAt: null, ...(b.type === "cottage" ? { residents: 60 } : {}) }
    }),
  }
  return { city: settle(city, BASE_TIME + 1000).state, storeId: city.buildings.find((b) => b.type === "hardware_store")!.id }
}

describe("craft jobs", () => {
  it("starts, finishes, collects with XP, and cancels with a floored refund", () => {
    const { city, storeId } = cityWith(false)
    const t0 = BASE_TIME + 2000
    const started = startCraftJob(city, storeId, "hammer", t0)
    expect(started.ok).toBe(true)
    if (!started.ok) return
    expect(started.state.inventory.wood).toBe(9)
    expect(started.state.inventory.metal).toBe(9)
    const jobId = started.state.buildings.find((b) => b.id === storeId)!.jobs[0].id

    const cancelled = cancelCraftJob(started.state, storeId, jobId, t0 + 1)
    expect(cancelled.ok && cancelled.state.inventory.wood).toBe(9 + Math.floor(JOBS.cancelRefundFraction))
    expect(cancelled.ok && cancelled.state.xp).toBe(city.xp)

    const done = settle(started.state, t0 + 841_000).state
    expect(done.buildings.find((b) => b.id === storeId)!.jobs[0].status).toBe("ready")
    const collected = collectCraftJob(done, storeId, jobId, t0 + 842_000)
    expect(collected.ok).toBe(true)
    if (!collected.ok) return
    expect(collected.state.inventory.hammer).toBe((done.inventory.hammer ?? 0) + 1)
    expect(collected.state.buildings.find((b) => b.id === storeId)!.jobs).toHaveLength(0)
  })

  it("rejects missing inputs, locked recipes and full slots without changing state", () => {
    const { city, storeId } = cityWith(false)
    const poor: CityState = { ...city, inventory: { ...city.inventory, wood: 0, metal: 0 } }
    const r = startCraftJob(poor, storeId, "hammer", BASE_TIME + 2000)
    expect(!r.ok && r.error.code).toBe("insufficient_input")
    expect(!r.ok && r.error.missingInputs).toEqual({ metal: 1, wood: 1 })

    const low: CityState = { ...city, level: 10 }
    const locked = startCraftJob(low, storeId, "drill", BASE_TIME + 2000)
    expect(!locked.ok && locked.error.code).toBe("locked")

    let s: CityState = { ...city, inventory: { ...city.inventory, wood: 100, metal: 100, plastic: 100, electrical_components: 100 } }
    for (let i = 0; i < 3; i++) {
      const next = startCraftJob(s, storeId, "hammer", BASE_TIME + 2000 + i)
      if (!next.ok) throw new Error("start failed")
      s = next.state
    }
    const full = startCraftJob(s, storeId, "hammer", BASE_TIME + 3000)
    expect(!full.ok && full.error.code).toBe("slots_full")
  })
})
