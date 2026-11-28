import { maxisManorAvailable, maxisManorStateOf, nextMaxisManorCost, performMaxisManorAction, type MaxisManorAction } from "../game/maxisManor"
import { loadCity } from "./cities"
import { withTransaction } from "./db"
import { mutateStore, placementErrorOutcome, storeFail, type MutationInput, type StoreOutcome } from "./store"

/**
 * Manor orchestration (Req 17.5, 17.9, 19.2 to 19.4). Mutations run through `mutateStore`, which locks the City row.
 * A city without a `maxisManor` field loads as the default locked state.
 */

/** Current Manor state (default when absent), availability and next cost. */
export async function getMaxisManor(accountId: string, clock: () => number = Date.now): Promise<StoreOutcome> {
  return withTransaction(async (client): Promise<StoreOutcome> => {
    const loaded = await loadCity(accountId, { db: client })
    if (!loaded.ok) return storeFail(loaded.error)
    const city = loaded.city.state
    return {
      ok: true,
      replayed: false,
      body: {
        city,
        cityVersion: loaded.city.version,
        serverTime: clock(),
        manor: maxisManorStateOf(city),
        available: maxisManorAvailable(city),
        nextCost: nextMaxisManorCost(maxisManorStateOf(city)),
      },
    }
  })
}

/** Applies one Manor action (build). */
export function maxisManorActionOp(input: MutationInput & { action: MaxisManorAction }): Promise<StoreOutcome> {
  return mutateStore(input, async (_db, stored, now) => {
    const r = performMaxisManorAction(stored.state, input.action, now, input.idempotencyKey)
    if (!r.ok) return placementErrorOutcome(r.error)
    return {
      ok: true,
      state: r.state,
      reason: `manor_${input.action.type}`,
      lines: [],
      audit: { type: `manor_${input.action.type}`, details: {} },
    }
  })
}
