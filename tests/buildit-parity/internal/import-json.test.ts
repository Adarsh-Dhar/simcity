import { describe, expect, it } from "vitest"
import { jsonCapturesToResult, referenceGroupFor, jsonCaptureGroup } from "../lib/import-captures"
import { SCENARIO_BY_ID } from "../lib/registry"
import type { Inputs } from "../lib/types"

const OPTS = { fileExists: () => true }

/** Minimal valid community-evidence observation (no screenshot needed). */
function obs(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: "test-obs-1",
    scenario: "spec.building-bonus",
    inputs: { building: "spec_fountain_park" },
    metric: "bonus_value",
    expected: 10,
    evidence: "community",
    source: { description: "community report" },
    ...over,
  }
}

function run(fileName: string, observations: unknown[], opts = OPTS) {
  return jsonCapturesToResult(fileName, JSON.stringify({ observations }), opts)
}

describe("jsonCapturesToResult validation", () => {
  it("accepts one well-formed observation per capture family", () => {
    const cases: [string, Record<string, unknown>][] = [
      ["happiness_ea.json", obs({ id: "h1", scenario: "happiness.house-services", metric: "happiness", inputs: { missing: [] }, expected: 80 })],
      ["occupancy_ea.json", obs({ id: "o1", scenario: "occupancy.house", metric: "occupancy", inputs: { missing: ["power"] }, expected: 0.5 })],
      ["traffic_ea.json", obs({ id: "t1", scenario: "traffic.single-route", metric: "congested", inputs: { residents: 500, road: "street" }, expected: true })],
      ["pollution_ea.json", obs({ id: "p1", scenario: "pollution.source-effect", metric: "happiness_loss_adjacent", inputs: { building: "power_plant" }, expected: -5 })],
      ["complaints_ea.json", obs({ id: "c1", scenario: "complaints.trigger", metric: "complaint_types", inputs: { missing: "power" }, expected: "no_power" })],
      ["specialisations_ea.json", obs()],
    ]
    for (const [file, o] of cases) {
      const r = run(file, [o])
      expect(r.warnings, file).toEqual([])
      expect(r.observations, file).toHaveLength(1)
      expect(r.observations[0].evidence).toBe("community")
    }
  })

  it("routes each family to its reference group", () => {
    expect(jsonCaptureGroup("happiness_ea.json")).toBe("happiness")
    expect(jsonCaptureGroup("specialisations_ea.json")).toBe("specialisations")
    expect(referenceGroupFor("specialisations")).toBe("specializations")
    const r = run("specialisations_ea.json", [obs()])
    expect(Object.values(r.groups)).toEqual(["specializations"])
  })

  it("rejects an unknown scenario", () => {
    const r = run("happiness_ea.json", [obs({ scenario: "happiness.does-not-exist" })])
    expect(r.observations).toEqual([])
    expect(r.warnings[0]).toContain("unknown scenario")
  })

  it("rejects a metric the scenario does not expose", () => {
    const r = run("happiness_ea.json", [obs({ metric: "not_a_metric" })])
    expect(r.observations).toEqual([])
    expect(r.warnings[0]).toContain("no metric")
  })

  it("rejects inputs that match no declared case shape", () => {
    // spec.building-bonus cases are { building: string } only.
    const r = run("specialisations_ea.json", [obs({ inputs: { building: "spec_fountain_park", count: 3 } })])
    expect(r.observations).toEqual([])
    expect(r.warnings[0]).toContain("match no case")
  })

  it("rejects missing required inputs and wrong input types", () => {
    const noInputs = run("specialisations_ea.json", [obs({ inputs: undefined })])
    expect(noInputs.observations).toEqual([])
    expect(noInputs.warnings[0]).toContain("match no case")

    const wrongType = run("happiness_ea.json", [obs({ scenario: "population.stage-capacity", metric: "capacity", inputs: { definition: "residential_zone", stage: "2" }, expected: 154 })])
    expect(wrongType.observations).toEqual([])
    expect(wrongType.warnings[0]).toContain("match no case")
  })

  it("rejects inputs that are not an object", () => {
    const r = run("happiness_ea.json", [obs({ scenario: "happiness.park-bonus", metric: "happiness_gain", inputs: ["power_plant"], expected: 5 })])
    expect(r.observations).toEqual([])
    expect(r.warnings[0]).toContain("inputs must be an object")
  })

  it("accepts inputs matching a case shape for every scenario in the registry", () => {
    // Sanity: the first case shape of every scenario round-trips through the
    // validator, so legitimate captures are never blocked by shape drift.
    let checked = 0
    for (const [id, sc] of SCENARIO_BY_ID) {
      const c = sc.cases[0]
      if (!c) continue
      const r = run("happiness_ea.json", [
        obs({ id: `chk-${id}`, scenario: id, metric: sc.metrics[0], inputs: c.inputs, expected: sc.metrics[0] === "complaint_types" ? "x" : 1 }),
      ])
      expect(r.warnings, `${id}: ${r.warnings[0] ?? ""}`).toEqual([])
      checked++
    }
    expect(checked).toBeGreaterThan(50)
  })

  it("never writes invalid rows: every skipped observation produces a warning", () => {
    const rows = [
      obs({ id: "ok" }),
      obs({ id: "bad-scenario", scenario: "nope.nothing" }),
      obs({ id: "bad-metric", metric: "nope" }),
      obs({ id: "bad-inputs", inputs: { wrong: 1 } }),
      obs({ id: "placeholder", expected: "REPLACE_WITH_ACTUAL_MEASUREMENT" }),
      { id: "no-metric" },
    ]
    const r = run("specialisations_ea.json", rows)
    expect(r.observations.map((o) => o.id)).toEqual(["ok"])
    expect(r.warnings).toHaveLength(rows.length - 1)
  })
})
