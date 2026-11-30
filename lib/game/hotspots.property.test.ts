import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { createInitialCity } from "./engine"
import { HOT_SPOT_MAX_LEVEL, HOT_SPOT_NATIVE_REGIONS, HOT_SPOT_ROSTER, HOT_SPOT_UPGRADE_COST_BY_LEVEL } from "./hotspots.catalogue"
import { hotSpotPlacementAllowed, hotSpotUpgradeCost, upgradeHotSpot } from "./hotspots"
import type { Building } from "./types"

// Feature: buildit-mechanics-parity-rebuild, Property 1: Purchases and upgrades are all-or-nothing
// **Validates: Requirements 16.2, 16.3, 16.4, 16.5**

const TYPES = Object.keys(HOT_SPOT_NATIVE_REGIONS)
const REGIONS = ["green_valley", "cactus_canyon", "limestone_cliffs", "frosty_fjords", "sunny_isles"]

function cityWith(type: string, level: number, balances: Record<string, number>) {
  const base = createInitialCity("hotspot-prop", 0)
  const building = { id: "hs1", type, x: 0, y: 0, level, builtAt: 0 } as unknown as Building
  // Enough residents to satisfy every specialization's Hot_Spot population gate.
  const home = { id: "home", type: "cottage", x: 8, y: 0, level: 1, residents: 2_000_000 } as unknown as Building
  return { ...base, buildings: [...base.buildings, building, home], regionalCurrency: balances }
}

function wideFor(type: string): boolean {
  const entry = HOT_SPOT_ROSTER.find((h) => h.id === type)
  return entry !== undefined && entry.width * entry.height === 6
}

const balancesArb = fc.record({
  green_valley: fc.integer({ min: 0, max: 30000 }),
  cactus_canyon: fc.integer({ min: 0, max: 30000 }),
  limestone_cliffs: fc.integer({ min: 0, max: 30000 }),
  frosty_fjords: fc.integer({ min: 0, max: 30000 }),
  sunny_isles: fc.integer({ min: 0, max: 30000 }),
})

describe("Property 1: Hot Spot upgrade and placement are all-or-nothing", () => {
  it("upgrade succeeds iff native currency suffices and level < max; otherwise state is unchanged", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...TYPES),
        fc.integer({ min: 1, max: HOT_SPOT_MAX_LEVEL }),
        balancesArb,
        (type, level, balances) => {
          const native = HOT_SPOT_NATIVE_REGIONS[type]
          const city = cityWith(type, level, balances)
          const before = JSON.parse(JSON.stringify(city))
          const cost = hotSpotUpgradeCost(level, wideFor(type))
          const res = upgradeHotSpot(city, "hs1", 0)
          expect(city).toEqual(before)
          const shouldSucceed = level < HOT_SPOT_MAX_LEVEL && balances[native as keyof typeof balances] >= cost
          expect(res.ok).toBe(shouldSucceed)
          if (res.ok) {
            expect(res.state.buildings.find((b) => b.id === "hs1")?.level).toBe(level + 1)
            const after = res.state.regionalCurrency ?? {}
            for (const r of REGIONS) {
              const expected = r === native ? balances[r as keyof typeof balances] - cost : balances[r as keyof typeof balances]
              expect(after[r]).toBe(expected)
            }
          } else {
            expect(res.error.code).toBe(level >= HOT_SPOT_MAX_LEVEL ? "max_level" : "unaffordable")
          }
        },
      ),
      { numRuns: 150 },
    )
  })

  it("native_only placement is allowed only in the native region; any_region always allows", () => {
    fc.assert(
      fc.property(fc.constantFrom(...TYPES), fc.option(fc.constantFrom(...REGIONS), { nil: undefined }), (type, region) => {
        const native = HOT_SPOT_NATIVE_REGIONS[type]
        expect(hotSpotPlacementAllowed(type, region, "native_only")).toBe(region === native)
        expect(hotSpotPlacementAllowed(type, region, "any_region")).toBe(true)
        expect(hotSpotPlacementAllowed("not_a_hot_spot", region, "native_only")).toBe(true)
      }),
      { numRuns: 100 },
    )
  })

  it("cost table is positive", () => {
    expect(HOT_SPOT_UPGRADE_COST_BY_LEVEL.every((c) => c >= 1)).toBe(true)
  })
})
