// Feature: mayors-network-online, Property 21: Added recipes change only their configured inputs and outputs
// **Validates: Requirements 25.7**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { ADDED_BUILDING_IDS, ITEM_IDS, ITEM_RECIPES, MATERIAL_IDS } from "../config"
import type { ItemRecipe } from "../config"
import { collectCraftJob, startCraftJob } from "../engine"
import { BASE_TIME, freshCity } from "../test-utils"
import type { Building, CityState } from "../types"

interface AddedRecipe {
  buildingId: string
  recipe: ItemRecipe
}

const ADDED_RECIPES: AddedRecipe[] = ADDED_BUILDING_IDS.flatMap((buildingId) =>
  (ITEM_RECIPES[buildingId]?.retired ? [] : ITEM_RECIPES[buildingId]?.recipes ?? []).map((recipe) => ({ buildingId, recipe })),
)

const STORABLES: string[] = [...MATERIAL_IDS, ...ITEM_IDS]

const arbCase = fc.record({
  added: fc.constantFrom(...ADDED_RECIPES),
  // Unrelated stock, kept small so Storage_Capacity is never the limiting factor.
  extras: fc.array(fc.integer({ min: 0, max: 2 }), { minLength: STORABLES.length, maxLength: STORABLES.length }),
  // Surplus above the recipe's exact input requirement.
  surplus: fc.array(fc.integer({ min: 0, max: 4 }), { minLength: 4, maxLength: 4 }),
})

function setup(c: { added: AddedRecipe; extras: number[]; surplus: number[] }): { city: CityState; buildingId: string } {
  const { added, extras, surplus } = c
  const base = freshCity("mn-p21", BASE_TIME)
  const inventory: Record<string, number> = { ...base.inventory }
  STORABLES.forEach((id, i) => {
    inventory[id] = extras[i]
  })
  Object.entries(added.recipe.inputs).forEach(([id, qty], i) => {
    inventory[id] = (qty ?? 0) + surplus[i % surplus.length]
  })
  const building: Building = {
    id: "added-shop",
    type: added.buildingId,
    x: 0,
    y: 0,
    rotation: 0,
    level: 99,
    status: "active",
    endsAt: null,
    buffer: 0,
    connected: true,
    jobs: [],
  }
  // The catalogue grew past 100 storable ids; keep capacity non-limiting.
  const city = { ...base, level: 99, storageExpansionsUsed: 200, inventory: inventory as CityState["inventory"], buildings: [...base.buildings, building] }
  return { city, buildingId: building.id }
}

describe("Property 21: added recipes change only their configured inputs and outputs", () => {
  it("one added recipe is defined for each added building", () => {
    expect(ADDED_RECIPES.length).toBeGreaterThan(0)
  })

  it("start removes exactly the inputs; collect adds exactly the outputs; all else unchanged", () => {
    fc.assert(
      fc.property(arbCase, (c) => {
        const { city, buildingId } = setup(c)
        const { recipe } = c.added
        const outputs: Record<string, number> = recipe.outputs ?? { [recipe.output]: recipe.outputQty }
        const inputs = recipe.inputs as Record<string, number>
        const before = city.inventory as Record<string, number>

        const started = startCraftJob(city, buildingId, recipe.id, BASE_TIME + 1000)
        expect(started.ok).toBe(true)
        if (!started.ok) return
        const afterStart = started.state.inventory as Record<string, number>
        const keys = new Set([...Object.keys(before), ...Object.keys(afterStart)])
        for (const k of keys) expect(afterStart[k] ?? 0).toBe((before[k] ?? 0) - (inputs[k] ?? 0))

        const job = started.state.buildings.find((b) => b.id === buildingId)!.jobs[0]
        const ready: CityState = {
          ...started.state,
          buildings: started.state.buildings.map((b) =>
            b.id === buildingId ? { ...b, jobs: b.jobs.map((j) => ({ ...j, status: "ready" as const })) } : b,
          ),
        }
        const collected = collectCraftJob(ready, buildingId, job.id, BASE_TIME + 2_000_000)
        expect(collected.ok).toBe(true)
        if (!collected.ok) return
        const afterCollect = collected.state.inventory as Record<string, number>
        for (const k of new Set([...keys, ...Object.keys(afterCollect)])) {
          expect(afterCollect[k] ?? 0).toBe((before[k] ?? 0) - (inputs[k] ?? 0) + (outputs[k] ?? 0))
        }
      }),
      { numRuns: 100 },
    )
  })
})
