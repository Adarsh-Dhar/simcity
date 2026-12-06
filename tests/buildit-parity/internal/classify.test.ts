import { describe, expect, it } from "vitest"
import { classify } from "../lib/classify"
import type { Evidence, Observation } from "../lib/types"

const obs = (id: string, expected: number | string | boolean, evidence: Evidence = "ea_capture", tolerance?: Observation["tolerance"]): Observation => ({
  id,
  scenario: "s",
  metric: "m",
  expected,
  evidence,
  tolerance,
  source: { description: "test" },
})

describe("classify()", () => {
  it("UNVERIFIED when there is no observation", () => {
    expect(classify(5, []).outcome).toBe("UNVERIFIED")
  })
  it("ignores placeholder (evidence none) observations", () => {
    expect(classify(5, [obs("a", 5, "none")]).outcome).toBe("UNVERIFIED")
  })
  it("PASS on exact match and FAIL on any difference by default", () => {
    expect(classify(5, [obs("a", 5)]).outcome).toBe("PASS")
    const f = classify(5, [obs("a", 6)])
    expect(f.outcome).toBe("FAIL")
    expect(f.difference).toBe(-1)
  })
  it("honours absolute and relative tolerance", () => {
    expect(classify(10.4, [obs("a", 10, "ea_capture", { abs: 0.5 })]).outcome).toBe("PASS")
    expect(classify(10.6, [obs("a", 10, "ea_capture", { abs: 0.5 })]).outcome).toBe("FAIL")
    expect(classify(1049, [obs("a", 1000, "ea_capture", { rel: 0.05 })]).outcome).toBe("PASS")
    expect(classify(1051, [obs("a", 1000, "ea_capture", { rel: 0.05 })]).outcome).toBe("FAIL")
  })
  it("compares strings and booleans exactly", () => {
    expect(classify("no_power", [obs("a", "no_power")]).outcome).toBe("PASS")
    expect(classify(true, [obs("a", false)]).outcome).toBe("FAIL")
  })
  it("CONFLICT when references disagree, even if the app matches one of them", () => {
    const r = classify(16260.78, [obs("wiki", 16260.78, "community", { abs: 0.01 }), obs("forum", 8153, "community", { abs: 1 })])
    expect(r.outcome).toBe("CONFLICT")
    expect(r.reason).toContain("wiki")
    expect(r.reason).toContain("forum")
  })
  it("references that agree within tolerance are not a conflict", () => {
    expect(classify(100, [obs("a", 100), obs("b", 100.4, "community", { abs: 0.5 })]).outcome).toBe("PASS")
  })
  it("compares against the strongest evidence when references agree", () => {
    const r = classify(5, [obs("c", 5, "community"), obs("e", 5, "ea_capture")])
    expect(r.evidence).toBe("ea_capture")
    expect(r.outcome).toBe("PASS")
  })
  it("an ea_capture resolves disagreements between lower-grade references", () => {
    const r = classify(5, [obs("wiki", 6, "community"), obs("forum", 7, "community"), obs("shot", 5, "ea_capture")])
    expect(r.outcome).toBe("PASS")
    expect(r.evidence).toBe("ea_capture")
    expect(r.reason).toContain("superseded")
  })
  it("an ea_official resolves disagreements between community references", () => {
    const r = classify(5, [obs("wiki", 6, "community"), obs("guide", 5, "ea_official")])
    expect(r.outcome).toBe("PASS")
    expect(r.evidence).toBe("ea_official")
  })
  it("two conflicting ea_capture observations still produce CONFLICT", () => {
    const r = classify(5, [obs("shot-a", 5, "ea_capture"), obs("shot-b", 6, "ea_capture"), obs("wiki", 5, "community")])
    expect(r.outcome).toBe("CONFLICT")
    expect(r.reason).toContain("shot-a")
    expect(r.reason).toContain("shot-b")
  })
  it("two conflicting ea_official observations produce CONFLICT when no capture exists", () => {
    const r = classify(5, [obs("guide-a", 5, "ea_official"), obs("guide-b", 6, "ea_official")])
    expect(r.outcome).toBe("CONFLICT")
  })
  it("FAIL when the app matches a superseded lower-grade reference but not the capture", () => {
    const r = classify(6, [obs("wiki", 6, "community"), obs("shot", 5, "ea_capture")])
    expect(r.outcome).toBe("FAIL")
    expect(r.expected).toBe(5)
  })
  it("FAIL when the app produced no value for a referenced metric", () => {
    expect(classify(undefined, [obs("a", 5)]).outcome).toBe("FAIL")
  })
})
