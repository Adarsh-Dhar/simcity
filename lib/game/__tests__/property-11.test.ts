// Feature: simcity-buildit-parity, Property 11 (updated for the supply-data
// correction): settling a commercial city produces NO recurring resident-sale
// income. The invented radius-based sales simulator was removed; commercial
// outputs are sold via Trade Depot, Global Trade HQ, Citizen Deal bubbles and
// cargo shipments instead (data_claude/2/DEVIN_HANDOFF.md).
// **Validates: Requirements 4.11, 4.12**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { placeBuilding, settle, startCraftJob } from "../engine"
import type { CityState } from "../types"
import { BASE_TIME, freshCity } from "../test-utils"

function mustPlace(city: CityState, type: string, x: number, y: number): CityState {
  const rich: CityState = { ...city, level: 99, simoleons: 1_000_000, inventory: { ...city.inventory, planks: 1000 } }
  const res = placeBuilding(rich, { type, x, y, rotation: 0 }, BASE_TIME)
  if (!res.ok) throw new Error(`placing ${type} failed: ${res.error.message}`)
  return res.state
}

function build(residents: number | null): CityState {
  let city = mustPlace({ ...freshCity("p11", BASE_TIME), buildings: [] }, "city_hall", 18, 10)
  for (let x = 8; x <= 30; x += 2) city = mustPlace(city, "dirt_road", x, 14)
  city = mustPlace(city, "building_supplies_store", 8, 16)
  if (residents !== null) city = mustPlace(city, "cottage", 12, 16)
  city = {
    ...city,
    level: 10,
    inventory: { ...city.inventory, planks: 0, wood: 10, metal: 10 },
    buildings: city.buildings.map((b) => {
      const { plan: _plan, ...rest } = b
      return { ...rest, status: "active" as const, endsAt: null, ...(b.type === "cottage" ? { residents: residents ?? 0 } : {}) }
    }),
  }
  const storeId = city.buildings.find((b) => b.type === "building_supplies_store")!.id
  const settled = settle(city, BASE_TIME + 1000).state
  const started = startCraftJob(settled, storeId, "planks", BASE_TIME + 2000)
  if (!started.ok) throw new Error("start failed")
  return started.state
}

describe("Property 11: no recurring resident-sale income from commercial buildings", () => {
  it("settling never grants sale income regardless of residents in radius", () => {
    fc.assert(
      fc.property(
        fc.oneof(fc.constant(null), fc.constant(0), fc.integer({ min: 40, max: 60 })),
        fc.integer({ min: 6, max: 20 }),
        (residents, hours) => {
          const city = build(residents)
          const after = settle(city, BASE_TIME + 2000 + hours * 3600_000).state
          // No ledger entry may come from the removed resident-sales path.
          expect(after.ledger.filter((e) => e.kind === "sale")).toHaveLength(0)
          // Legacy salesCarry state is inert: it must not grow or pay out.
          for (const b of after.buildings) {
            if (b.type === "building_supplies_store") expect(b.salesCarry ?? 0).toBe(0)
          }
        },
      ),
      { numRuns: 100 },
    )
  })
})
