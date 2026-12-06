import { mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { afterAll, describe, expect, it } from "vitest"
import { jsonCapturesToResult, parseCsv, rowsToObservations, type CaptureKind, type ImportResult } from "../lib/import-captures"
import type { Inputs, Observation, ReferenceFile } from "../lib/types"

/**
 * End-to-end import integration: real files on disk, real screenshot
 * existence checks, observations merged into reference JSON exactly the way
 * scripts/import-parity-captures.ts does it - but into a temp references dir
 * so the suite's real references are never touched.
 */

const tmp = mkdtempSync(join(tmpdir(), "parity-import-"))
const capturesDir = join(tmp, "captures")
const shotsDir = join(capturesDir, "screenshots")
const refsDir = join(tmp, "references")
mkdirSync(shotsDir, { recursive: true })
mkdirSync(refsDir, { recursive: true })
afterAll(() => rmSync(tmp, { recursive: true, force: true }))

// A real (tiny) PNG so screenshot existence checks pass on content too.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
)
function shot(name: string): string {
  writeFileSync(join(shotsDir, name), PNG)
  return `screenshots/${name}`
}

const META = "game_version,platform,screenshot_file,captured_at_utc"

/** Merge observations into <refsDir>/<group>.json with the importer's dedupe rule. */
function merge(result: ImportResult): Map<string, number> {
  const added = new Map<string, number>()
  const byGroup = new Map<string, Observation[]>()
  for (const o of result.observations) {
    const g = result.groups[o.id]
    byGroup.set(g, [...(byGroup.get(g) ?? []), o])
  }
  for (const [group, obs] of byGroup) {
    const path = join(refsDir, `${group}.json`)
    const ref: ReferenceFile = { group, description: "test", observations: [] }
    try {
      Object.assign(ref, JSON.parse(readFileSync(path, "utf8")))
    } catch {
      /* first write for this group */
    }
    const have = new Set(ref.observations.map((o) => o.id))
    const fresh = obs.filter((o) => !have.has(o.id))
    added.set(group, fresh.length)
    if (fresh.length) writeFileSync(path, JSON.stringify({ ...ref, observations: [...ref.observations, ...fresh] }, null, 2) + "\n")
  }
  return added
}

function loadRef(group: string): ReferenceFile {
  return JSON.parse(readFileSync(join(refsDir, `${group}.json`), "utf8")) as ReferenceFile
}

const OPTS = { capturesDir, fileExists: (p: string) => {
  try { readFileSync(p); return true } catch { return false }
} }

// ---------------------------------------------------------------------------
// CSV families
// ---------------------------------------------------------------------------

const CSV_CASES: { name: string; kind: CaptureKind; header: string; row: (s: string) => string; group: string; expect: [string, string, Inputs, unknown][] }[] = [
  {
    name: "residential stage",
    kind: "stages",
    header: `${META},building_id_if_known,stage_number,current_population_capacity,next_stage_population_capacity,stage_count,max_population_capacity`,
    row: (s) => `9.9.9,ios,${s},2026-12-01T10:00:00Z,residential_zone,2,154,313,6,1836`,
    group: "population",
    expect: [
      ["population.stage-capacity", "capacity", { definition: "residential_zone", stage: 2 }, 154],
      ["population.stage-capacity", "capacity", { definition: "residential_zone", stage: 3 }, 313],
      ["population.stage-count", "stages", { definition: "residential_zone" }, 6],
      ["population.stage-count", "max_capacity", { definition: "residential_zone" }, 1836],
    ],
  },
  {
    name: "service coverage (provider + upgrade + rectangle + demand)",
    kind: "service",
    header: `game_version,platform,region,service_building_id,service_level,displayed_capacity,upgrade_cost,coverage_width_tiles,coverage_height_tiles,target_residential_id,target_residential_stage,service_units_required,covered_or_not,screenshot_file,captured_at_utc`,
    row: (s) => `9.9.9,ios,Capital City,fire_station,2,120,9000,10,12,residential_zone,2,8,yes,${s},2026-12-01T10:00:00Z`,
    group: "services",
    expect: [
      ["service.fire.provider-upgrade-capacity", "capacity", { building: "fire_station", level: 2 }, 120],
      ["service.fire.provider-upgrade-capacity", "price_simoleons", { building: "fire_station", level: 2 }, 9000],
      ["service.fire.coverage-rectangle", "coverage_width_tiles", { building: "fire_station" }, 10],
      ["service.fire.coverage-rectangle", "coverage_height_tiles", { building: "fire_station" }, 12],
      ["service.residential-demand-by-tier", "demand_units", { definition: "residential_zone", stage: 2 }, 8],
    ],
  },
  {
    name: "city hall tax",
    kind: "tax",
    header: `${META},capital_population,capital_happiness_percent,city_hall_tax_amount_displayed`,
    row: (s) => `9.9.9,ios,${s},2026-12-01T10:00:00Z,100000,90,450000`,
    group: "taxes",
    expect: [
      ["tax.daily", "model_daily", { population: 100000, happiness: 90 }, 450000],
      ["tax.daily", "engine_daily", { population: 100000, happiness: 90 }, 450000],
    ],
  },
]

