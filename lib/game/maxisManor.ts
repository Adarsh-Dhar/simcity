// Manor (buildit-parity-audit-remediation Req 17.3-17.7). Pure state transitions; data lives in maxisManor.catalogue.ts.
//
// Unlocked at MAXIS_MANOR_UNLOCK_LEVEL with a completed Vu Tower. "SimCash" is the `cityCash` currency.
// The catalogue gives costs for the first four manors only; later manors reuse the last listed cost (unsourced placeholder).
// Rejections never change the city and name the offending input in the message.
import { duplicateAction, spendCurrency, withIdempotencyKey } from "./engine"
import {
  MAXIS_MANOR_MAX_COUNT,
  MAXIS_MANOR_REQUIRED_BUILDING,
  MAXIS_MANOR_SIMCASH_COSTS,
  MAXIS_MANOR_UNLOCK_LEVEL,
} from "./maxisManor.catalogue"
import type { ActionResult, CityState, MaxisManorState, PlacementError } from "./types"
export * from "./maxisManor.catalogue"

/** Default (locked, none built) state used when a city has no `maxisManor` field. */
export const EMPTY_MAXIS_MANOR: MaxisManorState = { level: 0 }

export type MaxisManorAction = { type: "build" }

function fail(code: PlacementError["code"], message: string, extra: Partial<PlacementError> = {}): ActionResult {
  return { ok: false, error: { code, message, ...extra } }
}

export function maxisManorStateOf(city: Pick<CityState, "maxisManor">): MaxisManorState {
  return city.maxisManor ?? EMPTY_MAXIS_MANOR
}

/** True when the player level and a completed Vu Tower meet the unlock condition (Req 17.3). */
export function maxisManorAvailable(city: Pick<CityState, "level" | "buildings">): boolean {
  return (
    city.level >= MAXIS_MANOR_UNLOCK_LEVEL &&
    city.buildings.some((b) => b.type === MAXIS_MANOR_REQUIRED_BUILDING && b.status === "active")
  )
}

/** SimCash cost of the next manor, or null when the maximum count is reached. */
export function nextMaxisManorCost(state: MaxisManorState): number | null {
  if (state.level >= MAXIS_MANOR_MAX_COUNT) return null
  return MAXIS_MANOR_SIMCASH_COSTS[Math.min(state.level, MAXIS_MANOR_SIMCASH_COSTS.length - 1)]
}

/** Validates and applies one Manor action, once per idempotency key (Req 17.4-17.7). */
export function performMaxisManorAction(
  city: CityState,
  action: MaxisManorAction,
  now = Date.now(),
  idempotencyKey?: string,
): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  if (typeof action !== "object" || action === null || action.type !== "build") {
    return fail("invalid_state", "Invalid input 'action': expected an action of type 'build'.")
  }
  if (!maxisManorAvailable(city)) {
    return fail("locked", `Manor is locked. Requires level ${MAXIS_MANOR_UNLOCK_LEVEL} and a completed Vu Tower.`, {
      details: { requiredLevel: MAXIS_MANOR_UNLOCK_LEVEL, currentLevel: city.level },
    })
  }
  const current = maxisManorStateOf(city)
  const cost = nextMaxisManorCost(current)
  if (cost === null) {
    return fail("limit_reached", `Invalid input 'level': at most ${MAXIS_MANOR_MAX_COUNT} Manors can be built.`)
  }
  if (city.cityCash < cost) {
    return fail("unaffordable", "Missing input 'cityCash': not enough SimCash.", { details: { shortfall: cost - city.cityCash } })
  }
  const paid = spendCurrency(city, "cityCash", cost, "construction_cost", "Build Manor", now, idempotencyKey)
  if (!paid.ok) return { ok: false, error: paid.error }
  const maxisManor: MaxisManorState = { level: current.level + 1, unlockedAt: current.unlockedAt ?? now }
  return { ok: true, state: withIdempotencyKey({ ...paid.state, maxisManor }, idempotencyKey) }
}
