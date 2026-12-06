import { describe, expect, it } from "vitest"
import { dailyTaxUnrounded, happinessTaxRate, populationBase, TAX_ANOMALY_336710 } from "@/lib/game/cityTax"

describe("city hall tax model (community reconstruction)", () => {
  it("tax rate never decreases as happiness rises", () => {
    let prev = -1
    for (let h = 0; h <= 100; h++) {
      const r = happinessTaxRate(h)
      expect(r).toBeGreaterThanOrEqual(prev)
      prev = r
    }
  })
  it("bracket edges: 9->0%, 10->1%, 89->14%, 90->20%", () => {
    expect([happinessTaxRate(9), happinessTaxRate(10), happinessTaxRate(89), happinessTaxRate(90)]).toEqual([0, 0.01, 0.14, 0.2])
  })
  it("zero happiness yields zero tax at any population", () => {
    for (const p of [0, 1, 4999, 100000, 2_000_000]) expect(dailyTaxUnrounded(p, 0)).toBe(0)
  })
  it("documents where the published population base is NOT monotone (a drop as population grows)", () => {
    const edges = [5000, 50000, 100000, 500000]
    const drops = edges.filter((e) => populationBase(e) < populationBase(e - 1))
    // If the real game also drops here, that is a quirk to keep; if it does not, these two bands are mis-fitted.
    expect(drops).toEqual([50000, 100000])
  })
  it("reproduces the recorded 336,710 model prediction (and keeps the forum figure as an open conflict)", () => {
    expect(dailyTaxUnrounded(336_710, 99)).toBeCloseTo(TAX_ANOMALY_336710.modelPredictionUnrounded, 2)
    expect(TAX_ANOMALY_336710.forumObservation).not.toBeCloseTo(TAX_ANOMALY_336710.modelPredictionUnrounded, 0)
    expect(TAX_ANOMALY_336710.status).toBe("unresolved_conflict")
  })
})
