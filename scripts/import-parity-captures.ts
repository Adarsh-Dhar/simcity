/**
 * Turn filled-in capture files into reference observations.
 *
 *   pnpm parity:import                 reads tests/buildit-parity/captures/*
 *   pnpm parity:import --dry-run       show what would be written
 *   pnpm parity:import path/to/file ...   explicit files
 *
 * CSV files (service_coverage*, residential_stage*, city_hall_tax*) use the
 * capture-template columns; JSON files (happiness*, occupancy*, traffic*,
 * pollution*, complaints*, specialisations*) carry ready-made observations —
 * see tests/buildit-parity/lib/import-captures.ts for the validation rules.
 * Rows without game version, platform, screenshot and timestamp are skipped.
 * Re-running is safe: observations are de-duplicated by id.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs"
import { basename, join } from "node:path"
import { jsonCapturesToResult, parseCsv, referenceGroupFor, rowsToObservations, type CaptureKind } from "../tests/buildit-parity/lib/import-captures"
import type { ReferenceFile } from "../tests/buildit-parity/lib/types"

const root = join(process.cwd(), "tests", "buildit-parity")
const capturesDir = join(root, "captures")
mkdirSync(join(capturesDir, "screenshots"), { recursive: true })
const dryRun = process.argv.includes("--dry-run")
const explicit = process.argv.slice(2).filter((a) => !a.startsWith("--"))
const files = explicit.length
  ? explicit
  : readdirSync(join(root, "captures"))
      .filter((f) => f.endsWith(".csv") || f.endsWith(".json"))
      .filter((f) => !f.endsWith(".example"))
      .map((f) => join(root, "captures", f))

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
  const isJson = file.toLowerCase().endsWith(".json")
  const result = isJson
    ? jsonCapturesToResult(basename(file), readFileSync(file, "utf8"), { capturesDir, filePath: file })
    : (() => {
        const kind = kindOf(file)
        if (!kind) return null
        return rowsToObservations(kind, parseCsv(readFileSync(file, "utf8")), basename(file), { capturesDir, filePath: file })
      })()
  if (!result) {
    console.warn(`skip ${file}: file name must start with service_coverage / residential_stage / city_hall_tax (csv) or a JSON capture family name`)
    continue
  }
  for (const w of result.warnings) {
    console.warn(w)
    warnings++
  }
  for (const o of result.observations) {
    const g = result.groups[o.id] ?? (isJson ? referenceGroupFor(jsonGroupOf(basename(file))) : undefined)
    if (!g) continue
    pending.set(g, [...(pending.get(g) ?? []), o])
  }
}

function jsonGroupOf(file: string) {
  const n = file.toLowerCase()
  if (n.startsWith("happiness")) return "happiness" as const
  if (n.startsWith("occupancy")) return "occupancy" as const
  if (n.startsWith("traffic")) return "traffic" as const
  if (n.startsWith("pollution")) return "pollution" as const
  if (n.startsWith("complaints")) return "complaints" as const
  return "specialisations" as const
}

let added = 0
for (const [group, obs] of pending) {
  const path = join(root, "references", `${group}.json`)
  if (!existsSync(path)) {
    console.warn(`no reference file for group ${group}`)
    continue
  }
  const ref = JSON.parse(readFileSync(path, "utf8")) as ReferenceFile
  const have = new Set(ref.observations.map((o) => o.id))
  const fresh = obs.filter((o) => !have.has(o.id))
  added += fresh.length
  console.log(`${group}: +${fresh.length} new (${obs.length - fresh.length} already present)`)
  if (!dryRun && fresh.length) writeFileSync(path, JSON.stringify({ ...ref, observations: [...ref.observations, ...fresh] }, null, 2) + "\n")
}
console.log(`${dryRun ? "[dry run] would add" : "added"} ${added} observation(s); ${warnings} warning(s). Next: pnpm test:parity && pnpm test:parity:report`)