describe("full import integration (CSV)", () => {
  for (const c of CSV_CASES) {
    it(`imports a filled ${c.name} capture into references/${c.group}.json`, () => {
      const file = join(capturesDir, `${c.name.replace(/\W+/g, "_")}.csv`)
      const s = shot(`${c.name.replace(/\W+/g, "_")}.png`)
      writeFileSync(file, `${c.header}\n${c.row(s)}\n`)
      const result = rowsToObservations(c.kind, parseCsv(readFileSync(file, "utf8")), file, { ...OPTS, filePath: file })
      expect(result.warnings).toEqual([])
      merge(result)
      const ref = loadRef(c.group)
      for (const [scenario, metric, inputs, expected] of c.expect) {
        const found = ref.observations.find(
          (o) => o.scenario === scenario && o.metric === metric && JSON.stringify(o.inputs) === JSON.stringify(inputs),
        )
        expect(found, `${scenario} ${metric}`).toBeDefined()
        expect(found!.expected).toBe(expected)
        expect(found!.evidence).toBe("ea_capture")
        expect(found!.source.screenshot).toBe(s)
        expect(found!.source.gameVersion).toBe("9.9.9")
      }
    })
  }
})

// ---------------------------------------------------------------------------
// JSON families
// ---------------------------------------------------------------------------

const SRC = (s: string) => ({
  description: "Direct observation in SimCity BuildIt",
  gameVersion: "9.9.9",
  platform: "ios",
  region: "Capital City",
  capturedAt: "2026-12-01T11:00:00Z",
  screenshot: s,
})

const JSON_CASES: { name: string; file: string; group: string; observations: (s: string) => Record<string, unknown>[]; expect: [string, string, Inputs, unknown][] }[] = [
  {
    name: "happiness",
    file: "happiness_ea.json",
    group: "happiness",
    observations: (s) => [{ id: "ea-h1", scenario: "happiness.house-services", inputs: { missing: [] }, metric: "happiness", expected: 82, evidence: "ea_capture", source: SRC(s) }],
    expect: [["happiness.house-services", "happiness", { missing: [] }, 82]],
  },
  {
    name: "occupancy",
    file: "occupancy_ea.json",
    group: "occupancy",
    observations: (s) => [{ id: "ea-o1", scenario: "occupancy.house", inputs: { missing: ["power"] }, metric: "occupancy", expected: 0.5, evidence: "ea_capture", source: SRC(s) }],
    expect: [["occupancy.house", "occupancy", { missing: ["power"] }, 0.5]],
  },
  {
    name: "traffic",
    file: "traffic_ea.json",
    group: "traffic",
    observations: (s) => [{ id: "ea-t1", scenario: "traffic.single-route", inputs: { residents: 500, road: "street" }, metric: "congested", expected: true, evidence: "ea_capture", source: SRC(s) }],
    expect: [["traffic.single-route", "congested", { residents: 500, road: "street" }, true]],
  },
  {
    name: "pollution",
    file: "pollution_ea.json",
    group: "pollution",
    observations: (s) => [{ id: "ea-p1", scenario: "pollution.source-effect", inputs: { building: "power_plant" }, metric: "happiness_loss_adjacent", expected: -5, evidence: "ea_capture", source: SRC(s) }],
    expect: [["pollution.source-effect", "happiness_loss_adjacent", { building: "power_plant" }, -5]],
  },
  {
    name: "complaints",
    file: "complaints_ea.json",
    group: "complaints",
    observations: (s) => [{ id: "ea-c1", scenario: "complaints.trigger", inputs: { missing: "power" }, metric: "complaint_types", expected: "no_power", evidence: "ea_capture", source: SRC(s) }],
    expect: [["complaints.trigger", "complaint_types", { missing: "power" }, "no_power"]],
  },
  {
    name: "specialisations",
    file: "specialisations_ea.json",
    group: "specializations",
    observations: (s) => [{ id: "ea-s1", scenario: "spec.building-bonus", inputs: { building: "spec_fountain_park" }, metric: "bonus_value", expected: 10, evidence: "ea_capture", source: SRC(s) }],
    expect: [["spec.building-bonus", "bonus_value", { building: "spec_fountain_park" }, 10]],
  },
]

