/**
 * Generate the EA capture manifest: every observation the parity suite still
 * needs from the live game, plus the audit tables for estimated capacities
 * and the announced-vs-playable building split.
 *
 *   pnpm ea:manifest            writes docs/ea-verification/missing-ea-observations.md
 *   pnpm ea:manifest --stdout   print instead of writing
 *
 * The manifest is derived from the same scenario/reference data the parity
 * suite evaluates, so it can never drift from `pnpm test:parity:report`.
 * UNVERIFIED rows are "missing EA observations"; CONFLICT rows are listed
 * separately because a capture is the only way to resolve them.
 */
import { mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { evaluate } from "../tests/buildit-parity/lib/evaluate"
import { SCENARIO_BY_ID } from "../tests/buildit-parity/lib/registry"
import { BUILDING_BY_ID, SERVICE_NETWORKS, SPECIALIZATIONS } from "../lib/game/config"
import { RESIDENTIAL_DEFINITIONS, RESIDENTIAL_DEFINITION_IDS, RESIDENTIAL_DEMAND_PROFILES } from "../lib/game/residential.catalogue"
import { serviceLevelDataFor, SERVICE_LEVEL_DATA } from "../lib/game/serviceLevels.catalogue"
import { AREA_SERVICE_BUILDINGS, ANNOUNCED_AREA_SERVICE_BUILDINGS } from "../lib/game/areaServices.catalogue"
import { OFFICIAL_REGIONS } from "../lib/game/regions.catalogue"
import type { Feature, ResultRow, Value } from "../tests/buildit-parity/lib/types"

// ---------------------------------------------------------------------------
// Lookups
// ---------------------------------------------------------------------------

const SPEC_BUILDINGS = new Map<string, { name: string; spec: string }>()
for (const s of Object.values(SPECIALIZATIONS)) {
  for (const b of s.buildings) SPEC_BUILDINGS.set(b.id, { name: b.name, spec: s.id })
}
const REGION_NAMES = new Map(OFFICIAL_REGIONS.map((r) => [r.id, r.name]))

function buildingName(id: string | undefined): string {
  if (!id) return "-"
  const def = BUILDING_BY_ID.get(id)
  if (def) return def.name
  const spec = SPEC_BUILDINGS.get(id)
  if (spec) return `${spec.name} (${spec.spec})`
  const announced = ANNOUNCED_AREA_SERVICE_BUILDINGS.find((b) => b.id === id)
  if (announced) return announced.name
  const area = AREA_SERVICE_BUILDINGS.find((b) => b.id === id)
  if (area) return area.name
  const res = RESIDENTIAL_DEFINITIONS[id]
  if (res) return res.name
  return id
}

function regionOf(inputs: ResultRow["inputs"]): string {
  if (typeof inputs.region === "string" && inputs.region) return inputs.region
  if (typeof inputs.definition === "string") {
    const rid = RESIDENTIAL_DEFINITIONS[inputs.definition]?.regionId
    if (rid) return REGION_NAMES.get(rid) ?? rid
    return "Capital City"
  }
  return "Capital City"
}

// ---------------------------------------------------------------------------
// Capture target: which template to fill and which reference file it lands in
// ---------------------------------------------------------------------------

interface CaptureTarget {
  template: string
  file: string
  destination: string
}

function captureTarget(scenario: string): CaptureTarget {
  const n = scenario
  if (n.startsWith("population.")) {
    return { template: "captures/residential_stage_capture_template.csv.example", file: "captures/residential_stage_ea.csv", destination: "references/population.json" }
  }
  if (n.startsWith("service.")) {
    return { template: "captures/service_coverage_capture_template.csv.example", file: "captures/service_coverage_ea.csv", destination: "references/services.json" }
  }
  if (n.startsWith("tax.")) {
    return { template: "captures/city_hall_tax_capture_template.csv.example", file: "captures/city_hall_tax_ea.csv", destination: "references/taxes.json" }
  }
  if (n.startsWith("happiness.")) return { template: "captures/happiness_capture_template.json.example", file: "captures/happiness_ea.json", destination: "references/happiness.json" }
  if (n.startsWith("occupancy.")) return { template: "captures/occupancy_capture_template.json.example", file: "captures/occupancy_ea.json", destination: "references/occupancy.json" }
  if (n.startsWith("traffic.")) return { template: "captures/traffic_capture_template.json.example", file: "captures/traffic_ea.json", destination: "references/traffic.json" }
  if (n.startsWith("pollution.")) return { template: "captures/pollution_capture_template.json.example", file: "captures/pollution_ea.json", destination: "references/pollution.json" }
  if (n.startsWith("complaints.")) return { template: "captures/complaints_capture_template.json.example", file: "captures/complaints_ea.json", destination: "references/complaints.json" }
  if (n.startsWith("spec.")) return { template: "captures/specialisations_capture_template.json.example", file: "captures/specialisations_ea.json", destination: "references/specializations.json" }
  return { template: "-", file: "-", destination: "-" }
}

const sanitize = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")

function screenshotFor(r: ResultRow): string {
  const building = typeof r.inputs.building === "string" ? r.inputs.building : typeof r.inputs.definition === "string" ? r.inputs.definition : undefined
  const level = r.inputs.level ?? r.inputs.stage
  const parts = [r.scenario, building ?? Object.values(r.inputs).join("-"), level !== undefined ? `L${level}` : undefined, r.metric]
    .filter(Boolean)
    .join("-")
  return `captures/screenshots/ea-${sanitize(parts)}.png`
}

const PRIORITY: Feature[] = [
  "population", "happiness", "occupancy", "electricity", "water", "sewage", "garbage", "fire", "police", "healthcare",
  "education", "transportation", "traffic", "pollution", "complaints", "taxes", "specialisations",
]

const esc = (s: string) => s.replace(/\|/g, "\\|")
const fmtVal = (v: Value | readonly Value[] | undefined) =>
  v === undefined ? "-" : Array.isArray(v) ? `[${v.join(", ")}]` : String(v)

// ---------------------------------------------------------------------------
// Rows
// ---------------------------------------------------------------------------

const rows = evaluate()
const unverified = rows.filter((r) => r.outcome === "UNVERIFIED")
const conflicts = rows.filter((r) => r.outcome === "CONFLICT")

unverified.sort(
  (a, b) =>
    PRIORITY.indexOf(a.feature) - PRIORITY.indexOf(b.feature) ||
    a.scenario.localeCompare(b.scenario) ||
    String(a.inputs.building ?? a.inputs.definition ?? "").localeCompare(String(b.inputs.building ?? b.inputs.definition ?? "")) ||
    String(a.inputs.level ?? a.inputs.stage ?? "").localeCompare(String(b.inputs.level ?? b.inputs.stage ?? "")) ||
    a.metric.localeCompare(b.metric),
)

// ---------------------------------------------------------------------------
// Section A: service-capacity estimates audit
// ---------------------------------------------------------------------------

const ladderBuildings = new Set(SERVICE_LEVEL_DATA.map((d) => d.buildingId))
const noLadder: { id: string; name: string; network: string; capacity: number }[] = []
for (const [network, spec] of Object.entries(SERVICE_NETWORKS)) {
  for (const b of spec.buildings) {
    if (ladderBuildings.has(b.id)) continue
    const def = BUILDING_BY_ID.get(b.id)
    const cap = def?.provides?.power ?? def?.provides?.water ?? def?.service?.capacity ?? 0
    noLadder.push({ id: b.id, name: b.name, network, capacity: cap })
  }
}

const nullSlots = SERVICE_LEVEL_DATA.flatMap((d) =>
  d.levels.filter((l) => l.capacity === null).map((l) => ({ building: d.buildingId, name: d.displayName, level: l.level, maxLevel: d.maxLevel, maxLevelSource: d.maxLevelSource })),
)

// ---------------------------------------------------------------------------
// Section B: announced vs playable
// ---------------------------------------------------------------------------

const MISSING_NUMERIC_FIELDS = ["footprint", "coverage", "cost", "unlockLevel", "unlockPopulation", "maintenancePerHour", "maxLevel", "levels"] as const

// Per-building missing metrics for playable service buildings (from UNVERIFIED rows).
const missingByBuilding = new Map<string, Set<string>>()
for (const r of unverified) {
  const id = typeof r.inputs.building === "string" ? r.inputs.building : typeof r.inputs.definition === "string" ? r.inputs.definition : undefined
  if (!id) continue
  if (!missingByBuilding.has(id)) missingByBuilding.set(id, new Set())
  missingByBuilding.get(id)!.add(r.metric)
}

// ---------------------------------------------------------------------------
// Compose markdown
// ---------------------------------------------------------------------------

const L: string[] = []
L.push("# EA verification manifest — missing observations")
L.push("")
L.push(`Generated ${new Date().toISOString()} by \`pnpm ea:manifest\` from the live parity evaluation (${unverified.length} UNVERIFIED rows, ${conflicts.length} CONFLICT rows). This file is regenerated, not hand-edited: re-run the script after captures are imported.`)
L.push("")
L.push("Nothing in this repository is EA-verified yet: no `ea_capture` evidence exists. Every value below is `community_reference`, `ea_official` (announcement text only) or an explicit estimate. Do not treat any PASS in `parity-report.md` as EA parity until a capture row replaces the reference.")
L.push("")
L.push("## How to use this manifest")
L.push("")
L.push("1. Follow `docs/ea-verification/COLLECTION-GUIDE.md` in order.")
L.push("2. For each row below, perform the experiment, take the screenshot named in the **Screenshot** column (save it under `tests/buildit-parity/captures/screenshots/`), and fill the matching capture template (`tests/buildit-parity/captures/`).")
L.push("3. Run `pnpm parity:import` then `pnpm test:parity:report`. Imported rows become `ea_capture` evidence and override community references automatically.")
L.push("")

// --- Section A ---
L.push("## A. Service-capacity estimates audit")
L.push("")
L.push("**No service capacity is currently produced by linear interpolation.** The 19 Nov 2026 Services 2.0 community chart publishes a capacity (and price) for every level of every modelled ladder, so `serviceCapacityAtLevel` returns exact per-level values. The only remaining non-exact behaviours are:")
L.push("")
L.push("- **Unpublished level slots** (`capacity: null`) — the EA-announced Area Services extension levels. They resolve to `null`, provide **0** capacity at runtime, and cannot be upgraded into (null price blocks the upgrade). Never guessed.")
L.push("- **Out-of-range clamp** — a level beyond the published sequence clamps to the nearest known anchor (bounded, never unlimited). Only reachable if `maxLevel` data is wrong; unreachable through normal play.")
L.push("- **Static fallback** — service buildings with no Services 2.0 ladder use their static `BuildingDef` level-1 value (table below).")
L.push("- **`earthday_solar`** — event building with no published ladder; modelled as a single level, capacity 28, `unsourced`.")
L.push("")
L.push("### A.1 Unpublished capacity slots (null — EA-announced extension levels)")
L.push("")
L.push("| Building | Name | Level | Max level | Max-level evidence |")
L.push("|---|---|---:|---:|---|")
for (const s of nullSlots) L.push(`| \`${s.building}\` | ${s.name} | ${s.level} | ${s.maxLevel} | ${s.maxLevelSource} |`)
L.push("")
L.push("### A.2 Playable service buildings without a Services 2.0 ladder (static fallback capacity)")
L.push("")
if (noLadder.length === 0) {
  L.push("None — every building in `SERVICE_NETWORKS` has a level ladder.")
} else {
  L.push("| Building ID | Name | Network | Fallback capacity (level 1, static def) |")
  L.push("|---|---|---|---:|")
  for (const b of noLadder) L.push(`| \`${b.id}\` | ${b.name} | ${b.network} | ${b.capacity} |`)
}
L.push("")
L.push("### A.3 Exact per-level chart capacities (community_reference — pending EA capture)")
L.push("")
L.push("| Building | Name | Levels (capacity @ level) |")
L.push("|---|---|---|")
for (const d of SERVICE_LEVEL_DATA) {
  const seq = d.levels.map((l) => `L${l.level}: ${l.capacity === null ? "unpublished" : l.capacity}`).join(", ")
  L.push(`| \`${d.buildingId}\` | ${d.displayName} | ${seq} |`)
}
L.push("")

// --- Section B ---
L.push("## B. Announced Compact/Central buildings vs playable buildings")
L.push("")
L.push("The six buildings below are **announced only** (EA Area Services announcement, July 2026): names are official, every numeric parameter is unpublished, and the runtime `BUILDINGS` rows are retired placeholders — they cannot be placed. The community single-reply max-capacity guesses (Compact Fire 450, Compact Police/Health 600) are recorded as `unverifiedCommunityMaxCapacity` for provenance only and currently produce the three `service.*.2026-compact-max-capacity` FAIL rows.")
L.push("")
L.push("| Building ID | Name | Service | Missing numerical parameters |")
L.push("|---|---|---|---|")
for (const b of ANNOUNCED_AREA_SERVICE_BUILDINGS) {
  L.push(`| \`${b.id}\` | ${b.name} | ${b.service} | ${MISSING_NUMERIC_FIELDS.join(", ")} — all null |`)
}
L.push("")
L.push("### B.1 Playable service buildings — which parameters still need EA measurement")
L.push("")
L.push("Derived from the UNVERIFIED manifest rows (section C). \"capacity @ L1-5\" style entries are covered by `service_coverage_ea.csv`; coverage rectangles by the same file's `coverage_*` columns.")
L.push("")
L.push("| Building ID | Name | Missing metrics |")
L.push("|---|---|---|")
const playableIds = [...missingByBuilding.keys()].filter((id) => !ANNOUNCED_AREA_SERVICE_BUILDINGS.some((b) => b.id === id)).sort()
for (const id of playableIds) {
  L.push(`| \`${id}\` | ${buildingName(id)} | ${[...missingByBuilding.get(id)!].sort().join(", ")} |`)
}
L.push("")

// --- Section C ---
L.push("## C. Missing EA observations (UNVERIFIED)")
L.push("")
L.push("| # | Feature | Scenario ID | Building ID | Building name | Region | Level/stage | Other inputs | Metric | App value today | Screenshot needed | Capture template | Destination |")
L.push("|---:|---|---|---|---|---|---|---|---|---|---|---|---|")
let i = 0
for (const r of unverified) {
  i++
  const building = typeof r.inputs.building === "string" ? r.inputs.building : typeof r.inputs.definition === "string" ? r.inputs.definition : undefined
  const level = r.inputs.level ?? r.inputs.stage
  const other = Object.entries(r.inputs)
    .filter(([k]) => !["building", "definition", "level", "stage", "region"].includes(k))
    .map(([k, v]) => `${k}=${fmtVal(v)}`)
    .join("; ")
  const t = captureTarget(r.scenario)
  L.push(
    `| ${i} | ${r.feature} | \`${r.scenario}\` | ${building ? `\`${building}\`` : "-"} | ${esc(buildingName(building))} | ${esc(regionOf(r.inputs))} | ${level ?? "-"} | ${esc(other || "-")} | ${r.metric} | ${fmtVal(r.actual)} | \`${screenshotFor(r)}\` | ${t.template} | \`${t.file}\` → \`${t.destination}\` |`,
  )
}
L.push("")

