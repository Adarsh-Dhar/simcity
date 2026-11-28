// Feature: buildit-parity-audit-remediation, Property 17: Epic Project contribution idempotency
// **Validates: Requirements 16.10**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { createInitialCity } from "./engine"
import { contributeToEpicProject, EPIC_PROJECTS } from "./epicProjects"
import type { CityState } from "./types"

const NOW = 1_700_000_000_000

const targets = EPIC_PROJECTS.flatMap((p) =>
  p.stages.flatMap((stage, si) => Object.entries(stage.materials).map(([itemId, need]) => ({ projectId: p.id, stageIndex: si, itemId, need }))),
)

describe("Property 17: Epic Project contribution idempotency", () => {
  it("repeating a contribution with the same Idempotency_Key changes neither inventory nor progress and returns the first result", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...targets),
        fc.double({ min: 0, max: 0.999999, noNaN: true }),
        fc.integer({ min: 1, max: 999_999 }),
        fc.integer({ min: 0, max: 1_000_000 }),
        fc.string({ minLength: 1, maxLength: 24 }),
        fc.integer({ min: 1, max: 999_999 }),
        fc.integer({ min: 1, max: 100_000 }),
        (t, frac, requested, extraStock, key, repeatQuantity, laterMs) => {
          const have = Math.floor(frac * t.need)
          const accepted = Math.min(requested, t.need - have)
          const base = createInitialCity("epic-p17", NOW)
          const city: CityState = {
            ...base,
            inventory: { ...base.inventory, [t.itemId]: accepted + extraStock },
            epicProjects: { [t.projectId]: { stage: t.stageIndex + 1, progress: { [t.itemId]: have }, startedAt: NOW } },
          }
          const first = contributeToEpicProject(city, t.projectId, t.itemId, requested, NOW + 1, key)
          expect(first.ok).toBe(true)
          if (!first.ok) return

          // Repeat with the same key (even with a different quantity and time): no second deduction or credit.
          const second = contributeToEpicProject(first.state, t.projectId, t.itemId, repeatQuantity, NOW + 1 + laterMs, key)
          expect(second.ok).toBe(true)
          if (!second.ok) return
          expect(second.state.inventory).toEqual(first.state.inventory)
          expect(second.state.epicProjects).toEqual(first.state.epicProjects)
          expect(second.state.ledger).toEqual(first.state.ledger)
          expect(second.state).toEqual(first.state)
        },
      ),
      { numRuns: 200 },
    )
  })
})
