// Feature: simcity-buildit-parity, Property 65: Idempotency keys suppress re-application of an action
// **Validates: Requirements 18.6**
import { describe, expect, it } from "vitest"
import fc from "fast-check"
import { ACHIEVEMENTS, FACTORY_RECIPES, ITEM_RECIPES, PLOTS, SPECIAL_ITEM_IDS } from "../config"
import {
  deliverMaterial,
  discardItem,
  expandPlot,
  placeBuilding,
  requestResidentialUpgrade,
  startCraftJob,
  startFactoryJob,
} from "../engine"
import { claimAchievementTier } from "../achievements"
import { createListing } from "../trade"
import type { ActionResult, CityState, StorableId } from "../types"
import { BASE_TIME, arbTimestamp, freshCity } from "../test-utils"

function mustPlace(city: CityState, type: string, x: number, y: number): CityState {
  const rich: CityState = { ...city, level: 99, simoleons: 1_000_000, population: 100_000, inventory: { ...city.inventory, planks: 1000 } }
  const res = placeBuilding(rich, { type, x, y, rotation: 0 }, BASE_TIME)
  if (!res.ok) throw new Error(`placing ${type} failed: ${res.error.message}`)
  return res.state
}

/** City with a factory, a shop, a depot and a zoned residential building with an upgrade plan. */
function fixture(): CityState {
  let city = mustPlace({ ...freshCity("p65", BASE_TIME), buildings: [] }, "city_hall", 18, 10)
  for (let x = 8; x <= 30; x += 2) city = mustPlace(city, "dirt_road", x, 14)
  city = mustPlace(city, "hardware_store", 8, 16)
  city = mustPlace(city, "metal_factory", 20, 16)
  city = mustPlace(city, "trade_depot", 24, 16)
  const zoneBefore = city
  city = mustPlace(city, "residential_zone", 12, 16)
  const zone = city.buildings.find((b) => !zoneBefore.buildings.some((o) => o.id === b.id))!
  const up = requestResidentialUpgrade(city, zone.id, BASE_TIME)
  if (!up.ok) throw new Error(`upgrade request failed: ${JSON.stringify(up)}`)
  city = up.state
  return {
    ...city,
    level: 50,
    buildings: city.buildings.map((b) => (b.id === zone.id ? b : { ...b, status: "active" as const, endsAt: null })),
  }
}

const keyArb = fc.string({ minLength: 1, maxLength: 12 }).map((s) => `k-${s}`)

/** Applies the same action twice with the same key and checks the second application changes nothing. */
function expectIdempotent(city: CityState, run: (c: CityState, key: string) => ActionResult, key: string): boolean {
  const first = run(city, key)
  if (!first.ok) return false
  const second = run(first.state, key)
  expect(second.ok).toBe(true)
  if (second.ok) expect(second.state).toEqual(first.state)
  return true
}

describe("Property 65: Idempotency keys suppress re-application of an action", () => {
  const base = fixture()
  const factory = base.buildings.find((b) => b.type === "metal_factory")!
  const shop = base.buildings.find((b) => b.type === "hardware_store")!
  const depot = base.buildings.find((b) => b.type === "trade_depot")!
  const zone = base.buildings.find((b) => b.type === "residential_zone")!
  const factoryRecipes = FACTORY_RECIPES.metal_factory.recipes.filter((r) => r.unlockLevel <= 50)
  const craftRecipes = ITEM_RECIPES.hardware_store.recipes.filter((r) => r.unlockLevel <= 50)
  const planStage = zone.plan!.stages[0]
  const planMaterials = Object.keys(planStage.materials) as StorableId[]
  const locked = PLOTS.filter((p) => !p.startsUnlocked).map((p) => p.id)
  const ach = ACHIEVEMENTS[0]

  it("a repeated key re-applies nothing for expandPlot, deliverMaterial, jobs, listings, discard and claims", () => {
    let applied = 0
    fc.assert(
      fc.property(
        keyArb,
        arbTimestamp,
        fc.integer({ min: 1, max: 5 }),
        fc.nat(1000),
        fc.nat(1000),
        (key, now, qty, pickA, pickB) => {
          const rich: CityState = {
            ...base,
            inventory: { ...base.inventory, wood: 500, metal: 500, planks: 500, nails: 500 } as CityState["inventory"],
            specialItems: Object.fromEntries(SPECIAL_ITEM_IDS.map((id) => [id, 20])) as CityState["specialItems"],
            achievements: { ...base.achievements, [ach.id]: { ...(base.achievements[ach.id] ?? { claimedTiers: [] }), metric: ach.tiers[0], claimedTiers: [] } },
          }
          const t = Math.max(now, BASE_TIME + 1000)

          const material = planMaterials[pickA % planMaterials.length]
          const inv = { ...rich.inventory, [material]: 500 }
          const stocked: CityState = { ...rich, inventory: inv }

          const checks: [string, (c: CityState, k: string) => ActionResult][] = [
            ["expandPlot", (c, k) => {
              for (const id of locked) {
                const r = expandPlot(c, id, t, k)
                if (r.ok) return r
              }
              return expandPlot(c, locked[0], t, k)
            }],
            ["deliverMaterial", (c, k) => deliverMaterial(c, zone.id, material, qty, t, k)],
            ["startFactoryJob", (c, k) => startFactoryJob(c, factory.id, factoryRecipes[pickA % factoryRecipes.length].id, t, k)],
            ["startCraftJob", (c, k) => startCraftJob(c, shop.id, craftRecipes[pickB % craftRecipes.length].id, t, k)],
            ["createListing", (c, k) => createListing(c, depot.id, "wood" as never, qty, 10, t, k)],
            ["discardItem", (c, k) => discardItem(c, "wood" as never, qty, t, k)],
            ["claimAchievementTier", (c, k) => claimAchievementTier(c, ach.id, 0, t, k)],
          ]
          for (const [, run] of checks) {
            if (expectIdempotent(stocked, run, key)) applied++
          }
        },
      ),
      { numRuns: 100 },
    )
    // Guard against vacuous passes: most actions must actually have been applied.
    expect(applied).toBeGreaterThan(100 * 4)
  })
})
