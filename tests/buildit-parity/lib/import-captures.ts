import { createHash } from "node:crypto"
import { existsSync } from "node:fs"
import { isAbsolute, join, normalize, resolve, sep } from "node:path"
import { fileURLToPath } from "node:url"
import { SERVICE_NETWORKS } from "@/lib/game/config"
import { RESIDENTIAL_DEFINITIONS } from "@/lib/game/residential.catalogue"
import { ANNOUNCED_AREA_SERVICE_BUILDINGS, AREA_SERVICE_UPGRADE_EXTENSIONS } from "@/lib/game/areaServices.catalogue"
import { EVIDENCE_RANK } from "./types"
import { NETWORK_FEATURES } from "../scenarios/services.scenarios"
import { SCENARIO_BY_ID } from "./registry"
import type { Evidence, Feature, Inputs, Observation, Scenario, Value } from "./types"

export type CaptureKind = "service" | "stages" | "tax"
/** JSON capture families (one per *_capture_template.json.example). */
export type JsonCaptureKind = "happiness" | "occupancy" | "traffic" | "pollution" | "complaints" | "specialisations"
export type Row = Record<string, string>

export interface ImportResult {
  observations: Observation[]
  /** file group each observation belongs to (references/<group>.json) */
  groups: Record<string, string>
  warnings: string[]
}

export interface ImportOptions {
  /**
   * Directory screenshots must live inside (default: tests/buildit-parity/captures).
   * Relative screenshot_file values are tried against the repo root first, then
   * against this directory, so both "tests/buildit-parity/captures/screenshots/x.png"
   * and "screenshots/x.png" work.
   */
  capturesDir?: string
  /**
   * Path of the capture file being imported. Files under
   * `<capturesDir>/examples/` can never produce `ea_capture` evidence —
   * they are worked examples, not real game captures.
   */
  filePath?: string
  /** Existence check override (tests). Defaults to fs.existsSync. */
  fileExists?: (absolutePath: string) => boolean
}

const DEFAULT_CAPTURES_DIR = fileURLToPath(new URL("../captures", import.meta.url))
const REPO_ROOT = resolve(DEFAULT_CAPTURES_DIR, "..", "..", "..")

/** Minimal RFC-4180 CSV parser (quoted fields, doubled quotes, CRLF). */
export function parseCsv(text: string): Row[] {
  const records: string[][] = []
  let field = ""
  let rec: string[] = []
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i++ }
      else if (ch === '"') quoted = false
      else field += ch
    } else if (ch === '"') quoted = true
    else if (ch === ",") { rec.push(field); field = "" }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++
      rec.push(field); field = ""
      if (rec.some((f) => f.trim() !== "")) records.push(rec)
      rec = []
    } else field += ch
  }
  rec.push(field)
  if (rec.some((f) => f.trim() !== "")) records.push(rec)
  const [header, ...rest] = records
  if (!header) return []
  return rest.map((r) => Object.fromEntries(header.map((h, i) => [h.trim(), (r[i] ?? "").trim()])))
}

const num = (s: string | undefined): number | undefined => {
  if (s === undefined || s.trim() === "") return undefined
  const n = Number(s.replace(/,/g, ""))
  return Number.isFinite(n) ? n : undefined
}

function idFor(scenario: string, inputs: object, metric: string, row: Row): string {
  const h = createHash("sha1").update(JSON.stringify([scenario, inputs, metric, row.captured_at_utc, row.screenshot_file])).digest("hex").slice(0, 10)
  return `capture-${scenario}-${metric}-${h}`
}

const PLATFORMS = new Set(["ios", "android"])

/**
 * Parity feature for the six announced Compact/Central area-service buildings.
 * They are not members of SERVICE_NETWORKS (announced-only, retired
 * placeholders), but their captures still land on the per-feature
 * provider-upgrade-capacity and coverage-rectangle scenarios.
 */
const ANNOUNCED_SERVICE_FEATURE: Record<string, Feature> = {
  fire: "fire",
  police: "police",
  health: "healthcare",
}

/** Area-service features that expose a coverage-rectangle scenario. */
const COVERAGE_RECT_FEATURES = new Set<Feature>(["fire", "police", "healthcare"])

