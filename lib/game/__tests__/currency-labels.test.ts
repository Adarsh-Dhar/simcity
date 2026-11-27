import { readdirSync, readFileSync, statSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import { CURRENCY_LABELS } from "../config"
import { MAYORS_PASS } from "../tuning"
import { settle, storageCapacity, storageFree } from "../engine"
import { freshCity } from "../test-utils"
import type { CityState } from "../types"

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
    const src = readFileSync(join(root, "lib/game/mayorsPass.ts"), "utf8")
    expect(src).toMatch(/track === "premium_plus"[\s\S]*tempStorage:\s*\{\s*amount: MAYORS_PASS\.premiumPlusStorageBoost\.amount,\s*until: now \+ MAYORS_PASS\.premiumPlusStorageBoost\.durationMs/)
  })

  it("the boost computed at purchase time raises storageCapacity until expiry", () => {
    const now = 1_000_000
    const { amount, durationMs } = MAYORS_PASS.premiumPlusStorageBoost
    const city = { buildings: [], tempStorage: { amount, until: now + durationMs } }
    const base = storageCapacity({ buildings: [] }, now)
    expect(storageCapacity(city, now)).toBe(base + amount)
    expect(storageCapacity(city, now + durationMs)).toBe(base)
  })

  it("keeps stock above the reduced capacity after expiry and allows no free space (Req 12.14)", () => {
    const now = 1_000_000
    const until = now + 1000
    const c = freshCity("pp", now)
    const over = storageCapacity(c, now) + 50
    const boosted: CityState = { ...c, inventory: { ...Object.fromEntries(Object.keys(c.inventory).map((k) => [k, 0])), timber: over } as CityState["inventory"], tempStorage: { amount: 100, until } }
    expect(storageFree(boosted, now)).toBeGreaterThan(0)
    const after = settle(boosted, until + 1).state
    expect(after.tempStorage).toBeUndefined()
    expect(after.inventory.timber).toBe(over)
    expect(storageFree(after, until + 1)).toBe(0)
  })
})
