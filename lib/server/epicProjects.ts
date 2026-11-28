import { claimEpicProjectReward, contributeToEpicProject, EPIC_PROJECTS, startEpicProject } from "../game/epicProjects"
import { loadCity } from "./cities"
import { withTransaction } from "./db"
import { mutateStore, placementErrorOutcome, storeFail, type MutationInput, type StoreOutcome } from "./store"

/**
 * Epic Projects orchestration (Req 16.11, 16.12, 19.2 to 19.4). Every mutation runs through `mutateStore`,
 * which locks the City row, so concurrent contributions serialize and the second one sees the first one's progress.
 */

/** Current city (with `epicProjects` progress) and the project catalogue. */
export async function getEpicProjects(accountId: string, clock: () => number = Date.now): Promise<StoreOutcome> {
  return withTransaction(async (client): Promise<StoreOutcome> => {
    const loaded = await loadCity(accountId, { db: client })
    if (!loaded.ok) return storeFail(loaded.error)
    return {
      ok: true,
      replayed: false,
      body: { city: loaded.city.state, cityVersion: loaded.city.version, serverTime: clock(), projects: EPIC_PROJECTS },
    }
  })
}

/** Starts an unlocked project at stage 1. */
export function startEpicProjectOp(input: MutationInput & { projectId: string }): Promise<StoreOutcome> {
  return mutateStore(input, async (_db, stored, now) => {
    const r = startEpicProject(stored.state, input.projectId, now, input.idempotencyKey)
    if (!r.ok) return placementErrorOutcome(r.error)
    return {
      ok: true,
      state: r.state,
      reason: `epic_start:${input.projectId}`,
      lines: [],
      audit: { type: "epic_start", details: { projectId: input.projectId } },
    }
  })
}

/** Contributes materials to the active stage; accepted quantity is capped at what the stage still needs. */
export function contributeEpicProjectOp(input: MutationInput & { projectId: string; itemId: string; quantity: number }): Promise<StoreOutcome> {
  return mutateStore(input, async (_db, stored, now) => {
    const r = contributeToEpicProject(stored.state, input.projectId, input.itemId, input.quantity, now, input.idempotencyKey)
    if (!r.ok) return placementErrorOutcome(r.error)
    return {
      ok: true,
      state: r.state,
      reason: `epic_contribute:${input.projectId}`,
      lines: [],
      audit: { type: "epic_contribute", details: { projectId: input.projectId, itemId: input.itemId, requested: input.quantity } },
    }
  })
}

/** Claims the completion reward once. */
export function claimEpicProjectOp(input: MutationInput & { projectId: string }): Promise<StoreOutcome> {
  return mutateStore(input, async (_db, stored, now) => {
    const r = claimEpicProjectReward(stored.state, input.projectId, now, input.idempotencyKey)
    if (!r.ok) return placementErrorOutcome(r.error)
    return {
      ok: true,
      state: r.state,
      reason: `epic_claim:${input.projectId}`,
      lines: [],
      audit: { type: "epic_claim", details: { projectId: input.projectId } },
    }
  })
}
