// Feature: simcity-buildit-parity, Property 27: Offline grace-period accrual is capped like other offline settlement
// **Validates: Requirements 9.6**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { ABANDONMENT } from "../config"
import { residentialMaxPopulation } from "../residential.catalogue"
import { capOfflineComplaintAge } from "../complaints"
import { settle } from "../engine"
import { BASE_TIME, freshCity } from "../test-utils"
import type { Building, CityState } from "../types"

const SEC = 1000
const ZONE_ID = "p27-zone"
const LIMIT_MS = ABANDONMENT.offlineLimitSeconds * SEC
const GRACE_MS = ABANDONMENT.gracePeriodSeconds * SEC

function cityWithComplaint(createdAt: number): CityState {
  const base = freshCity("p27", BASE_TIME)
  const common = { rotation: 0 as const, level: 1, status: "active" as const, endsAt: null, buffer: 0, connected: true, jobs: [] }
  const hall: Building = { id: "p27-hall", type: "city_hall", x: 8, y: 8, ...common }
  const zone: Building = {
    id: ZONE_ID,
    type: "residential_zone",
    x: 12,
    y: 8,
    ...common,
    residents: residentialMaxPopulation("residential_zone"),
    tier: "residential_zone",
    // No providers exist, so this unmet-need complaint persists through settlement.
    complaints: [{ id: "p27-c", type: "no_sewage", buildingId: ZONE_ID, createdAt }],
  }
  // A street linking the zone to the City Hall's road connection.
  const road: Building = { id: "p27-road", type: "street", x: 12, y: 10, ...common }
  return { ...base, buildings: [...base.buildings, hall, road, zone], lastSettledAt: BASE_TIME }
}

describe("Property 27: Offline grace-period accrual is capped like other offline settlement", () => {
  it("capOfflineComplaintAge shifts complaints by exactly the part of the gap beyond the limit", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 10 * LIMIT_MS }),
        fc.integer({ min: 0, max: GRACE_MS * 2 }),
        (gapMs, preAgeMs) => {
          const zone = cityWithComplaint(BASE_TIME - preAgeMs).buildings.find((b) => b.id === ZONE_ID)!
          const out = capOfflineComplaintAge(zone, gapMs)
          const counted = gapMs - (out.complaints![0].createdAt - zone.complaints![0].createdAt)
          expect(counted).toBe(Math.min(gapMs, LIMIT_MS))
        },
      ),
      { numRuns: 100 },
    )
  })

  it("on load a zone is abandoned only if prior age plus the capped offline gap exceeds the grace period", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 4 * LIMIT_MS }),
        fc.integer({ min: 0, max: GRACE_MS * 2 }),
        (gapMs, preAgeMs) => {
          const city = cityWithComplaint(BASE_TIME - preAgeMs)
          const zone = settle(city, BASE_TIME + gapMs).state.buildings.find((b) => b.id === ZONE_ID)!
          const counted = preAgeMs + Math.min(gapMs, LIMIT_MS)
          expect(!!zone.abandoned).toBe(counted > GRACE_MS)
        },
      ),
      { numRuns: 100 },
    )
  })
})
