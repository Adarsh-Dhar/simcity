import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { createInitialCity } from "./engine"
import { dispatchTrain, type SlotTask } from "./railDispatch"
import { TRAIN_CARS } from "./trains.catalogue"
import { MAX_CARS_PER_TRAIN } from "./trains.catalogue"
import { TRAINS } from "./tuning"
import type { Building, CityState, DeliveryRequirement } from "./types"

const NOW = 10_000_000
const LINE = "rail-a"

function piece(id: string, type: string, x: number, y: number): Building {
  return { id, type, x, y, rotation: 0, level: 1, status: "active", endsAt: null, buffer: 0, connected: true, jobs: [] }
}

function setup(carIds: string[], requirements: DeliveryRequirement[]): CityState {
  const base = createInitialCity("dispatch-prop", NOW)
  const task: SlotTask = { slotIndex: 0, requirements, timeLimitMs: 60_000, reward: 500, expiresAt: NOW + 60_000, seed: "x#0" }
  return {
    ...base,
    buildings: [piece("a", TRAINS.stationBuildingId, 0, 0), piece("t", TRAINS.trackBuildingId, 4, 0), piece("b", TRAINS.stationBuildingId, 6, 0)],
    rail: { lines: { [LINE]: { trains: [{ id: "tr", lineId: LINE, level: 1, config: { trainId: "tr", carIds } }], pendingRailCurrency: 0 } } },
    deliverySlots: { [LINE]: [task] },
  }
}

/** Independent oracle: capacity of a kind held by the cars. */
function held(carIds: string[], kind: string): number {
  return carIds.reduce((s, id) => s + (TRAIN_CARS.find((c) => c.id === id && c.kind === kind)?.capacity ?? 0), 0)
}

const carIdArb = fc.constantFrom(...TRAIN_CARS.map((c) => c.id))
const configArb = fc.array(carIdArb, { minLength: 0, maxLength: MAX_CARS_PER_TRAIN })
const requirementArb: fc.Arbitrary<DeliveryRequirement> = fc.record({
  itemId: fc.constantFrom("passenger", "cargo"),
  quantity: fc.integer({ min: 1, max: 400 }),
})
const requirementsArb = fc.array(requirementArb, { minLength: 1, maxLength: 2 })

describe("trains dispatch property", () => {
  // Feature: buildit-mechanics-parity-rebuild, Property 15: Delivery dispatch validates the full requirement set
  // **Validates: Requirements 4.2, 4.3**
  it("dispatch succeeds iff every requirement is met; rejection names the first unmet one and changes nothing", () => {
    fc.assert(
      fc.property(configArb, requirementsArb, (carIds, requirements) => {
        const city = setup(carIds, requirements)
        const before = JSON.stringify(city)
        const firstUnmet = requirements.findIndex((q) => held(carIds, q.itemId) < q.quantity)
        const result = dispatchTrain(city, LINE, "tr", 0, NOW)
        if (firstUnmet === -1) {
          expect(result.ok).toBe(true)
          if (result.ok) {
            expect(result.state.rail!.lines[LINE].trains[0].awayUntil).toBeGreaterThan(NOW)
            expect((result.state.deliverySlots![LINE][0] as SlotTask).dispatch?.trainId).toBe("tr")
          }
        } else {
          expect(result.ok).toBe(false)
          if (!result.ok) {
            expect(result.error.code).toBe("rule_violation")
            expect(result.error.details).toMatchObject({ requirementIndex: firstUnmet, required: requirements[firstUnmet].quantity })
          }
        }
        // Input state is never mutated.
        expect(JSON.stringify(city)).toBe(before)
      }),
      { numRuns: 200 },
    )
  })
})
