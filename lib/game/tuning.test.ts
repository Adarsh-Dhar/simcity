import { describe, expect, it } from "vitest"
import * as config from "./config"
import { ATTACK_ACTIONS as CW_ATTACK, CITY_WARS_CONFIG as CW_CONFIG, DISASTER_CARDS as CW_DISASTERS } from "./cityWars"
import { PORT as PORT_REEXPORT } from "./port"
import {
  ATTACK_ACTIONS,
  CITY_WARS_CONFIG,
  DISASTER_CARDS,
  FIRST_REGION_CAPITAL_LEVEL,
  MAYORS_PASS,
  MAYORS_PASS_THRESHOLD_BASE,
  MAYORS_PASS_THRESHOLD_STEP,
  PORT,
  REGION_POPULATION_MILESTONES,
  STREETCARS,
} from "./tuning"

// Guards the documented defaults (docs/tuning.md). Changing a value here is a
// deliberate design change: update the docs too.
describe("tuning defaults", () => {
  it("keeps region unlocks", () => {
    expect(FIRST_REGION_CAPITAL_LEVEL).toBe(25)
    expect(REGION_POPULATION_MILESTONES).toEqual({ industrial: 0, forest: 15000, tech: 40000, desert: 80000, island: 150000, tundra: 300000 })
  })
  it("keeps Port values", () => {
    expect(PORT).toEqual({
      minCrates: 6, maxCrates: 12, shipDurationMs: 14_400_000, baseMaxQty: 3, levelsPerQty: 10, maxQtyCap: 12,
      rewardMultiplier: 1.5, bonusFraction: 0.25, arrivalWaitMs: 3_600_000, skipBaseCost: 1, skipCostPerHour: 1,
    })
  })
  it("keeps Streetcar values", () => {
    expect(STREETCARS).toEqual({ stopBuildingId: "streetcar_stop", trackBuildingId: "streetcar_track", demandReductionFactor: 0.7, serviceRadius: 12, speedTilesPerSecond: 1.5 })
  })
  it("keeps Mayor's Pass values", () => {
    expect(MAYORS_PASS).toEqual({ tiers: 30, seasonMs: 2_592_000_000, price: { premium: 100, premium_plus: 250 } })
    expect([MAYORS_PASS_THRESHOLD_BASE, MAYORS_PASS_THRESHOLD_STEP]).toEqual([100, 10])
    expect(config.MAYORS_PASS_THRESHOLDS.slice(0, 3)).toEqual([100, 220, 360])
    expect(config.MAYORS_PASS_THRESHOLDS[29]).toBe(100 * 30 + 10 * 30 * 29)
  })
  it("keeps City Wars values", () => {
    expect(CITY_WARS_CONFIG).toEqual({
      maxMemberDifference: 5, roundDurationMs: 86_400_000, matchmakingPeriodMs: 900_000, minMembers: 2,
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
    expect(Object.fromEntries(Object.entries(DISASTER_CARDS).map(([k, c]) => [k, [c.points, c.durationMs, c.productionMultiplier, c.incomeMultiplier]]))).toEqual({
      blackout: [50, 3_600_000, 0.5, 1],
      recession: [50, 3_600_000, 1, 0.5],
      earthquake: [100, 7_200_000, 0.5, 0.5],
    })
  })
  it("existing modules re-export the same objects", () => {
    expect(config.STREETCARS).toBe(STREETCARS)
    expect(config.MAYORS_PASS).toBe(MAYORS_PASS)
    expect(config.FIRST_REGION_CAPITAL_LEVEL).toBe(FIRST_REGION_CAPITAL_LEVEL)
    expect(config.THEMED_REGIONS.map((r) => r.populationMilestone)).toEqual(Object.values(REGION_POPULATION_MILESTONES))
    expect(PORT_REEXPORT).toBe(PORT)
    expect(CW_CONFIG).toBe(CITY_WARS_CONFIG)
    expect(CW_ATTACK).toBe(ATTACK_ACTIONS)
    expect(CW_DISASTERS).toBe(DISASTER_CARDS)
  })
})
