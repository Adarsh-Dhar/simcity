// Feature: simcity-buildit-parity, Property 10: Factory upgrades apply only to jobs started after the upgrade
// **Validates: Requirements 3.12**
import { describe, expect, it } from "vitest"
import fc from "fast-check"
import { FACTORY_RECIPES } from "../config"
import { factorySlots, startFactoryJob } from "../engine"
import { BASE_TIME, freshCity } from "../test-utils"
import type { Building, CityState } from "../types"

const FACTORY_IDS = Object.keys(FACTORY_RECIPES)

function cityWithFactory(type: string, level: number): CityState {
  const base = freshCity("p10", BASE_TIME)
  const factory: Building = {
    id: "p10-factory",
    type,
    x: 8,
    y: 8,
    rotation: 0,
    level: 1,
    status: "active",
    endsAt: null,
    buffer: 0,
    connected: true,
    jobs: [],
    factoryUpgradeLevel: level,
  }
  return { ...base, level: 100, buildings: [...base.buildings, factory] }
}

function setUpgrade(city: CityState, level: number): CityState {
  return { ...city, buildings: city.buildings.map((b) => (b.id === "p10-factory" ? { ...b, factoryUpgradeLevel: level } : b)) }
}

function factoryOf(city: CityState): Building {
  return city.buildings.find((b) => b.id === "p10-factory")!
}

function expectedDuration(durationSeconds: number, reduction: number): number {
  return Math.max(1000, Math.round(durationSeconds * (1 - reduction)) * 1000)
}

describe("Property 10: Factory upgrades apply only to jobs started after the upgrade", () => {
  it("running jobs keep their duration; later jobs use the upgraded reduction and slots", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...FACTORY_IDS),
        fc.integer({ min: 0, max: 1 }),
        fc.integer({ min: 0, max: 2 }),
        fc.integer({ min: 0, max: 2 }),
        (type, before, bump, recipeIdx) => {
          const def = FACTORY_RECIPES[type]
          const after = Math.min(2, before + bump)
          // Regional factories expose a single recipe; wrap the index.
          const recipe = def.recipes[recipeIdx % def.recipes.length]
          const levelOf = (l: number) => def.upgrades.find((u) => u.level === l)
          let city = cityWithFactory(type, before)
          const first = startFactoryJob(city, "p10-factory", recipe.id, BASE_TIME)
          expect(first.ok).toBe(true)
          if (!first.ok) return
          city = first.state
          const jobBefore = factoryOf(city).jobs[0]
          expect(jobBefore.endsAt - jobBefore.startedAt).toBe(expectedDuration(recipe.durationSeconds, levelOf(before)?.timeReduction ?? 0))

          // Apply the upgrade while the job runs.
          city = setUpgrade(city, after)
          const jobAfter = factoryOf(city).jobs[0]
          expect(jobAfter).toEqual(jobBefore)
          expect(factoryOf(city).jobs.filter((j) => j.status === "running")).toHaveLength(1)

          // A job started afterwards uses the upgraded reduction.
          const later = BASE_TIME + 1000
          const second = startFactoryJob(city, "p10-factory", recipe.id, later)
          expect(second.ok).toBe(true)
          if (!second.ok) return
          const jobs = factoryOf(second.state).jobs
          expect(jobs).toHaveLength(2)
          expect(jobs[0]).toEqual(jobBefore)
          expect(jobs[1].endsAt - jobs[1].startedAt).toBe(expectedDuration(recipe.durationSeconds, levelOf(after)?.timeReduction ?? 0))

          // Slot capacity reflects the upgraded level for jobs started afterwards.
          const expectedSlots = def.slots + (levelOf(after)?.extraSlots ?? 0)
          expect(factorySlots(factoryOf(city))).toBe(expectedSlots)
          let cur = city
          let started = 1
          for (;;) {
            const r = startFactoryJob(cur, "p10-factory", recipe.id, later)
            if (!r.ok) break
            cur = r.state
            started++
          }
          expect(started).toBe(expectedSlots)
        },
      ),
      { numRuns: 100 },
    )
  })
})
