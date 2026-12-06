/**
 * Turn filled-in capture CSVs into EA-capture reference observations.
 *
 *   pnpm parity:import                 reads tests/buildit-parity/captures/*.csv
 *   pnpm parity:import --dry-run       show what would be written
 *   pnpm parity:import path/to/file.csv ...   explicit files
 *
 * File name decides the kind: service_coverage*.csv, residential_stage*.csv,
 * city_hall_tax*.csv (same columns as data_claude/.../captures/*_template.csv).
 * Rows without game version, platform, screenshot and timestamp are skipped.
 * Re-running is safe: observations are de-duplicated by id.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs"
import { basename, join } from "node:path"
import { parseCsv, rowsToObservations, type CaptureKind } from "../tests/buildit-parity/lib/import-captures"
import type { ReferenceFile } from "../tests/buildit-parity/lib/types"

const root = join(process.cwd(), "tests", "buildit-parity")
const capturesDir = join(root, "captures")
mkdirSync(join(capturesDir, "screenshots"), { recursive: true })
const dryRun = process.argv.includes("--dry-run")
const explicit = process.argv.slice(2).filter((a) => !a.startsWith("--"))
const files = explicit.length ? explicit : readdirSync(join(root, "captures")).filter((f) => f.endsWith(".csv")).map((f) => join(root, "captures", f))

function kindOf(file: string): CaptureKind | null {
  const n = basename(file).toLowerCase()
  if (n.startsWith("service_coverage")) return "service"
  if (n.startsWith("residential_stage")) return "stages"
  if (n.startsWith("city_hall_tax")) return "tax"
  return null
}

const pending = new Map<string, ReferenceFile["observations"]>()
let warnings = 0
for (const file of files) {
  const kind = kindOf(file)
  if (!kind) { console.warn(`skip ${file}: file name must start with service_coverage / residential_stage / city_hall_tax`); continue }
  const result = rowsToObservations(kind, parseCsv(readFileSync(file, "utf8")), basename(file), { capturesDir })
  for (const w of result.warnings) { console.warn(w); warnings++ }
  for (const o of result.observations) {
    const g = result.groups[o.id]
    pending.set(g, [...(pending.get(g) ?? []), o])
  }
}

let added = 0
for (const [group, obs] of pending) {
  const path = join(root, "references", `${group}.json`)
  if (!existsSync(path)) { console.warn(`no reference file for group ${group}`); continue }
  const ref = JSON.parse(readFileSync(path, "utf8")) as ReferenceFile
  const have = new Set(ref.observations.map((o) => o.id))
  const fresh = obs.filter((o) => !have.has(o.id))
  added += fresh.length
  console.log(`${group}: +${fresh.length} new (${obs.length - fresh.length} already present)`)
  if (!dryRun && fresh.length) writeFileSync(path, JSON.stringify({ ...ref, observations: [...ref.observations, ...fresh] }, null, 2) + "\n")
}
console.log(`${dryRun ? "[dry run] would add" : "added"} ${added} observation(s); ${warnings} warning(s). Next: pnpm test:parity && pnpm test:parity:report`)
