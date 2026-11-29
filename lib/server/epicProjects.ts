import {
  collectEpicTokens,
  completeEpicTask,
  epicEligibleTargets,
  epicDepartmentBuilt,
  epicHatMoveCost,
  epicStartCost,
  epicTierForPoints,
  selectEpicTarget,
  startEpicProject,
  upgradeEpicProject,
} from "../game/epicProjects"
import { EPIC_COOLDOWN_MS, EPIC_PROJECT_DURATION_MS, EPIC_TIERS } from "../game/epicProjects.catalogue"
import { loadCity } from "./cities"
import { withTransaction } from "./db"
import { mutateStore, placementErrorOutcome, storeFail, type MutationInput, type StoreOutcome } from "./store"

/**
 * Epic Projects orchestration (Epic Projects rebuild). Every mutation runs
 * through `mutateStore`, which locks the City row, so concurrent actions
 * serialize.
 */

export interface EpicProjectsView {
  departmentBuilt: boolean
  eligibleTargets: { buildingId: string; specializationIds: string[] }[]
  selection: { buildingId: string; specializationId: string; moves: number } | null
  hatMoveCost: number | null
  project: {
    buildingId: string
    specializationId: string
    startedAt: number
    endsAt: number
    points: number
    tier: number
    finishedAt?: number
    upgradedAt?: number
    tasks: {
      id: string
      buildingId: string
      specializationId: string
      itemId: string
      quantity: number
      points: number
      completedAt?: number
    }[]
  } | null
  cooldownUntil: number | null
  specializationStarts: Record<string, number>
  tiers: readonly { id: string; name: string; pointsRequired: number }[]
  epicBuildings: {
    buildingId: string
    tier: number
    specializationId: string
    pendingParts: Record<string, number>
    tokenItemIds: Record<string, string>
  }[]
}

function epicView(city: import("../game/types").CityState): EpicProjectsView {
  const epic = city.epic
  const project = epic?.project
  const active = project && project.upgradedAt === undefined ? project : null
  return {
    departmentBuilt: epicDepartmentBuilt(city),
    eligibleTargets: epicEligibleTargets(city),
    selection: epic?.selection ?? null,
    hatMoveCost: epic?.selection ? epicHatMoveCost(epic.selection.moves) : null,
    project: active
      ? {
          buildingId: active.buildingId,
          specializationId: active.specializationId,
          startedAt: active.startedAt,
          endsAt: active.endsAt,
          points: active.points,
          tier: active.tier,
          finishedAt: active.finishedAt,
          upgradedAt: active.upgradedAt,
          tasks: active.tasks,
        }
      : null,
    cooldownUntil: epic?.cooldownUntil ?? null,
    specializationStarts: epic?.specializationStarts ?? {},
    tiers: EPIC_TIERS.map((t) => ({ id: t.id, name: t.name, pointsRequired: t.pointsRequired })),
    epicBuildings: city.buildings
      .filter((b) => b.epic)
      .map((b) => ({
        buildingId: b.id,
        tier: b.epic!.tier,
        specializationId: b.epic!.specializationId,
        pendingParts: { ...(b.epic!.pendingParts as Record<string, number>) },
        tokenItemIds: Object.fromEntries(EPIC_TIERS.map((t) => [t.id, t.tokenItemId])),
      })),
  }
}

/** Current city plus the Epic Projects view (eligibility, project, epic buildings). */
export async function getEpicProjects(accountId: string, clock: () => number = Date.now): Promise<StoreOutcome> {
  return withTransaction(async (client): Promise<StoreOutcome> => {
    const loaded = await loadCity(accountId, { db: client })
    if (!loaded.ok) return storeFail(loaded.error)
    return {
      ok: true,
      replayed: false,
      body: {
        city: loaded.city.state,
        cityVersion: loaded.city.version,
        serverTime: clock(),
        epic: epicView(loaded.city.state),
        durationMs: EPIC_PROJECT_DURATION_MS,
        cooldownMs: EPIC_COOLDOWN_MS,
      },
    }
  })
}

/** Places or moves the winged helmet onto an eligible zone (charges the move fee). */
export function selectEpicTargetOp(
  input: MutationInput & { buildingId: string; specializationId: string },
): Promise<StoreOutcome> {
  return mutateStore(input, async (_db, stored, now) => {
    const r = selectEpicTarget(stored.state, input.buildingId, input.specializationId, now, input.idempotencyKey)
    if (!r.ok) return placementErrorOutcome(r.error)
    return {
      ok: true,
      state: r.state,
      reason: `epic_select:${input.buildingId}`,
      lines: [],
      audit: { type: "epic_select", details: { buildingId: input.buildingId, specializationId: input.specializationId } },
    }
  })
}

/** Starts the Epic Project on the chosen zone; charges the per-Specialization start cost. */
export function startEpicProjectOp(
  input: MutationInput & { buildingId: string; specializationId: string },
): Promise<StoreOutcome> {
  return mutateStore(input, async (_db, stored, now) => {
    const r = startEpicProject(stored.state, input.buildingId, input.specializationId, now, input.idempotencyKey)
    if (!r.ok) return placementErrorOutcome(r.error)
    return {
      ok: true,
      state: r.state,
      reason: `epic_start:${input.buildingId}`,
      lines: [],
      audit: {
        type: "epic_start",
        details: { buildingId: input.buildingId, specializationId: input.specializationId },
      },
    }
  })
}

/** Completes one Epic Task: deducts the item and awards Epic Points. */
export function completeEpicTaskOp(input: MutationInput & { taskId: string }): Promise<StoreOutcome> {
  return mutateStore(input, async (_db, stored, now) => {
    const r = completeEpicTask(stored.state, input.taskId, now, input.idempotencyKey)
    if (!r.ok) return placementErrorOutcome(r.error)
    return {
      ok: true,
      state: r.state,
      reason: `epic_task:${input.taskId}`,
      lines: [],
      audit: { type: "epic_task", details: { taskId: input.taskId } },
    }
  })
}

/** Upgrades the finished project: converts the zone into an Epic Building. */
export function upgradeEpicProjectOp(input: MutationInput): Promise<StoreOutcome> {
  return mutateStore(input, async (_db, stored, now) => {
    const r = upgradeEpicProject(stored.state, now, input.idempotencyKey)
    if (!r.ok) return placementErrorOutcome(r.error)
    return {
      ok: true,
      state: r.state,
      reason: "epic_upgrade",
      lines: [],
      audit: { type: "epic_upgrade", details: {} },
    }
  })
}

/** Collects pending Speed-Up Token Parts from an Epic Building. */
export function collectEpicTokensOp(input: MutationInput & { buildingId: string }): Promise<StoreOutcome> {
  return mutateStore(input, async (_db, stored, now) => {
    const r = collectEpicTokens(stored.state, input.buildingId, now, input.idempotencyKey)
    if (!r.ok) return placementErrorOutcome(r.error)
    return {
      ok: true,
      state: r.state,
      reason: `epic_collect:${input.buildingId}`,
      lines: [],
      audit: { type: "epic_collect", details: { buildingId: input.buildingId } },
    }
  })
}

export { epicStartCost, epicTierForPoints }
