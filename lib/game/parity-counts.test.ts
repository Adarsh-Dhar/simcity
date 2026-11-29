import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import { BUILDINGS, HOUSING_CAPACITY } from "./config"

// Generates the parity ledger counts from BUILDINGS and docs/parity-sources.md
// so the totals stated in the docs cannot drift from the catalogue or the ledger.
// Counting rule (canonical): for every markdown table with a `Status` column,
// count data rows whose cell under that column is `sourced` or `unsourced`.

const root = process.cwd()
const sources = readFileSync(join(root, "docs", "parity-sources.md"), "utf8")
const audit = readFileSync(join(root, "docs", "parity-audit.md"), "utf8")

const CONFIDENCES = ["verified", "measured", "approximation"]

interface TableInfo {
  header: string[]
  rows: string[][]
}

/** Contiguous pipe-table blocks with their header cells and data rows. */
function tables(doc: string): TableInfo[] {
  const lines = doc.split("\n")
  const out: TableInfo[] = []
  let i = 0
  while (i < lines.length) {
    if (!lines[i].trim().startsWith("|")) {
      i++
      continue
    }
    const block: string[] = []
    let j = i
    while (j < lines.length && lines[j].trim().startsWith("|")) {
      block.push(lines[j])
      j++
    }
    const cells = (l: string) => l.split("|").slice(1, -1).map((c) => c.trim())
    const header = cells(block[0]).map((c) => c.toLowerCase())
    const rows = block
      .slice(1)
      .map(cells)
      .filter((c) => !c.every((x) => /^:?-+:?$/.test(x)))
    out.push({ header, rows })
    i = j
  }
  return out
}

/** Rows whose cell under the `Status` column is `sourced` or `unsourced`. */
function statusRows(doc: string): { status: string; row: string[]; header: string[] }[] {
  const out: { status: string; row: string[]; header: string[] }[] = []
  for (const t of tables(doc)) {
    const si = t.header.indexOf("status")
    if (si < 0) continue
    for (const row of t.rows) {
      if (row[si] === "sourced" || row[si] === "unsourced") out.push({ status: row[si], row, header: t.header })
    }
  }
  return out
}

function sectionOf(doc: string, heading: string): string {
  const start = doc.indexOf(heading)
  if (start < 0) return ""
  const rest = doc.slice(start + heading.length)
  const next = rest.search(/^## /m)
  return next < 0 ? rest : rest.slice(0, next)
}

const ledger = statusRows(sources)
const SOURCED = ledger.filter((r) => r.status === "sourced").length
const UNSOURCED = ledger.filter((r) => r.status === "unsourced").length

// Per-building attribute expectations, same rule as building-sources.test.ts.
function expectedAttributes(b: (typeof BUILDINGS)[number]): string[] {
  const attrs = ["cost", "buildTime", "footprint", "unlockLevel"]
  if ((HOUSING_CAPACITY[b.id] ?? b.storageCapacity ?? b.service?.capacity) !== undefined) attrs.push("capacity")
  return attrs
}

/** `id.attr` -> status for rows of the "Base building catalogue" ledger table. */
function buildingLedger(): Map<string, string> {
  const section = sectionOf(sources, "## Base building catalogue")
  const t = tables(section).find((t) => t.header.includes("building attribute"))
  expect(t, "missing base building catalogue table").toBeDefined()
  const si = t!.header.indexOf("status")
  const out = new Map<string, string>()
  for (const row of t!.rows) {
    const m = row[0]?.match(/^`([a-z0-9_]+)\.(cost|buildTime|footprint|unlockLevel|capacity)`$/)
    if (m) out.set(`${m[1]}.${m[2]}`, row[si])
  }
  return out
}

describe("generated parity counts", () => {
  it("counts every BUILDINGS attribute in the base catalogue ledger", () => {
    const bl = buildingLedger()
    const expected = BUILDINGS.flatMap((b) => expectedAttributes(b).map((a) => `${b.id}.${a}`))
    expect(bl.size).toBe(expected.length)
    for (const key of expected) expect(bl.has(key), `missing ledger row ${key}`).toBe(true)
  })

  it("base catalogue totals in parity-sources.md match BUILDINGS", () => {
    const m = sectionOf(sources, "## Base building catalogue").match(
      /Totals: (\d+) buildings, (\d+) rows .*?(\d+) `sourced` and (\d+) `unsourced`/,
    )
    expect(m, "missing Totals line in '## Base building catalogue'").not.toBeNull()
    const bl = buildingLedger()
    const entries = BUILDINGS.flatMap((b) => expectedAttributes(b).map((a) => `${b.id}.${a}`))
    const sourced = entries.filter((k) => bl.get(k) === "sourced").length
    expect(Number(m![1])).toBe(BUILDINGS.length)
    expect(Number(m![2])).toBe(entries.length)
    expect(Number(m![3])).toBe(sourced)
    expect(Number(m![4])).toBe(entries.length - sourced)
  })

  it("'Sourced after'/'Unsourced after' in parity-audit.md match the generated ledger counts", () => {
    const sm = audit.match(/-\s*Sourced after:\s*([\d,]+)/)
    const um = audit.match(/-\s*Unsourced after:\s*([\d,]+)/)
    expect(sm).not.toBeNull()
    expect(um).not.toBeNull()
    expect(Number(sm![1].replace(/,/g, ""))).toBe(SOURCED)
    expect(Number(um![1].replace(/,/g, ""))).toBe(UNSOURCED)
  })

  it("the base catalogue diff table has exactly one row per BUILDINGS key", () => {
    const section = sectionOf(audit, "## Base catalogue diff")
    const ids = new Set<string>()
    const tally: Record<string, number> = {}
    for (const t of tables(section)) {
      const si = t.header.indexOf("status")
      for (const row of t.rows) {
        const m = row[0]?.match(/^`([a-z0-9_]+)`$/)
        if (!m) continue
        ids.add(m[1])
        const st = si >= 0 ? row[si] : ""
        if (["matched", "changed", "not_sourced"].includes(st)) tally[st] = (tally[st] ?? 0) + 1
      }
    }
    expect(ids.size).toBe(BUILDINGS.length)
    for (const b of BUILDINGS) expect(ids.has(b.id), `diff table missing ${b.id}`).toBe(true)
    const tm = section.match(/Totals: (\d+) buildings, (\d+) `changed`, (\d+) `matched`, (\d+) `not_sourced`/)
    expect(tm, "missing Totals line in '## Base catalogue diff'").not.toBeNull()
    expect(Number(tm![1])).toBe(BUILDINGS.length)
    expect(Number(tm![2])).toBe(tally.changed ?? 0)
    expect(Number(tm![3])).toBe(tally.matched ?? 0)
    expect(Number(tm![4])).toBe(tally.not_sourced ?? 0)
  })

  it("every status row carries a confidence cell of verified, measured or approximation", () => {
    const bad: string[] = []
    for (const { row, header } of ledger) {
      const ci = header.indexOf("confidence")
      if (ci < 0 || !CONFIDENCES.includes(row[ci] ?? "")) bad.push(row[0] ?? "(empty row)")
    }
    expect(bad, `status rows with missing/invalid confidence: ${bad.slice(0, 10).join(", ")}`).toEqual([])
  })
})
