/**
 * Epic Projects catalogue (buildit-parity Epic Projects rebuild).
 *
 * Replaces the earlier fake "material project" model. The real system
 * (EA Help "Epic Projects" + SimCity BuildIt wiki, retrieved 2026-11-29):
 *
 * - The Department of Epic Projects is a Government-Services building,
 *   unlocked at city level 16 and free to build.
 * - Epic Projects start at city level 24, one at a time, and last at most
 *   24 hours.
 * - A winged golden helmet appears on a fully upgraded residential zone that
 *   is covered by an Epic-capable Specialization (Education, Transportation,
 *   Beach, Entertainment, Mountain, Gambling, Landmarks, Space; Parks cannot
 *   produce Epic Buildings). This build has no Beach/Mountain/Space
 *   Specialization categories, so only the five listed below qualify.
 * - The first project in each Specialization costs 1,000 Simoleons; later
 *   projects in the same Specialization cost more.
 * - During the project, Specialization buildings offer Epic Tasks that ask
 *   for a small quantity of one item and pay Epic Points. Tiers:
 *   Turtle 40, Llama 100, Cheetah 200 (Cheetah ends the project early).
 * - On Upgrade the zone becomes an Epic Building holding ~31% more
 *   population (2,411 vs 1,836) and producing daily Shop Speed-Up Token
 *   Parts matching the reached tier.
 * - After a project there is a cooldown before another can start.
 *
 * Values without a published source are approximations and are recorded as
 * `unsourced` in docs/parity-sources.md.
 */

// ---- sourced values ----

/** City level that unlocks the Department of Epic Projects (sourced). */
export const EPIC_DEPARTMENT_UNLOCK_LEVEL = 16
/** City level required to start an Epic Project (sourced). */
export const EPIC_PROJECT_UNLOCK_LEVEL = 24
/** Maximum project duration (sourced: "no longer than 24 hours"). */
export const EPIC_PROJECT_DURATION_MS = 24 * 60 * 60_000
/** Epic Building population multiplier over the finished zone (sourced: +31%). */
export const EPIC_POPULATION_MULTIPLIER = 1.31
/** Simoleons for the first project in each Specialization (sourced). */
export const EPIC_FIRST_START_COST = 1_000
/** Simoleons added to the start cost per previous project in the same Specialization (UNSOURCED). */
export const EPIC_REPEAT_START_COST_STEP = 500
/** Cooldown after a finished project before another can start (UNSOURCED: "a cooldown", length not published). */
export const EPIC_COOLDOWN_MS = 24 * 60 * 60_000
/** Daily period between Speed-Up Token Part drops on an Epic Building (sourced: daily). */
export const EPIC_TOKEN_PERIOD_MS = 24 * 60 * 60_000

/**
 * Specialization ids whose buildings can cover an Epic-capable zone and
 * offer Epic Tasks. Sourced list minus Beach, Mountain and Space, which this
 * build does not implement.
 */
export const EPIC_CAPABLE_SPECIALIZATIONS = [
  "education",
  "transportation",
  "entertainment",
  "gambling",
  "landmarks",
] as const
export type EpicCapableSpecializationId = (typeof EPIC_CAPABLE_SPECIALIZATIONS)[number]

/** Project tiers in order; `pointsRequired` is cumulative Epic Points to reach the tier. */
export const EPIC_TIERS = [
  { id: "turtle", name: "Turtle", pointsRequired: 40, tokenItemId: "epic_turtle_part" },
  { id: "llama", name: "Llama", pointsRequired: 100, tokenItemId: "epic_llama_part" },
  { id: "cheetah", name: "Cheetah", pointsRequired: 200, tokenItemId: "epic_cheetah_part" },
] as const
export type EpicTierId = (typeof EPIC_TIERS)[number]["id"]

// ---- approximations (unsourced) ----

/** Hat relocation fee for the first EPIC_HAT_MOVE_FULL_PRICE_MOVES moves (UNSOURCED: published as rising 120 then 80). */
export const EPIC_HAT_MOVE_COST_EARLY = 120
/** Hat relocation fee after the early moves (UNSOURCED). */
export const EPIC_HAT_MOVE_COST_LATE = 80
/** Number of hat moves charged at the early fee (UNSOURCED). */
export const EPIC_HAT_MOVE_FULL_PRICE_MOVES = 12
/** Epic Tasks generated per covering Specialization building (UNSOURCED). */
export const EPIC_TASKS_PER_BUILDING = 6
/** Epic Task item quantity bounds (sources disagree between 1-5 and 1-6; UNSOURCED). */
export const EPIC_TASK_QTY_MIN = 1
export const EPIC_TASK_QTY_MAX = 5
/** Epic Points a task pays, derived from the offering building's cost (UNSOURCED). */
export const EPIC_TASK_POINTS_MIN = 1
export const EPIC_TASK_POINTS_MAX = 6
