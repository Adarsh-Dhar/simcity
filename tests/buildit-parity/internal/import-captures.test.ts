import { describe, expect, it } from "vitest"
import { parseCsv, rowsToObservations, type ImportOptions, type Row } from "../lib/import-captures"
import { SCENARIO_BY_ID } from "../lib/registry"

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

  // Every observation the importer emits must land on a real scenario metric,
  // otherwise it would be silently discarded by the evaluator.
  const expectLiveScenarios = (rows: Row[]) => {
    const r = rowsToObservations("service", rows, "svc.csv", OPTS)
    for (const o of r.observations) {
      const sc = SCENARIO_BY_ID.get(o.scenario)
      expect(sc, `${o.id}: unknown scenario ${o.scenario}`).toBeDefined()
      expect(sc!.metrics, `${o.id}: ${o.scenario} has no metric ${o.metric}`).toContain(o.metric)
    }
    return r
  }

  it("service_level + displayed_capacity + upgrade_cost land on provider-upgrade-capacity as capacity and price_simoleons", () => {
    const rows = parseCsv(`${META},service_building_id,service_level,displayed_capacity,upgrade_cost\n${META_VALUES},wind_turbine,2,12,1750`)
    const r = expectLiveScenarios(rows)
    expect(r.warnings).toEqual([])
    expect(r.observations.map((o) => `${o.scenario}|${o.metric}|${o.expected}|${JSON.stringify(o.inputs)}`).sort()).toEqual([
      'service.electricity.provider-upgrade-capacity|capacity|12|{"building":"wind_turbine","level":2}',
      'service.electricity.provider-upgrade-capacity|price_simoleons|1750|{"building":"wind_turbine","level":2}',
    ])
    // A leveled capacity must NOT also feed the level-less provider scenario.
    expect(r.observations.every((o) => o.scenario !== "service.electricity.provider")).toBe(true)
    for (const o of r.observations) expect(o.evidence).toBe("ea_capture")
  })

  it("displayed_capacity without service_level still feeds the provider scenario", () => {
    const rows = parseCsv(`${META},service_building_id,displayed_capacity\n${META_VALUES},wind_turbine,6`)
    const r = expectLiveScenarios(rows)
    expect(r.observations.map((o) => `${o.scenario}|${o.metric}|${o.expected}`)).toEqual(["service.electricity.provider|capacity|6"])
  })

  it("upgrade_cost without service_level is warned, not silently dropped into the wrong scenario", () => {
    const rows = parseCsv(`${META},service_building_id,upgrade_cost\n${META_VALUES},wind_turbine,1750`)
    const r = rowsToObservations("service", rows, "svc.csv", OPTS)
    expect(r.observations).toEqual([])
    expect(r.warnings.some((w) => w.includes("service_level"))).toBe(true)
  })

  it("coverage_width_tiles/coverage_height_tiles land on the area-service coverage-rectangle scenario", () => {
    const rows = parseCsv(`${META},service_building_id,coverage_width_tiles,coverage_height_tiles\n${META_VALUES},fire_station,10,12`)
    const r = expectLiveScenarios(rows)
    expect(r.warnings).toEqual([])
    expect(r.observations.map((o) => `${o.metric}|${o.expected}`).sort()).toEqual(["coverage_height_tiles|12", "coverage_width_tiles|10"])
    for (const o of r.observations) expect(o.inputs).toEqual({ building: "fire_station" })
  })

  it("coverage rectangle columns on a non-area service are rejected with a warning", () => {
    const rows = parseCsv(`${META},service_building_id,coverage_width_tiles,coverage_height_tiles\n${META_VALUES},power_plant,4,4`)
    const r = rowsToObservations("service", rows, "svc.csv", OPTS)
    expect(r.observations).toEqual([])
    expect(r.warnings.some((w) => w.includes("coverage-rectangle"))).toBe(true)
  })

  it("target_residential_* + service_units_required land on residential-demand-by-tier; covered_or_not is preserved in notes", () => {
    const rows = parseCsv(`${META},service_building_id,target_residential_id,target_residential_stage,service_units_required,covered_or_not\n${META_VALUES},water_pump,residential_zone,5,35,no`)
    const r = expectLiveScenarios(rows)
    expect(r.warnings).toEqual([])
    const demand = r.observations.filter((o) => o.scenario === "service.residential-demand-by-tier")
    expect(demand).toHaveLength(1)
    expect(demand[0].inputs).toEqual({ definition: "residential_zone", stage: 5 })
    expect(demand[0].metric).toBe("demand_units")
    expect(demand[0].expected).toBe(35)
    expect(demand[0].notes).toContain("not_covered")
    expect(r.groups[demand[0].id]).toBe("services")
  })

  it("an unknown target_residential_id warns instead of importing", () => {
    const rows = parseCsv(`${META},service_building_id,target_residential_id,target_residential_stage,service_units_required\n${META_VALUES},water_pump,not_a_home,0,3`)
    const r = rowsToObservations("service", rows, "svc.csv", OPTS)
    expect(r.observations).toEqual([])
    expect(r.warnings.some((w) => w.includes("not_a_home"))).toBe(true)
  })

  it("the six announced Compact/Central buildings import onto upgrade-capacity and coverage-rectangle scenarios", () => {
    for (const id of ["compact_fire_station", "compact_police_station", "compact_health_clinic", "central_fire_station", "central_police_station", "central_health_clinic"]) {
      const rows = parseCsv(`${META},service_building_id,service_level,displayed_capacity,upgrade_cost,coverage_width_tiles,coverage_height_tiles\n${META_VALUES},${id},2,600,25000,8,10`)
      const r = expectLiveScenarios(rows)
      expect(r.warnings, id).toEqual([])
      const scenarios = r.observations.map((o) => o.scenario).sort()
      expect(scenarios).toEqual([
        `service.${id.includes("health") ? "healthcare" : id.includes("police") ? "police" : "fire"}.coverage-rectangle`,
        `service.${id.includes("health") ? "healthcare" : id.includes("police") ? "police" : "fire"}.coverage-rectangle`,
        `service.${id.includes("health") ? "healthcare" : id.includes("police") ? "police" : "fire"}.provider-upgrade-capacity`,
        `service.${id.includes("health") ? "healthcare" : id.includes("police") ? "police" : "fire"}.provider-upgrade-capacity`,
      ])
    }
  })

  it("every column of the service capture template lands on a scenario or is preserved as context", () => {
    const header = "game_version,platform,region,service_building_id,service_building_name,service_level,footprint_width,footprint_height,coverage_width_tiles,coverage_height_tiles,displayed_capacity,homes_supported,coverage_radius_or_area,coverage_shape,max_served_distance_tiles,unserved_happiness_penalty,unserved_tax_multiplier,unserved_context,upgrade_cost,unlock_level,target_residential_id,target_residential_stage,service_units_required,covered_or_not,screenshot_file,captured_at_utc,notes"
    const values = "1.2.3,iOS,Capital City,fire_station,Fire Station,1,4,4,10,12,30,28,14,circle,11,-3,1.1,lost fire,5500,5,residential_zone,0,1,yes,shots/a.png,2026-12-01T10:00:00Z,row note"
    const rows = parseCsv(`${header}\n${values}`)
    const r = expectLiveScenarios(rows)
    expect(r.warnings).toEqual([])
    const got = new Set(r.observations.map((o) => `${o.scenario}|${o.metric}`))
    // Each measured column produced its expected observation.
    for (const key of [
      "service.fire.provider|capacity",
      "service.fire.provider|homes_supported",
      "service.fire.provider|range",
      "service.fire.provider|max_served_distance_tiles",
      "service.fire.provider-upgrade-capacity|capacity",
      "service.fire.provider-upgrade-capacity|price_simoleons",
      "service.fire.coverage-rectangle|coverage_width_tiles",
      "service.fire.coverage-rectangle|coverage_height_tiles",
      "service.fire.unserved-penalty|happiness_penalty",
      "service.fire.unserved-penalty|tax_multiplier",
      "service.residential-demand-by-tier|demand_units",
    ]) expect(got.has(key), `missing ${key}`).toBe(true)
    // Columns without a scenario metric (footprint, unlock_level, covered_or_not)
    // are preserved in notes rather than dropped.
    const allNotes = r.observations.map((o) => o.notes ?? "").join("\n")
    expect(allNotes).toContain("footprint: 4x4")
    expect(allNotes).toContain("unlock_level: 5")
    expect(allNotes).toContain("target coverage: covered")
    expect(allNotes).toContain("shape: circle")
    expect(allNotes).toContain("row note")
  })

  // ---- Announced Area Services columns ------------------------------------

  it("additional_levels lands on the area-service-additional-levels scenario", () => {
    const rows = parseCsv(`${META},service_building_id,additional_levels\n${META_VALUES},fire_station,3`)
    const r = expectLiveScenarios(rows)
    expect(r.warnings).toEqual([])
    expect(r.observations.map((o) => `${o.scenario}|${o.metric}|${o.expected}|${JSON.stringify(o.inputs)}`)).toEqual([
      'service.fire.2026-area-service-additional-levels|additional_levels|3|{"building":"fire_station"}',
    ])
  })

  it("additional_levels on a non-extension building warns instead of importing", () => {
    const rows = parseCsv(`${META},service_building_id,additional_levels\n${META_VALUES},power_plant,2`)
    const r = rowsToObservations("service", rows, "svc.csv", OPTS)
    expect(r.observations).toEqual([])
    expect(r.warnings.some((w) => w.includes("additional_levels"))).toBe(true)
  })

  it("max_capacity lands on 2026-compact-max-capacity for the Compact buildings only", () => {
    const rows = parseCsv(`${META},service_building_id,max_capacity\n${META_VALUES},compact_fire_station,450`)
    const r = expectLiveScenarios(rows)
    expect(r.warnings).toEqual([])
    expect(r.observations.map((o) => `${o.scenario}|${o.metric}|${o.expected}`)).toEqual([
      "service.fire.2026-compact-max-capacity|max_capacity|450",
    ])
    const bad = parseCsv(`${META},service_building_id,max_capacity\n${META_VALUES},central_fire_station,300`)
    const r2 = rowsToObservations("service", bad, "svc.csv", OPTS)
    expect(r2.observations).toEqual([])
    expect(r2.warnings.some((w) => w.includes("max_capacity"))).toBe(true)
  })

  it("in_game_build_menu lands on runtime-catalogue as a boolean observation", () => {
    const rows = parseCsv(`${META},service_building_id,in_game_build_menu\n${META_VALUES},central_police_station,no`)
    const r = expectLiveScenarios(rows)
    expect(r.warnings).toEqual([])
    expect(r.observations.map((o) => `${o.scenario}|${o.metric}|${o.expected}|${JSON.stringify(o.inputs)}`)).toEqual([
      'service.police.2026-area-service-runtime-catalogue|present_in_runtime_catalogue|false|{"building":"central_police_station"}',
    ])
  })

  it("city_hall coverage columns produce boolean provides_coverage observations", () => {
    const rows = parseCsv(`${META},service_building_id,city_hall_power_covered,city_hall_water_covered\n${META_VALUES},city_hall,yes,no`)
    const r = expectLiveScenarios(rows)
    expect(r.warnings).toEqual([])
    expect(r.observations.map((o) => `${o.scenario}|${o.metric}|${o.expected}`).sort()).toEqual([
      "service.electricity.city-hall|provides_coverage|true",
      "service.water.city-hall|provides_coverage|false",
    ])
    for (const o of r.observations) expect(o.inputs).toEqual({})
  })

  it("covered_or_not on a city_hall row answers both coverage probes as booleans", () => {
    const rows = parseCsv(`${META},service_building_id,covered_or_not\n${META_VALUES},city_hall,yes`)
    const r = expectLiveScenarios(rows)
    expect(r.warnings).toEqual([])
    expect(r.observations.map((o) => `${o.scenario}|${o.expected}`).sort()).toEqual([
      "service.electricity.city-hall|true",
      "service.water.city-hall|true",
    ])
  })

  it("city_hall_*_covered columns on a non-city_hall row warn", () => {
    const rows = parseCsv(`${META},service_building_id,city_hall_power_covered\n${META_VALUES},fire_station,yes`)
    const r = rowsToObservations("service", rows, "svc.csv", OPTS)
    expect(r.observations).toEqual([])
    expect(r.warnings.some((w) => w.includes("city_hall"))).toBe(true)
  })

  // ---- Capture safety -----------------------------------------------------

  it("rejects every CSV row when the file lives under captures/examples/", () => {
    const rows = parseCsv(`${META},capital_population,capital_happiness_percent,city_hall_tax_amount_displayed\n${META_VALUES},12000,85,4321`)
    const r = rowsToObservations("tax", rows, "city_hall_tax_example.csv", {
      ...OPTS,
      filePath: "tests/buildit-parity/captures/examples/city_hall_tax_example.csv",
    })
    expect(r.observations).toEqual([])
    expect(r.warnings).toHaveLength(1)
    expect(r.warnings[0]).toContain("ea_capture")
  })

  it("rejects rows whose game_version or notes carry example markers", () => {
    const rows = parseCsv(
      `${META},capital_population,capital_happiness_percent,city_hall_tax_amount_displayed,notes\n1.0.0-example,iOS,shots/a.png,2026-12-01T10:00:00Z,12000,85,4321\n1.2.3,iOS,shots/a.png,2026-12-01T10:00:00Z,12000,85,4321,"EXAMPLE ROW - placeholder"`,
    )
    const r = rowsToObservations("tax", rows, "tax.csv", OPTS)
    expect(r.observations).toEqual([])
    expect(r.warnings).toHaveLength(2)
    expect(r.warnings[0]).toContain("game_version")
    expect(r.warnings[1]).toContain("notes")
  })

  it("allows ordinary prose like 'for example' in notes", () => {
    const rows = parseCsv(
      `${META},capital_population,capital_happiness_percent,city_hall_tax_amount_displayed,notes\n1.2.3,iOS,shots/a.png,2026-12-01T10:00:00Z,12000,85,4321,"for example the amount rounded down"`,
    )
    const r = rowsToObservations("tax", rows, "tax.csv", OPTS)
    expect(r.warnings).toEqual([])
    expect(r.observations).toHaveLength(2)
  })

  it("rejects a row whose screenshot resolves inside captures/examples/", () => {
    const rows = parseCsv(
      `${META},capital_population,capital_happiness_percent,city_hall_tax_amount_displayed\n1.2.3,iOS,tests/buildit-parity/captures/examples/screenshots/tax.png,2026-12-01T10:00:00Z,12000,85,4321`,
    )
    const r = rowsToObservations("tax", rows, "tax.csv", OPTS)
    expect(r.observations).toEqual([])
    expect(r.warnings[0]).toContain("examples")
  })
})
