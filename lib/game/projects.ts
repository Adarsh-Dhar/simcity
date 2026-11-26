/**
 * Regional_Project contribution logic (Req 22.1-22.5, 22.8, 22.9). Pure: no
 * I/O and no clock, so the server and property tests share it.
 */

export const PROJECT_MAX_ACTIVE = 3
export const PROJECT_MIN_ITEM_TYPES = 1
export const PROJECT_MAX_ITEM_TYPES = 10
export const PROJECT_MIN_QUANTITY = 1
export const PROJECT_MAX_QUANTITY = 999_999

export interface ProjectReward {
  /** Total Simoleons shared among contributors in proportion to their contribution. */
  simoleons: number
  /** Every contributor receives at least this many Simoleons. */
  minimum: number
}

export interface ProjectProgress {
  /** itemId -> required quantity. */
  required: Record<string, number>
  /** itemId -> total contributed quantity. */
  contributed: Record<string, number>
  /** accountId -> itemId -> contributed quantity. */
  contributors: Record<string, Record<string, number>>
}

export type ContributionError = "invalid_quantity" | "item_not_required" | "project_inactive" | "insufficient_input"

export type ContributionResult =
  | { ok: true; accepted: number; project: ProjectProgress }
  | { ok: false; error: ContributionError }

/** True when `required` has 1-10 item types, each with an integer quantity of 1-999,999 (Req 22.1). */
export function isValidRequirement(required: Record<string, number>): boolean {
  const entries = Object.entries(required)
  if (entries.length < PROJECT_MIN_ITEM_TYPES || entries.length > PROJECT_MAX_ITEM_TYPES) return false
  return entries.every(
    ([id, q]) => id.length > 0 && Number.isInteger(q) && q >= PROJECT_MIN_QUANTITY && q <= PROJECT_MAX_QUANTITY,
  )
}

export function remainingQuantity(p: ProjectProgress, itemId: string): number {
  return Math.max(0, (p.required[itemId] ?? 0) - (p.contributed[itemId] ?? 0))
}

export function isProjectComplete(p: ProjectProgress): boolean {
  const ids = Object.keys(p.required)
  return ids.length > 0 && ids.every((id) => (p.contributed[id] ?? 0) >= p.required[id])
}

/**
 * Applies one contribution. The accepted quantity is clamped to the remaining
 * required quantity (Req 22.3). A rejected contribution returns no project, so
 * callers leave the Inventory and project unchanged (Req 22.4).
 */
export function applyContribution(
  project: ProjectProgress,
  accountId: string,
  itemId: string,
  quantity: number,
  held: number,
  active = true,
): ContributionResult {
  if (!active) return { ok: false, error: "project_inactive" }
  if (!Number.isInteger(quantity) || quantity < 1) return { ok: false, error: "invalid_quantity" }
  if (!Object.prototype.hasOwnProperty.call(project.required, itemId)) return { ok: false, error: "item_not_required" }
  if (!(held >= quantity)) return { ok: false, error: "insufficient_input" }
  const accepted = Math.min(quantity, remainingQuantity(project, itemId))
  if (accepted <= 0) return { ok: false, error: "invalid_quantity" }
  const mine = project.contributors[accountId] ?? {}
  return {
    ok: true,
    accepted,
    project: {
      required: project.required,
      contributed: { ...project.contributed, [itemId]: (project.contributed[itemId] ?? 0) + accepted },
      contributors: { ...project.contributors, [accountId]: { ...mine, [itemId]: (mine[itemId] ?? 0) + accepted } },
    },
  }
}

export const contributorTotal = (items: Record<string, number>): number =>
  Object.values(items).reduce((n, q) => n + q, 0)

/**
 * Reward per contributor: floor(simoleons * share) where share is the
 * contributor's part of the total contributed quantity, never below the
 * minimum reward (Req 22.5).
 */
export function computeRewards(
  contributors: Record<string, Record<string, number>>,
  reward: ProjectReward,
): Record<string, number> {
  const totals = Object.entries(contributors).map(([id, items]) => [id, contributorTotal(items)] as const)
  const sum = totals.reduce((n, [, q]) => n + q, 0)
  const out: Record<string, number> = {}
  for (const [id, q] of totals) {
    const share = sum > 0 ? Math.floor((reward.simoleons * q) / sum) : 0
    out[id] = Math.max(reward.minimum, share)
  }
  return out
}
