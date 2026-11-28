import { readFileSync } from "node:fs"
import { join } from "node:path"
import { expect, it } from "vitest"
import { BUILDINGS, HOUSING_CAPACITY } from "./config"

// Validates: Requirements 14.1, 14.2, 14.5, 14.6
const read = (f: string) => readFileSync(join(process.cwd(), "docs", f), "utf8")
const sources = read("parity-sources.md")
const audit = read("parity-audit.md")

function sectionOf(doc: string, heading: string): string {
  const start = doc.indexOf(heading)
  if (start < 0) return ""
  const rest = doc.slice(start + 3)
  const next = rest.search(/^## /m)
  return next < 0 ? rest : rest.slice(0, next)
}
const cells = (line: string) => line.split("|").slice(1, -1).map((c) => c.trim())
const tableRows = (section: string) => section.split("\n").filter((l) => l.trimStart().startsWith("|")).map(cells)

const section = sectionOf(sources, "## Base building catalogue")
const ledger = new Map<string, string[]>()
for (const row of tableRows(section)) {
  const m = row[0]?.match(/^`([a-z0-9_]+)\.(cost|buildTime|footprint|unlockLevel|capacity)`$/)
  if (m) ledger.set(`${m[1]}.${m[2]}`, row)
}

function expectedAttributes(b: (typeof BUILDINGS)[number]): string[] {
  const attrs = ["cost", "buildTime", "footprint", "unlockLevel"]
  if ((HOUSING_CAPACITY[b.id] ?? b.storageCapacity ?? b.service?.capacity) !== undefined) attrs.push("capacity")
  return attrs
}

it("has one row per building and attribute for every BUILDINGS key", () => {
  expect(section, "missing '## Base building catalogue' section in docs/parity-sources.md").not.toBe("")
  const missing: string[] = []
  for (const b of BUILDINGS) for (const a of expectedAttributes(b)) if (!ledger.has(`${b.id}.${a}`)) missing.push(`${b.id}.${a}`)
  expect(missing, `building attributes with no row: ${missing.join(", ")}`).toEqual([])
})

it("has no row for an unknown building or a duplicate attribute", () => {
  const valid = new Set(BUILDINGS.flatMap((b) => expectedAttributes(b).map((a) => `${b.id}.${a}`)))
  expect([...ledger.keys()].filter((k) => !valid.has(k))).toEqual([])
  expect(ledger.size).toBe(valid.size)
})

it("gives every row a sourced or unsourced status; sourced rows have a URL and date, unsourced rows a reason", () => {
  const bad: string[] = []
  for (const [key, c] of ledger) {
    if (c[2] === "sourced") {
      if (!/^https?:\/\/\S+/.test(c[3]) || !/\d{4}-\d{2}-\d{2}/.test(c[4])) bad.push(key)
    } else if (c[2] === "unsourced") {
      if (!c[5] || c[5] === "—") bad.push(key)
    } else bad.push(key)
  }
  expect(bad).toEqual([])
})

it("records exactly one matched, changed or not_sourced status per building, consistent with the ledger", () => {
  const rows = new Map<string, string[]>()
  for (const row of tableRows(sectionOf(audit, "## Base catalogue diff"))) {
    const id = row[0]?.match(/^`([a-z0-9_]+)`$/)?.[1]
    if (id) rows.set(id, row)
  }
  const problems: string[] = []
  for (const b of BUILDINGS) {
    const row = rows.get(b.id)
    if (!row) { problems.push(`${b.id}: no status row`); continue }
    const sourcedCount = expectedAttributes(b).filter((a) => ledger.get(`${b.id}.${a}`)?.[2] === "sourced").length
    if (!["matched", "changed", "not_sourced"].includes(row[2])) problems.push(`${b.id}: bad status ${row[2]}`)
    if (sourcedCount === 0 && row[2] !== "not_sourced") problems.push(`${b.id}: no sourced attribute but status ${row[2]}`)
    if (sourcedCount > 0 && row[2] === "not_sourced") problems.push(`${b.id}: sourced attribute but not_sourced`)
  }
  expect(problems).toEqual([])
})
