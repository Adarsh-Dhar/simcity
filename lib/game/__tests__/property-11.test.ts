// Feature: simcity-buildit-parity, Property 11: Commercial sales income is gated by in-radius Population
// **Validates: Requirements 4.11, 4.12**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { CRAFTING, ITEM_SALE_PRICES } from "../config"
import { placeBuilding, settle, startCraftJob } from "../engine"
import type { CityState } from "../types"
import { BASE_TIME, freshCity } from "../test-utils"

function mustPlace(city: CityState, type: string, x: number, y: number): CityState {
  const rich: CityState = { ...city, level: 99, simoleons: 1_000_000, inventory: { ...city.inventory, planks: 1000 } }
  const res = placeBuilding(rich, { type, x, y, rotation: 0 }, BASE_TIME)
  if (!res.ok) throw new Error(`placing ${type} failed: ${res.error.message}`)
  return res.state
}

function build(residents: number | null): { city: CityState; storeId: string } {
  let city = mustPlace(freshCity("p11", BASE_TIME), "city_hall", 18, 10)
  for (let x = 8; x <= 30; x += 2) city = mustPlace(city, "dirt_road", x, 14)
  city = mustPlace(city, "hardware_store", 8, 16)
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
  const storeId = city.buildings.find((b) => b.type === "hardware_store")!.id
  const settled = settle(city, BASE_TIME + 1000).state
  const started = startCraftJob(settled, storeId, "craft_planks", BASE_TIME + 2000)
  if (!started.ok) throw new Error("start failed")
  return { city: started.state, storeId }
}

describe("Property 11: commercial sales gated by in-radius Population", () => {
  it("earns sale income only when residents are in radius, one ledger entry per batch at the Config price", () => {
    fc.assert(
      fc.property(
        fc.oneof(fc.constant(null), fc.constant(0), fc.integer({ min: 40, max: 60 })),
        fc.integer({ min: 6, max: 20 }),
        (residents, hours) => {
          const { city } = build(residents)
          const after = settle(city, BASE_TIME + 2000 + hours * 3600_000).state
          const sales = after.ledger.filter((e) => e.kind === "sale")
          if (residents === null || residents === 0) {
            expect(sales).toHaveLength(0)
            expect(after.simoleons).toBe(city.simoleons)
          } else {
            expect(sales.length).toBeGreaterThan(0)
            const batch = CRAFTING.saleBatchUnits * ITEM_SALE_PRICES.planks
            for (const e of sales) expect(e.delta).toBe(batch)
            expect(after.simoleons - city.simoleons).toBeGreaterThanOrEqual(sales.length * batch)
          }
        },
      ),
      { numRuns: 100 },
    )
  })
})
