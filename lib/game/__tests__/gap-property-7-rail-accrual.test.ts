// Feature: buildit-parity-gap-closure, Property 7: Rail accrual never exceeds capacity or the settle cap
// **Validates: Requirements 6.7, 6.8**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { HOUR_MS, SIMULATION } from "../config"
import { createInitialCity } from "../engine"
import { findRailLines } from "../rail"
import { settleRail, trainCapacity } from "../trains"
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

const SINCE = 1_000_000

function build(gap: number, levels: number[], population: number, pending: number): { city: CityState; lineId: string } {
  const base = createInitialCity("gap-p7", SINCE)
  const tracks = Array.from({ length: gap - 1 }, (_, i) => ({ ...station(`tr-${i}`, i + 1), type: TRAINS.trackBuildingId }))
  const buildings = [station("st-a", 0), ...tracks, station("st-b", gap)]
  const line = findRailLines(buildings)[0]
  const trains = levels.map((level, i) => ({ id: `${line.id}-train-${i + 1}`, lineId: line.id, level }))
  const city: CityState = {
    ...base,
    buildings,
    population,
    lastSettledAt: SINCE,
    rail: { lines: { [line.id]: { trains, pendingRailCurrency: pending } } },
  }
  return { city, lineId: line.id }
}

const arbCase = fc.record({
  gap: fc.integer({ min: 2, max: 40 }),
  levels: fc.array(fc.integer({ min: 1, max: 8 }), { minLength: 1, maxLength: TRAINS.maxTrains }),
  population: fc.integer({ min: 0, max: 5_000_000 }),
  pending: fc.integer({ min: 0, max: 1000 }),
  elapsedMs: fc.integer({ min: 0, max: 400 * HOUR_MS }),
})

describe("Property 7: Rail accrual never exceeds capacity or the settle cap", () => {
  it("test fixture forms a rail line", () => {
    expect(findRailLines(build(4, [1], 0, 0).city.buildings)).toHaveLength(1)
  })

  it("accrual per trip never exceeds train capacity, using at most settleCapHours of elapsed time", () => {
    fc.assert(
      fc.property(arbCase, ({ gap, levels, population, pending, elapsedMs }) => {
        const { city, lineId } = build(gap, levels, population, pending)
        const line = findRailLines(city.buildings)[0]
        const result = settleRail(city, SINCE + elapsedMs)
        const gained = result.rail!.lines[lineId].pendingRailCurrency - pending
        expect(gained).toBeGreaterThanOrEqual(0)

        const windowSec = Math.min(elapsedMs, SIMULATION.settleCapHours * HOUR_MS) / 1000
        const tripSec = (2 * line.length) / TRAINS.speedTilesPerSecond + 2 * line.stationIds.length * TRAINS.dwellSeconds
        const trips = Math.floor(windowSec / tripSec)
        // Each train runs at most `trips` round trips, each loading at most its capacity.
        const maxPassengers = levels.reduce((sum, level) => sum + trips * trainCapacity(level), 0)
        expect(gained).toBeLessThanOrEqual(maxPassengers * TRAINS.railCurrencyPerPassenger + 1e-9)
        // Total simulated trips per call are bounded too.
        const maxCap = Math.max(...levels.map(trainCapacity))
        expect(gained).toBeLessThanOrEqual(TRAINS.tripsPerSettle * maxCap * TRAINS.railCurrencyPerPassenger + 1e-9)
      }),
      { numRuns: 100 },
    )
  })

  it("elapsed time beyond the settle cap yields the same accrual as exactly the cap", () => {
    fc.assert(
      fc.property(arbCase, fc.integer({ min: 1, max: 1000 * HOUR_MS }), ({ gap, levels, population, pending }, extraMs) => {
        const { city, lineId } = build(gap, levels, population, pending)
        const capMs = SIMULATION.settleCapHours * HOUR_MS
        const atCap = settleRail(city, SINCE + capMs).rail!.lines[lineId].pendingRailCurrency
        const beyond = settleRail(city, SINCE + capMs + extraMs).rail!.lines[lineId].pendingRailCurrency
        expect(beyond).toBe(atCap)
      }),
      { numRuns: 100 },
    )
  })
})
