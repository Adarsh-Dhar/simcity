import { describe, expect, it } from "vitest"
import { parseCsv, rowsToObservations, type ImportOptions } from "../lib/import-captures"

const META = "game_version,platform,screenshot_file,captured_at_utc"
const META_VALUES = "1.2.3,iOS,shots/a.png,2026-12-01T10:00:00Z"
/** Every screenshot "exists"; paths still must resolve inside the capture dir. */
const OPTS: ImportOptions = { fileExists: () => true }

describe("capture importer", () => {
  it("parses quoted fields and CRLF", () => {
    expect(parseCsv('a,b\r\n"x,1","he said ""hi"""\r\n')).toEqual([{ a: "x,1", b: 'he said "hi"' }])
  })
  it("maps a service row to provider-scenario observations with full provenance", () => {
    const rows = parseCsv(`${META},service_building_id,displayed_capacity,homes_supported,coverage_radius_or_area,coverage_shape\n${META_VALUES},fire_station,30,28,14,circle`)
    const r = rowsToObservations("service", rows, "svc.csv", OPTS)
    expect(r.warnings).toEqual([])
    expect(r.observations.map((o) => `${o.scenario}|${o.metric}|${o.expected}`).sort()).toEqual([
      "service.fire.provider|capacity|30",
      "service.fire.provider|homes_supported|28",
      "service.fire.provider|range|14",
    ])
    for (const o of r.observations) {
      expect(o.evidence).toBe("ea_capture")
      expect(o.source.screenshot).toBe("shots/a.png")
      expect(o.inputs).toEqual({ building: "fire_station" })
    }
  })
  it("imports max_served_distance_tiles separately from coverage range", () => {
    const rows = parseCsv(`${META},service_building_id,coverage_radius_or_area,max_served_distance_tiles\n${META_VALUES},fire_station,14,11`)
    const r = rowsToObservations("service", rows, "svc.csv", OPTS)
    expect(r.warnings).toEqual([])
    expect(r.observations.map((o) => `${o.metric}|${o.expected}`).sort()).toEqual(["max_served_distance_tiles|11", "range|14"])
    for (const o of r.observations) expect(o.inputs).toEqual({ building: "fire_station" })
  })
  it("imports unserved-service penalties onto the network penalty scenario with no building input", () => {
    const rows = parseCsv(`${META},service_building_id,unserved_happiness_penalty,unserved_tax_multiplier,unserved_context\n${META_VALUES},fire_station,-3,1,lost fire coverage`)
    const r = rowsToObservations("service", rows, "svc.csv", OPTS)
    expect(r.warnings).toEqual([])
    expect(r.observations.map((o) => `${o.scenario}|${o.metric}|${o.expected}`).sort()).toEqual([
      "service.fire.unserved-penalty|happiness_penalty|-3",
      "service.fire.unserved-penalty|tax_multiplier|1",
    ])
    for (const o of r.observations) {
      expect(o.inputs).toEqual({})
      expect(o.notes).toContain("lost fire coverage")
    }
  })
  it("maps a stage row to capacity at the current and the next stage", () => {
    const rows = parseCsv(`${META},building_id_if_known,stage_number,current_population_capacity,next_stage_population_capacity\n${META_VALUES},residential_zone,1,104,154`)
    const r = rowsToObservations("stages", rows, "res.csv", OPTS)
    expect(r.observations.map((o) => [o.inputs, o.expected])).toEqual([
      [{ definition: "residential_zone", stage: 1 }, 104],
      [{ definition: "residential_zone", stage: 2 }, 154],
    ])
  })
  it("imports stage_count and max_population_capacity as population.stage-count observations", () => {
    const rows = parseCsv(`${META},building_id_if_known,stage_number,current_population_capacity,next_stage_population_capacity,stage_count,max_population_capacity\n${META_VALUES},residential_zone,0,52,,4,208`)
    const r = rowsToObservations("stages", rows, "res.csv", OPTS)
    expect(r.warnings).toEqual([])
    const counts = r.observations.filter((o) => o.scenario === "population.stage-count")
    expect(counts.map((o) => `${o.metric}|${o.expected}`).sort()).toEqual(["max_capacity|208", "stages|4"])
    for (const o of counts) expect(o.inputs).toEqual({ definition: "residential_zone" })
  })
  it("warns on unknown residential definitions for stage totals", () => {
    const rows = parseCsv(`${META},building_id_if_known,stage_number,stage_count\n${META_VALUES},not_a_zone,0,4`)
    const r = rowsToObservations("stages", rows, "res.csv", OPTS)
    expect(r.warnings.some((w) => w.includes("unknown residential definition"))).toBe(true)
  })
  it("maps a tax row to both tax metrics with a whole-number tolerance", () => {
    const rows = parseCsv(`${META},capital_population,capital_happiness_percent,city_hall_tax_amount_displayed\n${META_VALUES},12000,85,4321`)
    const r = rowsToObservations("tax", rows, "tax.csv", OPTS)
    expect(r.observations.map((o) => o.metric).sort()).toEqual(["engine_daily", "model_daily"])
    expect(r.observations.every((o) => o.expected === 4321 && o.tolerance?.abs === 1)).toBe(true)
  })
  it("rejects rows without provenance and unknown buildings", () => {
    const rows = parseCsv(`game_version,platform,screenshot_file,captured_at_utc,service_building_id,displayed_capacity\n1.2.3,iOS,,2026-12-01T10:00:00Z,fire_station,30\n${META_VALUES},not_a_building,5`)
    const r = rowsToObservations("service", rows, "svc.csv", OPTS)
    expect(r.observations).toEqual([])
    expect(r.warnings).toHaveLength(2)
    expect(r.warnings[0]).toContain("screenshot_file")
    expect(r.warnings[1]).toContain("unknown service_building_id")
  })
  it("rejects rows whose screenshot file does not exist", () => {
    const rows = parseCsv(`${META},capital_population,capital_happiness_percent,city_hall_tax_amount_displayed\n${META_VALUES},12000,85,4321`)
    const r = rowsToObservations("tax", rows, "tax.csv", { fileExists: () => false })
    expect(r.observations).toEqual([])
    expect(r.warnings[0]).toContain("does not exist")
  })
  it("rejects screenshots outside the capture directory even when the file exists", () => {
    const rows = parseCsv(`${META},capital_population,capital_happiness_percent,city_hall_tax_amount_displayed\n${META_VALUES.replace("shots/a.png", "../../secrets/shot.png")},12000,85,4321`)
    const r = rowsToObservations("tax", rows, "tax.csv", OPTS)
    expect(r.observations).toEqual([])
    expect(r.warnings[0]).toContain("outside the capture directory")
  })
  it("accepts screenshots given relative to the capture directory", () => {
    const rows = parseCsv(`${META},capital_population,capital_happiness_percent,city_hall_tax_amount_displayed\n${META_VALUES.replace("shots/a.png", "screenshots/tax.png")},12000,85,4321`)
    const r = rowsToObservations("tax", rows, "tax.csv", OPTS)
    expect(r.warnings).toEqual([])
    expect(r.observations).toHaveLength(2)
  })
  it("rejects unrecognised platforms and invalid timestamps", () => {
    const rows = parseCsv(`${META},capital_population,capital_happiness_percent,city_hall_tax_amount_displayed\n1.2.3,webOS,shots/a.png,2026-12-01T10:00:00Z,12000,85,4321\n1.2.3,iOS,shots/a.png,not-a-date,12000,85,4321`)
    const r = rowsToObservations("tax", rows, "tax.csv", OPTS)
    expect(r.observations).toEqual([])
    expect(r.warnings).toHaveLength(2)
    expect(r.warnings[0]).toContain("platform")
    expect(r.warnings[1]).toContain("captured_at_utc")
  })
  it("ids are stable across runs (idempotent import)", () => {
    const rows = parseCsv(`${META},capital_population,capital_happiness_percent,city_hall_tax_amount_displayed\n${META_VALUES},12000,85,4321`)
    expect(rowsToObservations("tax", rows, "tax.csv", OPTS).observations.map((o) => o.id)).toEqual(rowsToObservations("tax", rows, "tax.csv", OPTS).observations.map((o) => o.id))
  })
})
