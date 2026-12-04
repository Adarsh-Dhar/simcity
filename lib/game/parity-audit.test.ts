import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
// Validates: Requirements 1.1, 1.9
const root = process.cwd()
const audit = readFileSync(join(root, "docs", "parity-audit.md"), "utf8").split("\n")
const sources = readFileSync(join(root, "docs", "parity-sources.md"), "utf8").split("\n")
const STATUS_HEADING = "## Parity status table"
const STATUS_ROWS = 21
const STATUSES = ["complete", "partial", "missing"]
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/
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
    // The 12-item checklist was replaced by the 21-row status table (task 12.2).
    if (start < 0) {
      expect(audit.some((l) => l.startsWith(STATUS_HEADING))).toBe(true)
      return
    }
    const rows = audit.slice(start).filter((l) => /^\| \d+ \|/.test(l))
    expect(rows).toHaveLength(12)
    for (const r of rows) {
      const cells = r.split("|").map((c) => c.trim())
      expect(["done", "partial", "open"]).toContain(cells[3])
      expect(cells[4].length).toBeGreaterThan(0)
    }
  })
})

// ---- 21-row status table (Requirements 1.1, 1.3-1.7, 2.9, 6.14) ----

const REQUIRED_COLUMNS = ["system", "status", "previous status", "justification", "evidence", "tests", "open items"]
const REQUIRED_META: { label: string; kind: "date" | "count" }[] = [
  { label: "last updated", kind: "date" },
  { label: "retrieval date", kind: "date" },
  { label: "sourced before", kind: "count" },
  { label: "unsourced before", kind: "count" },
  { label: "sourced after", kind: "count" },
  { label: "unsourced after", kind: "count" },
  { label: "drone_dispatcher call sites", kind: "count" },
]

function realDate(v: string): boolean {
  if (!ISO_DATE.test(v)) return false
  const d = new Date(`${v}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v
}

/** Validates the status-table block of the audit; returns problem messages naming the system and cell. */
export function validateStatusTable(lines: string[]): string[] {
  const problems: string[] = []
  const start = lines.findIndex((l) => l.startsWith(STATUS_HEADING))
  if (start < 0) return [`missing heading "${STATUS_HEADING}"`]
  const body: string[] = []
  for (const l of lines.slice(start + 1)) {
    if (/^#{1,2} /.test(l)) break
    body.push(l)
  }
  const tableLines = body.filter((l) => l.trim().startsWith("|"))
  const header = tableLines[0]?.split("|").slice(1, -1).map((c) => c.trim().toLowerCase())
  if (!header) return ["status table has no header row"]
  const idx: Record<string, number> = {}
  for (const col of REQUIRED_COLUMNS) {
    const i = header.indexOf(col)
    if (i < 0) problems.push(`missing column "${col}"`)
    idx[col] = i
  }
  if (problems.length) return problems
  const rows = tableLines.slice(1).map((l) => l.split("|").slice(1, -1).map((c) => c.trim()))
    .filter((c) => !c.every((x) => /^:?-+:?$/.test(x)))
  if (rows.length !== STATUS_ROWS) problems.push(`expected ${STATUS_ROWS} rows, found ${rows.length}`)
  for (const cells of rows) {
    const sys = cells[idx.system] || "(unnamed row)"
    for (const col of ["system", "status", "evidence", "open items"]) {
      if (!cells[idx[col]]) problems.push(`${sys}: empty ${col} cell`)
    }
    const status = cells[idx.status]?.replace(/`/g, "")
    if (status && !STATUSES.includes(status)) problems.push(`${sys}: status cell "${status}" is not complete/partial/missing`)
    // A system cannot be parity-complete while its open items are unsourced
    // placeholder values; those must be sourced or measured first.
    if (status === "complete" && /unsourced|approximation/i.test(cells[idx["open items"]] ?? ""))
      problems.push(`${sys}: status complete but open items list unsourced values`)
    const prev = cells[idx["previous status"]]?.replace(/`/g, "") ?? ""
    const changed = prev !== "" && prev.toLowerCase() !== "none" && prev.toLowerCase() !== "unchanged" && prev !== status
    if (changed) {
      if (!["complete", "partial", "missing", "not audited"].includes(prev.toLowerCase()))
        problems.push(`${sys}: previous status cell "${prev}" is invalid`)
      if (!cells[idx.justification]) problems.push(`${sys}: empty justification cell for changed status`)
    }
  }
  const text = lines.join("\n")
  for (const m of REQUIRED_META) {
    const re = new RegExp(`^\\s*(?:[-*]\\s*)?(?:\\*\\*)?${m.label}(?:\\*\\*)?\\s*:\\s*(?:\\*\\*)?\\s*(\\S+)`, "im")
    const v = text.match(re)?.[1]?.replace(/[`*]/g, "")
    if (!v) problems.push(`missing "${m.label}" value`)
    else if (m.kind === "date" && !realDate(v)) problems.push(`"${m.label}" is not an ISO YYYY-MM-DD date: ${v}`)
    else if (m.kind === "count" && !/^\d+$/.test(v)) problems.push(`"${m.label}" is not a count: ${v}`)
  }
  return problems
}

