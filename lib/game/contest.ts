// Weekly Assignments and Contest of Mayors (buildit-parity-gap-closure M5, Req 9). Pure module; no DB.

import { addPassPoints, type PassProgress } from "./mayorsPass"
import { CONTEST } from "./tuning"
import { rngFor } from "./rng"
import { FESTIVAL_SEASON } from "./festival.catalogue"
import {
  ASSIGNMENT_CATALOGUE,
  FESTIVAL_ASSIGNMENT_IDS,
  FESTIVAL_CHOICES_PER_SLOT,
  FESTIVAL_REROLL_MULTIPLIER,
  LEAGUE_REWARD_TABLE,
  STANDARD_ASSIGNMENTS,
  STANDARD_CHOICES_PER_SLOT,
  STANDARD_REROLLS_PER_WEEK,
  FESTIVAL_ASSIGNMENTS,
  WEEKLY_CONTEST_POINT_CAP,
  assignmentDefById,
  LEAGUE_DEMOTION_POSITIONS,
  LEAGUE_GROUP_SIZE,
  LEAGUE_PROMOTION_POSITIONS,
  type AssignmentDef,
} from "./contest.catalogue"

const DAY_MS = 24 * 60 * 60 * 1000
export const CONTEST_WEEK_MS = 7 * DAY_MS
/** Contest_Week 0 starts on Monday 1970-01-05 00:00 UTC. All weeks share this epoch and length. */
export const CONTEST_EPOCH_MS = 4 * DAY_MS

export const MIN_LEAGUE = 0
export const MAX_LEAGUE = CONTEST.leagueCount - 1


export { ASSIGNMENT_CATALOGUE, FESTIVAL_ASSIGNMENT_IDS, WEEKLY_CONTEST_POINT_CAP, assignmentDefById }
export type { AssignmentDef }

/** A flattened assignment used for claims. Built from an `AssignmentDef`. */
export interface Assignment {
  readonly templateId: string
  readonly name: string
  readonly target: number
  readonly contestPoints: number
  readonly passPoints: number
}

/** Contest_Week index containing `now`. */
export function weekIndexAt(now: number): number {
  return Math.floor((now - CONTEST_EPOCH_MS) / CONTEST_WEEK_MS)
}

/** Window of a Contest_Week; endsAt(n) === startsAt(n + 1) by construction. */
export function weekWindow(weekIndex: number): { startsAt: number; endsAt: number } {
  return {
    startsAt: CONTEST_EPOCH_MS + weekIndex * CONTEST_WEEK_MS,
    endsAt: CONTEST_EPOCH_MS + (weekIndex + 1) * CONTEST_WEEK_MS,
  }
}

function clampLeague(league: number): number {
  return Math.min(MAX_LEAGUE, Math.max(MIN_LEAGUE, Math.trunc(league)))
}

export function choicesPerSlot(festivalActive: boolean): number {
  return festivalActive ? FESTIVAL_CHOICES_PER_SLOT : STANDARD_CHOICES_PER_SLOT
}

export function rerollsPerWeek(festivalActive: boolean): number {
  return festivalActive ? STANDARD_REROLLS_PER_WEEK * FESTIVAL_REROLL_MULTIPLIER : STANDARD_REROLLS_PER_WEEK
}

/**
 * Whether Contest_Week `weekIndex` uses festival choices and rerolls: true while its window overlaps the
 * Festival_Season, so a week in which the season ends keeps festival choices and the standard set applies from
 * the next week start (Req 11.2, 11.5).
 */
export function festivalActiveForWeek(weekIndex: number): boolean {
  const { startsAt, endsAt } = weekWindow(weekIndex)
  return startsAt < FESTIVAL_SEASON.endUtc && endsAt > FESTIVAL_SEASON.startUtc
}
/**
 * Remaining Rerolls when the Festival_Season ends mid-week: max(0, min(remaining, standard - used)) (Req 11.7).
 */
export function clampRerollsAtSeasonEnd(remaining: number, used: number): number {
  const r = Number.isFinite(remaining) ? Math.floor(remaining) : 0
  const u = Number.isFinite(used) ? Math.max(0, Math.floor(used)) : 0
  return Math.max(0, Math.min(r, STANDARD_REROLLS_PER_WEEK - u))
}
function shuffled<T>(items: readonly T[], rng: () => number): T[] {
  const out = items.slice()
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    const tmp = out[i]
    out[i] = out[j]
    out[j] = tmp
  }
  return out
}

