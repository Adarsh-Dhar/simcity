import fc from "fast-check"
import { describe, expect, it } from "vitest"
import {
  ASSIGNMENT_CATALOGUE,
  FESTIVAL_ASSIGNMENT_IDS,
  MAX_LEAGUE,
  MIN_LEAGUE,
  assignmentChoicesForSlot,
  choicesPerSlot,
  festivalActiveForWeek,
  rerollsPerWeek,
  weekIndexAt,
} from "./contest"
import { FESTIVAL_SEASON } from "./festival.catalogue"
import { CONTEST } from "./tuning"

const firstWeek = weekIndexAt(FESTIVAL_SEASON.startUtc)
const lastWeek = weekIndexAt(FESTIVAL_SEASON.endUtc - 1)
const seasonWeeks: number[] = []
for (let w = firstWeek; w <= lastWeek; w++) seasonWeeks.push(w)

const seasonWeekArb = fc.constantFrom(...seasonWeeks)
const leagueArb = fc.integer({ min: MIN_LEAGUE, max: MAX_LEAGUE })
const slotArb = fc.integer({ min: 0, max: CONTEST.assignmentsPerWeek - 1 })

// Feature: buildit-mechanics-parity-rebuild, Property 21: Festival assignments appear in every slot while the season is active
describe("Property 21: Festival assignments appear in every slot while the season is active", () => {
  it("season weeks are active, with at least one festival choice per slot, more choices, and 2x rerolls", () => {
    // **Validates: Requirements 11.2, 11.3, 11.4**
    expect(seasonWeeks.length).toBeGreaterThan(0)
    fc.assert(
      fc.property(seasonWeekArb, leagueArb, slotArb, (week, league, slot) => {
        expect(festivalActiveForWeek(week)).toBe(true)
        const choices = assignmentChoicesForSlot(week, league, slot, true)
        expect(choices.some((d) => d.festival && FESTIVAL_ASSIGNMENT_IDS.has(d.id))).toBe(true)
        expect(choices.length).toBe(choicesPerSlot(true))
        expect(choicesPerSlot(true)).toBeGreaterThan(choicesPerSlot(false))
        expect(rerollsPerWeek(true)).toBe(2 * rerollsPerWeek(false))
      }),
      { numRuns: 200 },
    )
  })

  it("every festival definition is offered somewhere across the full season (fails if one is absent)", () => {
    // **Validates: Requirements 11.8**
    const offered = new Set<string>()
    for (const week of seasonWeeks) {
      for (let league = MIN_LEAGUE; league <= MAX_LEAGUE; league++) {
        for (let slot = 0; slot < CONTEST.assignmentsPerWeek; slot++) {
          for (const d of assignmentChoicesForSlot(week, league, slot, true)) offered.add(d.id)
        }
      }
    }
    const missing = ASSIGNMENT_CATALOGUE.filter((d) => d.festival && !offered.has(d.id)).map((d) => d.id)
    expect(missing).toEqual([])
  })
})