/** Normalise a yes/no column to a boolean; null when the column is empty. */
function boolLabel(raw: string | undefined): { value?: boolean; warning?: string } {
  const v = raw?.trim().toLowerCase()
  if (!v) return {}
  if (["yes", "true", "1", "covered"].includes(v)) return { value: true }
  if (["no", "false", "0", "not_covered", "not covered", "uncovered"].includes(v)) return { value: false }
  return { warning: `boolean column "${raw}" not recognised (expected yes/no)` }
}

/** Normalise covered_or_not to a stable label; null when the column is empty. */
function coveredLabel(raw: string | undefined): { label?: string; warning?: string } {
  const v = raw?.trim().toLowerCase()
  if (!v) return {}
  if (["yes", "true", "1", "covered"].includes(v)) return { label: "covered" }
  if (["no", "false", "0", "not_covered", "not covered", "uncovered"].includes(v)) return { label: "not_covered" }
  return { warning: `covered_or_not "${raw}" not recognised (expected yes/no)` }
}

/**
 * Resolve screenshot_file to a real file inside the capture directory.
 * Returns the absolute path, or a human-readable rejection reason.
 */
function resolveScreenshot(raw: string, capturesDir: string, exists: (p: string) => boolean): { path?: string; reason?: string } {
  const repoRoot = resolve(capturesDir, "..", "..", "..")
  const candidates = isAbsolute(raw) ? [raw] : [resolve(repoRoot, raw), resolve(capturesDir, raw)]
  const inside = candidates.filter((c) => c === capturesDir || c.startsWith(capturesDir + sep))
  if (inside.length === 0) return { reason: `screenshot_file "${raw}" is outside the capture directory (${capturesDir})` }
  const found = inside.find(exists)
  if (!found) return { reason: `screenshot_file "${raw}" does not exist inside the capture directory` }
  return { path: normalize(found) }
}

// ---------------------------------------------------------------------------
// Capture safety: worked examples and placeholder markers can never produce
// `ea_capture` evidence. Rejection is always a loud warning, never silent.
// ---------------------------------------------------------------------------

/** Substring markers that mark a value as a placeholder (versions, labels, paths). */
const PLACEHOLDER_STRICT_RE = /example|placeholder|replace_with|todo|fixme|sample|dummy|fake|lorem/i
/** Word markers for free-text fields; "for example" in prose is allowed. */
const PLACEHOLDER_NOTE_RE =
  /replace_with|placeholder|\btodo\b|\bfixme\b|(?<!for )(?<!an )(?<!the )\bexamples?\b/i

/** True when `p` is inside `<capturesDir>/examples/` (the worked-examples dir). */
export function isExampleCapturePath(p: string, capturesDir: string): boolean {
  const examplesDir = resolve(capturesDir, "examples")
  const abs = resolve(p)
  return abs === examplesDir || abs.startsWith(examplesDir + sep)
}

/** Example context for one capture file plus per-row marker fields. */
function exampleContext(
  opts: ImportOptions,
  capturesDir: string,
  fileLabel: string,
  noteFields: [string, string | undefined][],
  strictFields: [string, string | undefined][] = [],
): { example: boolean; markers: string[] } {
  const markers = noteFields.filter(([, v]) => !!v && PLACEHOLDER_NOTE_RE.test(v)).map(([k, v]) => `${k} "${v}"`)
  const strict = [...strictFields, ["file", opts.filePath ?? fileLabel] as [string, string | undefined]].filter(
    ([, v]) => !!v && PLACEHOLDER_STRICT_RE.test(v),
  )
  const example = (opts.filePath ? isExampleCapturePath(opts.filePath, capturesDir) : false) || strict.length > 0
  return { example, markers: [...markers, ...strict.map(([k, v]) => `${k} "${v}"`)] }
}

/**
 * Convert capture-template rows into EA-capture observations. A row without
 * game_version, a recognised platform, a valid UTC timestamp, a screenshot_file
 * that exists inside the capture directory and captured_at_utc is rejected:
 * "I saw it in the game" is only evidence if it can be traced.
 */
