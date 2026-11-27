import { describe, expect, it } from "vitest"
import { buildMenuGroups } from "@/components/ui-logic"
import { BUILDINGS, BUILDING_BY_ID } from "./config"
import { createInitialCity, validatePlacement } from "./engine"
import {
  FESTIVAL_BUILDINGS,
  FESTIVAL_RENAMED_BUILDINGS,
  FESTIVAL_REWARD_TIERS,
  FESTIVAL_SEASON,
  FESTIVAL_UPGRADES,
  SERENITY_SHORE_ID,
  SMALL_CANAL_ID,
  claimFestivalTier,
  expireFestivalTokens,
  festivalActive,
  festivalRemainingMs,
  seasonalPlacementError,
  upgradeFestivalBuilding,
} from "./festival"
import type { Building, CityState } from "./types"

const IN_SEASON = FESTIVAL_SEASON.startUtc + 1000
const AFTER = FESTIVAL_SEASON.endUtc + 1000

function cityWith(typeId: string, level: number, tokens: number, materials: Partial<CityState["inventory"]> = {}): CityState {
  const base = createInitialCity("c", IN_SEASON)
  const b = { id: "fb1", type: typeId, x: 10, y: 10, rotation: 0, level, status: "active", endsAt: null, buffer: 0, connected: true, jobs: [] } as unknown as Building
  return {
    ...base,
    buildings: [...base.buildings, b],
    inventory: { ...base.inventory, ...materials },
    festival: { tokens, earned: tokens, buildingLevels: { fb1: level }, claimedTiers: [] },
  }
}

describe("seasonal buildings are registered (Req 13.1, 13.9)", () => {
  it("every building defined in festival.ts is in BUILDINGS and the Build Menu data", () => {
    const menuIds = new Set(buildMenuGroups(undefined, [], IN_SEASON).flatMap((g) => g.items.map((i) => i.id)))
    const inBuildings = FESTIVAL_BUILDINGS.filter((b) => !BUILDING_BY_ID.has(b.id)).map((b) => b.id)
    const inMenu = FESTIVAL_BUILDINGS.filter((b) => !menuIds.has(b.id)).map((b) => b.id)
    expect(inBuildings, `missing from BUILDINGS: ${inBuildings.join(", ")}`).toEqual([])
    expect(inMenu, `missing from Build Menu: ${inMenu.join(", ")}`).toEqual([])
    expect(FESTIVAL_BUILDINGS.map((b) => b.id)).toEqual(expect.arrayContaining([SERENITY_SHORE_ID, SMALL_CANAL_ID]))
  })

  it("leaves no Lantern Pier or Glimmer Canal definition outside BUILDINGS (Req 13.2)", () => {
    for (const r of FESTIVAL_RENAMED_BUILDINGS) {
      expect(BUILDINGS.some((b) => b.id === r.oldId || b.name === r.oldName)).toBe(false)
      expect(BUILDING_BY_ID.get(r.newId)?.name).toBe(r.newName)
    }
  })

  it("removes seasonal buildings from the menu after the season (Req 13.7)", () => {
    const ids = buildMenuGroups(undefined, [], AFTER).flatMap((g) => g.items.map((i) => i.id))
    for (const b of FESTIVAL_BUILDINGS) expect(ids).not.toContain(b.id)
  })
})

describe("season window (Req 13.6)", () => {
  it("starts before it ends and counts down", () => {
    expect(FESTIVAL_SEASON.startUtc).toBeLessThan(FESTIVAL_SEASON.endUtc)
    expect(festivalActive(IN_SEASON)).toBe(true)
    expect(festivalActive(AFTER)).toBe(false)
    expect(festivalRemainingMs(FESTIVAL_SEASON.endUtc - 5000)).toBe(5000)
    expect(festivalRemainingMs(AFTER)).toBe(0)
  })
})

