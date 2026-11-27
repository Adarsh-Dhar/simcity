import { describe, expect, it } from "vitest"
import { TRAIN_CARS } from "@/lib/game/trains.catalogue"
import { PLACEHOLDER_CAR_ID, TRAIN_CAR_MODELS, resolveTrainCars } from "./train-models"
import { VEHICLE_CATEGORIES, modelsForCategory, reduceVehicles, outerVehicleKeepFraction, clampToCenterline } from "./vehicle-models"

describe("vehicle models", () => {
  it("has at least one model per category", () => {
    for (const c of VEHICLE_CATEGORIES) expect(modelsForCategory(c).length).toBeGreaterThan(0)
  })
  it("never drops central vehicles when reducing", () => {
    const vs = [{ id: "a", ndcX: 0, ndcY: 0 }, { id: "b", ndcX: 0.95, ndcY: 0.9 }, { id: "c", ndcX: -0.9, ndcY: 0.9 }]
    expect(reduceVehicles(vs, 0)).toEqual(["a"])
    expect(reduceVehicles(vs, 1)).toEqual(["a", "b", "c"])
    expect(outerVehicleKeepFraction(0.5)).toBe(1)
  })
  it("clamps to 0.5 tile of the centreline", () => {
    const p = clampToCenterline({ x: 3, z: 0 }, { x: 0, z: 0 })
    expect(p.x).toBeCloseTo(0.5)
  })
})

describe("train models", () => {
  it("has one distinct model per catalogue car", () => {
    expect(TRAIN_CAR_MODELS.map((m) => m.id)).toEqual(TRAIN_CARS.map((c) => c.id))
    const sigs = new Set(TRAIN_CAR_MODELS.map((m) => JSON.stringify(m.parts)))
    expect(sigs.size).toBe(11)
  })
  it("keeps config order and substitutes a placeholder for unknown cars", () => {
    const r = resolveTrainCars({ trainId: "t", carIds: ["cargo_boxcar", "bogus", "passenger_basic"] })
    expect(r.cars.map((c) => c.carId)).toEqual(["cargo_boxcar", "bogus", "passenger_basic"])
    expect(r.cars[1].model.id).toBe(PLACEHOLDER_CAR_ID)
    expect(r.errors).toEqual(["Missing train car model: bogus"])
  })
})
