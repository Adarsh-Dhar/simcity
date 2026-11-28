// Feature: buildit-parity-audit-remediation, Property 15: Epic Project contribution is rejected in full when materials are insufficient
// **Validates: Requirements 16.9**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { createInitialCity } from "./engine"
import { contributeToEpicProject, EPIC_PROJECTS } from "./epicProjects"
import type { CityState } from "./types"

const NOW = 1_700_000_000_000

const targets = EPIC_PROJECTS.flatMap((p) =>
  p.stages.flatMap((stage, si) => Object.entries(stage.materials).map(([itemId, need]) => ({ projectId: p.id, stageIndex: si, itemId, need }))),
)

describe("Property 15: Epic Project contribution is rejected in full when materials are insufficient", () => {
  it("rejects with the shortfall named and leaves inventory and progress unchanged", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...targets),
        fc.double({ min: 0, max: 0.999999, noNaN: true }),
        fc.integer({ min: 1, max: 999_999 }),
        fc.double({ min: 0, max: 0.999999, noNaN: true }),
        (t, frac, requested, heldFrac) => {
          const have = Math.floor(frac * t.need)
          const accepted = Math.min(requested, t.need - have)
          const held = Math.floor(heldFrac * accepted) // 0..accepted-1, strictly fewer than accepted
          const base = createInitialCity("epic-p15", NOW)
          const city: CityState = {
            ...base,
            inventory: { ...base.inventory, [t.itemId]: held },
            epicProjects: { [t.projectId]: { stage: t.stageIndex + 1, progress: { [t.itemId]: have }, startedAt: NOW } },
          }
          const r = contributeToEpicProject(city, t.projectId, t.itemId, requested, NOW + 1, "k15")
          expect(r.ok).toBe(false)
          if (r.ok) return
          expect(r.error.code).toBe("unaffordable")
          expect(r.error.details).toMatchObject({ shortfall: accepted - held })
          expect(Object.values(r.error.details ?? {}).includes(accepted - held)).toBe(true)
          // The input state is not mutated and no partial contribution is represented anywhere.
          expect((city.inventory as Record<string, number | undefined>)[t.itemId]).toBe(held)
          expect(city.epicProjects![t.projectId].progress[t.itemId]).toBe(have)
          expect(city.epicProjects![t.projectId].stage).toBe(t.stageIndex + 1)
          expect(city.ledger).toEqual(base.ledger)
        },
      ),
      { numRuns: 200 },
    )
  })
})
