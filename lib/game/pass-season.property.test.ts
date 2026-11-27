// Feature: buildit-mechanics-parity-rebuild, Property 23: Pass season lookup matches interval containment
// **Validates: Requirements 12.2, 12.3**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { nextSeasonAfter, passSeasonAt } from "./mayorsPass"
import { SEASON_CALENDAR } from "./mayorsPass.catalogue"

const starts = SEASON_CALENDAR.map((s) => Date.parse(s.startsAtUtc))
const ends = SEASON_CALENDAR.map((s) => Date.parse(s.endsAtUtc))
const lo = Math.min(...starts) - 90 * 86_400_000
const hi = Math.max(...ends) + 90 * 86_400_000

// Linear-scan reference: seasons whose [start, end) contains the instant.
function containing(t: number) {
  return SEASON_CALENDAR.filter((s) => Date.parse(s.startsAtUtc) <= t && t < Date.parse(s.endsAtUtc))
}
function nextByStart(t: number) {
  const later = SEASON_CALENDAR.filter((s) => Date.parse(s.startsAtUtc) > t)
  return later.reduce<(typeof later)[number] | undefined>((b, s) => (!b || Date.parse(s.startsAtUtc) < Date.parse(b.startsAtUtc) ? s : b), undefined)
}

// Random instants plus instants on and next to every season boundary.
const boundaries = [...starts, ...ends].flatMap((b) => [b - 1, b, b + 1])
const instantArb = fc.oneof(fc.integer({ min: lo, max: hi }), fc.constantFrom(...boundaries))

describe("Property 23: Pass season lookup matches interval containment", () => {
  it("passSeasonAt agrees with a linear scan of the calendar", () => {
    fc.assert(
      fc.property(instantArb, (t) => {
        const hits = containing(t)
        const got = passSeasonAt(t)
        if (hits.length === 1) expect(got).toBe(hits[0])
        else expect(got).toBeUndefined()
      }),
      { numRuns: 300 },
    )
  })

  it("outside every season, the next season by start time (or none) is reported", () => {
    fc.assert(
      fc.property(instantArb, (t) => {
        fc.pre(passSeasonAt(t) === undefined)
        expect(nextSeasonAfter(t)).toBe(nextByStart(t))
      }),
      { numRuns: 300 },
    )
  })
})
