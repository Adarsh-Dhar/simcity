// Feature: simcity-buildit-parity, Property 7: Disconnection pauses and reconnection resumes a Building_Plan timer without losing or gaining work
// **Validates: Requirements 2.12, 2.13**
import { describe, expect, it } from "vitest"
import fc from "fast-check"
import { HOUR_MS } from "../config"
import { residentialDefinition, residentialMaxPopulation } from "../residential.catalogue"
import { settle } from "../engine"
import { BASE_TIME, freshCity } from "../test-utils"
import type { Building, CityState } from "../types"

/** A single-stage Low density zone whose only stage is running from BASE_TIME for `durationMs`. */
function cityWithRunningZone(durationMs: number): { city: CityState; zoneId: string; near: { x: number; y: number }; far: { x: number; y: number } } {
  const base = freshCity("p7", BASE_TIME)
  const hall: Building = {
    id: "p7-hall",
    type: "city_hall",
    x: 8,
    y: 8,
    rotation: 0,
    level: 1,
    status: "active",
    endsAt: null,
    buffer: 0,
    connected: true,
    jobs: [],
  }
  const near = { x: hall.x + 4, y: hall.y } // touches the street footprint (connected)
  const far = { x: hall.x + 12, y: hall.y } // no adjacent Road_Segment (disconnected)
  // A street bridging the City Hall to the zone's "near" spot.
  const road: Building = {
    id: "p7-road",
    type: "street",
    x: near.x,
    y: near.y + 2,
    rotation: 0,
    level: 1,
    status: "active",
    endsAt: null,
    buffer: 0,
    connected: true,
    jobs: [],
  }
  const zone: Building = {
    id: "p7-zone",
    type: "cottage",
    x: near.x,
    y: near.y,
    rotation: 0,
    level: 1,
    status: "under_construction",
    endsAt: null,
    buffer: 0,
    connected: true,
    jobs: [],
    residents: 0,
    tier: "residential_zone",
    plan: {
      tier: "residential_zone",
      stage: 1,
      stages: [
        {
          materials: { planks: 2, tools: 1 },
          delivered: { planks: 2, tools: 1 },
          durationSeconds: durationMs / 1000,
          startedAt: BASE_TIME,
          endsAt: BASE_TIME + durationMs,
          remainingMs: null,
        },
      ],
    },
  }
  return { city: { ...base, buildings: [...base.buildings, hall, road, zone] }, zoneId: zone.id, near, far }
}

function moveZone(city: CityState, id: string, pos: { x: number; y: number }): CityState {
  return { ...city, buildings: city.buildings.map((b) => (b.id === id ? { ...b, ...pos } : b)) }
}

describe("Property 7: disconnect pauses and reconnect resumes a Building_Plan timer", () => {
  it("retains remainingMs while disconnected and resumes from exactly that amount", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 3600 }), // stage duration, seconds
        fc.double({ min: 0, max: 1, noNaN: true, maxExcluded: true }), // fraction already run before disconnect
        fc.integer({ min: 1, max: 20 * HOUR_MS }), // disconnected gap
        fc.integer({ min: 1, max: 2 * 3600 * 1000 }), // time connected again before the final settle
        (durSec, frac, gapMs, afterMs) => {
          const durationMs = durSec * 1000
          const ranMs = Math.min(durationMs - 1, Math.floor(frac * durationMs))
          const remaining = durationMs - ranMs
          const { city, zoneId, near, far } = cityWithRunningZone(durationMs)

          // Run connected up to the disconnect point.
          const t1 = BASE_TIME + ranMs
          let s = settle(city, t1).state
          let zone = s.buildings.find((b) => b.id === zoneId)!
          expect(zone.connected).toBe(true)
          expect(zone.plan!.stages[0].endsAt).toBe(BASE_TIME + durationMs)

          // Lose road adjacency: timer pauses with the remaining time retained.
          const t2 = t1 + gapMs
          s = settle(moveZone(s, zoneId, far), t2).state
          zone = s.buildings.find((b) => b.id === zoneId)!
          const paused = zone.plan!.stages[0]
          expect(zone.connected).toBe(false)
          expect(paused.endsAt).toBeNull()
          expect(paused.remainingMs).toBe(remaining)
          expect(zone.residents).toBe(0)

          // Regain adjacency: the timer resumes from exactly the retained time.
          const t3 = t2 + afterMs
          const resumedAt = t2 // the connected segment starts at the last settle time
          const resumedEnd = resumedAt + remaining
          s = settle(moveZone(s, zoneId, near), t3).state
          zone = s.buildings.find((b) => b.id === zoneId)!
          expect(zone.connected).toBe(true)
          if (resumedEnd <= t3) {
            expect(zone.plan).toBeUndefined()
            expect(zone.status).toBe("active")
            expect(zone.residents).toBe(residentialMaxPopulation("residential_zone"))
          } else {
            const resumed = zone.plan!.stages[0]
            expect(resumed.endsAt).toBe(resumedEnd)
            expect(resumed.remainingMs).toBeNull()
            expect(zone.residents).toBe(0)
          }
        },
      ),
      { numRuns: 100 },
    )
  })

  it("a never-disconnected zone with the same timer completes at the original end", () => {
    const { city, zoneId } = cityWithRunningZone(60_000)
    const before = settle(city, BASE_TIME + 59_999).state.buildings.find((b) => b.id === zoneId)!
    expect(before.plan).toBeDefined()
    const after = settle(city, BASE_TIME + 60_000).state.buildings.find((b) => b.id === zoneId)!
    expect(after.plan).toBeUndefined()
    expect(after.status).toBe("active")
  })
})
