import { describe, expect, it } from "vitest"
import { CITY_TAX_INTERVAL_SECONDS, CITY_TAX_SCOPE, TAX_ANOMALY_336710, dailyTaxUnrounded, happinessTaxRate, populationBase, TAX_MODEL_PROVENANCE } from "./cityTax"

describe("CityHallTaxModel (community_reference, standalone)", () => {
  it("is classified community_reference, capital-scoped, 24h interval", () => {
    expect(TAX_MODEL_PROVENANCE).toBe("community_reference")
    expect(CITY_TAX_INTERVAL_SECONDS).toBe(86_400)
    expect(CITY_TAX_SCOPE).toEqual({ city: "capital", regionalCitiesIncluded: false })
  })

  it("happiness brackets: every boundary and just outside", () => {
    const cases: [number, number][] = [
      [0, 0], [9, 0], [10, 0.01], [19, 0.01], [20, 0.02], [29, 0.02],
      [30, 0.03], [39, 0.03], [40, 0.04], [49, 0.04], [50, 0.06], [59, 0.06],
      [60, 0.08], [69, 0.08], [70, 0.1], [79, 0.1], [80, 0.14], [89, 0.14],
      [90, 0.2], [99, 0.2], [100, 0.2],
    ]
    for (const [h, rate] of cases) expect(happinessTaxRate(h), `happiness ${h}`).toBeCloseTo(rate, 10)
    expect(happinessTaxRate(-5)).toBe(0)
    expect(happinessTaxRate(150)).toBe(0.2)
  })

  it("population bands are [min, max) exclusive at every boundary", () => {
    // just below / at / above each boundary
    expect(populationBase(4_999)).toBeCloseTo(5_995 + 1.68 * 4_999, 10)
    expect(populationBase(5_000)).toBeCloseTo(10_665 + 0.7465 * 5_000, 10) // band 2, NOT band 1
    expect(populationBase(49_999)).toBeCloseTo(10_665 + 0.7465 * 49_999, 10)
    expect(populationBase(50_000)).toBeCloseTo(35_740 + 0.2432 * 50_000, 10) // band 3
    expect(populationBase(99_999)).toBeCloseTo(35_740 + 0.2432 * 99_999, 10)
    expect(populationBase(100_000)).toBeCloseTo(51_000 + 0.09 * 100_000, 10) // band 4
    expect(populationBase(499_999)).toBeCloseTo(51_000 + 0.09 * 499_999, 10)
    expect(populationBase(500_000)).toBeCloseTo(84_000 + 0.024 * 500_000, 10) // band 5
    expect(populationBase(1_000_000)).toBeCloseTo(84_000 + 0.024 * 1_000_000, 10)
    expect(populationBase(-10)).toBe(5_995) // clamped to 0
    expect(populationBase(2_500.9)).toBeCloseTo(5_995 + 1.68 * 2_500, 10) // floored
  })

  it("daily tax matches the pack's worked examples (unrounded)", () => {
    expect(dailyTaxUnrounded(0, 90)).toBe(1_199)
    expect(dailyTaxUnrounded(400, 90)).toBeCloseTo(1_333.4, 10)
    // NOTE: the pack's city_tax_examples.csv claims 2881.5 for pop 5000, but
    // its own formula gives 10665 + 0.7465*5000 = 14397.5 -> 2879.5. Every
    // other example row matches the formula; this row is an arithmetic typo
    // in the pack. We implement the formula and record the discrepancy.
    expect(dailyTaxUnrounded(5_000, 90)).toBeCloseTo(2_879.5, 10)
    expect(dailyTaxUnrounded(10_000, 90)).toBeCloseTo(3_626, 10)
    expect(dailyTaxUnrounded(50_000, 90)).toBeCloseTo(9_580, 10)
    expect(dailyTaxUnrounded(100_000, 90)).toBeCloseTo(12_000, 10)
    expect(dailyTaxUnrounded(500_000, 90)).toBeCloseTo(19_200, 10)
    expect(dailyTaxUnrounded(1_000_000, 90)).toBeCloseTo(21_600, 10)
    expect(dailyTaxUnrounded(100_000, 80)).toBeCloseTo(8_400, 10)
    expect(dailyTaxUnrounded(100_000, 50)).toBeCloseTo(3_600, 10)
    expect(dailyTaxUnrounded(100_000, 0)).toBe(0)
  })

  it("regression: 336,710 population conflict is recorded, not resolved", () => {
    // Model predicts ~16,260.78; the forum observation was 8,153. The test
    // pins the MODEL value so any formula change is deliberate, and asserts
    // the anomaly record keeps both numbers visible.
    expect(dailyTaxUnrounded(336_710, 99)).toBeCloseTo(16_260.78, 2)
    expect(TAX_ANOMALY_336710.modelPredictionUnrounded).toBeCloseTo(16_260.78, 2)
    expect(TAX_ANOMALY_336710.forumObservation).toBe(8_153)
    expect(TAX_ANOMALY_336710.status).toBe("unresolved_conflict")
  })
})
