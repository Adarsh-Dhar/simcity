import { createHash } from "node:crypto"
import { existsSync } from "node:fs"
import { isAbsolute, join, normalize, resolve, sep } from "node:path"
import { fileURLToPath } from "node:url"
import { SERVICE_NETWORKS } from "@/lib/game/config"
import { RESIDENTIAL_DEFINITIONS } from "@/lib/game/residential.catalogue"
import { NETWORK_FEATURES } from "../scenarios/services.scenarios"
import type { Observation } from "./types"

export type CaptureKind = "service" | "stages" | "tax"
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
    const source = {
      description: `In-game capture (${fileLabel})`,
      gameVersion: row.game_version,
      platform: row.platform!.trim().toLowerCase(),
      region: row.region || row.city_or_region || row.current_region || undefined,
      capturedAt: row.captured_at_utc,
      screenshot: row.screenshot_file,
    }
    const add = (scenario: string, inputs: Observation["inputs"], metric: string, expected: number | string, group: string, extra: Partial<Observation> = {}) => {
      const o: Observation = { id: idFor(scenario, inputs ?? {}, metric, row), scenario, inputs, metric, expected, evidence: "ea_capture", source, notes: row.notes || undefined, ...extra }
      out.observations.push(o)
      out.groups[o.id] = group
    }

    if (kind === "service") {
      const id = row.service_building_id
      const net = NETWORK_FEATURES.find((n) => SERVICE_NETWORKS[n.network].buildings.some((b) => b.id === id))
      if (!net) return void out.warnings.push(`${where}: unknown service_building_id "${id}" (app has no such building)`)
      const scenario = `service.${net.feature}.provider`
      const inputs = { building: id }
      const cap = num(row.displayed_capacity)
      const homes = num(row.homes_supported)
      const radius = num(row.coverage_radius_or_area)
      const maxDist = num(row.max_served_distance_tiles)
      if (cap !== undefined) add(scenario, inputs, "capacity", cap, "services")
      if (homes !== undefined) add(scenario, inputs, "homes_supported", homes, "services")
      if (radius !== undefined) add(scenario, inputs, "range", radius, "services", { notes: [row.coverage_shape && `shape: ${row.coverage_shape}`, row.notes].filter(Boolean).join("; ") || undefined })
      if (maxDist !== undefined) add(scenario, inputs, "max_served_distance_tiles", maxDist, "services")
      // Unserved-service penalties belong to the network, not the building row,
      // so they carry no `building` input and match the scenario's empty case.
      const penaltyScenario = `service.${net.feature}.unserved-penalty`
      const penaltyNotes = [row.unserved_context && `context: ${row.unserved_context}`, row.notes].filter(Boolean).join("; ") || undefined
      const happyPenalty = num(row.unserved_happiness_penalty)
      const taxMult = num(row.unserved_tax_multiplier)
      if (happyPenalty !== undefined) add(penaltyScenario, {}, "happiness_penalty", happyPenalty, "services", { notes: penaltyNotes })
      if (taxMult !== undefined) add(penaltyScenario, {}, "tax_multiplier", taxMult, "services", { notes: penaltyNotes })
      if (cap === undefined && homes === undefined && radius === undefined && maxDist === undefined && happyPenalty === undefined && taxMult === undefined) {
        out.warnings.push(`${where}: no numeric capacity / homes / radius / max distance / penalty`)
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
