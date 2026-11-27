import { readFileSync, readdirSync, statSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import * as config from "./config"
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

  // Validates: Requirements 1.6
  it("has a row for every exported numeric constant of lib/game/config.ts", () => {
    const numeric = Object.entries(config)
      .filter(([, value]) => typeof value === "number")
      .map(([name]) => name)
    expect(numeric.length).toBeGreaterThan(0)
    expect(numeric.filter((name) => !hasRow(name))).toEqual([])
  })

  it("has a row for every exported constant of lib/game/**/*.catalogue.ts", () => {
    const missing: string[] = []
    for (const file of catalogueFiles(join(process.cwd(), "lib", "game"))) {
      const source = readFileSync(file, "utf8")
      for (const match of source.matchAll(/^export const ([A-Za-z_$][\w$]*)/gm)) {
        if (!hasRow(match[1])) missing.push(`${file.slice(process.cwd().length + 1)}: ${match[1]}`)
      }
    }
    expect(missing).toEqual([])
  })
})

/** True when a table row's first cell names the constant, alone or as `NAME.field`. */
function hasRow(name: string): boolean {
  const escaped = name.replace(/[$]/g, "\\$")
  const pattern = new RegExp(`^\\|[^|]*\`${escaped}(\\.[^\`]*)?\``)
  return doc.split("\n").some((line) => pattern.test(line.trimStart()))
}

function catalogueFiles(dir: string): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) out.push(...catalogueFiles(full))
    else if (entry.endsWith(".catalogue.ts")) out.push(full)
  }
  return out
}
