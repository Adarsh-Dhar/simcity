// Task 19.8: cross-milestone regression tests (gap-closure Requirements 1.6-1.10, 4.10-4.12)
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import { ALL_REGION_DEFS, CITY_SCHEMA_VERSION, RETIRED_REGIONS } from "../config"
import { createInitialCity, settle } from "../engine"
import { OFFICIAL_REGIONS } from "../regions.catalogue"
import { buyArchitectOffer, architectOffers, architectWindow } from "../architect"
import { setTimeOfDay, lightingAt } from "../lighting"
import { purchaseTrainCar } from "../trains"
import { upgradeVuTower, vuStateOf } from "../vu"
import { deserializeCity, serializeCity } from "../../server/cities"
import { checkSatelliteCreation, createSatelliteCity } from "../satellite"
import { BASE_TIME } from "../test-utils"
import type { Building, CityState } from "../types"

const NEW_OPTIONAL_FIELDS = ["rail", "railCurrency", "railPendingCurrency", "vu", "neoCredits", "tempStorage", "timeOfDay", "architectItems"] as const

function building(id: string, type: string, x: number, y: number): Building {
  return { id, type, x, y, rotation: 0, level: 1, status: "active", endsAt: null, buffer: 0, connected: true, jobs: [] }
}

/** A city as saved before this feature: none of the new optional fields exist. */
function legacyCity(): CityState {
  const city = createInitialCity("legacy", BASE_TIME) as unknown as Record<string, unknown>
  for (const f of NEW_OPTIONAL_FIELDS) delete city[f]
  return JSON.parse(JSON.stringify(city)) as CityState
}

describe("Save compatibility (Req 1.5-1.7)", () => {
  it("keeps CITY_SCHEMA_VERSION unchanged", () => {
    expect(CITY_SCHEMA_VERSION).toBe(5)
    expect(createInitialCity("x", BASE_TIME).schemaVersion).toBe(5)
  })

  it("does not write any new field into a fresh city", () => {
    const fresh = createInitialCity("fresh", BASE_TIME) as unknown as Record<string, unknown>
    for (const f of NEW_OPTIONAL_FIELDS) expect(f in fresh, f).toBe(false)
  })

  it("loads a pre-feature save without migration and defaults every new field", () => {
    const legacy = legacyCity()
    const row = serializeCity(legacy)
    expect(row.schema_version).toBe(CITY_SCHEMA_VERSION)
    const loaded = deserializeCity({ state: row.state as never, schema_version: row.schema_version })
    expect(loaded).toEqual(legacy)

    expect(loaded.rail).toBeUndefined()
    expect(loaded.railCurrency ?? 0).toBe(0)
    expect(loaded.railPendingCurrency ?? 0).toBe(0)
    expect(vuStateOf(loaded)).toEqual({ points: 0, level: 1 })
    expect((loaded.neoCredits ?? 0)).toBe(0)
    expect(loaded.tempStorage).toBeUndefined()
    expect(loaded.architectItems ?? {}).toEqual({})
    expect(lightingAt(loaded.timeOfDay, BASE_TIME)).toBeTruthy()

    const settled = settle(loaded, BASE_TIME + 3_600_000).state
    expect(settled.schemaVersion).toBe(CITY_SCHEMA_VERSION)
    expect(settled.railCurrency ?? 0).toBe(0)
    expect((settled.neoCredits ?? 0)).toBe(0)
    expect(vuStateOf(settled).points).toBe(0)
  })

  it("round-trips a save carrying every new optional field", () => {
    const base = createInitialCity("full", BASE_TIME)
    const full: CityState = {
      ...base,
      buildings: [...base.buildings, building("vu1", "vu_tower", 5, 5)],
      rail: { lines: { "line-a": { trains: [{ id: "line-a-train-1", lineId: "line-a", level: 2 }], pendingRailCurrency: 7 } } },
      railCurrency: 40,
      railPendingCurrency: 7,
      vu: { points: 12, level: 2, lastLaunchAt: BASE_TIME - 1000 },
      neoCredits: 9,
      tempStorage: { amount: 100, until: BASE_TIME + 10 * 3_600_000 },
      timeOfDay: { mode: "sunset", paused: true, pausedAt: BASE_TIME },
      architectItems: { arch_clock_plaza: 1 },
    }
    const row = serializeCity(full)
    const loaded = deserializeCity({ state: row.state as never, schema_version: row.schema_version })
    expect(loaded).toEqual(full)
  })
})

describe("Settle with all new modules together (Req 1.7)", () => {
  it("settles a city with rail, Vu, Neo, temp storage and lighting state without losing or corrupting it", () => {
    const base = createInitialCity("all", BASE_TIME)
    const city: CityState = {
      ...base,
      rail: { lines: { "line-a": { trains: [{ id: "line-a-train-1", lineId: "line-a", level: 1 }], pendingRailCurrency: 3 } } },
      railCurrency: 10,
      railPendingCurrency: 3,
      vu: { points: 5, level: 1 },
      neoCredits: 4,
      tempStorage: { amount: 50, until: BASE_TIME + 1000 },
      timeOfDay: { mode: "cycle", paused: false },
      architectItems: { arch_clock_plaza: 2 },
    }
    const now = BASE_TIME + 3 * 3_600_000
    const a = settle(city, now).state
    const b = settle(city, now).state
    expect(b).toEqual(a) // deterministic
    expect(a.tempStorage).toBeUndefined() // expired boost is removed
    expect(a.neoCredits).toBe(4)
    expect(a.vu).toEqual({ points: 5, level: 1 })
    expect(a.architectItems).toEqual({ arch_clock_plaza: 2 })
    expect(a.timeOfDay).toEqual({ mode: "cycle", paused: false })
    expect(a.railCurrency ?? 0).toBeGreaterThanOrEqual(10)
    expect(a.railPendingCurrency ?? 0).toBeGreaterThanOrEqual(0)
    expect(a.simoleons).toBeGreaterThanOrEqual(0)
  })
})

