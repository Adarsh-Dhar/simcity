import { describe, expect, it } from "vitest"
import fc from "fast-check"
import { createInitialCity } from "./engine"
import { DRONE_RESPONSE_SECONDS, OMEGA_BUILDING_TYPES } from "./omega.catalogue"
import { settleServiceEvents } from "./serviceEvents"
import { BASE_TIME } from "./test-utils"
import type { Building, CityState, EmergencyDroneState } from "./types"

function active(id: string, type: string, x: number, y: number): Building {
  return { id, type, x, y, rotation: 0, level: 1, status: "active", endsAt: null, buffer: 0, connected: true, jobs: [] } as Building
}

const RESPONSE_MS = DRONE_RESPONSE_SECONDS * 1000

function build(podTypes: string[], houses: number, drones: { busyOffset: number }[]): CityState {
  const base = createInitialCity("svc-dispatch", BASE_TIME)
  const pods = podTypes.map((t, i) => active(`pod${i}`, t, 5 + (i % 8) * 2, 5 + Math.floor(i / 8) * 2))
  const homes = Array.from({ length: houses }, (_, i) => active(`home${i}`, "cottage", 54 + 3 * (i % 4), 40 + 3 * Math.floor(i / 4)))
  return {
    ...base,
    buildings: [active("plant", "power_plant", 44, 50), active("hub", "control_hub", 50, 50), ...pods, ...homes],
    serviceEvents: [],
    omega: {
      buildings: {},
      neoSimoleons: 0,
      neoBankAccrual: 0,
      skyBridges: [],
      drones: drones.map((d, i) => (d.busyOffset > 0 ? { id: `s${i}`, busyUntil: BASE_TIME + d.busyOffset } : { id: `s${i}` })),
    },
  } as CityState
}

const droneArb = fc.record({ busyOffset: fc.integer({ min: -5000, max: 60_000 }) })

function assertExclusive(city: CityState) {
  const drones = city.omega?.drones ?? []
  expect(new Set(drones.map((d) => d.id)).size).toBe(drones.length)
  const targets = drones.filter((d) => d.targetEventId !== undefined).map((d) => d.targetEventId)
  // a drone answers one event only, and no event has two drones
  expect(new Set(targets).size).toBe(targets.length)
  for (const e of city.serviceEvents ?? []) {
    if (!e.droneId) continue
    expect(drones.find((d) => d.id === e.droneId)?.targetEventId === e.id || e.handledAt !== undefined).toBe(true)
  }
}

describe("Service_Event dispatch", () => {
  // Feature: buildit-parity-audit-remediation, Property 1: Service_Event dispatch is exclusive and idle-only
  // **Validates: Requirements 6.2, 6.4**
  it("dispatches only idle drones and keeps them unavailable until their response ends", () => {
    fc.assert(
      fc.property(
        fc.array(fc.constantFrom(...OMEGA_BUILDING_TYPES), { maxLength: 12 }),
        fc.integer({ min: 0, max: 12 }),
        fc.array(droneArb, { maxLength: 6 }),
        fc.integer({ min: 0, max: 3_600_000 }),
        fc.integer({ min: 0, max: 2 * RESPONSE_MS }),
        (podTypes, houses, drones, tickOffset, gap) => {
          const T = BASE_TIME + tickOffset
          const before = build(podTypes, houses, drones)
          const priorById = new Map<string, EmergencyDroneState>((before.omega?.drones ?? []).map((d) => [d.id, d]))
          const after = settleServiceEvents(before, T)
          assertExclusive(after)

          const dispatched = (after.omega?.drones ?? []).filter((d) => d.dispatchedAt === T && d.targetEventId)
          for (const d of dispatched) {
            // idle immediately before T: absent from the stored fleet (not yet used) or busyUntil <= T
            const prior = priorById.get(d.id)
            expect((prior?.busyUntil ?? 0) <= T).toBe(true)
            expect(d.busyUntil).toBe(T + RESPONSE_MS)
          }
          // drones busy at T were not touched
          for (const [id, prior] of priorById) {
            if ((prior.busyUntil ?? 0) > T) expect(after.omega!.drones.find((d) => d.id === id)).toEqual(prior)
          }

          // a later tick before the response ends cannot reassign a dispatched drone
          const T2 = T + gap
          const later = settleServiceEvents(after, T2)
          assertExclusive(later)
          for (const d of dispatched) {
            if (T2 < d.busyUntil!) {
              const now = later.omega!.drones.find((x) => x.id === d.id)
              expect(now).toEqual(d)
            }
          }
          // drones busy at T2 keep their original target
          for (const d of after.omega?.drones ?? []) {
            if ((d.busyUntil ?? 0) > T2) expect(later.omega!.drones.find((x) => x.id === d.id)).toEqual(d)
          }
        },
      ),
      { numRuns: 100 },
    )
  })
})
