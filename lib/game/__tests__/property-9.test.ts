// Feature: simcity-buildit-parity, Property 9: Job cancellation refunds exactly the configured fraction
// **Validates: Requirements 3.10, 4.9**
import { describe, expect, it } from "vitest"
import fc from "fast-check"
import { FACTORY_RECIPES, ITEM_RECIPES, JOBS } from "../config"
import { cancelCraftJob, cancelFactoryJob, startCraftJob, startFactoryJob } from "../engine"
import { BASE_TIME, freshCity } from "../test-utils"
import type { Building, CityState } from "../types"

const FACTORY_IDS = Object.keys(FACTORY_RECIPES)
const SHOPS = Object.entries(ITEM_RECIPES).filter(([, d]) => !d.retired).flatMap(([type, def]) => def.recipes.map((r) => ({ type, recipeId: r.id })))

function cityWith(type: string, extra: Record<string, number>): CityState {
  const base = freshCity("p9", BASE_TIME)
  const b: Building = {
    id: "p9-building",
    type,
    x: 8,
    y: 8,
    rotation: 0,
    level: 99,
    status: "active",
    endsAt: null,
    buffer: 0,
    connected: true,
    jobs: [],
  }
  return { ...base, level: 100, inventory: { ...base.inventory, ...extra }, buildings: [...base.buildings, b] }
}

describe("Property 9: Job cancellation refunds exactly the configured fraction", () => {
  it("cancelling a Raw_Factory job removes it and leaves the inventory unchanged", () => {
    fc.assert(
      fc.property(fc.constantFrom(...FACTORY_IDS), fc.integer({ min: 0, max: 5_000 }), (type, elapsed) => {
        const city = cityWith(type, {})
        const recipe = FACTORY_RECIPES[type].recipes[0]
        const started = startFactoryJob(city, "p9-building", recipe.id, BASE_TIME)
        expect(started.ok).toBe(true)
        if (!started.ok) return
        const jobId = started.state.buildings.find((b) => b.id === "p9-building")!.jobs[0].id
        const res = cancelFactoryJob(started.state, "p9-building", jobId, BASE_TIME + elapsed)
        expect(res.ok).toBe(true)
        if (!res.ok) return
        expect(res.state.buildings.find((b) => b.id === "p9-building")!.jobs).toHaveLength(0)
        expect(res.state.inventory).toEqual(started.state.inventory)
        expect(res.state.xp).toBe(started.state.xp)
      }),
      { numRuns: 100 },
    )
  })

  it("cancelling a craft job refunds floor(input * fraction) of each input and awards no XP", () => {
    fc.assert(
      fc.property(fc.constantFrom(...SHOPS), fc.integer({ min: 0, max: 5 }), (shop, extra) => {
        const recipe = ITEM_RECIPES[shop.type].recipes.find((r) => r.id === shop.recipeId)!
        const stock: Record<string, number> = {}
        for (const [id, qty] of Object.entries(recipe.inputs)) stock[id] = (qty as number) + extra
        const city = cityWith(shop.type, stock)
        const started = startCraftJob(city, "p9-building", recipe.id, BASE_TIME)
        expect(started.ok).toBe(true)
        if (!started.ok) return
        const job = started.state.buildings.find((b) => b.id === "p9-building")!.jobs[0]
        const res = cancelCraftJob(started.state, "p9-building", job.id, BASE_TIME + 1)
        expect(res.ok).toBe(true)
        if (!res.ok) return
        expect(res.state.buildings.find((b) => b.id === "p9-building")!.jobs).toHaveLength(0)
        for (const [id, qty] of Object.entries(recipe.inputs) as [string, number][]) {
          const key = id as keyof typeof started.state.inventory
          const refund = qty > 0 ? Math.floor(qty * JOBS.cancelRefundFraction) : 0
          expect(res.state.inventory[key]).toBe((started.state.inventory[key] ?? 0) + refund)
        }
        expect(res.state.xp).toBe(started.state.xp)
        expect(res.state.level).toBe(started.state.level)
      }),
      { numRuns: 100 },
    )
  })
})
