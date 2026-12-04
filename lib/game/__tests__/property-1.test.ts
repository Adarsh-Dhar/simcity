// Feature: simcity-buildit-parity, Property 1: Placement respects locked plots
// **Validates: Requirements 1.2**
import { describe, expect, it } from "vitest"
import fc from "fast-check"
import { BUILDINGS, BUILDING_BY_ID, BUILD_MARGIN, GRID, PLOTS } from "../config"
import { footprintTiles, moveBuilding, placeBuilding, snapRequest } from "../engine"
import { specializationFor } from "../specializations"
import { plotIdForTile } from "../plots"
import type { CityState } from "../types"
import { BASE_TIME, arbRotation, freshCity } from "../test-utils"

// Retired buildings are rejected with `locked` as well. Seasonal buildings are also `locked` outside the
// Festival_Season window (buildit-mechanics-parity-rebuild Req 13.12), which festival tests cover, so they are excluded here.
// `maxis_manor` is excluded too: it is purchase-gated (SimCash + completed Vu Tower) and can return `locked`
// before the plot check runs, so "locked iff a locked plot is touched" does not hold for it. Its gated
// placement is covered by __tests__/maxis-manor-placement.test.ts.
// Buildings with a structured `unlockCondition` (Airport deliveries, region ownership, NeoMall) are
// excluded for the same reason: their `locked` result does not depend on the plot. Their gating is
// covered by the unlock-condition tests.
// Hot_Spots are excluded too: they charge the native region's Regional_Currency (`regionalCost`),
// not Simoleons, so `unaffordable` can precede the plot check for them.
const PLACEABLE = BUILDINGS.filter(
  (b) => !b.fixed && !b.retired && !b.seasonal && !b.unlockCondition && b.id !== "city_hall" && b.id !== "maxis_manor" && !specializationFor(b.id)?.def.hotSpot,
).map((b) => b.id)
const MAX_LEVEL = Math.max(...BUILDINGS.map((b) => b.unlockLevel))

/** Tops up level and funds so the plot lock is the only check that can say "locked". */
function enriched(city: CityState): CityState {
  const inventory = Object.fromEntries(Object.keys(city.inventory).map((k) => [k, 100_000])) as CityState["inventory"]
  return { ...city, level: MAX_LEVEL, simoleons: 10_000_000, population: 1_000_000, inventory }
}

function mustPlace(city: CityState, type: string, x: number, y: number): CityState {
  const res = placeBuilding(enriched(city), { type, x, y, rotation: 0 }, BASE_TIME)
  if (!res.ok) throw new Error(`placing ${type} at ${x},${y} failed: ${res.error.message}`)
  return res.state
}

// City Hall, a road along row 14 and a movable warehouse, all inside the starting plots.
const BASE: CityState = (() => {
  let city = mustPlace({ ...freshCity("p1", BASE_TIME), buildings: [] }, "city_hall", 18, 10)
  for (let x = 8; x <= 30; x += 2) city = mustPlace(city, "dirt_road", x, 14)
  return mustPlace(city, "warehouse", 8, 16)
})()
const MOVABLE_ID = BASE.buildings.find((b) => b.type === "warehouse")!.id

const arbUnlocked = fc.subarray(PLOTS.map((p) => p.id))
const arbCoord = fc.integer({ min: 0, max: GRID.width - 1 })
const inBuildArea = (t: { x: number; y: number }) =>
  t.x >= BUILD_MARGIN && t.y >= BUILD_MARGIN && t.x < GRID.width - BUILD_MARGIN && t.y < GRID.height - BUILD_MARGIN

describe("Property 1: Placement respects locked plots", () => {
  it("placing is rejected with `locked` and leaves the city unchanged iff a footprint tile is on a locked plot", () => {
    fc.assert(
      fc.property(arbUnlocked, fc.constantFrom(...PLACEABLE), arbCoord, arbCoord, arbRotation, (unlocked, type, x, y, rotation) => {
        const city = enriched({ ...BASE, unlockedPlots: unlocked })
        const before = structuredClone(city)
        const req = snapRequest({ type, x, y, rotation })
        const tiles = footprintTiles(BUILDING_BY_ID.get(type)!, req.x, req.y, rotation)
        const res = placeBuilding(city, { type, x, y, rotation }, BASE_TIME)

        expect(city).toEqual(before)
        if (!tiles.every(inBuildArea)) return // out_of_bounds takes precedence over the plot check
        const touchesLocked = tiles.some((t) => !unlocked.includes(plotIdForTile(t.x, t.y)))
        if (touchesLocked) {
          expect(res.ok).toBe(false)
          if (!res.ok) expect(res.error.code).toBe("locked")
        } else if (!res.ok) {
          expect(res.error.code).not.toBe("locked")
        }
      }),
      { numRuns: 200 },
    )
  })

  it("moving is rejected with `locked` and leaves the city unchanged iff a footprint tile is on a locked plot", () => {
    fc.assert(
      fc.property(arbUnlocked, arbCoord, arbCoord, arbRotation, (unlocked, x, y, rotation) => {
        const city = enriched({ ...BASE, unlockedPlots: unlocked })
        const before = structuredClone(city)
        const tiles = footprintTiles(BUILDING_BY_ID.get("warehouse")!, x, y, rotation)
        const res = moveBuilding(city, MOVABLE_ID, x, y, rotation, BASE_TIME)

        expect(city).toEqual(before)
        if (!tiles.every(inBuildArea)) return
        const touchesLocked = tiles.some((t) => !unlocked.includes(plotIdForTile(t.x, t.y)))
        if (touchesLocked) {
          expect(res.ok).toBe(false)
          if (!res.ok) expect(res.error.code).toBe("locked")
        } else if (!res.ok) {
          expect(res.error.code).not.toBe("locked")
        }
      }),
      { numRuns: 200 },
    )
  })
})
