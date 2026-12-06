import { describe, expect, it } from "vitest"
import { parseCsv, rowsToObservations } from "../lib/import-captures"

const META = "game_version,platform,screenshot_file,captured_at_utc"
const META_VALUES = "1.2.3,iOS,shots/a.png,2026-12-01T10:00:00Z"

describe("capture importer", () => {
  it("parses quoted fields and CRLF", () => {
    expect(parseCsv('a,b\r\n"x,1","he said ""hi"""\r\n')).toEqual([{ a: "x,1", b: 'he said "hi"' }])
  })
  it("maps a service row to provider-scenario observations with full provenance", () => {
    const rows = parseCsv(`${META},service_building_id,displayed_capacity,homes_supported,coverage_radius_or_area,coverage_shape\n${META_VALUES},fire_station,30,28,14,circle`)
    const r = rowsToObservations("service", rows)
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
  it("maps a stage row to capacity at the current and the next stage", () => {
    const rows = parseCsv(`${META},building_id_if_known,stage_number,current_population_capacity,next_stage_population_capacity\n${META_VALUES},residential_zone,1,104,154`)
    const r = rowsToObservations("stages", rows)
    expect(r.observations.map((o) => [o.inputs, o.expected])).toEqual([
      [{ definition: "residential_zone", stage: 1 }, 104],
      [{ definition: "residential_zone", stage: 2 }, 154],
    ])
  })
  it("maps a tax row to both tax metrics with a whole-number tolerance", () => {
    const rows = parseCsv(`${META},capital_population,capital_happiness_percent,city_hall_tax_amount_displayed\n${META_VALUES},12000,85,4321`)
    const r = rowsToObservations("tax", rows)
    expect(r.observations.map((o) => o.metric).sort()).toEqual(["engine_daily", "model_daily"])
    expect(r.observations.every((o) => o.expected === 4321 && o.tolerance?.abs === 1)).toBe(true)
  })
  it("rejects rows without provenance and unknown buildings", () => {
    const rows = parseCsv(`game_version,platform,screenshot_file,captured_at_utc,service_building_id,displayed_capacity\n1.2.3,iOS,,2026-12-01T10:00:00Z,fire_station,30\n${META_VALUES.replace("shots/a.png", "x.png")},not_a_building,5`)
    const r = rowsToObservations("service", rows)
    expect(r.observations).toEqual([])
    expect(r.warnings).toHaveLength(2)
    expect(r.warnings[0]).toContain("screenshot_file")
    expect(r.warnings[1]).toContain("unknown service_building_id")
  })
  it("ids are stable across runs (idempotent import)", () => {
    const rows = parseCsv(`${META},capital_population,capital_happiness_percent,city_hall_tax_amount_displayed\n${META_VALUES},12000,85,4321`)
    expect(rowsToObservations("tax", rows).observations.map((o) => o.id)).toEqual(rowsToObservations("tax", rows).observations.map((o) => o.id))
  })
})