describe("post-season placement (Req 13.12)", () => {
  it("rejects with season_ended and leaves the city unchanged", () => {
    const city = createInitialCity("c", AFTER)
    const def = BUILDING_BY_ID.get(SMALL_CANAL_ID)!
    expect(seasonalPlacementError(def, AFTER)?.code).toBe("season_ended")
    const before = JSON.stringify(city)
    expect(validatePlacement({ ...city, level: 99 }, { type: SMALL_CANAL_ID, x: 10, y: 10 }, undefined, AFTER)?.code).toBe("season_ended")
    expect(JSON.stringify(city)).toBe(before)
  })
})

describe("upgrades (Req 13.3, 13.10)", () => {
  const step = FESTIVAL_UPGRADES[SERENITY_SHORE_ID][0]
  const mats = { planks: 100, stone: 100, bricks: 100 }

  it("deducts tokens and materials and raises the level by 1", () => {
    const city = cityWith(SERENITY_SHORE_ID, 1, step.tokens + 5, mats)
    const r = upgradeFestivalBuilding(city, "fb1", IN_SEASON)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.state.festival?.tokens).toBe(5)
    expect(r.state.buildings.find((b) => b.id === "fb1")?.level).toBe(2)
    expect(r.state.inventory.planks).toBe(100 - (step.materials.planks ?? 0))
  })

  it("rejects a shortfall without changing anything", () => {
    const city = cityWith(SERENITY_SHORE_ID, 1, step.tokens - 1, mats)
    const r = upgradeFestivalBuilding(city, "fb1", IN_SEASON)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error.details?.shortfall).toBe(1)
  })

  it("rejects at the maximum level", () => {
    const r = upgradeFestivalBuilding(cityWith(SMALL_CANAL_ID, 3, 999, mats), "fb1", IN_SEASON)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error.code).toBe("max_level")
  })
})

describe("reward tiers (Req 13.5, 13.11)", () => {
  it("grants once, then rejects the repeat and an unreached tier", () => {
    const city = cityWith(SMALL_CANAL_ID, 1, 0)
    const t1 = FESTIVAL_REWARD_TIERS[0]
    const funded = { ...city, festival: { ...city.festival!, earned: t1.threshold } }
    const first = claimFestivalTier(funded, t1.tier)
    expect(first.ok).toBe(true)
    if (!first.ok) return
    expect(first.state.simoleons).toBe(funded.simoleons + (t1.reward.simoleons ?? 0))
    const again = claimFestivalTier(first.state, t1.tier)
    expect(again.ok === false && again.error.code).toBe("already_claimed")
    const far = claimFestivalTier(funded, FESTIVAL_REWARD_TIERS[3].tier)
    expect(far.ok === false && far.error.code).toBe("not_reached")
  })
})

describe("token expiry (Req 13.8)", () => {
  it("zeroes the balance after the season and reports the amount", () => {
    const city = cityWith(SMALL_CANAL_ID, 2, 40)
    expect(expireFestivalTokens(city, IN_SEASON).expired).toBe(0)
    const r = expireFestivalTokens(city, AFTER)
    expect(r.expired).toBe(40)
    expect(r.state.festival?.tokens).toBe(0)
    expect(r.state.buildings.find((b) => b.id === "fb1")?.level).toBe(2)
  })
})

describe("festival assignment tokens (Req 13.4)", () => {
  it("credits tokens for festival assignments only", async () => {
    const { creditFestivalAssignmentTokens } = await import("./festival")
    const { FESTIVAL_ASSIGNMENTS, STANDARD_ASSIGNMENTS } = await import("./contest.catalogue")
    const city = createInitialCity("c", IN_SEASON)
    const after = creditFestivalAssignmentTokens(city, FESTIVAL_ASSIGNMENTS[0].id)
    expect(after.festival?.tokens).toBe(5)
    expect(after.festival?.earned).toBe(5)
    expect(creditFestivalAssignmentTokens(city, STANDARD_ASSIGNMENTS[0].id)).toBe(city)
  })
})