describe("full import integration (JSON)", () => {
  for (const c of JSON_CASES) {
    it(`imports a filled ${c.name} capture into references/${c.group}.json`, () => {
      const file = join(capturesDir, c.file)
      const s = shot(`${c.name}.png`)
      writeFileSync(file, JSON.stringify({ observations: c.observations(s) }))
      const result = jsonCapturesToResult(c.file, readFileSync(file, "utf8"), { ...OPTS, filePath: file })
      expect(result.warnings).toEqual([])
      merge(result)
      const ref = loadRef(c.group)
      for (const [scenario, metric, inputs, expected] of c.expect) {
        const found = ref.observations.find(
          (o) => o.scenario === scenario && o.metric === metric && JSON.stringify(o.inputs) === JSON.stringify(inputs),
        )
        expect(found, `${scenario} ${metric}`).toBeDefined()
        expect(found!.expected).toBe(expected)
        expect(found!.evidence).toBe("ea_capture")
        expect(found!.source.screenshot).toBe(s)
      }
    })
  }
})

// ---------------------------------------------------------------------------
// Rejection paths: nothing silently discarded, examples never become captures
// ---------------------------------------------------------------------------

describe("import rejections", () => {
  it("a capture file under captures/examples/ produces zero observations and a warning per row", () => {
    const exDir = join(capturesDir, "examples")
    mkdirSync(exDir, { recursive: true })
    const file = join(exDir, "city_hall_tax_example.csv")
    const s = shot("example-tax.png")
    writeFileSync(file, `${META},capital_population,capital_happiness_percent,city_hall_tax_amount_displayed\n9.9.9,ios,${s},2026-12-01T10:00:00Z,100000,90,450000\n`)
    const result = rowsToObservations("tax", parseCsv(readFileSync(file, "utf8")), file, { ...OPTS, filePath: file })
    expect(result.observations).toEqual([])
    expect(result.warnings).toHaveLength(1)
    expect(result.warnings[0]).toContain("ea_capture")
    // Merging a fully-rejected result adds nothing anywhere.
    expect(merge(result).size).toBe(0)
  })

  it("JSON ea_capture rows under captures/examples/ are rejected; evidence none still imports", () => {
    const exDir = join(capturesDir, "examples")
    mkdirSync(exDir, { recursive: true })
    const s = shot("example-spec.png")
    const file = join(exDir, "specialisations_example.json")
    const payload = {
      observations: [
        { id: "ex-1", scenario: "spec.building-bonus", inputs: { building: "spec_fountain_park" }, metric: "bonus_value", expected: 10, evidence: "ea_capture", source: SRC(s) },
        { id: "ex-2", scenario: "spec.building-bonus", inputs: { building: "spec_fountain_park" }, metric: "bonus_type", expected: "happiness", evidence: "none", source: { description: "worked example" } },
      ],
    }
    writeFileSync(file, JSON.stringify(payload))
    const result = jsonCapturesToResult("specialisations_example.json", readFileSync(file, "utf8"), { ...OPTS, filePath: file })
    expect(result.observations.map((o) => o.id)).toEqual(["ex-2"])
    expect(result.observations[0].evidence).toBe("none")
    expect(result.warnings).toHaveLength(1)
    expect(result.warnings[0]).toContain("ea_capture")
  })

  it("JSON rows with example markers in version/description/notes are rejected as ea_capture", () => {
    const s = shot("marked.png")
    const mk = (id: string, over: Record<string, unknown>) => ({
      id, scenario: "spec.building-bonus", inputs: { building: "spec_fountain_park" }, metric: "bonus_value", expected: 10, evidence: "ea_capture", source: SRC(s), ...over,
    })
    const payload = { observations: [
      mk("v", { source: { ...SRC(s), gameVersion: "1.0.0-example" } }),
      mk("d", { source: { ...SRC(s), description: "EXAMPLE observation" } }),
      mk("n", { notes: "placeholder values" }),
      mk("ok", {}),
    ] }
    const file = join(capturesDir, "specialisations_markers.json")
    writeFileSync(file, JSON.stringify(payload))
    const result = jsonCapturesToResult("specialisations_markers.json", readFileSync(file, "utf8"), { ...OPTS, filePath: file })
    expect(result.observations.map((o) => o.id)).toEqual(["ok"])
    expect(result.warnings).toHaveLength(3)
  })

  it("invalid JSON observations are warned and never merged", () => {
    const s = shot("bad.json.png")
    const payload = { observations: [
      { id: "bad1", scenario: "made.up.scenario", metric: "x", expected: 1, evidence: "ea_capture", source: SRC(s) },
      { id: "bad2", scenario: "spec.building-bonus", metric: "not_a_metric", expected: 1, evidence: "ea_capture", source: SRC(s) },
      { id: "bad3", scenario: "spec.building-bonus", metric: "bonus_value", inputs: { bogus: 1 }, expected: 1, evidence: "ea_capture", source: SRC(s) },
    ] }
    const file = join(capturesDir, "specialisations_bad.json")
    writeFileSync(file, JSON.stringify(payload))
    const result = jsonCapturesToResult("specialisations_bad.json", readFileSync(file, "utf8"), { ...OPTS, filePath: file })
    expect(result.observations).toEqual([])
    expect(result.warnings).toHaveLength(3)
    merge(result)
    // references/specializations.json only contains rows from earlier valid imports.
    const ids = loadRef("specializations").observations.map((o) => o.id)
    expect(ids).not.toContain("bad1")
    expect(ids).not.toContain("bad2")
    expect(ids).not.toContain("bad3")
  })
})

