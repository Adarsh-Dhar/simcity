import { describe, expect, it } from "vitest"
import fc from "fast-check"
import { createInitialCity } from "./engine"
import { DRONE_RESPONSE_SECONDS, OMEGA_BUILDING_TYPES } from "./omega.catalogue"
import { settleServiceEvents } from "./serviceEvents"
import { BASE_TIME } from "./test-utils"
import type { Building, CityState } from "./types"

function active(id: string, type: string, x: number, y: number): Building {
  return { id, type, x, y, rotation: 0, level: 1, status: "active", endsAt: null, buffer: 0, connected: true, jobs: [] } as Building
}

const RESPONSE_MS = DRONE_RESPONSE_SECONDS * 1000

// Same layout as serviceEvents.dispatch-exclusive.property.test.ts, but with at least one
// OMEGA pod (so the fleet is non-empty) and at least one house, and no pre-busy drones.
function build(podTypes: string[], houses: number): CityState {
  const base = createInitialCity("svc-roundtrip", BASE_TIME)
  const pods = podTypes.map((t, i) => active(`pod${i}`, t, 5 + (i % 8) * 2, 5 + Math.floor(i / 8) * 2))
  const homes = Array.from({ length: houses }, (_, i) => active(`home${i}`, "cottage", 54 + 3 * (i % 4), 40 + 3 * Math.floor(i / 4)))
  return {
    ...base,
    buildings: [active("plant", "power_plant", 44, 50), active("hub", "control_hub", 50, 50), ...pods, ...homes],
    serviceEvents: [],
    omega: { buildings: {}, neoSimoleons: 0, neoBankAccrual: 0, skyBridges: [], drones: [] },
  } as CityState
}

describe("Service_Event drone round trip", () => {
  // Feature: buildit-parity-audit-remediation, Property 2: Drone availability round-trips through a response cycle
  // **Validates: Requirements 6.3, 6.5**
  it("returns a dispatched drone to the available set at busyUntil and handles its event no earlier", () => {
    let dispatchedCases = 0
    fc.assert(
      fc.property(
        fc.array(fc.constantFrom(...OMEGA_BUILDING_TYPES), { minLength: 1, maxLength: 12 }),
        fc.integer({ min: 1, max: 12 }),
        fc.integer({ min: 0, max: 3_600_000 }),
        (podTypes, houses, tickOffset) => {
          const T = BASE_TIME + tickOffset
          const after = settleServiceEvents(build(podTypes, houses), T)

          const dispatched = (after.omega?.drones ?? []).filter((d) => d.dispatchedAt === T && d.targetEventId)
          // non-vacuity: the generated city is in ControlNet coverage with an idle drone
          expect(dispatched.length).toBeGreaterThan(0)
          dispatchedCases++

          // Group drones by their busyUntil boundary: identical whole-city
          // settlements are run once per distinct boundary, not per drone.
          const byBoundary = new Map<number, typeof dispatched>()
          for (const d of dispatched) {
            const end = d.busyUntil!
            expect(end).toBe(T + RESPONSE_MS)
            byBoundary.set(end, [...(byBoundary.get(end) ?? []), d])
          }
          for (const [end, group] of byBoundary) {
            // one ms before the end: still busy, events still open
            const early = settleServiceEvents(after, end - 1)
            // exactly at busyUntil: events handled, drones available again
            const done = settleServiceEvents(after, end)
            for (const d of group) {
              const ev = after.serviceEvents!.find((e) => e.id === d.targetEventId)!
              expect(ev.droneId).toBe(d.id)
              expect(ev.handledAt).toBeUndefined()
              expect(early.omega!.drones.find((x) => x.id === d.id)).toEqual(d)
              expect(early.serviceEvents!.find((e) => e.id === ev.id)!.handledAt).toBeUndefined()
              const handled = done.serviceEvents!.find((e) => e.id === ev.id)!
              expect(handled.handledAt).toBeDefined()
              expect(handled.handledAt!).toBeGreaterThanOrEqual(end)
              const now = done.omega!.drones.find((x) => x.id === d.id)!
              // available (busyUntil <= end) unless re-dispatched in this same pass to a new event
              if ((now.busyUntil ?? 0) > end) {
                expect(now.dispatchedAt).toBe(end)
                expect(now.targetEventId).not.toBe(ev.id)
              } else {
                expect(now.busyUntil ?? 0).toBeLessThanOrEqual(end)
              }
            }
          }
        },
      ),
      { numRuns: 100 },
    )
    expect(dispatchedCases).toBeGreaterThanOrEqual(100)
  })
})