function drawChoices(weekIndex: number, league: number, slotIndex: number, festivalActive: boolean, generation: number, exclude: ReadonlySet<string>): AssignmentDef[] {
  const rng = rngFor(`contest-choices|${weekIndex}|${league}|${slotIndex}|${generation}|${festivalActive ? "f" : "s"}`)
  const count = choicesPerSlot(festivalActive)
  const picked: AssignmentDef[] = []
  if (festivalActive) {
    const fest = shuffled(FESTIVAL_ASSIGNMENTS.filter((d) => !exclude.has(d.id)), rng)
    if (fest.length > 0) picked.push(fest[0])
  }
  for (const d of shuffled(STANDARD_ASSIGNMENTS.filter((d) => !exclude.has(d.id)), rng)) {
    if (picked.length >= count) break
    picked.push(d)
  }
  return shuffled(picked, rng)
}

/**
 * Assignment_Choices for one slot: a pure function of (weekIndex, league, slotIndex, festivalActive, generation)
 * (Req 10.10). Generation 0 is the initial offer; each Reroll moves to the next generation, which never repeats
 * an assignment from the generation before it (Req 10.6). While the festival is active every set contains at
 * least one festival assignment (Req 11.2); otherwise none does (Req 11.5).
 */
export function assignmentChoicesForSlot(
  weekIndex: number,
  league: number,
  slotIndex: number,
  festivalActive: boolean,
  generation = 0,
): readonly AssignmentDef[] {
  const lg = clampLeague(league)
  const gens = Math.max(0, Math.trunc(generation))
  let previous: ReadonlySet<string> = new Set()
  let result: AssignmentDef[] = []
  for (let g = 0; g <= gens; g++) {
    result = drawChoices(weekIndex, lg, slotIndex, festivalActive, g, previous)
    previous = new Set(result.map((d) => d.id))
  }
  return result
}

export type SlotStatus = "offered" | "active" | "completed" | "failed"

/** State of one assignment slot in one Contest_Week. */
export interface ContestSlotState {
  readonly weekIndex: number
  readonly league: number
  readonly slotIndex: number
  readonly festivalActive: boolean
  /** Number of Rerolls used on this slot; selects the choice set. */
  readonly generation: number
  /** Ids of the offered choices. */
  readonly offered: readonly string[]
  readonly status: SlotStatus
  readonly pickedId?: string
  readonly startedAt?: number
  readonly endsAt?: number
  readonly target?: number
  /** Progress of the picked assignment. Kept when the timer ends. */
  readonly progress: number
}

export interface SlotError {
  readonly error: "choice_not_offered" | "slot_already_picked" | "no_rerolls_remaining" | "slot_completed" | "unknown_assignment"
  readonly remainingRerolls?: number
}

export function initialSlotState(weekIndex: number, league: number, slotIndex: number, festivalActive: boolean): ContestSlotState {
  return {
    weekIndex,
    league: clampLeague(league),
    slotIndex,
    festivalActive,
    generation: 0,
    offered: assignmentChoicesForSlot(weekIndex, league, slotIndex, festivalActive, 0).map((d) => d.id),
    status: "offered",
    progress: 0,
  }
}

/**
 * Picks an offered choice: starts the timer with the assignment's duration and sets progress to 0 (Req 10.3).
 * Rejects a pick on a slot that already holds a picked choice, or a choice outside the offered set (Req 10.4).
 * A failed slot is free again and accepts a new pick (unsourced rule, see docs/parity-sources.md).
 */
export function pickAssignmentChoice(state: ContestSlotState, choiceId: string, now: number): ContestSlotState | SlotError {
  if (state.status === "active" || state.status === "completed") return { error: "slot_already_picked" }
  if (!state.offered.includes(choiceId)) return { error: "choice_not_offered" }
  const def = assignmentDefById(choiceId)
  if (!def) return { error: "unknown_assignment" }
  return { ...state, status: "active", pickedId: def.id, startedAt: now, endsAt: now + def.durationMs, target: def.target, progress: 0 }
}

/** Marks an active slot failed once its timer has ended. Progress at timer end is kept; nothing is awarded (Req 10.5). */
export function expireSlot(state: ContestSlotState, now: number): ContestSlotState {
  if (state.status !== "active" || state.endsAt === undefined || now < state.endsAt) return state
  return { ...state, status: "failed" }
}

/**
 * Adds progress from a qualifying action. The timer is checked first: at or after `endsAt` the slot fails and the
 * amount is ignored. Reaching the target before the timer ends completes the slot (Req 10.3, 10.5, 10.8).
 */
export function advanceSlotProgress(state: ContestSlotState, amount: number, now: number): ContestSlotState {
  if (state.status !== "active") return state
  const expired = expireSlot(state, now)
  if (expired.status !== "active") return expired
  if (!Number.isFinite(amount) || amount <= 0) return state
  const progress = state.progress + Math.floor(amount)
  return progress >= (state.target ?? Infinity) ? { ...state, progress, status: "completed" } : { ...state, progress }
}

