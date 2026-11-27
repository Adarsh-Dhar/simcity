import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { createInitialCity } from "./engine"
import { buyTrain, purchaseTrainCar } from "./trains"
import { TRAIN_CARS, TRAIN_SHOP_TRAIN } from "./trains.catalogue"
import { TRAINS } from "./tuning"
import type { Building, CityState } from "./types"

const NOW = 10_000_000
function piece(id: string, type: string, x: number, y: number): Building {
  return { id, type, x, y, rotation: 0, level: 1, status: "active", endsAt: null, buffer: 0, connected: true, jobs: [] }
}
const LINE = "rail-a"
const lineBuildings = [piece("a", TRAINS.stationBuildingId, 0, 0), piece("t", TRAINS.trackBuildingId, 4, 0), piece("b", TRAINS.stationBuildingId, 6, 0)]

function makeCity(balances: { simoleons: number; cityCash: number; railTokens: number; rank: number }, buildings: Building[] = []): CityState {
  return {
    ...createInitialCity("trains-prop", NOW),
    simoleons: balances.simoleons,
    cityCash: balances.cityCash,
    lastSettledAt: NOW,
    buildings,
    massTransit: { rankProgress: 0, rank: balances.rank, railTokens: balances.railTokens, passProgress: 0, passClaims: [] },
  }
}
function balanceOf(city: CityState, cur: "simoleons" | "cityCash" | "railTokens"): number {
  return cur === "railTokens" ? (city.massTransit?.railTokens ?? 0) : city[cur]
}

// Balances cluster around prices so both sides of "sufficient funds" are exercised.
const around = (price: number) => fc.oneof(fc.integer({ min: 0, max: price * 2 + 5 }), fc.constantFrom(Math.max(0, price - 1), price, price + 1))
const balancesArb = (price: number, cur: "simoleons" | "cityCash" | "railTokens") =>
  fc.record({
    simoleons: cur === "simoleons" ? around(price) : fc.integer({ min: 0, max: 100_000 }),
    cityCash: cur === "cityCash" ? around(price) : fc.integer({ min: 0, max: 1000 }),
    railTokens: cur === "railTokens" ? around(price) : fc.integer({ min: 0, max: 1000 }),
    rank: fc.integer({ min: 1, max: 6 }),
  })

describe("Train_Shop all-or-nothing", () => {
  // Feature: buildit-mechanics-parity-rebuild, Property 1: Purchases and upgrades are all-or-nothing
  it("Train_Car purchase (Simoleons, City Cash, Rail_Token) succeeds iff unlocked and affordable; otherwise state is untouched", () => {
    // **Validates: Requirements 3.3, 3.4, 3.5, 3.7, 5.4, 5.5, 5.6**
    fc.assert(
      fc.property(
        fc.constantFrom(...TRAIN_CARS).chain((car) => fc.record({ car: fc.constant(car), balances: balancesArb(car.price, car.currencyId) })),
        fc.record({ ownedBefore: fc.integer({ min: 0, max: 3 }) }),
        ({ car, balances }, { ownedBefore }) => {
          const city: CityState = { ...makeCity(balances), trainCarInventory: ownedBefore ? { [car.id]: ownedBefore } : undefined }
          const snapshot = structuredClone(city)
          const unlocked = balances.rank >= car.unlock.rank
          const affordable = balanceOf(city, car.currencyId) >= car.price
          const r = purchaseTrainCar(city, car.id, NOW)
          expect(city).toEqual(snapshot)
          if (unlocked && affordable) {
            expect(r.ok).toBe(true)
            if (!r.ok) return
            expect(balanceOf(r.state, car.currencyId)).toBe(balanceOf(city, car.currencyId) - car.price)
            for (const other of ["simoleons", "cityCash", "railTokens"] as const) {
              if (other !== car.currencyId) expect(balanceOf(r.state, other)).toBe(balanceOf(city, other))
            }
            expect(r.state.trainCarInventory?.[car.id]).toBe(ownedBefore + 1)
          } else {
            expect(r.ok).toBe(false)
            if (r.ok) return
            expect(r.error.code).toBe(unlocked ? "unaffordable" : "locked")
          }
        },
      ),
      { numRuns: 200 },
    )
  })

  // Feature: buildit-mechanics-parity-rebuild, Property 1: Purchases and upgrades are all-or-nothing
  it("Train purchase succeeds iff the line exists, is below the train cap, is unlocked and affordable; otherwise state is untouched", () => {
    // **Validates: Requirements 3.3, 3.4, 3.5, 3.7**
    fc.assert(
      fc.property(
        balancesArb(TRAIN_SHOP_TRAIN.price, TRAIN_SHOP_TRAIN.currencyId),
        fc.boolean(),
        fc.integer({ min: 0, max: TRAINS.maxTrains }),
        (balances, lineExists, existingTrains) => {
          let city = makeCity(balances, lineExists ? lineBuildings : [])
          if (lineExists) {
            city = {
              ...city,
              rail: {
                lines: {
                  [LINE]: {
                    pendingRailCurrency: 0,
                    trains: Array.from({ length: existingTrains }, (_, i) => ({ id: `${LINE}-train-${i + 1}`, lineId: LINE, level: 1, config: { trainId: `${LINE}-train-${i + 1}`, carIds: [] } })),
                  },
                },
              },
            }
          }
          const lineId = lineExists ? (city.rail ? LINE : LINE) : "missing-line"
          const snapshot = structuredClone(city)
          const r = buyTrain(city, lineId, NOW)
          expect(city).toEqual(snapshot)
          const ok = lineExists && existingTrains < TRAINS.maxTrains && balances.rank >= TRAIN_SHOP_TRAIN.unlock.rank && balances.simoleons >= TRAIN_SHOP_TRAIN.price
          expect(r.ok).toBe(ok)
          if (r.ok) {
            expect(r.state.simoleons).toBe(balances.simoleons - TRAIN_SHOP_TRAIN.price)
            expect(r.state.rail?.lines[LINE].trains).toHaveLength(existingTrains + 1)
          } else {
            expect(r.error.code).toBe(!lineExists ? "not_found" : existingTrains >= TRAINS.maxTrains ? "limit_reached" : "unaffordable")
          }
        },
      ),
      { numRuns: 200 },
    )
  })
})
