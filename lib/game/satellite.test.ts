// Unit tests for Satellite_City rules. Requirements: 26.1-26.8
import { describe, expect, it } from "vitest"
import { FACTORY_RECIPES, FIRST_REGION_CAPITAL_LEVEL, STORAGE } from "./config"
import { OFFICIAL_REGIONS } from "./regions.catalogue"
import { collectFactoryJob, settle, startFactoryJob, storageUsed } from "./engine"
import { checkSatelliteCreation, createSatelliteCity, transferItems } from "./satellite"
import { BASE_TIME, freshCity } from "./test-utils"
import { themedOutputs, themedRegionById } from "./themes"
import type { CityState } from "./types"

const theme = themedRegionById(OFFICIAL_REGIONS[0].id)!

function withStock(city: CityState, stock: Record<string, number>): CityState {
  return { ...city, inventory: { ...city.inventory, ...stock } }
}

describe("checkSatelliteCreation (region ladder)", () => {
  const base = { totalPopulation: 0, existingThemes: [] as string[] }
  it("unlocks the first region at Capital level 25", () => {
    expect(checkSatelliteCreation({ ...base, capitalLevel: FIRST_REGION_CAPITAL_LEVEL, themeId: theme.id })).toEqual({ ok: true })
  })
  it("rejects a locked first region with its condition and progress", () => {
    expect(checkSatelliteCreation({ ...base, capitalLevel: FIRST_REGION_CAPITAL_LEVEL - 1, themeId: theme.id })).toMatchObject({
      ok: false,
      error: "region_locked",
      unlock: { condition: "capital_level", required: FIRST_REGION_CAPITAL_LEVEL, progress: FIRST_REGION_CAPITAL_LEVEL - 1 },
    })
  })
  it("gates later regions on total Population milestones", () => {
    const next = OFFICIAL_REGIONS[1]
    const nextGate = next.gate.kind === "population" ? next.gate.threshold : 0
    const input = { capitalLevel: 60, existingThemes: [theme.id], themeId: next.id }
    expect(checkSatelliteCreation({ ...input, totalPopulation: nextGate - 1 })).toMatchObject({
      error: "region_locked",
      unlock: { condition: "total_population", required: nextGate, progress: nextGate - 1 },
    })
    expect(checkSatelliteCreation({ ...input, totalPopulation: nextGate })).toEqual({ ok: true })
  })
  it("allows one satellite per region and rejects unknown themes", () => {
    expect(checkSatelliteCreation({ ...base, capitalLevel: 60, existingThemes: [theme.id], themeId: theme.id })).toEqual({ ok: false, error: "limit_reached" })
    expect(checkSatelliteCreation({ ...base, capitalLevel: 60, themeId: "nope" })).toEqual({ ok: false, error: "unknown_theme" })
  })
})

describe("createSatelliteCity", () => {
  it("starts with its own empty grid, inventory and settlement time", () => {
    const sat = createSatelliteCity("sat-1", "acct-1", theme.id, 12, BASE_TIME + 5)
    expect(sat.buildings).toEqual([])
    expect(storageUsed(sat.inventory)).toBe(0)
    expect(sat.lastSettledAt).toBe(BASE_TIME + 5)
    expect(sat.satelliteOf).toBe("acct-1")
    expect(sat.satelliteTheme).toBe(theme.id)
    expect(sat.simoleons).toBe(0)
  })
  it("settling one city does not change the other's lastSettledAt", () => {
    const main = freshCity("main", BASE_TIME)
    const sat = createSatelliteCity("sat", "a", theme.id, 12, BASE_TIME + 1000)
    const later = BASE_TIME + 3_600_000
    settle(main, later)
    expect(sat.lastSettledAt).toBe(BASE_TIME + 1000)
    expect(settle(sat, later).state.lastSettledAt).toBe(later)
    expect(main.lastSettledAt).toBe(BASE_TIME)
  })
})