describe("21-row status table validator", () => {
  const meta = [
    "Last updated: 2026-11-27",
    "Retrieval date: 2026-11-27",
    "Sourced before: 10",
    "Unsourced before: 90",
    "Sourced after: 20",
    "Unsourced after: 80",
    "Drone_Dispatcher call sites: 2",
  ]
  const head = "| System | Status | Previous status | Justification | Evidence | Tests | Open items |"
  const row = (n: number, over: Partial<Record<string, string>> = {}) =>
    `| ${over.system ?? `Sys ${n}`} | ${over.status ?? "complete"} | ${over.prev ?? "none"} | ${over.just ?? "none"} | ${over.ev ?? "lib/x.ts"} | t | ${over.open ?? "none"} |`
  const doc = (rows: string[], m = meta) => [STATUS_HEADING, "", ...m, "", head, "|---|---|---|---|---|---|---|", ...rows]
  const good = Array.from({ length: 21 }, (_, i) => row(i + 1))

  it("accepts a well-formed table", () => {
    expect(validateStatusTable(doc(good))).toEqual([])
  })
  it("fails with the wrong row count", () => {
    expect(validateStatusTable(doc(good.slice(1)))[0]).toMatch(/expected 21 rows, found 20/)
  })
  it("names the system and cell for empty or invalid cells", () => {
    const rows = [...good]
    rows[0] = row(1, { system: "Regions", status: "", ev: "" })
    rows[1] = row(2, { system: "Port", open: "" })
    rows[2] = row(3, { system: "VIP", status: "done" })
    const p = validateStatusTable(doc(rows))
    expect(p).toContain("Regions: empty status cell")
    expect(p).toContain("Regions: empty evidence cell")
    expect(p).toContain("Port: empty open items cell")
    expect(p.some((x) => x.startsWith("VIP: status cell"))).toBe(true)
  })
  it("requires justification when status changed", () => {
    const rows = [...good]
    rows[0] = row(1, { system: "Regions", prev: "partial", just: "" })
    expect(validateStatusTable(doc(rows))).toContain("Regions: empty justification cell for changed status")
  })
  it("rejects complete while open items are unsourced", () => {
    const rows = [...good]
    rows[0] = row(1, { system: "Regions", open: "Costs are unsourced placeholders." })
    expect(validateStatusTable(doc(rows))).toContain("Regions: status complete but open items list unsourced values")
    rows[0] = row(1, { system: "Regions", status: "partial", open: "Costs are unsourced placeholders." })
    expect(validateStatusTable(doc(rows))).toEqual([])
  })
  it("requires ISO dates and counts", () => {
    const bad = meta.map((m) => m.replace("2026-11-27", "27/11/2026")).filter((m) => !m.startsWith("Drone"))
    const p = validateStatusTable(doc(good, bad))
    expect(p.some((x) => /last updated.*ISO/.test(x))).toBe(true)
    expect(p).toContain('missing "drone_dispatcher call sites" value')
  })
})

