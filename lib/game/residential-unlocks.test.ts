// Residential unlock conditions (buildit-parity Milestone 2): airport-gated,
// NeoMall-gated and region-gated residential zones are placeable only when
// their structured UnlockCondition holds.
import { describe, expect, it } from "vitest"
import { isUnlockConditionSatisfied, unlockConditionReason } from "./unlocks"
import { claimCargoPlaneReward, dispatchCargoPlane, EMPTY_AIRPORT } from "./airport"
import { AIRPORT_BUILD_SECONDS } from "./airport.catalogue"
import { createInitialCity, placeBuilding, validatePlacement } from "./engine"
import { RESIDENTIAL_DEFINITIONS } from "./residential.catalogue"
import type { CityState } from "./types"

const NOW = 1_000_000

function cityWith(partial: Partial<CityState>): CityState {
  return { ...createInitialCity("unlock-test", NOW), ...partial }
}

describe("isUnlockConditionSatisfied", () => {
  it("evaluates city_level, airport and region conditions", () => {
    const city = cityWith({ level: 10 })
    expect(isUnlockConditionSatisfied(null, city, { type: "city_level", level: 6 })).toBe(true)
    expect(isUnlockConditionSatisfied(null, city, { type: "city_level", level: 11 })).toBe(false)
    expect(isUnlockConditionSatisfied(null, city, { type: "airport_built" })).toBe(false)
    expect(isUnlockConditionSatisfied(null, city, { type: "region_owned", regionId: "green_valley" })).toBe(false)
    expect(
      isUnlockConditionSatisfied(null, { ...city, satelliteTheme: "green_valley" }, { type: "region_owned", regionId: "green_valley" }),
    ).toBe(true)
    expect(
      isUnlockConditionSatisfied(null, { ...city, satelliteTheme: "cactus_canyon" }, { type: "region_owned", regionId: "green_valley" }),
    ).toBe(false)
  })

  it("counts completed airport deliveries per destination", () => {
    const city = cityWith({
      airport: { built: true, planes: {}, deliveriesCompleted: { london: 2, tokyo: 3 } },
    })
    expect(isUnlockConditionSatisfied(null, city, { type: "airport_delivery_count", count: 3, destinationId: "london" })).toBe(false)
    expect(isUnlockConditionSatisfied(null, city, { type: "airport_delivery_count", count: 3, destinationId: "tokyo" })).toBe(true)
    // Without a destinationId the count sums every destination (2 + 3 = 5).
    expect(isUnlockConditionSatisfied(null, city, { type: "airport_delivery_count", count: 5 })).toBe(true)
    expect(isUnlockConditionSatisfied(null, city, { type: "airport_delivery_count", count: 6 })).toBe(false)
  })

  it("treats account reward conditions as unmet without the account record", () => {
    const city = cityWith({})
    expect(isUnlockConditionSatisfied(null, city, { type: "event_reward", rewardId: "x" })).toBe(false)
    expect(isUnlockConditionSatisfied({ eventRewardIds: ["x"] }, city, { type: "event_reward", rewardId: "x" })).toBe(true)
    expect(isUnlockConditionSatisfied({ mayorsPassRewardIds: ["y"] }, city, { type: "mayors_pass_reward", rewardId: "y" })).toBe(true)
  })
})