export function rowsToObservations(kind: CaptureKind, rows: Row[], fileLabel: string = kind, opts: ImportOptions = {}): ImportResult {
  const out: ImportResult = { observations: [], groups: {}, warnings: [] }
  const capturesDir = resolve(opts.capturesDir ?? DEFAULT_CAPTURES_DIR)
  const exists = opts.fileExists ?? existsSync
  rows.forEach((row, i) => {
    const where = `${fileLabel} row ${i + 2}`
    const missing = ["game_version", "platform", "screenshot_file", "captured_at_utc"].filter((k) => !row[k])
    if (missing.length) return void out.warnings.push(`${where}: skipped - missing ${missing.join(", ")}`)
    if (!row.game_version!.trim()) return void out.warnings.push(`${where}: skipped - empty game_version`)
    if (!PLATFORMS.has(row.platform!.trim().toLowerCase())) {
      return void out.warnings.push(`${where}: skipped - platform "${row.platform}" is not ios or android`)
    }
    if (Number.isNaN(Date.parse(row.captured_at_utc!))) {
      return void out.warnings.push(`${where}: skipped - captured_at_utc "${row.captured_at_utc}" is not a valid timestamp`)
    }
    const shot = resolveScreenshot(row.screenshot_file!, capturesDir, exists)
    if (!shot.path) return void out.warnings.push(`${where}: skipped - ${shot.reason}`)
    // Every CSV observation is ea_capture evidence, so example files and
    // placeholder markers reject the whole row.
    const ctx = exampleContext(
      opts,
      capturesDir,
      fileLabel,
      [["notes", row.notes]],
      [
        ["game_version", row.game_version],
        ["file", fileLabel],
      ],
    )
    const shotExample = isExampleCapturePath(shot.path, capturesDir)
    if (ctx.example || shotExample || ctx.markers.length) {
      const why = [
        ctx.example ? "file is under captures/examples/ or has an example name" : "",
        shotExample ? "screenshot lives under captures/examples/" : "",
        ...ctx.markers.map((m) => `placeholder marker in ${m}`),
      ].filter(Boolean).join("; ")
      return void out.warnings.push(`${where}: rejected - example/placeholder capture cannot be imported as ea_capture (${why})`)
    }
    const source = {
      description: `In-game capture (${fileLabel})`,
      gameVersion: row.game_version,
      platform: row.platform!.trim().toLowerCase(),
      region: row.region || row.city_or_region || row.current_region || undefined,
      capturedAt: row.captured_at_utc,
      screenshot: row.screenshot_file,
    }
    const add = (scenario: string, inputs: Observation["inputs"], metric: string, expected: Value, group: string, extra: Partial<Observation> = {}) => {
      const o: Observation = { id: idFor(scenario, inputs ?? {}, metric, row), scenario, inputs, metric, expected, evidence: "ea_capture", source, notes: row.notes || undefined, ...extra }
      out.observations.push(o)
      out.groups[o.id] = group
    }

    if (kind === "service") {
      const id = row.service_building_id
      // Two building classes resolve here: playable SERVICE_NETWORKS members
      // (provider/unserved-penalty scenarios) and the six announced-only
      // Compact/Central area-service buildings (upgrade-capacity and
      // coverage-rectangle scenarios only).
      const net = NETWORK_FEATURES.find((n) => SERVICE_NETWORKS[n.network].buildings.some((b) => b.id === id))
      const announced = net ? undefined : ANNOUNCED_AREA_SERVICE_BUILDINGS.find((b) => b.id === id)
      const feature: Feature | undefined = net?.feature ?? (announced ? ANNOUNCED_SERVICE_FEATURE[announced.service] : undefined)
      if (!feature && id !== "city_hall") out.warnings.push(`${where}: unknown service_building_id "${id}" (app has no such building)`)

      // Context columns with no dedicated scenario metric are preserved in
      // observation notes rather than dropped silently.
      const context: string[] = []
      const fpW = num(row.footprint_width)
      const fpH = num(row.footprint_height)
      if (fpW !== undefined || fpH !== undefined) context.push(`footprint: ${fpW ?? "?"}x${fpH ?? "?"} tiles`)
      const unlock = num(row.unlock_level)
      if (unlock !== undefined) context.push(`unlock_level: ${unlock}`)
      const covered = coveredLabel(row.covered_or_not)
      if (covered.warning) out.warnings.push(`${where}: ${covered.warning}`)

      const level = num(row.service_level)
      const cap = num(row.displayed_capacity)
      const homes = num(row.homes_supported)
      const radius = num(row.coverage_radius_or_area)
      const maxDist = num(row.max_served_distance_tiles)
      const upgradeCost = num(row.upgrade_cost)
      const covW = num(row.coverage_width_tiles)
      const covH = num(row.coverage_height_tiles)
      const happyPenalty = num(row.unserved_happiness_penalty)
      const taxMult = num(row.unserved_tax_multiplier)
      const addlLevels = num(row.additional_levels)
      const maxCap = num(row.max_capacity)
      const inMenu = boolLabel(row.in_game_build_menu)
      const chPower = boolLabel(row.city_hall_power_covered)
      const chWater = boolLabel(row.city_hall_water_covered)
      for (const b of [inMenu, chPower, chWater]) if (b.warning) out.warnings.push(`${where}: ${b.warning}`)
      const providerInputs: Observation["inputs"] = level !== undefined ? { building: id, level } : { building: id }
      // city_hall is a pseudo building id: it has no provider scenario, but its
      // coverage columns feed the service.*.city-hall provides_coverage scenarios.
      const isCityHall = id === "city_hall"

      if (net) {
        const scenario = `service.${net.feature}.provider`
        // displayed_capacity feeds the level-less provider scenario when the
        // capture is at level 1 (or no level was recorded); leveled captures
        // are per-level evidence for provider-upgrade-capacity instead. A
        // level-1 row legitimately satisfies both.
        if (cap !== undefined && (level === undefined || level === 1)) add(scenario, { building: id }, "capacity", cap, "services", { notes: [...context, row.notes].filter(Boolean).join("; ") || undefined })
        if (homes !== undefined) add(scenario, { building: id }, "homes_supported", homes, "services", { notes: [...context, row.notes].filter(Boolean).join("; ") || undefined })
        if (radius !== undefined) add(scenario, { building: id }, "range", radius, "services", { notes: [row.coverage_shape && `shape: ${row.coverage_shape}`, ...context, row.notes].filter(Boolean).join("; ") || undefined })
        if (maxDist !== undefined) add(scenario, { building: id }, "max_served_distance_tiles", maxDist, "services", { notes: [...context, row.notes].filter(Boolean).join("; ") || undefined })
        // Unserved-service penalties belong to the network, not the building row,
        // so they carry no `building` input and match the scenario's empty case.
        const penaltyScenario = `service.${net.feature}.unserved-penalty`
        const penaltyNotes = [row.unserved_context && `context: ${row.unserved_context}`, ...context, row.notes].filter(Boolean).join("; ") || undefined
        if (happyPenalty !== undefined) add(penaltyScenario, {}, "happiness_penalty", happyPenalty, "services", { notes: penaltyNotes })
        if (taxMult !== undefined) add(penaltyScenario, {}, "tax_multiplier", taxMult, "services", { notes: penaltyNotes })
      }

      if (feature) {
        // Services 2.0 per-level capacity and Simoleon price. Both metrics
        // require the upgrade level the capture was taken at.
        const upgScenario = `service.${feature}.provider-upgrade-capacity`
        if (level !== undefined) {
          const upgNotes = [...context, row.notes].filter(Boolean).join("; ") || undefined
          if (cap !== undefined) add(upgScenario, providerInputs, "capacity", cap, "services", { notes: upgNotes })
          if (upgradeCost !== undefined) add(upgScenario, providerInputs, "price_simoleons", upgradeCost, "services", { notes: upgNotes })
        } else if (upgradeCost !== undefined) {
          out.warnings.push(`${where}: upgrade_cost recorded but service_level is empty - cannot place it on provider-upgrade-capacity`)
        } else if (announced && cap !== undefined) {
          out.warnings.push(`${where}: announced building "${id}" needs service_level for its capacity/price capture (no level-less provider scenario exists)`)
        }

        // Coverage rectangle (width/height in tiles) - area services only.
        if (covW !== undefined || covH !== undefined) {
          if (COVERAGE_RECT_FEATURES.has(feature)) {
            const rectScenario = `service.${feature}.coverage-rectangle`
            const rectNotes = [...context, row.notes].filter(Boolean).join("; ") || undefined
            if (covW !== undefined) add(rectScenario, { building: id }, "coverage_width_tiles", covW, "services", { notes: rectNotes })
            if (covH !== undefined) add(rectScenario, { building: id }, "coverage_height_tiles", covH, "services", { notes: rectNotes })
          } else {
            out.warnings.push(`${where}: coverage_width_tiles/coverage_height_tiles only apply to fire/police/healthcare area services (feature "${feature}" has no coverage-rectangle scenario)`)
          }
        }
      }

      // Announced Area Services (July 2026) building-level captures. These
      // buildings are either playable SERVICE_NETWORKS members with an
      // extension record or announced-only placeholders; each column only
      // applies to its matching building class.
      const annBuilding = ANNOUNCED_AREA_SERVICE_BUILDINGS.find((b) => b.id === id)
      if (addlLevels !== undefined) {
        const ext = AREA_SERVICE_UPGRADE_EXTENSIONS.find((e) => e.buildingId === id)
        const f = ext ? NETWORK_FEATURES.find((n) => n.network === ext.service)?.feature : undefined
        if (!ext || !f) {
          out.warnings.push(`${where}: additional_levels only applies to the nine announced area-service upgrade buildings (got "${id}")`)
        } else {
          add(`service.${f}.2026-area-service-additional-levels`, { building: id }, "additional_levels", addlLevels, "services", { notes: [row.notes].filter(Boolean).join("; ") || undefined })
        }
      }
      if (maxCap !== undefined) {
        const f = annBuilding?.id.startsWith("compact_") ? ANNOUNCED_SERVICE_FEATURE[annBuilding.service] : undefined
        if (!f) {
          out.warnings.push(`${where}: max_capacity only applies to the three announced Compact buildings (got "${id}")`)
        } else {
          add(`service.${f}.2026-compact-max-capacity`, { building: id }, "max_capacity", maxCap, "services", { notes: [row.notes].filter(Boolean).join("; ") || undefined })
        }
      }
      if (inMenu.value !== undefined) {
        const f = annBuilding ? ANNOUNCED_SERVICE_FEATURE[annBuilding.service] : undefined
        if (!f) {
          out.warnings.push(`${where}: in_game_build_menu only applies to the six announced Compact/Central buildings (got "${id}")`)
        } else {
          add(`service.${f}.2026-area-service-runtime-catalogue`, { building: id }, "present_in_runtime_catalogue", inMenu.value, "services", { notes: [row.notes].filter(Boolean).join("; ") || undefined })
        }
      }

      // City Hall coverage probes: provides_coverage is a boolean metric on
      // service.electricity.city-hall / service.water.city-hall (inputs {}).
      // covered_or_not on a city_hall row is taken to answer both probes;
      // use the dedicated columns when power and water differ.
      if (isCityHall) {
        const hallNotes = [row.notes].filter(Boolean).join("; ") || undefined
        if (chPower.value !== undefined) add("service.electricity.city-hall", {}, "provides_coverage", chPower.value, "services", { notes: hallNotes })
        if (chWater.value !== undefined) add("service.water.city-hall", {}, "provides_coverage", chWater.value, "services", { notes: hallNotes })
        if (covered.label !== undefined) {
          const both = covered.label === "covered"
          const note = `${hallNotes ? hallNotes + "; " : ""}covered_or_not applied to both power and water probes`
          add("service.electricity.city-hall", {}, "provides_coverage", both, "services", { notes: note })
          add("service.water.city-hall", {}, "provides_coverage", both, "services", { notes: note })
        }
      } else if (chPower.value !== undefined || chWater.value !== undefined) {
        out.warnings.push(`${where}: city_hall_power_covered/city_hall_water_covered only apply to service_building_id "city_hall"`)
      }

      // Residential service demand per definition and evolution stage
      // (service.residential-demand-by-tier). Independent of whether the
      // service_building_id resolved: the demand belongs to the residential.
      const targetDef = row.target_residential_id?.trim()
      const targetStage = num(row.target_residential_stage)
      const units = num(row.service_units_required)
      if (targetDef || targetStage !== undefined || units !== undefined) {
        const demandNotes = [
          covered.label && `target coverage: ${covered.label}`,
          ...context,
          row.notes,
        ].filter(Boolean).join("; ") || undefined
        if (!targetDef || !(targetDef in RESIDENTIAL_DEFINITIONS)) {
          out.warnings.push(`${where}: target_residential_id "${targetDef}" is not a known residential definition`)
        } else if (targetStage === undefined || units === undefined) {
          out.warnings.push(`${where}: residential demand capture needs target_residential_stage and service_units_required`)
        } else {
          add("service.residential-demand-by-tier", { definition: targetDef, stage: targetStage }, "demand_units", units, "services", { notes: demandNotes })
        }
      }

      const anyValue =
        cap !== undefined || homes !== undefined || radius !== undefined || maxDist !== undefined ||
        happyPenalty !== undefined || taxMult !== undefined || level !== undefined || upgradeCost !== undefined ||
        covW !== undefined || covH !== undefined || units !== undefined ||
        addlLevels !== undefined || maxCap !== undefined || inMenu.value !== undefined ||
        (isCityHall && (chPower.value !== undefined || chWater.value !== undefined || covered.label !== undefined))
      if (!anyValue) {
        out.warnings.push(`${where}: no numeric capacity / level+price / coverage / homes / radius / max distance / penalty / demand units`)
      }
    } else if (kind === "stages") {
      const def = row.building_id_if_known
      const stage = num(row.stage_number)
      if (!def || stage === undefined) return void out.warnings.push(`${where}: needs building_id_if_known and stage_number`)
      const cur = num(row.current_population_capacity)
      const next = num(row.next_stage_population_capacity)
      if (cur !== undefined) add("population.stage-capacity", { definition: def, stage }, "capacity", cur, "population")
      if (next !== undefined) add("population.stage-capacity", { definition: def, stage: stage + 1 }, "capacity", next, "population")
      // Per-building totals: how many evolution stages exist and the final capacity.
      const stageCount = num(row.stage_count)
      const maxCap = num(row.max_population_capacity)
      if (!(def in RESIDENTIAL_DEFINITIONS)) out.warnings.push(`${where}: unknown residential definition "${def}"`)
      if (stageCount !== undefined) add("population.stage-count", { definition: def }, "stages", stageCount, "population")
      if (maxCap !== undefined) add("population.stage-count", { definition: def }, "max_capacity", maxCap, "population")
      if (cur === undefined && next === undefined && stageCount === undefined && maxCap === undefined) out.warnings.push(`${where}: no capacity values`)
    } else {
      const population = num(row.capital_population)
      const happiness = num(row.capital_happiness_percent)
      const amount = num(row.city_hall_tax_amount_displayed)
      if (population === undefined || happiness === undefined || amount === undefined) return void out.warnings.push(`${where}: needs capital_population, capital_happiness_percent and city_hall_tax_amount_displayed`)
      const extra = { tolerance: { abs: 1 }, uncertainty: "Displayed amount is a whole number; the in-game rounding rule and whether the amount is a full 24h window are unknown." }
      for (const metric of ["model_daily", "engine_daily"]) add("tax.daily", { population, happiness }, metric, amount, "taxes", extra)
    }
  })
  return out
}