describe("retired tech region", () => {
  it("cannot be founded but still resolves for existing cities", () => {
    expect(checkSatelliteCreation({ capitalLevel: 60, totalPopulation: 99_000_000, existingThemes: [], themeId: "tech" })).toEqual({ ok: false, error: "unknown_theme" })
    expect(themedRegionById("tech")?.retired).toBe(true)
    expect(OFFICIAL_REGIONS.map((r) => r.id)).toEqual(["green_valley", "cactus_canyon", "limestone_cliffs", "frosty_fjords", "sunny_isles"])
  })
})
describe("themed production", () => {
  it("multiplies themed outputs on the satellite only", () => {
    const sat = createSatelliteCity("sat", "a", "limestone_cliffs", 12, BASE_TIME)
    const main = freshCity("main", BASE_TIME)
    expect(themedOutputs(sat, { metal: 3, wood: 3 })).toEqual({ metal: 6, wood: 3 })
    expect(themedOutputs(main, { metal: 3, wood: 3 })).toEqual({ metal: 3, wood: 3 })
  })
  it("applies to factory jobs of the satellite but not the main city", () => {
    const [type, fdef] = Object.entries(FACTORY_RECIPES)[0]
    const recipe = fdef.recipes.find((r) => theme.outputMultipliers[r.output] !== undefined)
    // The first themed Region boosts metal/minerals; use whichever factory recipe it matches.
    const match = Object.entries(FACTORY_RECIPES)
      .flatMap(([t, f]) => f.recipes.map((r) => ({ t, r })))
      .find(({ r }) => theme.outputMultipliers[r.output] !== undefined)
    expect(match, `${type}/${recipe?.id ?? ""}`).toBeDefined()
    const { t, r } = match!
    const mk = (base: CityState): CityState => ({
      ...base,
      level: 60,
      buildings: [
        {
          id: "f1", type: t, x: 0, y: 0, rotation: 0, level: 1, status: "active", endsAt: null, buffer: 0, jobs: [], connected: true,
        } as unknown as CityState["buildings"][number],
      ],
    })
    const sat = mk(createSatelliteCity("sat", "a", theme.id, 60, BASE_TIME))
    const main = mk(freshCity("main", BASE_TIME))
    const a = startFactoryJob(sat, "f1", r.id, BASE_TIME)
    const b = startFactoryJob(main, "f1", r.id, BASE_TIME)
    if (!a.ok || !b.ok) throw new Error("job did not start")
    const qty = (c: CityState) => c.buildings[0].jobs[0].outputs[r.output as keyof (typeof c.buildings)[0]["jobs"][0]["outputs"]]
    expect(qty(b.state)).toBe(r.outputQty)
    expect(qty(a.state)).toBe(Math.max(1, Math.floor(r.outputQty * theme.outputMultipliers[r.output])))
    void collectFactoryJob
  })
})

describe("transferItems", () => {
  const main = withStock(freshCity("main", BASE_TIME), { timber: 10, stone: 4 })
  const sat = createSatelliteCity("sat", "a", theme.id, 12, BASE_TIME)

  it("moves items and conserves totals", () => {
    const r = transferItems(main, sat, { timber: 6, stone: 4 })
    if (!r.ok) throw new Error("rejected")
    expect(r.source.inventory.timber).toBe(4)
    expect(r.destination.inventory.timber).toBe(6)
    expect(r.destination.inventory.stone).toBe(4)
    expect(main.inventory.timber).toBe(10)
  })
  it("rejects zero, negative, fractional and unknown quantities without change", () => {
    for (const qty of [0, -1, 1.5, Number.NaN]) {
      expect(transferItems(main, sat, { timber: qty })).toMatchObject({ ok: false, code: "invalid_request" })
    }
    expect(transferItems(main, sat, { nothing: 1 })).toMatchObject({ ok: false, code: "invalid_request" })
    expect(transferItems(main, sat, {})).toMatchObject({ ok: false, code: "invalid_request" })
  })
  it("rejects more than the source holds", () => {
    expect(transferItems(main, sat, { timber: 11 })).toMatchObject({ ok: false, code: "insufficient_input", field: "timber" })
  })
  it("rejects with storage_full when the destination lacks room, transferring nothing", () => {
    const full = withStock(sat, { stone: STORAGE.startingCapacity - 3 })
    const r = transferItems(main, full, { timber: 4 })
    expect(r).toMatchObject({ ok: false, code: "storage_full" })
    const exact = transferItems(main, full, { timber: 3 })
    expect(exact.ok).toBe(true)
  })
})