describe("Action idempotency across milestones (Req 1.8)", () => {
  const now = BASE_TIME + 1000

  it("returns the recorded result and leaves the city unchanged for a repeated key", () => {
    const base = createInitialCity("idem", BASE_TIME)
    const offer = architectOffers(architectWindow(now))[0]
    const city: CityState = {
      ...base,
      cityCash: 1000,
      simoleons: 100_000,
      buildings: [...base.buildings, building("vu1", "vu_tower", 5, 5), building("met1", "meteorology_center", 9, 9)],
      vu: { points: 1_000_000, level: 1 },
      rail: { lines: { l: { trains: [], pendingRailCurrency: 5 } } },
      railPendingCurrency: 5,
    }

    const steps: Array<[string, (c: CityState, key: string) => ReturnType<typeof purchaseTrainCar>]> = [
      ["purchaseTrainCar", (c, k) => purchaseTrainCar(c, "passenger_basic", now, k)],
      ["upgradeVuTower", (c, k) => upgradeVuTower(c, now, k)],
      ["buyArchitectOffer", (c, k) => buyArchitectOffer(c, offer.itemId, now, k)],
      ["setTimeOfDay", (c, k) => setTimeOfDay(c, "noon", false, now, k)],
    ]

    let state = city
    for (const [name, run] of steps) {
      const key = `regress-${name}`
      const first = run(state, key)
      expect(first.ok, name).toBe(true)
      if (!first.ok) return
      const second = run(first.state, key)
      expect(second.ok, name).toBe(true)
      if (!second.ok) return
      expect(second.state, name).toEqual(first.state)
      state = second.state
    }
    // Each effect happened exactly once.
    expect(state.trainCarInventory?.passenger_basic).toBe(1)
    expect(state.architectItems?.[offer.itemId]).toBe(1)
    expect(state.vu?.level).toBe(2)
  })
})

describe("Retired tech region (Req 4.10-4.12)", () => {
  it("is outside the ladder, rejected for founding, and still loads and settles", () => {
    expect(OFFICIAL_REGIONS.some((r) => r.id === "tech")).toBe(false)
    expect(RETIRED_REGIONS.map((r) => r.id)).toEqual(["tech"])
    expect(ALL_REGION_DEFS.some((r) => r.id === "tech")).toBe(true)

    const check = checkSatelliteCreation({ themeId: "tech", capitalLevel: 99, totalPopulation: 10_000_000, existingThemes: [] })
    expect(check).toEqual({ ok: false, error: "unknown_theme" })

    const sat = createSatelliteCity("sat-tech", "acct", "tech", 10, BASE_TIME)
    const loaded = deserializeCity({ state: serializeCity(sat).state as never, schema_version: sat.schemaVersion })
    expect(loaded.satelliteTheme).toBe("tech")
    expect(settle(loaded, BASE_TIME + 3_600_000).state.satelliteTheme).toBe("tech")
  })
})

describe("No EA names in source or assets (Req 1.9)", () => {
  const ROOT = process.cwd()
  const SKIP = new Set(["node_modules", ".next", ".git", "__tests__", "coverage"])
  const DENY = [/electronic arts/i, /\bmaxis\b/i, /\bfiremint\b/i, /\bea games\b/i, /\bea\.com\b/i]
  const TEXT = /\.(ts|tsx|js|jsx|css|json|md|svg|html)$/

  function walk(dir: string, out: string[] = []): string[] {
    if (!existsSync(dir)) return out
    for (const name of readdirSync(dir)) {
      if (SKIP.has(name)) continue
      const p = join(dir, name)
      if (statSync(p).isDirectory()) walk(p, out)
      else out.push(p)
    }
    return out
  }

  it("contains no EA company names in source text", () => {
    const files = ["lib", "app", "components", "hooks"].flatMap((d) => walk(join(ROOT, d))).filter((f) => TEXT.test(f) && !/\.test\.tsx?$/.test(f))
    expect(files.length).toBeGreaterThan(0)
    const hits = files.filter((f) => DENY.some((re) => re.test(readFileSync(f, "utf8"))))
    expect(hits).toEqual([])
  })

  it("has no EA-named asset or screenshot files", () => {
    const files = ["public", "e2e"].flatMap((d) => walk(join(ROOT, d)))
    const hits = files.filter((f) => DENY.some((re) => re.test(f)) || /(^|[\\/_-])ea[-_.]/i.test(f.slice(ROOT.length)))
    expect(hits).toEqual([])
  })
})

describe("Parity docs (Req 3)", () => {
  it("ships the parity sources and changes docs", () => {
    for (const f of ["parity-sources.md", "parity-changes.md"]) {
      const p = join(process.cwd(), "docs", f)
      expect(existsSync(p), f).toBe(true)
      expect(readFileSync(p, "utf8").length).toBeGreaterThan(100)
    }
  })
})
