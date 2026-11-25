// Feature: simcity-buildit-parity, Property 55: Event window close expires unfinished tasks and preserves claimable rewards until forfeiture
// **Validates: Requirements 16.8, 16.9**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { EVENT_EPOCH_MS, EVENT_TEMPLATES } from "../config"
import { settleEvents } from "../events"
import type { CityState, EventInstance } from "../types"
import { freshCity } from "../test-utils"

const HOUR_MS = 3_600_000
// Level 1 only unlocks the weekend_builders template.
const template = EVENT_TEMPLATES.find((t) => t.id === "weekend_builders")!
const period = template.periodHours * HOUR_MS
const duration = template.durationHours * HOUR_MS

function windowStart(k: number) {
  return EVENT_EPOCH_MS + template.offsetHours * HOUR_MS + k * period
}

const arbCase = fc.record({
  k: fc.integer({ min: 0, max: 50 }),
  // progress per task, as a fraction of target (0..target inclusive)
  progress: fc.tuple(...template.tasks.map((t) => fc.integer({ min: 0, max: t.target }))),
  complete: fc.boolean(),
})

function buildCity(c: { k: number; progress: number[]; complete: boolean }): { city: CityState; event: EventInstance } {
  const startsAt = windowStart(c.k)
  const tasks = template.tasks.map((t, i) => ({ id: t.id, target: t.target, progress: c.complete ? t.target : c.progress[i] }))
  const event: EventInstance = {
    templateId: template.id,
    startsAt,
    endsAt: startsAt + duration,
    tasks,
    claimed: false,
    claimable: tasks.every((t) => t.progress >= t.target),
  }
  return { city: { ...freshCity(), level: 1, event, lastEventEndedAt: 0 }, event }
}

describe("Property 55: Event window close expires unfinished tasks and preserves claimable rewards until forfeiture", () => {
  it("after close and before the next Event: unfinished tasks expire with progress discarded, claimable reward is preserved", () => {
    fc.assert(
      fc.property(arbCase, fc.integer({ min: 0, max: period - duration - 1 }), (c, offset) => {
        const { city, event } = buildCity(c)
        const now = event.endsAt + offset
        const settled = settleEvents(city, now)
        const after = settled.event
        expect(after).not.toBeNull()
        expect(after!.startsAt).toBe(event.startsAt)
        expect(settled.lastEventEndedAt).toBe(event.endsAt)
        for (const [i, t] of event.tasks.entries()) {
          const a = after!.tasks[i]
          if (t.progress >= t.target) {
            expect(a.progress).toBe(t.progress)
            expect(a.expired).toBeFalsy()
          } else {
            expect(a.expired).toBe(true)
            expect(a.progress).toBe(0)
          }
        }
        // A reward that was claimable stays claimable until the next Event starts.
        expect(after!.claimable).toBe(event.claimable)
        expect(after!.claimed).toBe(false)
      }),
      { numRuns: 100 },
    )
  })

  it("once the next Event has started, the unclaimed reward is forfeited and replaced", () => {
    fc.assert(
      fc.property(arbCase, fc.integer({ min: 0, max: duration - 1 }), (c, offset) => {
        const { city, event } = buildCity(c)
        const now = windowStart(c.k + 1) + offset
        const settled = settleEvents(city, now)
        const after = settled.event
        expect(after).not.toBeNull()
        expect(after!.startsAt).toBe(windowStart(c.k + 1))
        expect(after!.claimable).toBe(false)
        expect(after!.claimed).toBe(false)
        expect(after!.tasks.every((t) => t.progress === 0 && !t.expired)).toBe(true)
        expect(settled.lastEventEndedAt).toBe(event.endsAt)
      }),
      { numRuns: 100 },
    )
  })
})
