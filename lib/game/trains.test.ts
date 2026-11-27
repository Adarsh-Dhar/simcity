import { describe, expect, it } from "vitest"
import { createInitialCity } from "./engine"
import { buyTrain, purchaseTrainCar, setTrainConfig, TRAIN_CARS_BY_ID, validateTrainConfig } from "./trains"
import { MAX_CARS_PER_TRAIN, TRAIN_CARS, TRAIN_SHOP_TRAIN } from "./trains.catalogue"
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
    simoleons: 1_000_000,
    cityCash: 1000,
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
const mt = (railTokens: number, rank = 1) => ({ rankProgress: 0, rank, railTokens, passProgress: 0, passClaims: [] })
describe("catalogue", () => {
  it("has 11 cars with in-range capacity and price", () => {
    expect(TRAIN_CARS).toHaveLength(11)
    for (const c of TRAIN_CARS) {
      expect(Number.isInteger(c.capacity) && c.capacity >= 1 && c.capacity <= 9999).toBe(true)
      expect(Number.isInteger(c.price) && c.price >= 1 && c.price <= 999_999_999).toBe(true)
    }
    expect(new Set(TRAIN_CARS.map((c) => c.id)).size).toBe(11)
  })
})
describe("validateTrainConfig", () => {
  const cfg = (carIds: string[]) => ({ trainId: "t", carIds })
  it("accepts 1..max known cars and names the violated rule otherwise", () => {
    expect(validateTrainConfig(cfg(["cargo_boxcar"]), TRAIN_CARS_BY_ID, MAX_CARS_PER_TRAIN)).toEqual({ ok: true })
    expect(validateTrainConfig(cfg([]), TRAIN_CARS_BY_ID, MAX_CARS_PER_TRAIN)).toEqual({ ok: false, rule: "min_cars" })
    expect(validateTrainConfig(cfg(Array(MAX_CARS_PER_TRAIN + 1).fill("cargo_boxcar")), TRAIN_CARS_BY_ID, MAX_CARS_PER_TRAIN)).toEqual({ ok: false, rule: "max_cars" })
    expect(validateTrainConfig(cfg(["nope"]), TRAIN_CARS_BY_ID, MAX_CARS_PER_TRAIN)).toEqual({ ok: false, rule: "unknown_car" })
  })
})
describe("buyTrain", () => {
  it("charges the train price and adds a train with an empty config", () => {
    const c = ok(buyTrain(cityWithLine(), LINE, NOW))
    expect(c.simoleons).toBe(1_000_000 - TRAIN_SHOP_TRAIN.price)
    expect(c.rail?.lines[LINE].trains).toEqual([{ id: `${LINE}-train-1`, lineId: LINE, level: 1, config: { trainId: `${LINE}-train-1`, carIds: [] } }])
  })
  it("rejects unknown lines, unaffordable buys and the train cap", () => {
    const city = cityWithLine()
    const unknown = buyTrain(city, "nope", NOW)
    expect(!unknown.ok && unknown.error.code).toBe("not_found")
    const poor = buyTrain({ ...city, simoleons: TRAIN_SHOP_TRAIN.price - 1 }, LINE, NOW)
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
describe("purchaseTrainCar", () => {
  it("debits Simoleons, City Cash or Rail_Tokens and adds one car", () => {
    const base = cityWithLine({ massTransit: mt(500, 5) })
    const sim = ok(purchaseTrainCar(base, "passenger_basic", NOW))
    expect(sim.simoleons).toBe(base.simoleons - 2_000)
    expect(sim.trainCarInventory).toEqual({ passenger_basic: 1 })
    const cash = ok(purchaseTrainCar(base, "cargo_flatbed", NOW))
    expect(cash.cityCash).toBe(base.cityCash - 40)
    const tok = ok(purchaseTrainCar(base, "cargo_armoured", NOW))
    expect(tok.massTransit?.railTokens).toBe(420)
    expect(tok.simoleons).toBe(base.simoleons)
  })
  it("rejects insufficient Rail_Tokens and locked cars without changing state", () => {
    const poor = cityWithLine({ massTransit: mt(10, 5) })
    const r = purchaseTrainCar(poor, "cargo_armoured", NOW)
    expect(!r.ok && r.error.code).toBe("unaffordable")
    expect(!r.ok && r.error.message).toContain("Rail_Tokens")
    const locked = purchaseTrainCar(cityWithLine({ massTransit: mt(500, 1) }), "cargo_armoured", NOW)
    expect(!locked.ok && locked.error.code).toBe("locked")
    const missing = purchaseTrainCar(cityWithLine(), "ghost", NOW)
    expect(!missing.ok && missing.error.code).toBe("not_found")
  })
  it("applies a repeated idempotency key once", () => {
    const first = ok(purchaseTrainCar(cityWithLine(), "passenger_basic", NOW, "car-key-0001"))
    const again = ok(purchaseTrainCar(first, "passenger_basic", NOW, "car-key-0001"))
    expect(again).toEqual(first)
    expect(again.trainCarInventory?.passenger_basic).toBe(1)
  })
})
describe("setTrainConfig", () => {
  const trainId = `${LINE}-train-1`
  const owned = () => {
    let c = ok(buyTrain(cityWithLine(), LINE, NOW))
    c = ok(purchaseTrainCar(c, "passenger_basic", NOW))
    return ok(purchaseTrainCar(c, "cargo_boxcar", NOW))
  }
  it("stores an owned, valid configuration in order", () => {
    const c = ok(setTrainConfig(owned(), LINE, trainId, ["passenger_basic", "cargo_boxcar"], NOW))
    expect(c.rail?.lines[LINE].trains[0].config).toEqual({ trainId, carIds: ["passenger_basic", "cargo_boxcar"] })
  })
  it("rejects rule violations and unowned cars, leaving state unchanged", () => {
    const city = owned()
    const empty = setTrainConfig(city, LINE, trainId, [], NOW)
    expect(!empty.ok && empty.error.code).toBe("rule_violation")
    expect(!empty.ok && empty.error.message).toContain("min_cars")
    const twice = setTrainConfig(city, LINE, trainId, ["cargo_boxcar", "cargo_boxcar"], NOW)
    expect(!twice.ok && twice.error.message).toContain("car_not_owned")
    const ghost = setTrainConfig(city, LINE, "ghost", ["cargo_boxcar"], NOW)
    expect(!ghost.ok && ghost.error.code).toBe("not_found")
  })
})
