// Epic Projects (buildit-parity-audit-remediation Req 16.2-16.10). Pure state transitions; data lives in epicProjects.catalogue.ts.
//
// Every function returns an ActionResult, honours the Idempotency_Key (a repeat returns the current state
// unchanged) and rejects without changing the city.
import { addCurrency, duplicateAction, withIdempotencyKey } from "./engine"
import { EPIC_PROJECTS, type EpicProjectDef, type EpicProjectStageDef } from "./epicProjects.catalogue"
import type { ActionResult, CityState, EpicProjectProgress, LedgerEntry, LedgerResource, PlacementError } from "./types"

export * from "./epicProjects.catalogue"

export const EPIC_PROJECT_BY_ID: ReadonlyMap<string, EpicProjectDef> = new Map(EPIC_PROJECTS.map((p) => [p.id, p]))

const LEDGER_LIMIT = 300

function fail(code: PlacementError["code"], message: string, extra: Partial<PlacementError> = {}): ActionResult {
  return { ok: false, error: { code, message, ...extra } }
}

/** Progress record of one project; undefined when never started. */
export function epicProgressOf(city: Pick<CityState, "epicProjects">, projectId: string): EpicProjectProgress | undefined {
  return city.epicProjects?.[projectId]
}

/** Required quantity of `itemId` in a stage (0 when not required). */
export function stageRequirement(stage: EpicProjectStageDef, itemId: string): number {
  return stage.materials[itemId] ?? 0
}

/** True when every material of the stage has reached its requirement. */
export function stageComplete(stage: EpicProjectStageDef, progress: Readonly<Record<string, number>>): boolean {
  return Object.entries(stage.materials).every(([id, need]) => (progress[id] ?? 0) >= need)
}

/** Starts an unlocked, not-yet-started project at stage 1 with progress 0 (Req 16.2, 16.3). */
export function startEpicProject(city: CityState, projectId: string, now = Date.now(), idempotencyKey?: string): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  const def = EPIC_PROJECT_BY_ID.get(projectId)
  if (!def) return fail("not_found", "Unknown Epic Project.")
  if (epicProgressOf(city, projectId)) return fail("invalid_state", "This Epic Project is already started.")
  if (city.level < def.unlockLevel) {
    return fail("locked", `Requires level ${def.unlockLevel}.`, {
      details: { requiredLevel: def.unlockLevel, currentLevel: city.level },
    })
  }
  const entry: EpicProjectProgress = { stage: 1, progress: {}, startedAt: now }
  return { ok: true, state: withIdempotencyKey({ ...city, epicProjects: { ...city.epicProjects, [projectId]: entry } }, idempotencyKey) }
}

/**
 * Contributes `quantity` of `itemId` to the active stage. Accepts min(requested, remaining), deducts and credits
 * that same amount in one step, and rejects fully when the inventory holds less than the accepted amount
 * (Req 16.4, 16.8, 16.9). Completing a stage activates the next; completing the last makes the reward claimable (16.5, 16.6).
 */
export function contributeToEpicProject(
  city: CityState,
  projectId: string,
  itemId: string,
  quantity: number,
  now = Date.now(),
  idempotencyKey?: string,
): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  const def = EPIC_PROJECT_BY_ID.get(projectId)
  if (!def) return fail("not_found", "Unknown Epic Project.")
  const progress = epicProgressOf(city, projectId)
  if (!progress) return fail("invalid_state", "This Epic Project is not started.")
  if (progress.completedAt !== undefined) return fail("invalid_state", "This Epic Project is already complete.")
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 999_999) {
    return fail("invalid_state", "Contribute a whole quantity between 1 and 999,999.")
  }
  const stageDef = def.stages[progress.stage - 1]
  if (!stageDef) return fail("invalid_state", "This Epic Project has no active stage.")
  const need = stageRequirement(stageDef, itemId)
  if (need === 0) return fail("invalid_state", "The active stage does not need that material.")
  const have = progress.progress[itemId] ?? 0
  const remaining = need - have
  if (remaining < 1) return fail("invalid_state", "The active stage already has enough of that material.")
  const accepted = Math.min(quantity, remaining)
  const inventory = city.inventory as Record<string, number | undefined>
  const held = inventory[itemId] ?? 0
  if (held < accepted) {
    return fail("unaffordable", "Not enough materials.", { details: { shortfall: accepted - held } })
  }
  const nextProgress = { ...progress.progress, [itemId]: have + accepted }
  let next: EpicProjectProgress = { ...progress, progress: nextProgress }
  if (stageComplete(stageDef, nextProgress)) {
    next =
      progress.stage >= def.stages.length
        ? { ...next, completedAt: now }
        : { ...next, stage: progress.stage + 1, progress: {} }
  }
  const entry: LedgerEntry = {
    id: `led-epic-${now.toString(36)}-${(city.ledger.length + 1).toString(36)}`,
    at: now,
    kind: "production_input",
    resource: itemId as LedgerResource,
    delta: -accepted,
    reason: `Epic Project ${projectId}`,
    balance: held - accepted,
    idempotencyKey,
  }
  const state: CityState = {
    ...city,
    inventory: { ...city.inventory, [itemId]: held - accepted },
    epicProjects: { ...city.epicProjects, [projectId]: next },
    ledger: [...city.ledger, entry].slice(-LEDGER_LIMIT),
  }
  return { ok: true, state: withIdempotencyKey(state, idempotencyKey) }
}

/** Claims the completion reward once (Req 16.6, 16.7). */
export function claimEpicProjectReward(city: CityState, projectId: string, now = Date.now(), idempotencyKey?: string): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  const def = EPIC_PROJECT_BY_ID.get(projectId)
  if (!def) return fail("not_found", "Unknown Epic Project.")
  const progress = epicProgressOf(city, projectId)
  if (!progress || progress.completedAt === undefined) return fail("not_reached", "The reward is not claimable yet.")
  if (progress.claimedAt !== undefined) return fail("already_claimed", "The reward is already claimed.")
  const { resource, amount } = def.reward
  let state: CityState
  if (resource === "simoleons" || resource === "cityCash") {
    state = addCurrency(city, resource, amount, `Epic Project ${projectId} reward`, now, idempotencyKey).state
  } else {
    const inventory = city.inventory as Record<string, number | undefined>
    state = { ...city, inventory: { ...city.inventory, [resource]: (inventory[resource] ?? 0) + amount } }
  }
  state = { ...state, epicProjects: { ...state.epicProjects, [projectId]: { ...progress, claimedAt: now } } }
  return { ok: true, state: withIdempotencyKey(state, idempotencyKey) }
}
