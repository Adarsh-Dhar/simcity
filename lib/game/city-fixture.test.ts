import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import { BUILDINGS } from "./config"
import { REFERENCE_ANGLES, baselineName, buildCityFixture, FIXTURE_LIGHTING } from "./city-fixture"

// Validates: Requirements 25.1, 25.2, 25.3, 25.4, 25.6
describe("City_Fixture and Reference_Angles", () => {
  it("has a building of every category, a road intersection and a train", () => {
    const f = buildCityFixture()
    const all = new Set(BUILDINGS.map((b) => b.category))
    expect([...all].filter((c) => !f.categories.includes(c))).toEqual([])
    const roads = new Set(f.buildings.filter((b) => b.type === "street").map((b) => `${b.x},${b.y}`))
    expect(roads.has("16,8") && roads.has("14,8") && roads.has("18,8") && roads.has("16,6") && roads.has("16,10")).toBe(true)
    expect(Object.values(f.rail.lines).flatMap((l) => l.trains)).toHaveLength(1)
  })
  it("defines 4 uniquely named angles with thresholds in 0..5 and 8 baseline names", () => {
    expect(REFERENCE_ANGLES.length).toBeGreaterThanOrEqual(4)
    expect(new Set(REFERENCE_ANGLES.map((a) => a.name)).size).toBe(REFERENCE_ANGLES.length)
    for (const a of REFERENCE_ANGLES) expect(a.thresholdPercent >= 0 && a.thresholdPercent <= 5).toBe(true)
    const names = REFERENCE_ANGLES.flatMap((a) => FIXTURE_LIGHTING.map((l) => baselineName(a, l)))
    expect(new Set(names).size).toBeGreaterThanOrEqual(8)
  })
  it("records each angle's threshold and camera values in the docs", () => {
    const sources = readFileSync(join(process.cwd(), "docs", "parity-sources.md"), "utf8")
    const sheet = readFileSync(join(process.cwd(), "docs", "camera-reference-sheet.md"), "utf8")
    for (const a of REFERENCE_ANGLES) {
      expect(sources).toContain(`\`REFERENCE_ANGLES[${a.name}].thresholdPercent\` | \`${a.thresholdPercent}\` %`)
      expect(sheet).toContain(`| \`${a.name}\` | (${a.position.join(", ")}) | (${a.target.join(", ")}) | ${a.fov} |`)
    }
  })
})