// ---------------------------------------------------------------------------
// JSON capture files (happiness / occupancy / traffic / pollution /
// complaints / specialisations templates)
// ---------------------------------------------------------------------------

const JSON_PLACEHOLDER = "REPLACE_WITH_ACTUAL_MEASUREMENT"
const VALID_EVIDENCE = new Set<Evidence>(["ea_capture", "ea_official", "community", "none"])

/** Top-level input type used for scenario case-shape matching. */
function inputType(v: unknown): string {
  if (v === null) return "null"
  if (Array.isArray(v)) return "array"
  return typeof v
}

/** Stable shape key: sorted `key:type` pairs, so {a:1,b:"x"} != {a:"1",b:"x"} and key order never matters. */
function inputsShape(inputs: Inputs | undefined): string {
  const src = inputs ?? {}
  return JSON.stringify(Object.keys(src).sort().map((k) => [k, inputType(src[k])]))
}

/**
 * An observation's inputs must match at least one of the scenario's declared
 * case shapes exactly (same keys, same value types). This is what "required
 * inputs and input types" means: a capture for {building, level} cannot land
 * on a {building}-only scenario, and a string "2" cannot stand in for a
 * numeric stage.
 */
function inputsError(sc: Scenario, inputs: Inputs | undefined): string | null {
  if (sc.cases.length === 0) return null
  const want = inputsShape(inputs)
  if (sc.cases.some((c) => inputsShape(c.inputs) === want)) return null
  const allowed = [...new Set(sc.cases.map((c) => inputsShape(c.inputs)))].slice(0, 4)
  return `inputs ${want || "(none)"} match no case of ${sc.id} (expected one of: ${allowed.join(" | ")})`
}

