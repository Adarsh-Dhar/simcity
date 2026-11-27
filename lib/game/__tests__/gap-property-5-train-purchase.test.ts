// Feature: buildit-parity-gap-closure, Property 5: Train purchase is an affordability gate
// **Validates: Requirements 6.3, 6.4**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { createInitialCity } from "../engine"
import { findRailLines } from "../rail"
import { buyTrain } from "../trains"
import { TRAIN_SHOP_TRAIN } from "../trains.catalogue"
import { TRAINS } from "../tuning"
import type { Building, CityState } from "../types"

const station = (id: string, x: number): Building => ({
  id,
  type: TRAINS.stationBuildingId,
  x,
  y: 0,
  rotation: 0,
  level: 1,
  status: "active",
  endsAt: null,
  buffer: 0,
  connected: true,
  jobs: [],
  abandoned: false,
  suspended: false,
})

function cityWith(simoleons: number, trainCount: number): { city: CityState; lineId: string } {
  const base = createInitialCity("gap-p5", 1_000_000)
  const buildings = [station("st-a", 0), station("st-b", 4)]
  const lineId = findRailLines(buildings)[0].id
  const trains = Array.from({ length: trainCount }, (_, i) => ({ id: `${lineId}-train-${i + 1}`, lineId, level: 1 }))
  const city: CityState = {
    ...base,
    simoleons,
    buildings,
    rail: trainCount > 0 ? { lines: { [lineId]: { trains, pendingRailCurrency: 0 } } } : { lines: {} },
  }
  return { city, lineId }
}

describe("Property 5: Train purchase is an affordability gate", () => {
  it("test fixture forms a rail line", () => {
    expect(findRailLines(cityWith(0, 0).city.buildings)).toHaveLength(1)
  })

  it("succeeds, deducts exactly the buy cost and adds one train when affordable and below the cap", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: TRAINS.maxTrains - 1 }), fc.integer({ min: 0, max: 100_000 }), (count, extra) => {
        const balance = TRAIN_SHOP_TRAIN.price + extra
        const { city, lineId } = cityWith(balance, count)
        const result = buyTrain(city, lineId, 2_000_000)
        expect(result.ok).toBe(true)
        if (!result.ok) return
        expect(result.state.simoleons).toBe(balance - TRAIN_SHOP_TRAIN.price)
        const trains = result.state.rail!.lines[lineId].trains
        expect(trains).toHaveLength(count + 1)
        expect(trains[trains.length - 1].level).toBe(1)
      }),
      { numRuns: 100 },
    )
  })

  it("rejects and leaves the city unchanged when Simoleons are insufficient", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: TRAINS.maxTrains - 1 }), fc.integer({ min: 0, max: TRAIN_SHOP_TRAIN.price - 1 }), (count, balance) => {
        const { city, lineId } = cityWith(balance, count)
        const snapshot = JSON.stringify(city)
        const result = buyTrain(city, lineId, 2_000_000)
        expect(result.ok).toBe(false)
        expect(JSON.stringify(city)).toBe(snapshot)
      }),
      { numRuns: 100 },
    )
  })
})
