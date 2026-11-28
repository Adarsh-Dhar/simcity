import { describe, expect, it } from "vitest"
import fc from "fast-check"
import { createInitialCity } from "./engine"
import { OMEGA_BUILDING_TYPES } from "./omega.catalogue"
import { centreOf, dispatchDroneIfAvailable } from "./omegaServices"
import { settleServiceEvents } from "./serviceEvents"
import { BASE_TIME } from "./test-utils"
import type { Building, CityState } from "./types"

function active(id: string, type: string, x: number, y: number): Building {
  return { id, type, x, y, rotation: 0, level: 1, status: "active", endsAt: null, buffer: 0, connected: true, jobs: [] } as Building
}

function build(podTypes: string[], houses: number, drones: { busyOffset: number }[]): CityState {
  const base = createInitialCity("svc-idempotent", BASE_TIME)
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
const cityArb = fc.tuple(
  fc.array(fc.constantFrom(...OMEGA_BUILDING_TYPES), { maxLength: 12 }),
  fc.integer({ min: 0, max: 12 }),
  fc.array(droneArb, { maxLength: 6 }),
)

describe("Service_Event dispatch idempotency", () => {
  // Feature: buildit-parity-audit-remediation, Property 4: Service_Event dispatch is idempotent
  // **Validates: Requirements 6.13**
  it("repeating settleServiceEvents at the same now changes no state", () => {
    fc.assert(
      fc.property(cityArb, fc.integer({ min: 0, max: 3_600_000 }), ([podTypes, houses, drones], tickOffset) => {
        const T = BASE_TIME + tickOffset
        const first = settleServiceEvents(build(podTypes, houses, drones), T)
        const second = settleServiceEvents(first, T)
        expect(second).toEqual(first)
      }),
      { numRuns: 100 },
    )
  })

  // Feature: buildit-parity-audit-remediation, Property 4: Service_Event dispatch is idempotent
  // **Validates: Requirements 6.13**
  it("repeating a dispatch for the same event changes no state", () => {
    fc.assert(
      fc.property(cityArb, fc.integer({ min: 0, max: 3_600_000 }), ([podTypes, houses, drones], tickOffset) => {
        const T = BASE_TIME + tickOffset
        const city = build(podTypes, Math.max(houses, 1), drones)
        const home = city.buildings.find((b) => b.id === "home0")!
        const first = dispatchDroneIfAvailable(city, "evt-1", centreOf(home), T)
        const second = dispatchDroneIfAvailable(first, "evt-1", centreOf(home), T)
        expect(second).toEqual(first)
      }),
      { numRuns: 100 },
    )
  })
})