describe("gated residential placement", () => {
  const airportCity = (): CityState =>
    cityWith({
      level: 40,
      population: 200_000,
      simoleons: 10_000_000,
      airport: { built: true, planes: {}, deliveriesCompleted: {} },
      buildings: [
        ...createInitialCity("unlock-test", NOW).buildings,
        { id: "neomall-1", type: "neomall", x: 10, y: 10, rotation: 0, level: 1, status: "active", endsAt: null, buffer: 0, connected: true, jobs: [] },
      ],
    })

  it("parisian_zone needs a completed Airport; omega_zone needs a completed NeoMall", () => {
    const base = airportCity()
    const noAirport = cityWith({ level: 40, population: 200_000, simoleons: 10_000_000 })
    expect(validatePlacement(noAirport, { type: "parisian_zone", x: 20, y: 20 })?.code).toBe("locked")
    expect(validatePlacement(noAirport, { type: "omega_zone", x: 20, y: 20 })?.code).toBe("locked")
    // With the Airport built, Parisian is still gated by nothing else here;
    // NeoMall presence unlocks OMEGA Zone.
    expect(validatePlacement(base, { type: "omega_zone", x: 20, y: 20 })?.code).not.toBe("locked")
    // The unlock gate passes; any remaining rejection (e.g. no_road in the
    // fixture city) must not be `locked`.
    const placed = placeBuilding(base, { type: "parisian_zone", x: 20, y: 20 }, NOW)
    if (!placed.ok) expect(placed.error.code).not.toBe("locked")
  })

  it("london_town_zone needs 3 completed London deliveries", () => {
    const city = airportCity()
    expect(validatePlacement(city, { type: "london_town_zone", x: 20, y: 20 })?.code).toBe("locked")
    const withDeliveries = cityWith({
      ...city,
      airport: { built: true, planes: {}, deliveriesCompleted: { london: 3 } },
    })
    const problem = validatePlacement(withDeliveries, { type: "london_town_zone", x: 20, y: 20 })
    expect(problem?.code ?? "ok").not.toBe("locked")
  })

  it("regional zones place only inside their own Satellite_City", () => {
    const capital = airportCity()
    expect(validatePlacement(capital, { type: "green_valley_zone", x: 20, y: 20 })?.code).toBe("locked")
    const satellite = cityWith({ ...capital, satelliteOf: "acct", satelliteTheme: "green_valley" })
    const problem = validatePlacement(satellite, { type: "green_valley_zone", x: 20, y: 20 })
    expect(problem?.code ?? "ok").not.toBe("locked")
    // A different region's zone stays locked even inside a satellite city.
    expect(validatePlacement(satellite, { type: "cactus_canyon_zone", x: 20, y: 20 })?.code).toBe("locked")
  })

  it("claiming a cargo plane reward increments the per-destination delivery count", () => {
    let city = cityWith({ level: 40, population: 200_000, airport: { ...EMPTY_AIRPORT, buildEndsAt: NOW - AIRPORT_BUILD_SECONDS * 1000 } })
    // Finish construction first.
    const done = { ...city, airport: { built: true, planes: {}, deliveriesCompleted: {} } }
    const dispatched = dispatchCargoPlane(
      { ...done, inventory: { ...done.inventory, bricks: 10, glass: 5 } } as CityState,
      "plane-1",
      "paris",
      NOW,
    )
    expect(dispatched.ok).toBe(true)
    if (!dispatched.ok) return
    city = dispatched.state
    const plane = city.airport!.planes["plane-1"]!
    const claimed = claimCargoPlaneReward(city, "plane-1", (plane.busyUntil ?? NOW) + 1)
    expect(claimed.ok).toBe(true)
    if (!claimed.ok) return
    expect(claimed.state.airport?.deliveriesCompleted?.paris).toBe(1)
    // Idempotent: a repeat claim does not double-count.
    const again = claimCargoPlaneReward(claimed.state, "plane-1", NOW + 1)
    expect(again.ok).toBe(false)
  })
})

describe("residential catalogue completeness", () => {
  it("defines all 15 published residential types with explicit stages", () => {
    expect(Object.keys(RESIDENTIAL_DEFINITIONS)).toHaveLength(15)
    for (const d of Object.values(RESIDENTIAL_DEFINITIONS)) {
      expect(d.stages.length).toBeGreaterThanOrEqual(2)
      expect(d.unlockCondition).toBeDefined()
      for (const s of d.stages) {
        expect(s.populationCapacity).toBeGreaterThan(0)
        expect(s.constructionSeconds).toBeGreaterThanOrEqual(0)
      }
      // Capacities never decrease along the ladder.
      for (let i = 1; i < d.stages.length; i++) {
        expect(d.stages[i].populationCapacity).toBeGreaterThanOrEqual(d.stages[i - 1].populationCapacity)
      }
    }
  })

  it("unlockConditionReason names the unmet requirement", () => {
    const city = cityWith({ level: 1 })
    const reason = unlockConditionReason(null, city, { type: "airport_delivery_count", count: 3, destinationId: "london" })
    expect(reason).toContain("london")
    expect(reason).toContain("0/3")
  })
})
