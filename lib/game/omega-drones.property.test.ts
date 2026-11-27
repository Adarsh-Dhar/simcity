import { describe, expect, it } from "vitest"
import fc from "fast-check"
import { BUILDING_BY_ID } from "./config"
import { createInitialCity } from "./engine"
import { DRONE_FLEET_MAX, DRONE_RESPONSE_SECONDS, DRONES_PER_OMEGA_BUILDING, OMEGA_BUILDING_TYPES } from "./omega.catalogue"
import { dispatchDroneIfAvailable } from "./omegaServices"
import { BASE_TIME } from "./test-utils"
import type { Building, CityState } from "./types"

function active(id: string, type: string, x: number, y: number): Building {
  return { id, type, x, y, rotation: 0, level: 1, status: "active", endsAt: null, buffer: 0, connected: true, jobs: [] } as Building
}

const HUB = active("hub", "control_hub", 50, 50)
const PLANT = active("plant", "power_plant", 44, 50)
const hubDef = BUILDING_BY_ID.get("control_hub")!
const HUB_CENTRE = { x: 50 + (hubDef.width - 1) / 2, y: 50 + (hubDef.height - 1) / 2 }
const RADIUS = hubDef.service!.radius

const droneArb = fc.record({
  // offset relative to BASE_TIME in ms: <= 0 means idle, > 0 means busy
  busyOffset: fc.integer({ min: -5000, max: 60_000 }),
})

function build(podTypes: string[], drones: { busyOffset: number }[], withHub: boolean): CityState {
  const base = createInitialCity("drones", BASE_TIME)
  const pods = podTypes.map((t, i) => active(`pod${i}`, t, 5 + (i % 8) * 2, 5 + Math.floor(i / 8) * 2))
  return {
    ...base,
    buildings: [...(withHub ? [PLANT, HUB] : []), ...pods],
    omega: {
      buildings: {},
      neoSimoleons: 0,
      neoBankAccrual: 0,
      skyBridges: [],
      drones: drones.map((d, i) => (d.busyOffset > 0 ? { id: `s${i}`, busyUntil: BASE_TIME + d.busyOffset } : { id: `s${i}` })),
    },
  } as CityState
}

describe("Emergency Drone dispatch", () => {
  // Feature: buildit-mechanics-parity-rebuild, Property 9: Emergency Drone dispatch depends on coverage and availability
  // **Validates: Requirements 8.1, 8.2**
  it("dispatches one idle drone iff the tile is covered and a drone is idle; otherwise leaves the city unchanged", () => {
    fc.assert(
      fc.property(
        fc.array(fc.constantFrom(...OMEGA_BUILDING_TYPES), { maxLength: 12 }),
        fc.array(droneArb, { maxLength: 6 }),
        fc.boolean(),
        fc.integer({ min: 20, max: 80 }),
        fc.integer({ min: 20, max: 80 }),
        (podTypes, drones, withHub, tx, ty) => {
          const city = build(podTypes, drones, withHub)
          const tile = { x: tx, y: ty }
          const result = dispatchDroneIfAvailable(city, "fire-1", tile, BASE_TIME)

          const covered = withHub && Math.hypot(HUB_CENTRE.x - tx, HUB_CENTRE.y - ty) <= RADIUS
          const entitled = Math.min(DRONE_FLEET_MAX, podTypes.length * DRONES_PER_OMEGA_BUILDING)
          const idleExists = drones.some((d) => d.busyOffset <= 0) || entitled > drones.length

          if (covered && idleExists) {
            const fleet = result.omega!.drones
            const busy = fleet.filter((d) => d.targetEventId === "fire-1")
            expect(busy).toHaveLength(1)
            expect(busy[0].busyUntil).toBe(BASE_TIME + DRONE_RESPONSE_SECONDS * 1000)
            expect(busy[0].targetTile).toEqual(tile)
            expect(result.buildings).toBe(city.buildings)
          } else {
            expect(result).toBe(city)
          }
        },
      ),
      { numRuns: 100 },
    )
  })
})
