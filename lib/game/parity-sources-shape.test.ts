import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
// Validates: Requirements 1.7, 1.10
const doc = readFileSync(join(process.cwd(), "docs", "parity-sources.md"), "utf8")

interface AuditRow {
  name: string
  status: string
  source: string
  retrieved: string
  reason: string
  rationale: string
}

/** Rows of the audit table (header has a "Retrieved" column). */
function auditRows(): AuditRow[] {
  const rows: AuditRow[] = []
  let inTable = false
  for (const line of doc.split("\n")) {
    const trimmed = line.trim()
    if (!trimmed.startsWith("|")) {
      inTable = false
      continue
    }
    const cells = trimmed.split("|").slice(1, -1).map((c) => c.trim())
    if (cells[3] === "Source" && cells[4] === "Retrieved") {
      inTable = true
      continue
    }
    if (!inTable || /^-+$/.test(cells[0])) continue
    rows.push({
      name: cells[0],
      status: cells[2],
      source: cells[3],
      retrieved: cells[4],
      reason: cells[5],
      rationale: cells[6],
    })
  }
  return rows
}

const blank = (text: string | undefined) => !text || text === "—" || text === "-"
const rows = auditRows()

describe("docs/parity-sources.md audit rows", () => {
  it("finds audit rows", () => {
    expect(rows.length).toBeGreaterThan(0)
  })

  it("gives each row a sourced or unsourced status", () => {
    expect(rows.filter((r) => r.status !== "sourced" && r.status !== "unsourced").map((r) => r.name)).toEqual([])
  })

  it("gives each sourced row an http(s) URL and a YYYY-MM-DD date", () => {
    const bad = rows
      .filter((r) => r.status === "sourced")
      .filter((r) => !/^https?:\/\/\S+/.test(r.source) || !/^\d{4}-\d{2}-\d{2}$/.test(r.retrieved))
      .map((r) => `${r.name} (source: "${r.source}", retrieved: "${r.retrieved}")`)
    expect(bad).toEqual([])
  })

  it("gives each unsourced row a reason and a placeholder rationale", () => {
    const bad = rows
      .filter((r) => r.status === "unsourced")
      .filter((r) => blank(r.reason) || blank(r.rationale))
      .map((r) => `${r.name} (reason: "${r.reason}", rationale: "${r.rationale}")`)
    expect(bad).toEqual([])
  })
})
