// Contest of Mayors assignment catalogue and counts as data (buildit-mechanics-parity-rebuild task 6.1, Req 10.1, 10.11).
// Every numeric value here has a row in docs/parity-sources.md. The category list and the existence of
// weekly assignments, choices and rerolls come from the SimCity BuildIt wiki; durations, targets, points,
// counts and caps are not published and are recorded there as unsourced.

/** Task categories named by https://simcity-buildit.fandom.com/wiki/Contest_of_Mayors_Task_list . */
export type ContestTaskCategory =
  | "produce_collect"
  | "upgrade"
  | "war"
  | "vu_tower"
  | "delivery"
  | "expand"
  | "earn"
  | "export_trade"
  | "design_challenge"
  | "train"
  | "festival"

/** A reward other than Contest and Pass points. */
export interface ContestReward {
  readonly kind: "festivalTokens"
  readonly amount: number
}

/** Which player actions advance an assignment. `category` maps onto the Action kinds in the server layer. */
export interface ActionMatcher {
  readonly category: ContestTaskCategory
}

export interface AssignmentDef {
  readonly id: string
  readonly name: string
  readonly festival?: boolean
  /** Time the player has to reach `target` after picking the choice. */
  readonly durationMs: number
  readonly target: number
  /** Contest points credited on completion. */
  readonly points: number
  /** Mayor's Pass points credited on completion (subject to the weekly Pass cap); unsourced, 2,000 times the former scale (task 15.1). */
  readonly passPoints: number
  readonly rewards: readonly ContestReward[]
  readonly qualifyingAction: ActionMatcher
}

const HOUR = 60 * 60 * 1000

const std = (
  id: string,
  name: string,
  category: ContestTaskCategory,
  hours: number,
  target: number,
  points: number,
  passPoints: number,
): AssignmentDef => ({ id, name, durationMs: hours * HOUR, target, points, passPoints, rewards: [], qualifyingAction: { category } })

const fest = (id: string, name: string, hours: number, target: number, points: number, passPoints: number): AssignmentDef => ({
  id,
  name,
  festival: true,
  durationMs: hours * HOUR,
  target,
  points,
  passPoints,
  rewards: [{ kind: "festivalTokens", amount: FESTIVAL_ASSIGNMENT_TOKENS }],
  qualifyingAction: { category: "festival" },
})

/** Festival_Tokens credited by each festival assignment on completion (unsourced). */
export const FESTIVAL_ASSIGNMENT_TOKENS = 5

/** Assignments offered all year. */
export const STANDARD_ASSIGNMENTS: readonly AssignmentDef[] = [
  std("produce_items", "Produce Items", "produce_collect", 24, 40, 10, 40_000),
  std("collect_income", "Collect Income", "produce_collect", 24, 20, 10, 40_000),
  std("upgrade_buildings", "Upgrade Buildings", "upgrade", 48, 4, 12, 40_000),
  std("upgrade_residential", "Upgrade Residential Buildings", "upgrade", 48, 6, 12, 40_000),
  std("win_wars", "Win City Wars Attacks", "war", 48, 3, 15, 50_000),
  std("launch_vu_disasters", "Launch Dr. Vu Disasters", "vu_tower", 48, 2, 15, 50_000),
  std("earn_vu_points", "Earn Vu Points", "vu_tower", 48, 60, 12, 40_000),
  std("complete_deliveries", "Complete Deliveries", "delivery", 24, 6, 14, 40_000),
  std("send_trains", "Send Trains", "train", 24, 4, 14, 40_000),
  std("expand_land", "Expand Land", "expand", 72, 2, 12, 40_000),
  std("expand_storage", "Expand Storage", "expand", 48, 5, 10, 30_000),
  std("earn_simoleons", "Earn Simoleons", "earn", 24, 20_000, 10, 30_000),
  std("trade_market", "Trade on the Market", "export_trade", 24, 8, 10, 30_000),
  std("ship_orders", "Ship Orders", "export_trade", 24, 10, 15, 50_000),
  std("finish_design_challenges", "Finish Design Challenges", "design_challenge", 48, 3, 12, 40_000),
]

/** Festival of Lights assignments (original names). Offered only while the Festival_Season is active. */
export const FESTIVAL_ASSIGNMENTS: readonly AssignmentDef[] = [
  fest("light_lanterns", "Light Lanterns", 48, 12, 12, 40_000),
  fest("host_glow_parade", "Host a Glow Parade", 48, 3, 15, 50_000),
  fest("decorate_canals", "Decorate the Canals", 48, 6, 12, 40_000),
  fest("visit_harbor_lights", "Visit Harbor Lights", 24, 10, 10, 30_000),
]

export const ASSIGNMENT_CATALOGUE: readonly AssignmentDef[] = [...STANDARD_ASSIGNMENTS, ...FESTIVAL_ASSIGNMENTS]

export const FESTIVAL_ASSIGNMENT_IDS: ReadonlySet<string> = new Set(FESTIVAL_ASSIGNMENTS.map((a) => a.id))

const BY_ID: ReadonlyMap<string, AssignmentDef> = new Map(ASSIGNMENT_CATALOGUE.map((a) => [a.id, a]))

export function assignmentDefById(id: string): AssignmentDef | undefined {
  return BY_ID.get(id)
}

/** Assignment slots per Contest_Week (matches `CONTEST.assignmentsPerWeek`). */
export const ASSIGNMENT_SLOTS = 5
/** Assignment_Choices offered per slot outside the festival (unsourced). */
export const STANDARD_CHOICES_PER_SLOT = 3
/** Assignment_Choices offered per slot during the festival; must exceed the standard count (Req 11.3, unsourced). */
export const FESTIVAL_CHOICES_PER_SLOT = 4
/** Rerolls per Contest_Week outside the festival (unsourced). */
export const STANDARD_REROLLS_PER_WEEK = 2
/** Simoleons charged for each Reroll (unsourced). */
export const REROLL_COST_SIMOLEONS = 500
/** Festival Rerolls are exactly this multiple of the standard count (Req 11.4). */
export const FESTIVAL_REROLL_MULTIPLIER = 2
/** Contest points a player can earn from assignments in one Contest_Week (unsourced). */
export const WEEKLY_CONTEST_POINT_CAP = 1000

/** Mayors per League group in the published promotion and demotion tables. */
export const LEAGUE_GROUP_SIZE = 100
/**
 * Promotion positions per League (top N of `LEAGUE_GROUP_SIZE`), by league index 0 to 5: Neighborhood 1-30,
 * Suburban 1-30, Town 1-20, City 1-20, Metropolis 1-10, Megalopolis none (sourced, Contest of Mayors wiki page).
 */
export const LEAGUE_PROMOTION_POSITIONS: readonly number[] = [30, 30, 20, 20, 10, 0]
/**
 * Demotion positions per League (bottom N of `LEAGUE_GROUP_SIZE`), by league index 0 to 5: Neighborhood none,
 * every other League positions 81-100 (sourced, Contest of Mayors wiki page).
 */
export const LEAGUE_DEMOTION_POSITIONS: readonly number[] = [0, 20, 20, 20, 20, 20]

/** Weekly League reward by league index 0 to 5 (unsourced). */
export const LEAGUE_REWARD_TABLE: readonly number[] = [100, 200, 300, 400, 500, 600]
