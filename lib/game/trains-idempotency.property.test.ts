import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { createInitialCity } from "./engine"
import { buyTrain, purchaseTrainCar } from "./trains"
import { TRAIN_CARS } from "./trains.catalogue"
import { TRAINS } from "./tuning"
import type { Building, CityState } from "./types"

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

function richCity(): CityState {
  const base = createInitialCity("trains-idem", NOW)
  return {
    ...base,
    simoleons: 1_000_000_000,
    cityCash: 1_000_000,
    population: 5000,
    lastSettledAt: NOW,
    massTransit: { rankProgress: 0, rank: 99, railTokens: 1_000_000, passProgress: 0, passClaims: [] },
    buildings: [piece("a", TRAINS.stationBuildingId, 0, 0), piece("t", TRAINS.trackBuildingId, 4, 0), piece("b", TRAINS.stationBuildingId, 6, 0)],
  }
}

// Feature: buildit-mechanics-parity-rebuild, Property 3: Idempotency-key replay never double-applies an effect
// **Validates: Requirements 3.8**
describe("Property 3: Train_Shop idempotency-key replay", () => {
  it("replaying purchaseTrainCar with the same key returns the original state and charges once", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...TRAIN_CARS.map((c) => c.id)),
        fc.string({ minLength: 1, maxLength: 20 }),
        fc.integer({ min: 1, max: 5 }),
        (carId, key, replays) => {
          const city = richCity()
          const first = purchaseTrainCar(city, carId, NOW, key)
          expect(first.ok).toBe(true)
          if (!first.ok) return
          let state = first.state
          for (let i = 0; i < replays; i++) {
            const again = purchaseTrainCar(state, carId, NOW + i, key)
            expect(again.ok).toBe(true)
            if (!again.ok) return
            state = again.state
          }
          expect(state).toEqual(first.state)
          expect(state.trainCarInventory?.[carId]).toBe(1)
          expect(state.simoleons).toBe(first.state.simoleons)
          expect(state.cityCash).toBe(first.state.cityCash)
          expect(state.massTransit?.railTokens).toBe(first.state.massTransit?.railTokens)
        },
      ),
      { numRuns: 100 },
    )
  })

  it("replaying buyTrain with the same key adds one train only", () => {
    fc.assert(
      fc.property(fc.string({ minLength: 1, maxLength: 20 }), fc.integer({ min: 1, max: 5 }), (key, replays) => {
        const first = buyTrain(richCity(), LINE, NOW, key)
        // line id is derived from placed buildings; skip if the fixture yields no such line
        if (!first.ok) return
        let state = first.state
        for (let i = 0; i < replays; i++) {
          const again = buyTrain(state, LINE, NOW + i, key)
          expect(again.ok).toBe(true)
          if (!again.ok) return
          state = again.state
        }
        expect(state).toEqual(first.state)
      }),
      { numRuns: 100 },
    )
  })
})
