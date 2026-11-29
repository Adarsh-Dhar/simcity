// Shared unlock-condition evaluation (buildit-parity Milestone 2).
//
// `isUnlockConditionSatisfied` is the single place that decides whether a
// structured `UnlockCondition` holds for an account/city pair. The placement
// validator (engine.ts), the build menu (components/ui-logic.ts) and the
// server action layer all go through it so a building cannot be listed as
// placeable while the server would reject it (or vice versa).
//
// Pure module: no imports from engine/config/airport, so it can be used from
// both client and server code without cycles.

import type { CityState, UnlockAccountState, UnlockCondition } from "./types"

/** Human-readable reason a condition is not met, for lock labels in the UI. */
export function unlockConditionReason(
  account: UnlockAccountState | null | undefined,
  city: CityState,
  condition: UnlockCondition,
  now: number = Date.now(),
): string | undefined {
  return isUnlockConditionSatisfied(account, city, condition, now) ? undefined : describeUnlockCondition(condition, city)
}

function describeUnlockCondition(condition: UnlockCondition, city: CityState): string {
  switch (condition.type) {
    case "city_level":
      return `City level ${condition.level} (now ${city.level})`
    case "population":
      return `Population ${condition.threshold} (now ${Math.floor(city.population)})`
    case "airport_built":
      return "Airport built"
    case "airport_delivery_count": {
      const have = airportDeliveries(city, condition.destinationId)
      const dest = condition.destinationId ? ` to ${condition.destinationId}` : ""
      return `Airport deliveries${dest} ${have}/${condition.count}`
    }
    case "region_owned":
      return `Region ${condition.regionId} unlocked`
    case "building_completed":
      return `Complete ${condition.buildingId}`
    case "event_reward":
      return `Event reward ${condition.rewardId}`
    case "mayors_pass_reward":
      return `Mayor's Pass reward ${condition.rewardId}`
  }
}

function airportComplete(city: CityState, now: number): boolean {
  const airport = city.airport
  if (!airport) return false
  return airport.built || (airport.buildEndsAt !== undefined && now >= airport.buildEndsAt)
}

function airportDeliveries(city: CityState, destinationId: string | undefined): number {
  const done = city.airport?.deliveriesCompleted ?? {}
  if (destinationId !== undefined) return done[destinationId] ?? 0
  return Object.values(done).reduce((a, b) => a + b, 0)
}

/**
 * Whether `condition` holds for this account/city at `now`.
 * Account-scoped conditions (`event_reward`, `mayors_pass_reward`) need the
 * account record; pass `null`/`undefined` when only city state is available,
 * which evaluates them as unmet.
 */
export function isUnlockConditionSatisfied(
  account: UnlockAccountState | null | undefined,
  city: CityState,
  condition: UnlockCondition,
  now: number = Date.now(),
): boolean {
  switch (condition.type) {
    case "city_level":
      return city.level >= condition.level
    case "population":
      return city.population >= condition.threshold
    case "airport_built":
      return airportComplete(city, now)
    case "airport_delivery_count":
      return airportDeliveries(city, condition.destinationId) >= condition.count
    case "region_owned":
      // A regional city "owns" its region by being that region's Satellite_City.
      return city.satelliteTheme === condition.regionId
    case "building_completed":
      return city.buildings.some((b) => b.type === condition.buildingId && b.status === "active")
    case "event_reward":
      return account?.eventRewardIds?.includes(condition.rewardId) ?? false
    case "mayors_pass_reward":
      return account?.mayorsPassRewardIds?.includes(condition.rewardId) ?? false
  }
}
