import { describe, expect, it } from "vitest"
import { HOUR_MS } from "./config"
import { createInitialCity } from "./engine"
import { buyTrain, collectRail, settleRail, trainCapacity, trainUpgradeCost, upgradeTrain } from "./trains"
import { TRAINS } from "./tuning"
import type { Building, CityState } from "./types"

function piece(id: string, type: string, x: number, y: number): Building {
  return { id, type, x, y, rotation: 0, level: 1, status: "active", endsAt: null, buffer: 0, connected: true, jobs: [] }
}
const NOW = 10_000_000
const LINE = "rail-a"
function cityWithLine(extra: Partial<CityState> = {}): CityState {
  const base = createInitialCity("trains-unit", NOW)
  return {
    ...base,
    simoleons: 100_000,
    population: 5000,
    lastSettledAt: NOW,
    buildings: [piece("a", TRAINS.stationBuildingId, 0, 0), piece("t", TRAINS.trackBuildingId, 4, 0), piece("b", TRAINS.stationBuildingId, 6, 0)],
    ...extra,
  }
}
function ok(r: ReturnType<typeof buyTrain>): CityState {
  if (!r.ok) throw new Error(r.error.message)
  return r.state
}

describe("tables", () => {
  it("level 6 holds the level 5 capacity and costs clamp", () => {
    expect(trainCapacity(1)).toBe(TRAINS.capacityByLevel[0])
    expect(trainCapacity(6)).toBe(trainCapacity(5))
    expect(trainUpgradeCost(1)).toBe(TRAINS.upgradeCostByLevel[0])
  })
})

describe("buyTrain", () => {
  it("charges the buy cost and adds a level 1 train", () => {
    const c = ok(buyTrain(cityWithLine(), LINE, NOW))
    expect(c.simoleons).toBe(100_000 - TRAINS.buyCost)
    expect(c.rail?.lines[LINE].trains).toEqual([{ id: `${LINE}-train-1`, lineId: LINE, level: 1 }])
  })
  it("rejects unknown lines, unaffordable buys and the train cap without changing state", () => {
    const city = cityWithLine()
    const unknown = buyTrain(city, "nope", NOW)
    expect(!unknown.ok && unknown.error.code).toBe("not_found")
    const poor = buyTrain({ ...city, simoleons: TRAINS.buyCost - 1 }, LINE, NOW)
    expect(!poor.ok && poor.error.code).toBe("unaffordable")
    let c = city
    for (let i = 0; i < TRAINS.maxTrains; i++) c = ok(buyTrain(c, LINE, NOW))
    const capped = buyTrain(c, LINE, NOW)
    expect(!capped.ok && capped.error.code).toBe("limit_reached")
  })
  it("applies a repeated idempotency key once", () => {
    const first = ok(buyTrain(cityWithLine(), LINE, NOW, "buy-key-0001"))
    const again = ok(buyTrain(first, LINE, NOW, "buy-key-0001"))
    expect(again.rail?.lines[LINE].trains).toHaveLength(1)
    expect(again.simoleons).toBe(first.simoleons)
  })
})

describe("upgradeTrain", () => {
  const trainId = `${LINE}-train-1`
  const owned = () => ok(buyTrain(cityWithLine({ railCurrency: 10_000 }), LINE, NOW))
  it("spends Rail_Currency and raises the level", () => {
    const c = ok(upgradeTrain(owned(), LINE, trainId, NOW))
    expect(c.rail?.lines[LINE].trains[0].level).toBe(2)
    expect(c.railCurrency).toBe(10_000 - trainUpgradeCost(1))
  })
  it("rejects missing trains, low balance and max level", () => {
    const missing = upgradeTrain(owned(), LINE, "ghost", NOW)
    expect(!missing.ok && missing.error.code).toBe("not_found")
    const poor = upgradeTrain({ ...owned(), railCurrency: 0 }, LINE, trainId, NOW)
    expect(!poor.ok && poor.error.code).toBe("unaffordable")
    const c = owned()
    const maxed: CityState = { ...c, rail: { lines: { [LINE]: { trains: [{ id: trainId, lineId: LINE, level: TRAINS.maxLevel }], pendingRailCurrency: 0 } } } }
    const r = upgradeTrain(maxed, LINE, trainId, NOW)
    expect(!r.ok && r.error.code).toBe("invalid_state")
  })
  it("applies a repeated idempotency key once", () => {
    const first = ok(upgradeTrain(owned(), LINE, trainId, NOW, "upg-key-0001"))
    const again = ok(upgradeTrain(first, LINE, trainId, NOW, "upg-key-0001"))
    expect(again.rail?.lines[LINE].trains[0].level).toBe(2)
    expect(again.railCurrency).toBe(first.railCurrency)
  })
})

describe("settleRail and collectRail", () => {
  it("leaves cities without rail state untouched", () => {
    const c = cityWithLine()
    expect(settleRail(c, NOW + HOUR_MS)).toBe(c)
  })
  it("accrues pending currency for a running train, then collect moves it to the balance once", () => {
    const bought = ok(buyTrain(cityWithLine(), LINE, NOW))
    const settled = settleRail(bought, NOW + 2 * HOUR_MS)
    expect(settled.railPendingCurrency).toBeGreaterThan(0)
    const first = ok(collectRail(settled, NOW, "col-key-0001"))
    expect(first.railCurrency).toBe(settled.railPendingCurrency)
    expect(first.railPendingCurrency).toBe(0)
    const again = ok(collectRail(first, NOW, "col-key-0001"))
    expect(again.railCurrency).toBe(first.railCurrency)
  })
  it("accrues nothing for a zero window or a line without trains", () => {
    const bought = ok(buyTrain(cityWithLine(), LINE, NOW))
    expect(settleRail(bought, NOW)).toBe(bought)
    const empty = { ...cityWithLine(), rail: { lines: {} } }
    expect(settleRail(empty, NOW + HOUR_MS).railPendingCurrency).toBe(0)
  })
})