// ---------------------------------------------------------------------------
// Regression: the shipped worked examples can never enter references as
// ea_capture evidence, no matter how they are invoked.
// ---------------------------------------------------------------------------

const REAL_CAPTURES = fileURLToPath(new URL("../captures", import.meta.url))
const REAL_EXAMPLES = join(REAL_CAPTURES, "examples")

describe("captures/examples regression", () => {
  const exampleFiles = readdirSync(REAL_EXAMPLES).filter((f) => /\.(csv|json)$/.test(f) && !f.endsWith(".example"))

  it("finds the shipped example files", () => {
    expect(exampleFiles.length).toBeGreaterThanOrEqual(6)
  })

  it("no example CSV row can import as ea_capture", () => {
    for (const f of exampleFiles.filter((f) => f.endsWith(".csv"))) {
      const kind = f.startsWith("service_coverage") ? "service" : f.startsWith("residential_stage") ? "stages" : "tax"
      const file = join(REAL_EXAMPLES, f)
      const r = rowsToObservations(kind as CaptureKind, parseCsv(readFileSync(file, "utf8")), f, { filePath: file })
      expect(r.observations.filter((o) => o.evidence === "ea_capture"), f).toEqual([])
      // Every data row must account for itself: observations + warnings.
      const dataRows = readFileSync(file, "utf8").trim().split("\n").length - 1
      expect(r.observations.length + r.warnings.length, f).toBeGreaterThanOrEqual(dataRows)
    }
  })

  it("no example JSON observation can import as ea_capture", () => {
    for (const f of exampleFiles.filter((f) => f.endsWith(".json"))) {
      const file = join(REAL_EXAMPLES, f)
      const r = jsonCapturesToResult(f, readFileSync(file, "utf8"), { filePath: file })
      expect(r.observations.filter((o) => o.evidence === "ea_capture"), f).toEqual([])
      // evidence "none" rows may import as inert placeholders; ea_capture never.
      for (const o of r.observations) expect(o.evidence, `${f}:${o.id}`).not.toBe("ea_capture")
    }
  })
})
