import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
// Validates: Requirements 1.1, 1.9
const root = process.cwd()
const audit = readFileSync(join(root, "docs", "parity-audit.md"), "utf8").split("\n")
const sources = readFileSync(join(root, "docs", "parity-sources.md"), "utf8").split("\n")
const AREAS = "ABCDEFGHIJKLM".split("")

/** Lines under the heading that starts with `prefix`, up to the next heading of the same or higher level. */
function section(prefix: string): string[] | undefined {
  const start = audit.findIndex((l) => l.startsWith(prefix))
  if (start < 0) return undefined
  const level = prefix.match(/^#+/)![0].length
  const body: string[] = []
  for (const line of audit.slice(start + 1)) {
    const h = line.match(/^(#+) /)
    if (h && h[1].length <= level) break
    body.push(line)
  }
  return body
}

/** Unsourced audit rows, with their area letter and constant name. */
function unsourcedRows(): { name: string; area: string }[] {
  const out: { name: string; area: string }[] = []
  let inTable = false
  for (const line of sources) {
    const t = line.trim()
    if (!t.startsWith("|")) {
      inTable = false
      continue
    }
    const cells = t.split("|").slice(1, -1).map((c) => c.trim())
    if (cells[3] === "Source" && cells[4] === "Retrieved") {
      inTable = true
      continue
    }
    if (inTable && cells[2] === "unsourced") out.push({ name: cells[0].replace(/`/g, ""), area: cells[7] })
  }
  return out
}

describe("docs/parity-audit.md", () => {
  it("has exactly 13 area sections A to M", () => {
    const headings = audit.filter((l) => /^## [A-Z]\. /.test(l)).map((l) => l[3])
    expect(headings).toEqual(AREAS)
  })

  it("has an unsourced subsection for each of the 13 areas", () => {
    const headings = audit.filter((l) => /^### [A-Z]\. /.test(l)).map((l) => l[4])
    expect(headings).toEqual(AREAS)
  })

  it("lists each unsourced row under its area, and says none for empty areas", () => {
    const rows = unsourcedRows()
    expect(rows.length).toBeGreaterThan(0)
    const problems: string[] = []
    for (const area of AREAS) {
      const body = section(`### ${area}. `)
      if (!body) {
        problems.push(`area ${area}: no unsourced subsection`)
        continue
      }
      const text = body.join("\n").replace(/`/g, "")
      const own = rows.filter((r) => r.area === area)
      // Areas can also list rows from tables that have no Area column (for example the time-control table).
      const hasItems = body.some((l) => /^\s*- /.test(l))
      if (own.length === 0 && !hasItems && !/\bnone\b/i.test(text)) {
        problems.push(`area ${area}: lists no unsourced rows but does not say "none"`)
      }
      for (const r of own) {
        if (!text.includes(r.name)) problems.push(`area ${area}: missing ${r.name}`)
      }
    }
    expect(problems).toEqual([])
  })

  it("has no pending after-states and ends with a 12-row checklist table", () => {
    expect(audit.join("\n")).not.toMatch(/\*\*After:\*\* pending/)
    const start = audit.findIndex((l) => l.startsWith("## Acceptance checklist"))
    expect(start).toBeGreaterThan(0)
    const rows = audit.slice(start).filter((l) => /^\| \d+ \|/.test(l))
    expect(rows).toHaveLength(12)
    for (const r of rows) {
      const cells = r.split("|").map((c) => c.trim())
      expect(["done", "partial", "open"]).toContain(cells[3])
      expect(cells[4].length).toBeGreaterThan(0)
    }
  })
})
