import { describe, expect, it } from "vitest"
import { SCENARIOS } from "../lib/registry"
import { caseKey } from "../lib/references"
import { FEATURES } from "../lib/types"

describe("scenario registry", () => {
  it("covers all 17 features with at least one scenario", () => {
    const covered = new Set(SCENARIOS.map((s) => s.feature))
    expect(FEATURES.filter((f) => !covered.has(f))).toEqual([])
    expect(FEATURES).toHaveLength(17)
  })
  it("has unique scenario ids and unique case keys within a scenario", () => {
    expect(new Set(SCENARIOS.map((s) => s.id)).size).toBe(SCENARIOS.length)
    for (const s of SCENARIOS) {
      const keys = s.cases.map((c) => caseKey(c.inputs))
      expect(new Set(keys).size, s.id).toBe(keys.length)
    }
  })
  it("every scenario documents how to reproduce it in the real game", () => {
    for (const s of SCENARIOS) {
      expect(s.capture.length, s.id).toBeGreaterThan(0)
      expect(s.metrics.length, s.id).toBeGreaterThan(0)
      expect(s.cases.length, s.id).toBeGreaterThan(0)
    }
  })
  it("every case returns every declared metric, finite and deterministic", () => {
    for (const s of SCENARIOS) {
      for (const c of s.cases) {
        const a = s.measure(c.inputs)
        const b = s.measure(c.inputs)
        expect(a, `${s.id} ${caseKey(c.inputs)} is not deterministic`).toEqual(b)
        for (const m of s.metrics) {
          expect(a[m], `${s.id} ${caseKey(c.inputs)} missing metric ${m}`).not.toBeUndefined()
          if (typeof a[m] === "number") expect(Number.isFinite(a[m] as number), `${s.id}.${m}`).toBe(true)
        }
      }
    }
  })
})
