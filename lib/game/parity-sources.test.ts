import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import * as tuning from "./tuning"

// Validates: Requirements 3.5
const doc = readFileSync(join(process.cwd(), "docs", "parity-sources.md"), "utf8")

function rowFor(name: string): string | undefined {
  return doc.split("\n").find((line) => line.trimStart().startsWith(`| \`${name}\``))
}

describe("docs/parity-sources.md", () => {
  const names = Object.keys(tuning)

  it("finds runtime exports in tuning.ts", () => {
    expect(names.length).toBeGreaterThan(0)
  })

  it("has a row for every export of lib/game/tuning.ts", () => {
    const missing = names.filter((name) => !rowFor(name))
    expect(missing).toEqual([])
  })

  it("gives each row a sourced or unsourced status", () => {
    for (const name of names) {
      const cells = (rowFor(name) ?? "").split("|").map((c) => c.trim())
      expect(["sourced", "unsourced"], name).toContain(cells[3])
    }
  })
})
