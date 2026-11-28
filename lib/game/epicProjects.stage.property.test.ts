// Feature: buildit-parity-audit-remediation, Property 14: Stage completion
// **Validates: Requirements 16.5, 16.6**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { createInitialCity } from "./engine"
import { claimEpicProjectReward, contributeToEpicProject, EPIC_PROJECTS, stageComplete } from "./epicProjects"
import type { CityState } from "./types"

const NOW = 1_700_000_000_000

describe("Property 14: Stage completion", () => {
  it("a stage completes exactly when every material is met, advances to the next stage, and the last stage makes the reward claimable once", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...EPIC_PROJECTS),
        // Random contribution attempts: (material selector, requested quantity).
        fc.array(fc.tuple(fc.nat(1000), fc.integer({ min: 1, max: 60 })), { minLength: 1, maxLength: 400 }),
        (def, ops) => {
          const base = createInitialCity("epic-p14", NOW)
          const stock: Record<string, number> = {}
          for (const s of def.stages) for (const id of Object.keys(s.materials)) stock[id] = 10_000_000
          let city: CityState = {
            ...base,
            inventory: { ...base.inventory, ...stock },
            epicProjects: { [def.id]: { stage: 1, progress: {}, startedAt: NOW } },
          }
          let stageIdx = 0
          let model: Record<string, number> = {}
          let completed = false
          let n = 0

          const apply = (itemId: string, qty: number) => {
            n++
            const stage = def.stages[stageIdx]
            const need = stage.materials[itemId] ?? 0
            const have = model[itemId] ?? 0
            const r = contributeToEpicProject(city, def.id, itemId, qty, NOW + n, `k${n}`)
            if (completed || need === 0 || have >= need) {
              expect(r.ok).toBe(false) // nothing to contribute: rejected, no change
              return
            }
            expect(r.ok).toBe(true)
            if (!r.ok) return
            city = r.state
            model = { ...model, [itemId]: have + Math.min(qty, need - have) }
            const p = city.epicProjects![def.id]
            if (stageComplete(stage, model)) {
              if (stageIdx + 1 < def.stages.length) {
                stageIdx++
                model = {}
                expect(p.stage).toBe(stageIdx + 1)
                expect(p.progress).toEqual({})
                expect(p.completedAt).toBeUndefined()
              } else {
                completed = true
                expect(p.completedAt).toBeDefined()
              }
            } else {
              // Incomplete: the same stage stays active with the exact progress.
              expect(p.stage).toBe(stageIdx + 1)
              expect(p.completedAt).toBeUndefined()
              expect(p.progress).toEqual(model)
            }
          }

          for (const [sel, qty] of ops) {
            if (completed) break
            const ids = Object.keys(def.stages[stageIdx].materials)
            apply(ids[sel % ids.length], qty)
          }
          // Drive any remaining requirement to completion.
          while (!completed) {
            const stage = def.stages[stageIdx]
            const open = Object.entries(stage.materials).find(([id, need]) => (model[id] ?? 0) < need)!
            apply(open[0], open[1] - (model[open[0]] ?? 0))
          }

          // Reward: claimable exactly once.
          const claimed = claimEpicProjectReward(city, def.id, NOW + 10_000, "claim-1")
          expect(claimed.ok).toBe(true)
          if (!claimed.ok) return
          expect(claimed.state.epicProjects![def.id].claimedAt).toBeDefined()
          const again = claimEpicProjectReward(claimed.state, def.id, NOW + 10_001, "claim-2")
          expect(again.ok).toBe(false)
        },
      ),
      { numRuns: 200 },
    )
  })

  it("a reward is not claimable before the last stage completes", () => {
    fc.assert(
      fc.property(fc.constantFrom(...EPIC_PROJECTS), (def) => {
        const base = createInitialCity("epic-p14b", NOW)
        const city: CityState = { ...base, epicProjects: { [def.id]: { stage: def.stages.length, progress: {}, startedAt: NOW } } }
        expect(claimEpicProjectReward(city, def.id, NOW, "c").ok).toBe(false)
      }),
      { numRuns: 100 },
    )
  })
})