/**
 * Rerolls a slot that is not completed: a new choice set replaces the old one, the picked choice and its timer are
 * cleared, and the remaining count drops by exactly 1 (Req 10.6). With 0 remaining the request is rejected and
 * nothing changes (Req 10.7).
 */
export function reroll(
  state: ContestSlotState,
  remainingRerolls: number,
): { state: ContestSlotState; remainingRerolls: number } | SlotError {
  if (state.status === "completed") return { error: "slot_completed", remainingRerolls }
  if (!(remainingRerolls >= 1)) return { error: "no_rerolls_remaining", remainingRerolls: 0 }
  const generation = state.generation + 1
  const offered = assignmentChoicesForSlot(state.weekIndex, state.league, state.slotIndex, state.festivalActive, generation).map((d) => d.id)
  return {
    state: {
      weekIndex: state.weekIndex,
      league: state.league,
      slotIndex: state.slotIndex,
      festivalActive: state.festivalActive,
      generation,
      offered,
      status: "offered",
      progress: 0,
    },
    remainingRerolls: remainingRerolls - 1,
  }
}

/** Contest points creditable now: `amount` limited so the week's total never exceeds the weekly cap (Req 10.8). */
export function creditContestPoints(earnedThisWeek: number, amount: number): number {
  const remaining = Math.max(0, WEEKLY_CONTEST_POINT_CAP - Math.max(0, earnedThisWeek))
  return Math.min(remaining, Math.max(0, Math.floor(amount)))
}

/** Flattens a catalogue entry into the shape `claimAssignment` consumes. */
export function toAssignment(def: AssignmentDef): Assignment {
  return { templateId: def.id, name: def.name, target: def.target, contestPoints: def.points, passPoints: def.passPoints }
}

/**
 * League after a Contest_Week. `rank` is 1-based (1 = best) within the league of `totalInLeague` players.
 * The published zones are positions out of 100 per League (`LEAGUE_PROMOTION_POSITIONS`,
 * `LEAGUE_DEMOTION_POSITIONS`). For a group of `total` players the top ceil(total * promotion / 100) are
 * promoted and the bottom ceil(total * demotion / 100) are demoted, never overlapping the promoted group;
 * the rest stay. Exactly 100 players gives the published positions.
 */
export function nextLeague(currentLeague: number, rank: number, totalInLeague: number): number {
  const lg = clampLeague(currentLeague)
  if (totalInLeague <= 0 || rank < 1 || rank > totalInLeague) return lg
  const promoteCount = Math.ceil((totalInLeague * (LEAGUE_PROMOTION_POSITIONS[lg] ?? 0)) / LEAGUE_GROUP_SIZE)
  const demoteWanted = Math.ceil((totalInLeague * (LEAGUE_DEMOTION_POSITIONS[lg] ?? 0)) / LEAGUE_GROUP_SIZE)
  const demoteCount = Math.min(demoteWanted, totalInLeague - promoteCount)
  if (rank <= promoteCount) return Math.min(MAX_LEAGUE, lg + 1)
  if (rank > totalInLeague - demoteCount) return Math.max(MIN_LEAGUE, lg - 1)
  return lg
}

/** Weekly League reward from the reward table; grows with league (Req 10.9). */
export function leagueReward(league: number): number {
  return LEAGUE_REWARD_TABLE[clampLeague(league)] ?? 0
}

/** Ranks standings within one League: points descending, ties by account id ascending. Rank 1 is first. */
export function rankStandings<T extends { accountId: string; points: number }>(list: readonly T[]): T[] {
  return list
    .slice()
    .sort((x, y) => y.points - x.points || (x.accountId < y.accountId ? -1 : x.accountId > y.accountId ? 1 : 0))
}

/** Claims the League reward for a settled week once. Repeats are rejected and credit 0 (Req 10.12). */
export function claimLeagueReward(
  claimedWeeks: readonly number[],
  weekIndex: number,
  league: number,
): { ok: true; claimedWeeks: number[]; amount: number } | { ok: false; code: "already_claimed"; amount: 0 } {
  if (claimedWeeks.includes(weekIndex)) return { ok: false, code: "already_claimed", amount: 0 }
  return { ok: true, claimedWeeks: [...claimedWeeks, weekIndex], amount: leagueReward(league) }
}

