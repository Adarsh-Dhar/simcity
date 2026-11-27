import { readFileSync } from "node:fs"
import { join } from "node:path"
import { expect, it } from "vitest"
import { BUILDINGS } from "./config"

// Validates: Requirements 17.7
const doc = readFileSync(join(process.cwd(), "docs", "parity-sources.md"), "utf8")
const start = doc.indexOf("## Base building catalogue")
const rest = start < 0 ? "" : doc.slice(start + 3)
const next = rest.search(/^## /m)
const section = start < 0 ? "" : next < 0 ? rest : rest.slice(0, next)

it("has a Base building catalogue row for every BUILDINGS key", () => {
  expect(start, "missing '## Base building catalogue' section in docs/parity-sources.md").toBeGreaterThanOrEqual(0)
  const rows = section.split("\n").filter((l) => l.trimStart().startsWith("|"))
  const listed = new Set<string>()
  for (const row of rows) for (const m of row.matchAll(/`([a-z0-9_]+)`/g)) listed.add(m[1])
  const missing = BUILDINGS.map((b) => b.id).filter((id) => !listed.has(id))
  expect(missing, `BUILDINGS keys with no catalogue row: ${missing.join(", ")}`).toEqual([])
})