// --- Section D: conflicts needing captures ---
L.push("## D. Conflicting references — captures that resolve them")
L.push("")
L.push(`${conflicts.length} metric rows are CONFLICT: two community references disagree and only an EA capture (or a better official source) can decide. These are the exact experiment inputs needed:`)
L.push("")
L.push("| Feature | Scenario ID | Inputs | Metric | Conflicting references | Screenshot needed | Capture template | Destination |")
L.push("|---|---|---|---|---|---|---|---|")
const seenConflict = new Set<string>()
for (const r of conflicts) {
  const key = `${r.scenario}|${JSON.stringify(r.inputs)}|${r.metric}`
  if (seenConflict.has(key)) continue
  seenConflict.add(key)
  const t = captureTarget(r.scenario)
  L.push(
    `| ${r.feature} | \`${r.scenario}\` | ${esc(Object.entries(r.inputs).map(([k, v]) => `${k}=${fmtVal(v)}`).join("; ") || "-")} | ${r.metric} | ${esc(r.reason.replace(/^references disagree: /, ""))} | \`${screenshotFor(r)}\` | ${t.template} | \`${t.file}\` → \`${t.destination}\` |`,
  )
}
L.push("")
L.push("Tax notes: the three population-band conflicts (5,000 / 50,000 / 100,000 @ 90%) come from two community JSON files parsing the same wikiwiki.jp range labels differently (\`city_tax.json\` uses min 5001/50001/100001; \`city_tax_model.json\` + examples CSV use [5000, 50000) etc.). The live wiki page (re-checked 2026-12-07, last modified 2026-06-10) still prints the ambiguous \"0～5千人 / 5千～5万人\" notation, so no reliable evidence resolves the boundary — CONFLICT preserved. The 336,710 @ 99% conflict is a model self-prediction vs one anonymous forum report; also unresolved. Resolve all seven with `city_hall_tax_ea.csv` rows at exactly those populations/happiness values.")
L.push("")