export interface ContestStanding {
  readonly accountId: string
  readonly league: number
  /** Contest points earned this week. */
  readonly points: number
  /** Assignment progress this week, by template id. */
  readonly progress: Readonly<Record<string, number>>
  /** Last Contest_Week already settled for this row (idempotency stamp). */
  readonly settledWeekIndex: number | null
  /** Cumulative League rewards granted. */
  readonly rewardsGranted: number
}

/**
 * Settles the Contest_Week that ended before `now` (weekIndexAt(now) - 1). Rows already stamped with that
 * week (or later) are returned unchanged, so a second call is a no-op. Ranks are by points descending,
 * ties broken by accountId. Grants the League reward (of the league played) and resets progress.
 */
export function settleContestWeek(accounts: ContestStanding[], now: number): ContestStanding[] {
  const endedWeek = weekIndexAt(now) - 1
  const pending = accounts.filter((a) => a.settledWeekIndex == null || a.settledWeekIndex < endedWeek)
  const byLeague = new Map<number, ContestStanding[]>()
  for (const a of pending) {
    const lg = clampLeague(a.league)
    const list = byLeague.get(lg)
    if (list) list.push(a)
    else byLeague.set(lg, [a])
  }
  const settled = new Map<string, ContestStanding>()
  for (const [lg, list] of byLeague) {
    const ranked = rankStandings(list)
    ranked.forEach((a, i) => {
      settled.set(a.accountId, {
        accountId: a.accountId,
        league: nextLeague(lg, i + 1, ranked.length),
        points: 0,
        progress: {},
        settledWeekIndex: endedWeek,
        rewardsGranted: a.rewardsGranted + leagueReward(lg),
      })
    })
  }
  return accounts.map((a) => settled.get(a.accountId) ?? a)
}

/**
 * Per-Account Assignment claim state for one Contest_Week (Req 9.10-9.12). Optional fields on the
 * stored state; a missing or stale `weekIndex` means nothing has been claimed or granted this week.
 */
export interface AssignmentClaimState {
  readonly pass: PassProgress
  /** Contest_Week the two fields below belong to. */
  readonly weekIndex?: number
  /** Assignment ids claimed this week. */
  readonly claimedAssignmentIds?: readonly string[]
  /** Mayor's Pass points granted from Assignments this week; never exceeds CONTEST.weeklyPassPointCap. */
  readonly assignmentPassPointsGrantedThisWeek?: number
  /** Contest points credited from Assignments this week; never exceeds WEEKLY_CONTEST_POINT_CAP. */
  readonly contestPointsGrantedThisWeek?: number
}

export type AssignmentClaimResult =
  | {
      ok: true
      state: AssignmentClaimState
      /** Pass points actually granted after the weekly cap. */
      passPointsGranted: number
      /** Contest points earned for the caller to add to the standing. */
      contestPointsGranted: number
    }
  | { ok: false; code: "already_claimed" | "not_complete" | "invalid_assignment"; message: string }

/**
 * Claims one Assignment. Granted once per week per id; Pass points are `min(remainingCap, passPoints)`
 * and go through `addPassPoints`, so the weekly total never exceeds the cap in any claim order.
 */
export function claimAssignment(
  state: AssignmentClaimState,
  assignment: Assignment,
  progress: number,
  weekIndex: number,
): AssignmentClaimResult {
  if (!assignment || !assignment.templateId) return { ok: false, code: "invalid_assignment", message: "That Assignment does not exist." }
  const sameWeek = state.weekIndex === weekIndex
  const claimed = sameWeek ? (state.claimedAssignmentIds ?? []) : []
  const granted = sameWeek ? (state.assignmentPassPointsGrantedThisWeek ?? 0) : 0
  if (claimed.includes(assignment.templateId)) return { ok: false, code: "already_claimed", message: "That Assignment was already claimed." }
  if (!(progress >= assignment.target)) return { ok: false, code: "not_complete", message: "That Assignment is not complete yet." }
  const contestGranted = sameWeek ? (state.contestPointsGrantedThisWeek ?? 0) : 0
  const contestPointsGranted = creditContestPoints(contestGranted, assignment.contestPoints)
  const remaining = Math.max(0, CONTEST.weeklyPassPointCap - granted)
  const passPointsGranted = Math.min(remaining, Math.max(0, Math.floor(assignment.passPoints)))
  return {
    ok: true,
    state: {
      pass: addPassPoints(state.pass, passPointsGranted),
      weekIndex,
      claimedAssignmentIds: [...claimed, assignment.templateId],
      assignmentPassPointsGrantedThisWeek: granted + passPointsGranted,
      contestPointsGrantedThisWeek: contestGranted + contestPointsGranted,
    },
    passPointsGranted,
    contestPointsGranted,
  }
}