/** Map a capture file name to its references/<group>.json target. */
export function jsonCaptureGroup(fileName: string): JsonCaptureKind | null {
  const n = fileName.toLowerCase()
  if (n.startsWith("happiness")) return "happiness"
  if (n.startsWith("occupancy")) return "occupancy"
  if (n.startsWith("traffic")) return "traffic"
  if (n.startsWith("pollution")) return "pollution"
  if (n.startsWith("complaints")) return "complaints"
  if (n.startsWith("specialisation") || n.startsWith("specialization")) return "specialisations"
  return null
}

/** references/<group>.json file name for a JSON capture kind. */
export function referenceGroupFor(kind: JsonCaptureKind): string {
  // The specialisations reference file uses the American spelling.
  return kind === "specialisations" ? "specializations" : kind
}

interface JsonObservation {
  id?: unknown
  scenario?: unknown
  inputs?: unknown
  metric?: unknown
  expected?: unknown
  tolerance?: unknown
  evidence?: unknown
  source?: {
    description?: unknown
    gameVersion?: unknown
    platform?: unknown
    region?: unknown
    capturedAt?: unknown
    screenshot?: unknown
    url?: unknown
  }
  uncertainty?: unknown
  notes?: unknown
}

/**
 * Import observations from a JSON capture file. The file may be a full
 * ReferenceFile ({ group, observations: [...] }) or a bare observations array.
 *
 * Rules (parity data contract):
 *  - `evidence` is taken verbatim from the file — importing NEVER upgrades a
 *    community/official reference to `ea_capture`.
 *  - `ea_capture` rows additionally require gameVersion, a recognised
 *    platform, a valid capturedAt timestamp and a screenshot_file that exists
 *    inside the capture directory.
 *  - Placeholder `expected` values ("REPLACE_WITH_ACTUAL_MEASUREMENT") and
 *    rows missing id/scenario/metric are skipped with a warning.
 */