describe("docs/parity-audit.md status table", () => {
  it("has 21 complete rows with dates, counts and the Drone_Dispatcher call-site count", () => {
    expect(validateStatusTable(audit)).toEqual([])
  })
})

// Update this number downward as values get sourced. It must never go up
// except when newly added constants are first recorded as unsourced (the
// residential lifecycle rows added 2026-11-29 account for +9).
// Recounted 2026-11-29 under the canonical Status-column method after the
// catalogue grew to 193 buildings (800 unsourced per-building attributes).
// Raised to 1028 for the Epic Projects rebuild: the new epic_department
// building attributes (+2) and the new epic catalogue rows (+3 net) are
// recorded unsourced approximations.
// Raised to 1047 for the residential catalogue rebuild: the six new
// residential BUILDINGS attributes (+18 unsourced of 24) and the new
// residential.catalogue approximation rows are recorded unsourced; the
// sourced roster/demand/population-schedule rows are counted separately.
// Raised to 1073 for the Milestone 2 residential completion: the nine newly
// placeable residential BUILDINGS (parisian/london_town/tokyo_town/omega zones
// and the five regional zones) add 27 unsourced attributes (cost, buildTime,
// unlockLevel each); their 2x2 footprints are sourced.
// Raised to 1102 for the Milestone 3 supply-data integration: the ten new
// tiered/regional factory BUILDINGS add 29 unsourced attributes (buildTime,
// footprint, regional cost, population-gated unlockLevel).
// Raised to 1106 for the supply-data pack rows: FACTORY_COUNT_BY_LEVEL,
// STANDARD/REGIONAL_RAW_MATERIAL_IDS and CITY_TAX_MODEL are recorded
// unsourced alongside the 29 factory-attribute rows above.
// Raised to 1161 for the commercial catalogue wiring: the 15 new shop
// BUILDINGS add 55 unsourced attributes (cost/buildTime/footprint plus
// standard-shop unlockLevel; regional-shop unlockLevel is sourced).
// Raised to 1185 for the regional Export HQ work: the five export_hq
// BUILDINGS add 20 unsourced attributes (cost, buildTime, footprint,
// unlockLevel each) and the EXPORT_HQ shipment catalogue row adds 1.
// Raised to 1266 for the 20-entry community Hot_Spot roster: 80 unsourced
// building attributes plus the HOT_SPOT_ROSTER catalogue row.
// Raised to 1269 for the City Wars card roster and 2026 Area Services
// reference rows (CITY_WARS_CARD_ROSTER, NEW_AREA_SERVICE_BUILDINGS,
// AREA_SERVICE_UPGRADE_EXTENSIONS).
// Raised to 1271 for the named OMEGA research items: the ten
// OMEGA_RESEARCH_ITEMS rows and the tier-based upgrade requirements added
// one net unsourced row.
// Raised to 1277 for the supplemental regional supply pack overlay:
// footprints, recipe unlock levels, star times, aliases, conflicts and pack
// metadata rows (all community_reference approximations).
// Raised to 1290 for new catalogue exports (HOT_SPOT_IDS, isHotSpotType,
// canonicalGoodId, DEVELOPMENT_ONLY_EXPORT_HQ_REWARD_FIXTURE) and pre-existing
// ledger drift caught by the parity-counts check.
const MAX_UNSOURCED = 1290

describe("unsourced parity values", () => {
  it("unsourced parity values never increase", () => {
    const m = audit.join("\n").match(/^\s*-\s*Unsourced after:\s*([\d,]+)\s*$/im)
    expect(m).not.toBeNull()
    expect(Number(m![1].replace(/,/g, ""))).toBeLessThanOrEqual(MAX_UNSOURCED)
  })
})
