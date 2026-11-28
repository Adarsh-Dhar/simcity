import { describe, expect, it } from "vitest"
import fc from "fast-check"
import { createInitialCity } from "./engine"
import { centreOf, tileInControlNetCoverage } from "./omegaServices"
import { SERVICE_EVENT_SLOT_MS, settleServiceEvents } from "./serviceEvents"
import { BASE_TIME } from "./test-utils"
import type { Building, CityState } from "./types"

function active(id: string, type: string, x: number, y: number): Building {
  return { id, type, x, y, rotation: 0, level: 1, status: "active", endsAt: null, buffer: 0, connected: true, jobs: [] } as Building
}

type Scenario = "no_hub" | "far_hub" | "all_busy"

function build(scenario: Scenario, houses: number, drones: { id: string; busyOffset: number }[]): CityState {
  const base = createInitialCity("svc-fallback", BASE_TIME)
  const homes = Array.from({ length: houses }, (_, i) => active(`home${i}`, "cottage", 52 + 3 * (i % 3), 44 + 3 * Math.floor(i / 3)))
  const infra = [active("plant", "power_plant", 44, 50)]
  if (scenario === "all_busy") infra.push(active("hub", "control_hub", 50, 50))
  if (scenario === "far_hub") infra.push(active("hub", "control_hub", 2, 2))
  return {
    ...base,
    buildings: [...infra, ...homes],
    serviceEvents: [],
    omega: {
      buildings: {},
      neoSimoleons: 0,
      neoBankAccrual: 0,
      skyBridges: [],
      drones: drones.map((d) => ({ id: d.id, busyUntil: BASE_TIME + d.busyOffset })),
    },
  } as CityState
}

describe("Service_Event fallback to standard handling", () => {
  // Feature: buildit-parity-audit-remediation, Property 3: No coverage or no idle drone leaves the event on standard handling
  // **Validates: Requirements 6.6**
  it("leaves every drone field unchanged and uses non-drone handling without coverage or with all drones busy", () => {
    fc.assert(
      fc.property(
        fc.constantFrom<Scenario>("no_hub", "far_hub", "all_busy"),
        fc.integer({ min: 1, max: 9 }),
        // every stored drone is busy past the tick (strictly after T)
        fc.array(fc.integer({ min: 1, max: 600_000 }), { maxLength: 6 }),
        fc.integer({ min: 0, max: 3_600_000 }),
        (scenario, houses, busyOffsets, tickOffset) => {
          const T = BASE_TIME + tickOffset
          const drones = busyOffsets.map((o, i) => ({ id: `s${i}`, busyOffset: tickOffset + o }))
          const before = build(scenario, houses, drones)

          // preconditions: the scenario really is uncovered or covered-with-all-busy
          for (const b of before.buildings.filter((x) => x.type === "cottage")) {
            expect(tileInControlNetCoverage(before, centreOf(b))).toBe(scenario === "all_busy")
          }

          const after = settleServiceEvents(before, T)

          // events were raised for the uncovered homes
          const events = after.serviceEvents ?? []
          expect(events.length).toBe(3 * houses)

          // every drone-related field is unchanged
          expect(after.omega).toEqual(before.omega)
          expect(after.omega?.drones).toEqual(before.omega?.drones)
          for (const e of events) expect(e.droneId).toBeUndefined()
          // nothing but serviceEvents changed
          expect({ ...after, serviceEvents: undefined }).toEqual({ ...before, serviceEvents: undefined })

          // standard non-drone handling: open within the slot, handled when the slot ends
          const mid = settleServiceEvents(after, T + SERVICE_EVENT_SLOT_MS - 1)
          for (const e of mid.serviceEvents ?? []) if (e.startedAt === T) expect(e.handledAt).toBeUndefined()
          const end = settleServiceEvents(after, T + SERVICE_EVENT_SLOT_MS)
          for (const e of events) {
            const resolved = end.serviceEvents?.find((x) => x.id === e.id)
            expect(resolved?.handledAt).toBe(e.startedAt + SERVICE_EVENT_SLOT_MS)
            expect(resolved?.droneId).toBeUndefined()
          }
        },
      ),
      { numRuns: 100 },
    )
  })
})