export function jsonCapturesToResult(fileName: string, text: string, opts: ImportOptions = {}): ImportResult {
  const out: ImportResult = { observations: [], groups: {}, warnings: [] }
  const capturesDir = resolve(opts.capturesDir ?? DEFAULT_CAPTURES_DIR)
  const exists = opts.fileExists ?? existsSync
  const kind = jsonCaptureGroup(fileName)
  if (!kind) {
    out.warnings.push(`${fileName}: unrecognised JSON capture name (expected happiness_/occupancy_/traffic_/pollution_/complaints_/specialisations_...)`)
    return out
  }
  const group = referenceGroupFor(kind)
  const exampleFile = opts.filePath ? isExampleCapturePath(resolve(opts.filePath), capturesDir) : false

  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch (e) {
    out.warnings.push(`${fileName}: invalid JSON - ${e instanceof Error ? e.message : String(e)}`)
    return out
  }
  const raw = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === "object" && Array.isArray((parsed as { observations?: unknown }).observations)
      ? ((parsed as { observations: unknown[] }).observations)
      : null
  if (!raw) {
    out.warnings.push(`${fileName}: JSON must be an observations array or a { observations: [...] } object`)
    return out
  }

  raw.forEach((entry, i) => {
    const where = `${fileName} observation ${i + 1}`
    const row = entry as JsonObservation
    const str = (v: unknown): string | undefined => (typeof v === "string" && v.trim() !== "" ? v.trim() : undefined)
    const id = str(row.id)
    const scenario = str(row.scenario)
    const metric = str(row.metric)
    if (!id || !scenario || !metric) return void out.warnings.push(`${where}: skipped - needs id, scenario and metric`)
    if (row.expected === JSON_PLACEHOLDER || row.expected === undefined || row.expected === null) {
      return void out.warnings.push(`${where}: skipped - expected is still the placeholder`)
    }
    const expected = row.expected
    if (typeof expected !== "number" && typeof expected !== "string" && typeof expected !== "boolean") {
      return void out.warnings.push(`${where}: skipped - expected must be number, string or boolean`)
    }
    const evidence = str(row.evidence) as Evidence | undefined
    if (!evidence || !VALID_EVIDENCE.has(evidence)) {
      return void out.warnings.push(`${where}: skipped - evidence must be one of ea_capture/ea_official/community/none`)
    }
    const src = row.source ?? {}
    if (evidence === "ea_capture") {
      const missing = ["gameVersion", "platform", "capturedAt", "screenshot"].filter((k) => !str((src as Record<string, unknown>)[k]))
      if (missing.length) return void out.warnings.push(`${where}: skipped - ea_capture needs source.${missing.join(", source.")}`)
      if (!PLATFORMS.has(str(src.platform)!.toLowerCase())) {
        return void out.warnings.push(`${where}: skipped - platform "${str(src.platform)}" is not ios or android`)
      }
      if (Number.isNaN(Date.parse(str(src.capturedAt)!))) {
        return void out.warnings.push(`${where}: skipped - source.capturedAt "${str(src.capturedAt)}" is not a valid timestamp`)
      }
      const shot = resolveScreenshot(str(src.screenshot)!, capturesDir, exists)
      if (!shot.path) return void out.warnings.push(`${where}: skipped - ${shot.reason}`)
      // Example files and placeholder markers can never mint ea_capture
      // evidence. Other evidence grades (community/official/none) may still
      // import - they are already non-authoritative.
      const ctx = exampleContext(
        opts,
        capturesDir,
        fileName,
        [
          ["source.description", str(src.description)],
          ["notes", str(row.notes)],
        ],
        [
          ["source.gameVersion", str(src.gameVersion)],
          ["source.screenshot", str(src.screenshot)],
        ],
      )
      const shotExample = isExampleCapturePath(shot.path, capturesDir)
      if (exampleFile || shotExample || ctx.example || ctx.markers.length) {
        const why = [
          exampleFile || ctx.example ? "file is under captures/examples/ or has an example name" : "",
          shotExample ? "screenshot lives under captures/examples/" : "",
          ...ctx.markers.map((m) => `placeholder marker in ${m}`),
        ].filter(Boolean).join("; ")
        return void out.warnings.push(`${where}: rejected - example/placeholder capture cannot be imported as ea_capture (${why})`)
      }
    } else if (EVIDENCE_RANK[evidence] < EVIDENCE_RANK.ea_capture && str(src.screenshot)) {
      // Non-capture evidence may still reference a screenshot; validate it exists.
      const shot = resolveScreenshot(str(src.screenshot)!, capturesDir, exists)
      if (!shot.path) return void out.warnings.push(`${where}: skipped - ${shot.reason}`)
    }

    // Every imported observation must name a live scenario, one of its
    // declared metrics, and inputs matching a declared case shape - otherwise
    // the evaluator would silently drop or misplace it.
    const sc = SCENARIO_BY_ID.get(scenario)
    if (!sc) return void out.warnings.push(`${where}: skipped - unknown scenario "${scenario}"`)
    if (!sc.metrics.includes(metric)) {
      return void out.warnings.push(`${where}: skipped - scenario ${scenario} has no metric "${metric}" (has: ${sc.metrics.join(", ")})`)
    }
    const inputs =
      row.inputs === undefined
        ? undefined
        : row.inputs && typeof row.inputs === "object" && !Array.isArray(row.inputs)
          ? (row.inputs as Inputs)
          : null
    if (inputs === null) return void out.warnings.push(`${where}: skipped - inputs must be an object`)
    const inputErr = inputsError(sc, inputs)
    if (inputErr) return void out.warnings.push(`${where}: skipped - ${inputErr}`)

    const o: Observation = {
      id,
      scenario,
      inputs: inputs as Observation["inputs"],
      metric,
      expected: expected as Observation["expected"],
      tolerance: row.tolerance as Observation["tolerance"],
      evidence,
      source: {
        description: str(src.description) ?? `Imported JSON capture (${fileName})`,
        ...(str(src.gameVersion) ? { gameVersion: str(src.gameVersion) } : {}),
        ...(str(src.platform) ? { platform: str(src.platform) } : {}),
        ...(str(src.region) ? { region: str(src.region) } : {}),
        ...(str(src.capturedAt) ? { capturedAt: str(src.capturedAt) } : {}),
        ...(str(src.screenshot) ? { screenshot: str(src.screenshot) } : {}),
        ...(str(src.url) ? { url: str(src.url) } : {}),
      },
      ...(str(row.uncertainty) ? { uncertainty: str(row.uncertainty) } : {}),
      ...(str(row.notes) ? { notes: str(row.notes) } : {}),
    }
    out.observations.push(o)
    out.groups[o.id] = group
  })
  return out
}