// --- Footer ---
L.push("## Residential demandByStage status")
L.push("")
const demandObs = rows.filter((r) => r.scenario === "service.residential-demand-by-tier")
const chartBacked = RESIDENTIAL_DEFINITION_IDS.filter((id) => RESIDENTIAL_DEMAND_PROFILES[id]?.source === "community_reference")
const totalStages = RESIDENTIAL_DEFINITION_IDS.reduce((n, id) => n + RESIDENTIAL_DEFINITIONS[id].stages.length, 0)
L.push(`All ${RESIDENTIAL_DEFINITION_IDS.length} residential definitions have a complete per-stage demandByStage (${totalStages} stage values) from the 19 Nov 2026 Services 2.0 chart (RESIDENTIAL_DEMAND_PROFILES, provenance community_reference; mirrored in data/buildit/residential.json -> demandProfiles). ${demandObs.length} service.residential-demand-by-tier observations back the ${chartBacked.length} chart-covered definitions. cozy_homes is NOT in the chart (verified 2026-12-07) - its profile is unsourced and its four former chart references were retracted to evidence "none". No ea_capture provenance is used anywhere.`)
L.push("")
L.push("Roster reconciliation (`RESIDENTIAL_ROSTER_RECONCILIATION` in `lib/game/residential.catalogue.ts` → `data/buildit/residential.json`): the chart's Old World family lists a \"Cycladic\" member with no runtime counterpart; EA's Greek Islands season (2026-08) introduced \"Greek Homes\" (4 levels, city-level-6 unlock) — the pair is recorded as `unverified_candidate`, identity NOT asserted, and no definition was added because every numeric field is unpublished. See `docs/parity-sources.md`.")
L.push("")

const md = L.join("\n") + "\n"
if (process.argv.includes("--stdout")) {
  process.stdout.write(md)
} else {
  const dir = join(process.cwd(), "docs", "ea-verification")
  mkdirSync(dir, { recursive: true })
  const out = join(dir, "missing-ea-observations.md")
  writeFileSync(out, md)
  console.log(`wrote ${out} (${unverified.length} missing observations, ${conflicts.length} conflict rows, ${nullSlots.length} unpublished capacity slots, ${noLadder.length} static-fallback buildings)`)
}
