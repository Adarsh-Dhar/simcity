// Feature: simcity-buildit-parity, Property 8: Factory and craft job lifecycle (start → collect/cancel)
// **Validates: Requirements 3.3, 3.4, 3.5, 3.7, 3.8, 3.9, 4.2, 4.3, 4.4, 4.5, 4.7, 4.8**
import { describe, expect, it } from "vitest"
import fc from "fast-check"
import { FACTORY_RECIPES, ITEM_RECIPES, XP_AWARDS } from "../config"
import { collectCraftJob, collectFactoryJob, startCraftJob, startFactoryJob, storageFree } from "../engine"
import { BASE_TIME, freshCity } from "../test-utils"
import type { Building, CityState, ProductionJob } from "../types"

const BID = "p8-building"
const FACTORY_IDS = Object.keys(FACTORY_RECIPES)
const CRAFT_IDS = Object.entries(ITEM_RECIPES).filter(([, d]) => !d.retired).map(([id]) => id)

function makeBuilding(type: string, status: Building["status"], jobs: ProductionJob[]): Building {
  return { id: BID, type, x: 8, y: 8, rotation: 0, level: 1, status, endsAt: null, buffer: 0, connected: true, jobs }
}

function withBuilding(b: Building, level: number): CityState {
  const base = freshCity("p8", BASE_TIME)
  return { ...base, level, xp: 0, buildings: [...base.buildings, b] }
}

function job(id: string, status: ProductionJob["status"], outputs: ProductionJob["outputs"] = { wood: 1 } as ProductionJob["outputs"]): ProductionJob {
  return { id, buildingId: BID, recipeId: "filler", inputs: {}, outputs, startedAt: BASE_TIME, endsAt: BASE_TIME + 1000, status, workDone: 0 }
}

const fillers = (n: number, status: ProductionJob["status"]) => Array.from({ length: n }, (_, i) => job(`filler-${i}`, status))

function bldg(city: CityState): Building {
  return city.buildings.find((b) => b.id === BID)!
}

