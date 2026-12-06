/**
 * SimCity BuildIt parity report.
 *
 *   pnpm test:parity:report            write report + print the per-feature table
 *   pnpm test:parity:report --strict   also exit 1 on UNVERIFIED / CONFLICT
 *
 * Writes tests/buildit-parity/report/parity-report.{json,md}. The JSON holds
 * every app value next to its reference, so it doubles as the "what does the
 * app currently produce" sheet to take into the game when capturing.
 * Exit code: 1 if any row is FAIL (or, with --strict, not PASS).
 */
import { mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { evaluate, summarize } from "../tests/buildit-parity/lib/evaluate"
import { SCENARIO_BY_ID } from "../tests/buildit-parity/lib/registry"
import { FEATURES, type Feature, type ResultRow } from "../tests/buildit-parity/lib/types"

/** Order in which evidence should be collected (most foundational first). */
const PRIORITY: Feature[] = [
  "population", "happiness", "occupancy", "electricity", "water", "sewage", "garbage", "fire", "police", "healthcare", "education",
  "transportation", "traffic", "pollution", "complaints", "taxes", "specialisations",
]

const strict = process.argv.includes("--strict")
const rows = evaluate()
const total = summarize(rows)

function featureStatus(rs: readonly ResultRow[]): string {
  if (rs.some((r) => r.outcome === "FAIL")) return "FAIL"
  if (rs.some((r) => r.outcome === "CONFLICT")) return "CONFLICT"
  if (rs.every((r) => r.outcome === "UNVERIFIED")) return "UNVERIFIED"
  if (rs.some((r) => r.outcome === "UNVERIFIED")) return "PARTIAL"
  return "PASS"
}

const byFeature = new Map<Feature, ResultRow[]>()
for (const f of FEATURES) byFeature.set(f, [])
for (const r of rows) byFeature.get(r.feature)!.push(r)

const lines: string[] = []
lines.push("# SimCity BuildIt parity report", "")
lines.push(`Generated ${new Date().toISOString()} - ${total.total} checks: **${total.PASS} PASS**, **${total.FAIL} FAIL**, **${total.CONFLICT} CONFLICT**, **${total.UNVERIFIED} UNVERIFIED**.`, "")
lines.push("PASS/FAIL compare the app with a recorded reference; UNVERIFIED means no reference exists yet; CONFLICT means the references disagree with each other. A PASS against a *community* reference is weaker than one against an *ea_capture* reference (see the evidence column).", "")
lines.push("| Feature | Status | PASS | FAIL | CONFLICT | UNVERIFIED | Best evidence |", "|---|---|---:|---:|---:|---:|---|")
const rank = { none: 0, community: 1, ea_official: 2, ea_capture: 3 } as const
for (const f of PRIORITY) {
  const rs = byFeature.get(f)!
  const s = summarize(rs)
  const best = rs.reduce<keyof typeof rank>((b, r) => (rank[r.evidence] > rank[b] ? r.evidence : b), "none")
  lines.push(`| ${f} | ${featureStatus(rs)} | ${s.PASS} | ${s.FAIL} | ${s.CONFLICT} | ${s.UNVERIFIED} | ${best} |`)
}
lines.push("")

const fmt = (v: unknown) => (v === undefined ? "-" : typeof v === "number" ? String(Math.round(v * 1e6) / 1e6) : String(v))
const inputsText = (r: ResultRow) => Object.entries(r.inputs).map(([k, v]) => `${k}=${Array.isArray(v) ? `[${v.join(",")}]` : v}`).join(" ") || "-"

for (const [title, outcome] of [["Failures", "FAIL"], ["Conflicting references", "CONFLICT"]] as const) {
  const list = rows.filter((r) => r.outcome === outcome)
  if (list.length === 0) continue
  lines.push(`## ${title}`, "", "| Feature | Scenario | Inputs | Metric | App | Reference | Difference | Evidence | Why |", "|---|---|---|---|---:|---:|---:|---|---|")
  for (const r of list) lines.push(`| ${r.feature} | ${r.scenario} | ${inputsText(r)} | ${r.metric} | ${fmt(r.actual)} | ${fmt(r.expected)} | ${fmt(r.difference)} | ${r.evidence} | ${r.reason} |`)
  lines.push("")
}

lines.push("## Evidence still needed", "", "One block per scenario that has unverified rows, in collection order.", "")
for (const f of PRIORITY) {
  const open = new Map<string, number>()
  for (const r of byFeature.get(f)!) if (r.outcome === "UNVERIFIED") open.set(r.scenario, (open.get(r.scenario) ?? 0) + 1)
  if (open.size === 0) continue
  lines.push(`### ${f}`, "")
  for (const [id, n] of open) {
    const sc = SCENARIO_BY_ID.get(id)!
    lines.push(`- **${id}** - ${sc.title} (${n} unverified rows; metrics: ${sc.metrics.join(", ")})`)
    sc.capture.forEach((step, i) => lines.push(`  ${i + 1}. ${step}`))
  }
  lines.push("")
}

// Missing-measurements index: every UNVERIFIED row grouped by
// feature / building / level / metric so captures can be planned per target.
interface MissingMeasurement {
  feature: Feature
  scenario: string
  building?: string
  level?: number | string
  region?: string
  metric: string
  unverifiedRows: number
}
const missing = new Map<string, MissingMeasurement>()
for (const r of rows) {
  if (r.outcome !== "UNVERIFIED") continue
  const building = typeof r.inputs.building === "string" ? r.inputs.building : typeof r.inputs.definition === "string" ? r.inputs.definition : undefined
  const level = r.inputs.level ?? r.inputs.stage
  const region = typeof r.inputs.region === "string" ? r.inputs.region : undefined
  const key = [r.feature, r.scenario, building ?? "-", String(level ?? "-"), region ?? "-", r.metric].join("|")
  const cur = missing.get(key)
  if (cur) cur.unverifiedRows++
  else missing.set(key, { feature: r.feature, scenario: r.scenario, building, level: level as number | string | undefined, region, metric: r.metric, unverifiedRows: 1 })
}
const missingList = [...missing.values()].sort(
  (a, b) => PRIORITY.indexOf(a.feature) - PRIORITY.indexOf(b.feature) || a.scenario.localeCompare(b.scenario) || a.metric.localeCompare(b.metric),
)
lines.push("## Missing measurements", "", "UNVERIFIED rows grouped by feature, building, level, region and metric — the capture shopping list.", "")
lines.push("| Feature | Scenario | Building | Level | Region | Metric | Rows |", "|---|---|---|---|---|---|---:|")
for (const m of missingList) {
  lines.push(`| ${m.feature} | ${m.scenario} | ${m.building ?? "-"} | ${m.level ?? "-"} | ${m.region ?? "-"} | ${m.metric} | ${m.unverifiedRows} |`)
}
lines.push("")

const dir = join(process.cwd(), "tests", "buildit-parity", "report")
mkdirSync(dir, { recursive: true })
writeFileSync(join(dir, "parity-report.md"), lines.join("\n") + "\n")
writeFileSync(join(dir, "parity-report.json"), JSON.stringify({ generatedAt: new Date().toISOString(), summary: total, rows, missingMeasurements: missingList }, null, 2) + "\n")

// Console view
console.log(`\nSimCity BuildIt parity: ${total.PASS} PASS / ${total.FAIL} FAIL / ${total.CONFLICT} CONFLICT / ${total.UNVERIFIED} UNVERIFIED (${total.total} checks)\n`)
const pad = (s: string, n: number) => s.padEnd(n)
for (const f of PRIORITY) {
  const rs = byFeature.get(f)!
  const s = summarize(rs)
  console.log(`${pad(f, 16)} ${pad(featureStatus(rs), 11)} pass ${String(s.PASS).padStart(3)}  fail ${String(s.FAIL).padStart(3)}  conflict ${String(s.CONFLICT).padStart(3)}  unverified ${String(s.UNVERIFIED).padStart(4)}`)
}
console.log("\nWrote tests/buildit-parity/report/parity-report.md and .json")

if (total.FAIL > 0 || (strict && (total.UNVERIFIED > 0 || total.CONFLICT > 0))) process.exit(1)
