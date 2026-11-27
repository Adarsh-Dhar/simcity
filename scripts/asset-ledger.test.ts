// Icon and ledger verification (Requirements 23.6-23.8, 25.9). Each failure names its offenders.
import { readdirSync, readFileSync } from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"
import { ICON_SET, hasIcon, missingIconIds } from "@/components/icon-set"
import { BUILDINGS } from "@/lib/game/config"
import { ROAD_MODEL_IDS } from "@/components/road-models"
import { VEHICLE_MODELS } from "@/components/vehicle-models"
import { TRAIN_MODEL, TRAIN_CAR_MODELS } from "@/components/train-models"
import { TREE_SPECIES, PARK_MODELS, FESTIVAL_ELEMENTS, TERRAIN_MATERIALS } from "@/components/landscaping"
import { REGION_STYLES } from "@/components/region-styles"
import { LEDGER_AUTHOR, MAX_STATEMENT, catalogueFiles } from "./asset-ledger-builder"

const root = path.resolve(__dirname, "..")
const ledger = readFileSync(path.join(root, "docs", "asset-ledger.md"), "utf8")

/** Parse `| \`id\` | author | statement |` rows into id -> statement. */
function entries(): Map<string, string> {
  const map = new Map<string, string>()
  for (const line of ledger.split("\n")) {
    const m = /^\| `([^`]+)` \| ([^|]*) \| (.*) \|$/.exec(line)
    if (m) map.set(m[1], m[3])
  }
  return map
}
const rows = entries()
const listedPaths = new Set([...ledger.matchAll(/^\| `([^`]+)` \| [^|]+ \|$/gm)].map((m) => m[1]))

describe("asset ledger (Requirements 23.6, 23.7, 23.8)", () => {
  it("states that no EA asset is used", () => {
    expect(ledger).toContain("No EA asset is used")
  })

  it("has a ledger entry for every icon", () => {
    const missing = ICON_SET.map((i) => i.id).filter((id) => !rows.has(id))
    expect(missing, `icons with no ledger entry: ${missing.join(", ")}`).toEqual([])
  })

  it("has no icon-section entry without an icon", () => {
    const iconSection = ledger.split("## Icons")[1]?.split("\n## ")[0] ?? ""
    const ids = [...iconSection.matchAll(/^\| `([^`]+)` \|/gm)].map((m) => m[1])
    const orphans = ids.filter((id) => !hasIcon(id))
    expect(ids.length).toBeGreaterThan(0)
    expect(orphans, `ledger entries with no icon: ${orphans.join(", ")}`).toEqual([])
  })

  it("has a ledger entry for every Visual_Catalogue model id", () => {
    const ids = [
      ...BUILDINGS.map((b) => b.id),
      ...ROAD_MODEL_IDS,
      ...VEHICLE_MODELS.map((v) => v.id),
      ...[TRAIN_MODEL, ...TRAIN_CAR_MODELS].map((t) => t.id),
      ...TREE_SPECIES.map((t) => t.id),
      ...PARK_MODELS.map((p) => p.id),
      ...FESTIVAL_ELEMENTS.map((f) => f.id),
      ...TERRAIN_MATERIALS.map((t) => `terrain_${t.regionId}`),
      ...Object.keys(REGION_STYLES).map((id) => `region_style_${id}`),
    ]
    const missing = ids.filter((id) => !rows.has(id))
    expect(missing, `model ids with no ledger entry: ${missing.join(", ")}`).toEqual([])
  })

  it("lists every Visual_Catalogue file", () => {
    const missing = catalogueFiles().filter((f) => !listedPaths.has(f))
    expect(missing, `files not in the ledger: ${missing.join(", ")}`).toEqual([])
  })

  it("has a valid author and a 1-500 character originality statement per entry", () => {
    const bad: string[] = []
    for (const [id, statement] of rows) {
      if (statement.length < 1 || statement.length > MAX_STATEMENT) bad.push(id)
    }
    expect(bad, `invalid statement length: ${bad.join(", ")}`).toEqual([])
    expect(ledger).toContain(`| ${LEDGER_AUTHOR} |`)
  })
})

describe("icon references (Requirement 23.7, 25.9)", () => {
  it("detects ids missing from the registry", () => {
    expect(missingIconIds(["currency.simoleons", "building.nope", "x.y"])).toEqual(["building.nope", "x.y"])
  })

  it("every literal icon id rendered by a panel exists", () => {
    const files: string[] = []
    const walk = (d: string) => {
      for (const e of readdirSync(d, { withFileTypes: true })) {
        const p = path.join(d, e.name)
        if (e.isDirectory()) {
          if (e.name !== "node_modules" && e.name !== ".next") walk(p)
        } else if (/\.tsx$/.test(e.name) && !/\.test\.tsx$/.test(e.name)) files.push(p)
      }
    }
    walk(path.join(root, "components"))
    walk(path.join(root, "app"))
    const refs: string[] = []
    for (const f of files) {
      const src = readFileSync(f, "utf8")
      for (const m of src.matchAll(/iconId\.(\w+)\(\s*["']([^"']+)["']\s*\)/g)) refs.push(`${m[1]}.${m[2]}`)
      for (const m of src.matchAll(/<Icon\b[^>]*\bid=["']([a-z]+\.[^"']+)["']/g)) refs.push(m[1])
    }
    const missing = missingIconIds(refs)
    expect(refs.length).toBeGreaterThan(0)
    expect(missing, `panels render missing icon ids: ${[...new Set(missing)].join(", ")}`).toEqual([])
  })
})
