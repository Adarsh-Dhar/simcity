import { readdirSync, readFileSync, statSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import { CURRENCY_LABELS } from "../config"
import { MAYORS_PASS } from "../tuning"
import { storageCapacity } from "../engine"

const root = join(__dirname, "..", "..", "..")

function sourceFiles(dir: string): string[] {
  const out: string[] = []
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) out.push(...sourceFiles(p))
    else if (/\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name)) out.push(p)
  }
  return out
}

describe("currency labels (gap-closure Req 12.1, 12.2)", () => {
  it("exposes the player-facing names", () => {
    expect(CURRENCY_LABELS).toEqual({ simoleons: "Simoleons", cityCash: "SimCash" })
  })

  it("leaves no visible 'City Cash' string in components/ or app/", () => {
    const offenders = ["components", "app"]
      .flatMap((d) => sourceFiles(join(root, d)))
      .filter((f) => /City[ _-]?Cash/.test(readFileSync(f, "utf8").replace(/cityCash/g, "")) && /City Cash/.test(readFileSync(f, "utf8")))
    expect(offenders).toEqual([])
  })
})

describe("premium_plus temp storage (gap-closure Req 12.5)", () => {
  it("has a positive boost amount and duration in config", () => {
    expect(MAYORS_PASS.premiumPlusStorageBoost.amount).toBeGreaterThan(0)
    expect(MAYORS_PASS.premiumPlusStorageBoost.durationMs).toBeGreaterThan(0)
  })

  it("purchaseMayorsPass sets tempStorage from config only for premium_plus", () => {
    const src = readFileSync(join(root, "lib/server/mayorsPass.ts"), "utf8")
    expect(src).toMatch(/input\.track === "premium_plus"[\s\S]*tempStorage:\s*\{\s*amount: MAYORS_PASS\.premiumPlusStorageBoost\.amount,\s*until: now \+ MAYORS_PASS\.premiumPlusStorageBoost\.durationMs/)
  })

  it("the boost computed at purchase time raises storageCapacity until expiry", () => {
    const now = 1_000_000
    const { amount, durationMs } = MAYORS_PASS.premiumPlusStorageBoost
    const city = { buildings: [], tempStorage: { amount, until: now + durationMs } }
    const base = storageCapacity({ buildings: [] }, now)
    expect(storageCapacity(city, now)).toBe(base + amount)
    expect(storageCapacity(city, now + durationMs)).toBe(base)
  })
})