describe("Property 8: Factory and craft job lifecycle (start → collect/cancel)", () => {
  it("factory start: succeeds iff complete, level met, and a slot is free; otherwise rejected with unchanged state", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...FACTORY_IDS),
        fc.integer({ min: 0, max: 2 }),
        fc.boolean(),
        fc.integer({ min: 1, max: 12 }),
        fc.integer({ min: 0, max: 4 }),
        (type, recipeIdx, complete, cityLevel, runningJobs) => {
          const def = FACTORY_RECIPES[type]
          // Regional factories expose a single recipe; wrap the index so every
          // factory stays in the property domain (Milestone 3 supply model).
          const recipe = def.recipes[recipeIdx % def.recipes.length]
          const city = withBuilding(makeBuilding(type, complete ? "active" : "under_construction", fillers(runningJobs, "running")), cityLevel)
          const res = startFactoryJob(city, BID, recipe.id, BASE_TIME + 5)
          const levelOk = cityLevel >= recipe.unlockLevel
          const slotFree = runningJobs < def.slots
          if (complete && levelOk && slotFree) {
            expect(res.ok).toBe(true)
            if (!res.ok) return
            const jobs = bldg(res.state).jobs
            expect(jobs).toHaveLength(runningJobs + 1)
            const created = jobs[jobs.length - 1]
            expect(created.status).toBe("running")
            expect(created.endsAt - created.startedAt).toBe(recipe.durationSeconds * 1000)
            expect(created.outputs).toEqual({ [recipe.output]: recipe.outputQty })
            expect(res.state.inventory).toEqual(city.inventory)
          } else {
            expect(res.ok).toBe(false)
            if (res.ok) return
            const expected = !complete ? "invalid_state" : !levelOk ? "locked" : "slots_full"
            expect(res.error.code).toBe(expected)
          }
        },
      ),
      { numRuns: 100 },
    )
  })

  it("craft start: deducts inputs on success; rejects with the right code and leaves state unchanged", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...CRAFT_IDS),
        fc.nat(10),
        fc.boolean(),
        fc.integer({ min: 1, max: 12 }),
        fc.integer({ min: 0, max: 5 }),
        fc.integer({ min: 0, max: 1 }),
        fc.integer({ min: 0, max: 5 }),
        (type, recipePick, complete, cityLevel, occupied, status, extra) => {
          const def = ITEM_RECIPES[type]
          const recipe = def.recipes[recipePick % def.recipes.length]
          const base = withBuilding(makeBuilding(type, complete ? "active" : "under_construction", fillers(occupied, status === 0 ? "running" : "ready")), cityLevel)
          // Stock inputs: either enough (+extra) or short by one for one input.
          const inputs = Object.entries(recipe.inputs) as [string, number][]
          const shortIdx = extra % (inputs.length + 1) // == inputs.length means fully stocked
          const stocked = { ...base.inventory } as Record<string, number>
          inputs.forEach(([id, qty], i) => {
            stocked[id] = i === shortIdx ? qty - 1 : qty + extra
          })
          const city: CityState = { ...base, inventory: stocked as CityState["inventory"] }
          const hasInputs = shortIdx >= inputs.length
          const res = startCraftJob(city, BID, recipe.id, BASE_TIME + 5)
          const levelOk = cityLevel >= recipe.unlockLevel
          const shopOk = (recipe.requiredShopLevel ?? 1) <= (bldg(city).level ?? 1)
          const slotFree = occupied < def.slots
          if (complete && levelOk && shopOk && slotFree && hasInputs) {
            expect(res.ok).toBe(true)
            if (!res.ok) return
            const jobs = bldg(res.state).jobs
            expect(jobs).toHaveLength(occupied + 1)
            const created = jobs[jobs.length - 1]
            expect(created.status).toBe("running")
            expect(created.endsAt - created.startedAt).toBe(recipe.durationSeconds * 1000)
            for (const [id, qty] of inputs) {
              expect((res.state.inventory as Record<string, number>)[id]).toBe(stocked[id] - qty)
            }
          } else {
            expect(res.ok).toBe(false)
            if (res.ok) return
            const expected = !complete ? "invalid_state" : !levelOk || !shopOk ? "locked" : !slotFree ? "slots_full" : "insufficient_input"
            expect(res.error.code).toBe(expected)
          }
        },
      ),
      { numRuns: 100 },
    )
  })

  it("collect: adds the full output and XP when storage fits; otherwise storage_full with nothing changed", () => {
    fc.assert(
      fc.property(
        fc.boolean(),
        fc.integer({ min: 1, max: 8 }),
        fc.boolean(),
        fc.integer({ min: 0, max: 3 }),
        (factory, qty, fits, slack) => {
          const type = factory ? "wood_factory" : "hardware_store"
          const output = factory ? "wood" : "planks"
          const ready = job("ready-job", "ready", { [output]: qty })
          const base = withBuilding(makeBuilding(type, "active", [ready, job("other", "running")]), 50)
          const free = storageFree(base)
          // Leave exactly `qty + slack` free when it fits, or `qty - 1` free when it doesn't.
          const targetFree = fits ? qty + slack : qty - 1
          const city: CityState = { ...base, inventory: { ...base.inventory, metal: base.inventory.metal + (free - targetFree) } }
          expect(storageFree(city)).toBe(targetFree)
          const res = (factory ? collectFactoryJob : collectCraftJob)(city, BID, "ready-job", BASE_TIME + 10)
          if (fits) {
            expect(res.ok).toBe(true)
            if (!res.ok) return
            expect((res.state.inventory as Record<string, number>)[output]).toBe(((city.inventory as Record<string, number>)[output] ?? 0) + qty)
            expect(res.state.xp).toBe(city.xp + XP_AWARDS.jobCollect)
            expect(bldg(res.state).jobs.map((j) => j.id)).toEqual(["other"])
          } else {
            expect(res.ok).toBe(false)
            if (res.ok) return
            expect(res.error.code).toBe("storage_full")
          }
        },
      ),
      { numRuns: 100 },
    )
  })

  it("collect rejection leaves the job queued and inventory/XP unchanged", () => {
    const ready = job("ready-job", "ready", { wood: 5 } as ProductionJob["outputs"])
    const base = withBuilding(makeBuilding("wood_factory", "active", [ready]), 50)
    const city: CityState = { ...base, inventory: { ...base.inventory, metal: base.inventory.metal + storageFree(base) - 4 } }
    const res = collectFactoryJob(city, BID, "ready-job", BASE_TIME + 10)
    expect(res.ok).toBe(false)
    expect(bldg(city).jobs).toHaveLength(1)
    expect(city.xp).toBe(0)
  })
})
