// Feature: buildit-parity-audit-remediation, Property 16: Epic Project material conservation
// **Validates: Requirements 16.16**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { createInitialCity } from "./engine"
import { contributeToEpicProject, EPIC_PROJECTS } from "./epicProjects"
import type { CityState } from "./types"

const NOW = 1_700_000_000_000

const materialsOf = (projectId: string): string[] => {
  const def = EPIC_PROJECTS.find((p) => p.id === projectId)!
  return [...new Set(def.stages.flatMap((s) => Object.keys(s.materials)))]
}

/** Credited per material = full requirement of every finished stage + progress in the active stage. */
function credited(city: CityState, projectId: string, itemId: string): number {
  const def = EPIC_PROJECTS.find((p) => p.id === projectId)!
  const entry = city.epicProjects![projectId]
  if (entry.completedAt !== undefined) return def.stages.reduce((n, s) => n + (s.materials[itemId] ?? 0), 0)
  const done = def.stages.slice(0, entry.stage - 1).reduce((n, s) => n + (s.materials[itemId] ?? 0), 0)
  return done + (entry.progress[itemId] ?? 0)
}

describe("Property 16: Epic Project material conservation", () => {
  it("over any contribution sequence, inventory deducted equals progress credited per material", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...EPIC_PROJECTS.map((p) => p.id)),
        fc.array(fc.tuple(fc.nat(), fc.oneof(fc.integer({ min: 1, max: 50 }), fc.integer({ min: 1, max: 999_999 }), fc.integer({ min: -2, max: 0 }))), {
          minLength: 1,
          maxLength: 60,
        }),
        fc.integer({ min: 0, max: 1_000_000 }),
        fc.boolean(),
        (projectId, ops, stock, plentiful) => {
          const mats = materialsOf(projectId)
          const pool = [...mats, "__not_a_material__"]
          const base = createInitialCity("epic-p16", NOW)
          const startInv: Record<string, number> = {}
          for (const m of pool) startInv[m] = plentiful ? 1_000_000 : stock
          let city: CityState = {
            ...base,
            inventory: { ...base.inventory, ...startInv },
            epicProjects: { [projectId]: { stage: 1, progress: {}, startedAt: NOW } },
          }
          const inv = (c: CityState, m: string) => (c.inventory as Record<string, number | undefined>)[m] ?? 0
          const initial = Object.fromEntries(pool.map((m) => [m, inv(city, m)]))

          ops.forEach(([pick, qty], i) => {
            const itemId = pool[pick % pool.length]
            const before = city
            const r = contributeToEpicProject(city, projectId, itemId, qty, NOW + i + 1, `k${i}`)
            if (r.ok) {
              city = r.state
            } else {
              // A rejected contribution changes neither inventory nor progress.
              expect(before.epicProjects).toEqual(city.epicProjects)
              expect(before.inventory).toEqual(city.inventory)
            }
            for (const m of pool) {
              const deducted = initial[m] - inv(city, m)
              const credit = credited(city, projectId, m)
              expect(deducted).toBe(credit)
              expect(inv(city, m)).toBeGreaterThanOrEqual(0)
            }
          })
        },
      ),
      { numRuns: 200 },
    )
  })
})
