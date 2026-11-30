import { describe, expect, it } from "vitest"
import * as config from "./config"
import { ATTACK_ACTIONS as CW_ATTACK, CITY_WARS_CONFIG as CW_CONFIG, DISASTER_CARDS as CW_DISASTERS } from "./cityWars"
import { ASSIGNMENT_CATALOGUE, ASSIGNMENT_SLOTS } from "./contest.catalogue"
import { PASS_WEEKLY_POINT_CAP, PASS_WEEK_MS, SEASON_CALENDAR } from "./mayorsPass.catalogue"
import { PORT as PORT_REEXPORT } from "./port"
import { OFFICIAL_REGIONS } from "./regions.catalogue"
import {
  ATTACK_ACTIONS,
  CITY_WARS_CONFIG,
  CONTEST,
  DISASTER_CARDS,
  FIRST_REGION_CAPITAL_LEVEL,
  MAYORS_PASS,
  PORT,
  REGION_POPULATION_MILESTONES,
  STREETCARS,
} from "./tuning"

// Guards the documented defaults (docs/tuning.md). Changing a value here is a
// deliberate design change: update the docs too.
describe("tuning defaults", () => {
  it("keeps region unlocks", () => {
    expect(FIRST_REGION_CAPITAL_LEVEL).toBe(25)
    expect(REGION_POPULATION_MILESTONES).toEqual({ forest: 0, desert: 15_000, industrial: 250_000, tundra: 1_000_000, island: 10_000_000 })
  })
  it("keeps Port values", () => {
    expect(PORT).toEqual({
      minCrates: 3, maxCrates: 3, shipDurationMs: 64_800_000, baseMaxQty: 4, levelsPerQty: 1_000_000, maxQtyCap: 4,
      rewardMultiplier: 1.5, bonusFraction: 0, goldenKeyBonus: 1, arrivalWaitMs: 21_600_000, skipBaseCost: 10, skipCostPerHour: 0,
    })
  })
  it("keeps Streetcar values", () => {
    expect(STREETCARS).toEqual({ stopBuildingId: "streetcar_stop", trackBuildingId: "streetcar_track", demandReductionFactor: 0.7, serviceRadius: 12, speedTilesPerSecond: 1.5 })
  })
  it("keeps Mayor's Pass values", () => {
    expect(MAYORS_PASS).toEqual({ tiers: 48, price: { premium: 100, premium_plus: 250 }, premiumPlusStorageBoost: { amount: 40, durationMs: 604_800_000 } })
    expect(config.MAYORS_PASS_THRESHOLDS).toHaveLength(48)
    expect(config.MAYORS_PASS_THRESHOLDS.slice(0, 3)).toEqual([5_000, 13_920, 22_840])
    expect(config.MAYORS_PASS_THRESHOLDS[37]).toBe(649_870)
    expect(config.MAYORS_PASS_THRESHOLDS[47]).toBe(799_870)
    for (const track of config.PASS_TRACKS) expect(config.MAYORS_PASS_REWARDS[track]).toHaveLength(48)
    expect(config.MAYORS_PASS.tiers).toBe(config.MAYORS_PASS_THRESHOLDS.length)
  })
  it("keeps tier 1 and tier 48 reachable from assignment Pass points within the weekly cap", () => {
    const best = [...ASSIGNMENT_CATALOGUE].map((a) => a.passPoints).sort((a, b) => b - a).slice(0, ASSIGNMENT_SLOTS)
    const weekly = Math.min(best.reduce((a, b) => a + b, 0), CONTEST.weeklyPassPointCap, PASS_WEEKLY_POINT_CAP)
    expect(Math.min(...ASSIGNMENT_CATALOGUE.map((a) => a.passPoints))).toBeGreaterThanOrEqual(config.MAYORS_PASS_THRESHOLDS[0] / 2)
    for (const s of SEASON_CALENDAR) {
      const weeks = Math.floor((Date.parse(s.endsAtUtc) - Date.parse(s.startsAtUtc)) / PASS_WEEK_MS)
      expect(weekly * weeks).toBeGreaterThanOrEqual(config.MAYORS_PASS_THRESHOLDS[47])
    }
  })
  it("keeps City Wars values", () => {
    expect(CITY_WARS_CONFIG).toEqual({
      maxMemberDifference: 5, preparationMs: 43_200_000, attackMs: 129_600_000, cooldownMs: 165_600_000,
      roundDurationMs: 172_800_000, matchmakingPeriodMs: 900_000, minMembers: 2,
      participationReward: 200, winnerReward: 500, maxRetries: 3, retryIntervalMs: 10_000,
      defenceReductionPercent: 50, repairCostPerDamagePoint: 10, maxBuildingDamage: 100,
      monsterHealth: 1_000, monsterAttackIntervalMs: 600_000, monsterMaxStrikesPerSweep: 3,
      monsterStrikeDamage: 15, monsterVictoryPool: 1_000,
    })
    expect(Object.fromEntries(Object.entries(ATTACK_ACTIONS).map(([k, a]) => [k, [a.kind, a.cost, a.points, a.cooldownMs, a.hits, a.damage, a.durationMs, a.monsterDamage]]))).toEqual({
      graffiti: ["attack", { simoleons: 200 }, 10, 60_000, 1, 10, 0, undefined],
      wrecking_crew: ["attack", { simoleons: 1_000 }, 40, 300_000, 2, 25, 0, undefined],
      air_strike: ["attack", { cityCash: 3 }, 120, 900_000, 3, 40, 0, undefined],
      shield_wall: ["defence", { simoleons: 500 }, 15, 600_000, 0, 0, 3_600_000, 100],
    })
    // All 24 City Wars roster cards share the generic placeholder effect (approximate).
    expect(Object.keys(DISASTER_CARDS)).toHaveLength(24)
    for (const c of Object.values(DISASTER_CARDS)) {
      expect([c.points, c.durationMs, c.productionMultiplier, c.incomeMultiplier]).toEqual([50, 3_600_000, 0.5, 0.5])
      expect(c.approximate).toBe(true)
    }
  })
  it("existing modules re-export the same objects", () => {
    expect(config.STREETCARS).toBe(STREETCARS)
    expect(config.MAYORS_PASS).toBe(MAYORS_PASS)
    expect(config.FIRST_REGION_CAPITAL_LEVEL).toBe(FIRST_REGION_CAPITAL_LEVEL)
    expect(OFFICIAL_REGIONS.slice(1).map((r) => (r.gate.kind === "population" ? r.gate.threshold : -1))).toEqual(Object.values(REGION_POPULATION_MILESTONES).slice(1))
    expect(PORT_REEXPORT).toBe(PORT)
    expect(CW_CONFIG).toBe(CITY_WARS_CONFIG)
    expect(CW_ATTACK).toBe(ATTACK_ACTIONS)
    expect(CW_DISASTERS).toBe(DISASTER_CARDS)
  })
})
