// Feature: simcity-buildit-parity, Property 56: Event windows are a deterministic function of template and timestamp
// **Validates: Requirements 16.12**
import { describe, expect, it } from "vitest"
import fc from "fast-check"
import { EVENT_EPOCH_MS, EVENT_TEMPLATES } from "../config"
import { createInitialCity } from "../engine"
import { currentEventWindow } from "../events"

const arbTemplateId = fc.constantFrom(...EVENT_TEMPLATES.map((t) => t.id))
const arbNow = fc.integer({ min: EVENT_EPOCH_MS - 10 * 86_400_000, max: EVENT_EPOCH_MS + 3_650 * 86_400_000 })

describe("Property 56: Event windows are a deterministic function of template and timestamp", () => {
  it("yields identical windows for identical inputs, regardless of other city state", () => {
    fc.assert(
      fc.property(arbTemplateId, arbNow, fc.integer({ min: 0, max: 1_000 }), (id, now, noise) => {
        const a = currentEventWindow(id, now)
        // Unrelated state is created/mutated between calls; the window must not change.
        const city = createInitialCity(`city-${noise}`, now + noise)
        void city
        const b = currentEventWindow(id, now)
        expect(b).toEqual(a)
        const t = EVENT_TEMPLATES.find((x) => x.id === id)!
        expect(a.endsAt - a.startsAt).toBe(t.durationHours * 3_600_000)
        expect(a.endsAt).toBeGreaterThan(now)
      }),
      { numRuns: 100 },
    )
  })
})
