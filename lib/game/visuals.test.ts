import { describe, it, expect } from "vitest"
import fc from "fast-check"
import {
  COMPLETION_ANIMATION_MS,
  INITIAL_GOVERNOR,
  MAX_VEHICLES_PER_SEGMENT,
  QUALITY_LEVELS,
  constructionVisual,
  governorStep,
  scaledVehicleCap,
  variantForBuilding,
  vehicleCount,
} from "./visuals"
import { variantCountFor } from "./variants"

describe("constructionVisual", () => {
  it("shows the scaffold for the whole active stage", () => {
    expect(constructionVisual(true, null, 0, false)).toEqual({ scaffold: true, completion: null })
    expect(constructionVisual(true, null, 0, true).scaffold).toBe(true)
  })
  it("plays a completion animation of at most 2 s, then stops", () => {
    expect(COMPLETION_ANIMATION_MS).toBeGreaterThan(0)
    expect(COMPLETION_ANIMATION_MS).toBeLessThanOrEqual(2000)
    const mid = constructionVisual(false, 1000, 1000 + COMPLETION_ANIMATION_MS / 2, false)
    expect(mid).toEqual({ scaffold: false, completion: 0.5 })
    expect(constructionVisual(false, 1000, 1000 + COMPLETION_ANIMATION_MS, false).completion).toBeNull()
  })
  it("skips the completion animation under reduced motion", () => {
    expect(constructionVisual(false, 1000, 1100, true)).toEqual({ scaffold: false, completion: null })
  })
})

describe("vehicleCount", () => {
  it("equals load clamped to 0..max", () => {
    fc.assert(
      fc.property(fc.integer({ min: -50, max: 500 }), fc.integer({ min: 0, max: 20 }), (load, max) => {
        const n = vehicleCount(load, max)
        expect(n).toBe(Math.min(max, Math.max(0, load)))
      }),
      { numRuns: 100 },
    )
  })
  it("defaults to the configured maximum and rejects NaN", () => {
    expect(vehicleCount(99)).toBe(MAX_VEHICLES_PER_SEGMENT)
    expect(vehicleCount(NaN)).toBe(0)
  })
})

describe("governorStep", () => {
  const run = (fps: number[]) => fps.reduce(governorStep, INITIAL_GOVERNOR)
  it("does not reduce before 5 consecutive low seconds", () => {
    expect(run([10, 10, 10, 10]).level).toBe(0)
  })
  it("reduces one step after 5 low seconds and again after 5 more", () => {
    expect(run(Array(5).fill(10)).level).toBe(1)
    expect(run(Array(10).fill(10)).level).toBe(2)
  })
  it("a healthy sample resets the streak and stops reduction", () => {
    expect(run([10, 10, 10, 10, 60, 10, 10, 10, 10]).level).toBe(0)
    expect(run([...Array(5).fill(10), ...Array(20).fill(60)]).level).toBe(1)
  })
  it("never exceeds the last level", () => {
    expect(run(Array(100).fill(1)).level).toBe(QUALITY_LEVELS.length - 1)
  })
  it("scales the vehicle cap down with level", () => {
    expect(scaledVehicleCap(100, 0)).toBe(100)
    expect(scaledVehicleCap(100, 2)).toBe(50)
    expect(scaledVehicleCap(100, 4)).toBe(0)
  })
})

describe("variantForBuilding", () => {
  it("is deterministic and within the variant count", () => {
    const b = { id: "abc", type: "residential_zone", tier: "residential_zone" as const }
    expect(variantForBuilding(b)).toEqual(variantForBuilding({ ...b }))
    expect(variantForBuilding(b)).not.toBeNull()
    expect(variantCountFor("residential_zone")).toBeGreaterThanOrEqual(3)
  })
  it("returns null for non-housing, non-commercial buildings", () => {
    expect(variantForBuilding({ id: "r", type: "street" })).toBeNull()
  })
})
