// Feature: buildit-parity-gap-closure, Property 36: Time-of-day change requires an active Meteorology Center
// **Validates: Requirements 13.6**
// Superseded by the Meteorology Center correction (2026-11-29): unlock needs a finished
// meteorology_center, not a road-connected one; road connection is not required.
import { describe, it, expect } from "vitest"
import fc from "fast-check"
import { createInitialCity } from "../engine"
import { setTimeOfDay, METEOROLOGY_CENTER_ID, type TimeOfDayMode } from "../lighting"
import type { Building, BuildingStatus } from "../types"

const modes = fc.constantFrom<TimeOfDayMode>("cycle", "sunrise", "noon", "sunset", "midnight")
const otherTypes = ["cottage", "farm", "road", "park"]

const building = (i: number, type: string, status: BuildingStatus, connected: boolean): Building => ({
  id: `b${i}`,
  type,
  x: i,
  y: 0,
  rotation: 0,
  level: 1,
  status,
  endsAt: null,
  buffer: 0,
  connected,
  jobs: [],
})

const spec = fc.record({
  type: fc.constantFrom(METEOROLOGY_CENTER_ID, ...otherTypes),
  status: fc.constantFrom<BuildingStatus>("active", "under_construction"),
  connected: fc.boolean(),
})

describe("Feature: buildit-parity-gap-closure, Property 36: Time-of-day change requires an active Meteorology Center", () => {
  it("succeeds iff a meteorology_center exists; rejection leaves the city unchanged", () => {
    fc.assert(
      fc.property(
        fc.array(spec, { maxLength: 6 }),
        modes,
        fc.boolean(),
        fc.integer({ min: 0, max: 1e12 }),
        (specs, mode, paused, now) => {
          const base = createInitialCity("c1", 0)
          const city = { ...base, buildings: specs.map((s, i) => building(i, s.type, s.status, s.connected)) }
          const snapshot = JSON.parse(JSON.stringify(city))
          // Generated centers have endsAt null, so under_construction counts as finishing
          // (same rule as buildingStateAt) and road connection no longer matters.
          const expected = specs.some((s) => s.type === METEOROLOGY_CENTER_ID)
          const result = setTimeOfDay(city, mode, paused, now)
          expect(result.ok).toBe(expected)
          if (result.ok) {
            expect(result.state.timeOfDay?.mode).toBe(mode)
          } else {
            expect(result.error.code).toBe("invalid_state")
          }
          expect(city).toEqual(snapshot)
        },
      ),
      { numRuns: 100 },
    )
  })
})
