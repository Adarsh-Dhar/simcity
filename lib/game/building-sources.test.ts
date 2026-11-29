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

const num = (s: string) => Number(s.replace(/_/g, ""))

/** Parse a ledger cost cell like "1_000 coins, 20 bricks" or "free" into a resource map. */
function parseCostCell(v: string): Record<string, number> | null {
  if (/^free\b/.test(v)) return {}
  const out: Record<string, number> = {}
  for (const part of v.split(",")) {
    const m = part.trim().match(/^([\d_]+)\s+([a-z_]+)$/)
    if (!m) return null
    out[m[2]] = (out[m[2]] ?? 0) + num(m[1])
  }
  return out
}

function actualCost(b: (typeof BUILDINGS)[number]): Record<string, number> {
  const out: Record<string, number> = {}
  for (const [k, v] of Object.entries(b.cost)) if (v) out[k] = v
  return out
}

function actualCapacity(b: (typeof BUILDINGS)[number]): number | undefined {
  return HOUSING_CAPACITY[b.id] ?? b.storageCapacity ?? b.service?.capacity
}

/** Compare one ledger Value cell with the building's real attribute; null means unparseable. */
function valueMatches(attr: string, cell: string, b: (typeof BUILDINGS)[number]): boolean | null {
  switch (attr) {
    case "cost": {
      const expected = parseCostCell(cell)
      if (!expected) return null
      const actual = actualCost(b)
      const keys = new Set([...Object.keys(expected), ...Object.keys(actual)])
      for (const k of keys) if ((expected[k] ?? 0) !== (actual[k] ?? 0)) return false
      return true
    }
    case "buildTime": {
      const m = cell.match(/([\d_]+)\s*s\b/)
      return m ? num(m[1]) === b.buildSeconds : null
    }
    case "footprint": {
      const m = cell.match(/(\d+)x(\d+)/)
      return m ? Number(m[1]) === b.width && Number(m[2]) === b.height : null
    }
    case "unlockLevel": {
      const m = cell.match(/level (\d+)/)
      if (!m || num(m[1]) !== b.unlockLevel) return m ? false : null
      const pm = cell.match(/population ([\d_]+)/)
      if (pm) return num(pm[1]) === (b.unlockPopulation ?? -1)
      return b.unlockPopulation === undefined
    }
    case "capacity": {
      const m = cell.match(/^([\d_]+)$/)
      if (!m) return null
      const cap = actualCapacity(b)
      return cap !== undefined && num(m[1]) === cap
    }
    default:
      return null
  }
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

it("ledger values match the actual BUILDINGS attributes (provenance, not just presence)", () => {
  const problems: string[] = []
  for (const b of BUILDINGS) {
    for (const a of expectedAttributes(b)) {
      const row = ledger.get(`${b.id}.${a}`)
      if (!row) continue // missing rows are reported by the presence test above
      const ok = valueMatches(a, row[1], b)
      if (ok === null) problems.push(`${b.id}.${a}: unparseable ledger value "${row[1]}"`)
      else if (!ok) problems.push(`${b.id}.${a}: ledger "${row[1]}" does not match the BUILDINGS value`)
    }
  }
  expect(problems).toEqual([])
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
