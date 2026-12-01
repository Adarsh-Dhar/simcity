// Feature: simcity-buildit-parity, Property 13: Warehouse capacity increases by exactly the configured amount
// **Validates: Requirements 5.3**
import { describe, expect, it } from "vitest"
import fc from "fast-check"
import { BUILDING_BY_ID, STORAGE } from "../config"
import { placeBuilding, settle, storageCapacity } from "../engine"
import type { CityState } from "../types"
import { BASE_TIME, arbRotation, freshCity } from "../test-utils"

const WAREHOUSE = BUILDING_BY_ID.get("warehouse")!
const BUILD_MS = WAREHOUSE.buildSeconds * 1000
// Layout stays inside the starting (unlocked) plots, tiles 8..31 on both axes.
const ROAD_Y = 14
/** Warehouse slots (4x4) on row y=16, directly below the road on row y=14. */
const SLOTS = Array.from({ length: 6 }, (_, i) => ({ x: 8 + i * 4, y: 16 }))

/** Tops up level and resources so placement is only gated by geometry. */
function enriched(city: CityState): CityState {
  return {
    ...city,
    level: Math.max(city.level, WAREHOUSE.unlockLevel),
    simoleons: Math.max(city.simoleons, 100_000),
    inventory: { ...city.inventory, planks: Math.max(city.inventory.planks, 1000) },
  }
}

function mustPlace(city: CityState, type: string, x: number, y: number, now: number, rotation: 0 | 1 | 2 | 3 = 0): CityState {
  const res = placeBuilding(enriched(city), { type, x, y, rotation }, now)
  if (!res.ok) throw new Error(`placing ${type} at ${x},${y} failed: ${res.error.message}`)
  return res.state
}

/** City Hall plus a road along row 8, so every slot in SLOTS touches the connected network. */
function roadedCity(now: number): CityState {
  let city = mustPlace({ ...freshCity("p13", now), buildings: [] }, "city_hall", 18, 10, now)
  for (let x = 8; x <= 30; x += 2) city = mustPlace(city, "dirt_road", x, ROAD_Y, now)
  return settle(city, now + 1000).state
}

const ROADED = roadedCity(BASE_TIME)
const START = BASE_TIME + 1000

describe("Property 13: Warehouse capacity increases by exactly the configured amount", () => {
  it("each finished Warehouse adds exactly its configured storageCapacity to Storage_Capacity", () => {
    fc.assert(
      fc.property(
        // Distinct slots for pre-existing warehouses, then one more for the new placement.
        fc.uniqueArray(fc.integer({ min: 0, max: SLOTS.length - 1 }), { minLength: 1, maxLength: 6 }),
        // Whether each pre-existing warehouse has finished construction before the new one is placed.
        fc.array(fc.boolean(), { minLength: 6, maxLength: 6 }),
        arbRotation,
        (slotIdx, finishedFlags, rotation) => {
          const [newSlot, ...existingSlots] = slotIdx.map((i) => SLOTS[i])

          // Pre-existing warehouses: finished ones are placed long enough before `now` to complete.
          let city = ROADED
          let now = START
          existingSlots.forEach((s, i) => {
            const at = finishedFlags[i] ? START : START + 2 * BUILD_MS
            city = mustPlace(city, "warehouse", s.x, s.y, at)
          })
          now = START + 2 * BUILD_MS + 1
          city = settle(city, now).state

          const finishedBefore = city.buildings.filter((b) => b.type === "warehouse" && b.status === "active").length
          expect(storageCapacity(city)).toBe(STORAGE.startingCapacity + finishedBefore * WAREHOUSE.storageCapacity!)

          // Placement: no capacity while under construction.
          const placed = mustPlace(city, "warehouse", newSlot.x, newSlot.y, now, rotation)
          expect(storageCapacity(placed)).toBe(storageCapacity(city))

          // Completion: let every warehouse finish, then compare with the same city without the new one.
          const done = now + BUILD_MS + 1
          const withNew = settle(placed, done).state
          const without = settle(city, done).state
          expect(storageCapacity(withNew) - storageCapacity(without)).toBe(WAREHOUSE.storageCapacity)
        },
      ),
      { numRuns: 100 },
    )
  }, 120_000)
})
