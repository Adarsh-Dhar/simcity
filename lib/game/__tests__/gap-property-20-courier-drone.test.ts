// Feature: buildit-parity-gap-closure, Property 20: Courier Drone collection is gated by powered Control Grid coverage
// **Validates: Requirements 8.12, 8.13**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { courierDroneCollect, createInitialCity } from "../engine"
import type { Building, CityState, ProductionJob } from "../types"

const TAG = "Feature: buildit-parity-gap-closure, Property 20: Courier Drone collection is gated by powered Control Grid coverage"

function building(id: string, type: string, x: number, y: number, extra: Partial<Building> = {}): Building {
  return { id, type, x, y, rotation: 0, level: 1, status: "active", endsAt: null, buffer: 0, connected: true, jobs: [], ...extra } as Building
}

function job(id: string, buildingId: string, qty: number): ProductionJob {
  return { id, buildingId, inputs: {}, outputs: { timber: qty }, startedAt: 0, endsAt: 1, status: "ready" }
}

interface Scenario {
  hubPresent: boolean
  hubInRange: boolean
  hubSuspended: boolean
  plantPresent: boolean
  plantInRange: boolean
  droneFinished: boolean
  qtys: number[]
}

const arbScenario: fc.Arbitrary<Scenario> = fc.record({
  hubPresent: fc.boolean(),
  hubInRange: fc.boolean(),
  hubSuspended: fc.boolean(),
  plantPresent: fc.boolean(),
  plantInRange: fc.boolean(),
  droneFinished: fc.boolean(),
  qtys: fc.array(fc.integer({ min: 1, max: 5 }), { minLength: 1, maxLength: 4 }),
})

function build(s: Scenario): CityState {
  const base = { ...createInitialCity("gap-p20", 1_000_000), simoleons: 1_000_000, inventory: { ...createInitialCity("x", 0).inventory, timber: 0 } }
  const droneJobs = s.qtys.map((q, i) => job(`j${i}`, "drone", q))
  const buildings: Building[] = [
    building("drone", "courier_drone", 10, 10, {
      jobs: droneJobs,
      ...(s.droneFinished ? {} : { status: "under_construction" as const, endsAt: 9_999_999 }),
    }),
  ]
  if (s.hubPresent) {
    // Control_Hub radius 20: 6 tiles away is in range, 60 tiles away is not.
    const hx = s.hubInRange ? 16 : 70
    buildings.push(building("hub", "control_hub", hx, 10, { suspended: s.hubSuspended }))
    if (s.plantPresent) {
      // Coal plant range 18: adjacent to the hub is in range, 60 tiles further is not.
      buildings.push(building("plant", "power_plant", s.plantInRange ? hx : hx + 60, s.plantInRange ? 16 : 10))
    }
  }
  return { ...base, buildings }
}

function expectedCollect(s: Scenario): boolean {
  return s.droneFinished && s.hubPresent && s.hubInRange && !s.hubSuspended && s.plantPresent && s.plantInRange
}

describe(TAG, () => {
  it("collects ready jobs iff the drone is covered by a powered Control Grid (Req 8.12, 8.13)", () => {
    fc.assert(
      fc.property(arbScenario, (s) => {
        const city = build(s)
        const after = courierDroneCollect(city, 2_000_000)
        const drone = after.buildings.find((b) => b.id === "drone")!
        if (expectedCollect(s)) {
          expect(drone.jobs).toHaveLength(0)
          expect(after.inventory.timber ?? 0).toBe(s.qtys.reduce((a, b) => a + b, 0))
        } else {
          expect(after).toBe(city)
          expect(drone.jobs).toHaveLength(s.qtys.length)
          expect(drone.jobs.every((j) => j.status === "ready")).toBe(true)
        }
      }),
      { numRuns: 100 },
    )
  })

  it("never collects without any Courier Drone", () => {
    const city = build({ hubPresent: true, hubInRange: true, hubSuspended: false, plantPresent: true, plantInRange: true, droneFinished: true, qtys: [3] })
    const noDrone = { ...city, buildings: city.buildings.map((b) => (b.id === "drone" ? { ...b, type: "power_plant" } : b)) }
    expect(courierDroneCollect(noDrone, 2_000_000)).toBe(noDrone)
  })
})
