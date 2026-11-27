import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { createInitialCity } from "./engine"
import { dispatchTrain, firstUnmetRequirement, generateDeliveryTask, type SlotTask } from "./railDispatch"
import { TRAIN_CARS } from "./trains.catalogue"
import { TRAINS } from "./tuning"
import type { Building, CityState, DeliveryTask } from "./types"

const NOW = 10_000_000
const LINE = "rail-a"
const piece = (id: string, type: string, x: number, y: number): Building => ({
  id,
  type,
  x,
  y,
  rotation: 0,
  level: 1,
  status: "active",
  endsAt: null,
  buffer: 0,
  connected: true,
  jobs: [],
})

function cityWith(carIds: string[], task: DeliveryTask): CityState {
  const base = createInitialCity("trains-satisfiability", NOW)
  return {
    ...base,
    buildings: [piece("a", TRAINS.stationBuildingId, 0, 0), piece("t", TRAINS.trackBuildingId, 4, 0), piece("b", TRAINS.stationBuildingId, 6, 0)],
    rail: { lines: { [LINE]: { trains: [{ id: "tr", lineId: LINE, level: 1, config: { trainId: "tr", carIds } }], pendingRailCurrency: 0 } } },
    deliverySlots: { [LINE]: [task as SlotTask] },
  }
}

const carsOfKind = (kind: string) => TRAIN_CARS.filter((c) => c.kind === kind)

/** For each requirement, pick random cars of its kind until the capacity is reached. */
function coveringCars(task: DeliveryTask, picks: number[]): string[] {
  const out: string[] = []
  let p = 0
  for (const req of task.requirements) {
    const pool = carsOfKind(req.itemId)
    let have = 0
    while (have < req.quantity) {
      const car = pool[picks[p++ % picks.length] % pool.length]
      out.push(car.id)
      have += car.capacity
    }
  }
  return out
}

// Feature: buildit-mechanics-parity-rebuild, Property 14: Delivery_Task config satisfiability is monotonic
// **Validates: Requirements 4.1, 4.12**
describe("Property 14: Delivery_Task config satisfiability is monotonic", () => {
  it("any config with enough capacity of each required kind (plus any extra cars) dispatches successfully", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 5 }),
        fc.integer({ min: 1, max: 30 }),
        fc.string(),
        fc.array(fc.nat(100), { minLength: 1, maxLength: 20 }),
        fc.array(fc.constantFrom(...TRAIN_CARS.map((c) => c.id)), { maxLength: 6 }),
        (slot, rank, seed, picks, extras) => {
          const task = generateDeliveryTask(slot, rank, seed, NOW)
          const base = coveringCars(task, picks)
          expect(firstUnmetRequirement(base, task.requirements)).toBeNull()
          const config = [...base, ...extras]
          expect(firstUnmetRequirement(config, task.requirements)).toBeNull()
          const result = dispatchTrain(cityWith(config, task), LINE, "tr", slot, NOW)
          expect(result.ok).toBe(true)
        },
      ),
      { numRuns: 100 },
    )
  })
})
