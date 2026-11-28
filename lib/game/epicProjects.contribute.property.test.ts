// Feature: buildit-parity-audit-remediation, Property 13: Contributions are capped at the remaining requirement
// **Validates: Requirements 16.4, 16.5**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { createInitialCity } from "./engine"
import { contributeToEpicProject, EPIC_PROJECTS } from "./epicProjects"
import type { CityState } from "./types"

const NOW = 1_700_000_000_000

// Every (project, stage, material) in the catalogue.
const targets = EPIC_PROJECTS.flatMap((p) =>
  p.stages.flatMap((stage, si) => Object.entries(stage.materials).map(([itemId, need]) => ({ projectId: p.id, stageIndex: si, itemId, need }))),
)

describe("Property 13: Contributions are capped at the remaining requirement", () => {
  it("accepts min(requested, remaining); inventory and stage progress change by exactly that", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...targets),
        fc.double({ min: 0, max: 0.999999, noNaN: true }),
        fc.integer({ min: 1, max: 999_999 }),
        fc.integer({ min: 0, max: 1_000_000 }),
        (t, frac, requested, extraStock) => {
          const have = Math.floor(frac * t.need) // 0..need-1, so remaining >= 1
          const remaining = t.need - have
          const accepted = Math.min(requested, remaining)
          const held = accepted + extraStock
          const base = createInitialCity("epic-p13", NOW)
          const city: CityState = {
            ...base,
            inventory: { ...base.inventory, [t.itemId]: held },
            epicProjects: { [t.projectId]: { stage: t.stageIndex + 1, progress: { [t.itemId]: have }, startedAt: NOW } },
          }
          const r = contributeToEpicProject(city, t.projectId, t.itemId, requested, NOW + 1, "k")
          expect(r.ok).toBe(true)
          if (!r.ok) return
          const inv = r.state.inventory as Record<string, number | undefined>
          expect(held - (inv[t.itemId] ?? 0)).toBe(accepted)

          const def = EPIC_PROJECTS.find((p) => p.id === t.projectId)!
          const next = r.state.epicProjects![t.projectId]
          const stage = def.stages[t.stageIndex]
          const otherDone = Object.entries(stage.materials).every(([id, need]) => id === t.itemId || (city.epicProjects![t.projectId].progress[id] ?? 0) >= need)
          if (have + accepted === t.need && otherDone) {
            // Stage completed (Req 16.5): next stage activates with empty progress, or the project completes.
            if (t.stageIndex + 1 < def.stages.length) {
              expect(next.stage).toBe(t.stageIndex + 2)
              expect(next.progress).toEqual({})
            } else {
              expect(next.completedAt).toBeDefined()
              expect(next.progress[t.itemId]).toBe(t.need)
            }
          } else {
            expect(next.stage).toBe(t.stageIndex + 1)
            expect(next.progress[t.itemId]).toBe(have + accepted)
            expect(next.progress[t.itemId]).toBeLessThanOrEqual(t.need)
          }
        },
      ),
      { numRuns: 200 },
    )
  })
})
