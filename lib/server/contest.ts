import type { PoolClient } from "pg"
import {
  assignmentDefById,
  claimAssignment,
  expireSlot,
  festivalActiveForWeek,
  initialSlotState,
  pickAssignmentChoice,
  reroll,
  rerollsPerWeek,
  settleContestWeek,
  toAssignment,
  weekIndexAt,
  weekWindow,
  type Assignment,
  type ContestSlotState,
  type ContestStanding,
} from "../game/contest"
import { REROLL_COST_SIMOLEONS } from "../game/contest.catalogue"
import { spendCurrency } from "../game/engine"
import { creditFestivalAssignmentTokens } from "../game/festival"
import { CONTEST } from "../game/tuning"
import { ERROR_CODES } from "../shared/errorCodes"
import { withTransaction } from "./db"
import { loadCity } from "./cities"
import { awardPassPoints } from "./mayorsPass"
import { mutateStore, storeFail, type MutationInput, type StoreOutcome } from "./store"
/**
 * Weekly Assignments and Contest of Mayors orchestration (Req 9.18). League standings, Assignment
 * progress, claimed ids and the weekly Assignment pass-point counter live in their own tables.
 * Settlement of an ended Contest_Week runs lazily under an advisory lock and is idempotent through
 * `settled_week_index` (Req 9.17). A claim inserts its `contest_claims` row (primary key = once per
 * week, account and Assignment) in the same transaction as the point grants.
 */
type Db = PoolClient
interface StandingRow {
  account_id: string
  league: number
  points: number
  settled_week_index: number | null
  rewards_granted: number
}
const toStanding = (r: StandingRow): ContestStanding => ({
  accountId: r.account_id,
  league: r.league,
  points: r.points,
  progress: {},
  settledWeekIndex: r.settled_week_index,
  rewardsGranted: r.rewards_granted,
})
/** Settles the Contest_Week that ended before `now` for every pending standing. Safe to repeat. */
async function settleEndedWeek(db: Db, now: number): Promise<void> {
  await db.query("SELECT pg_advisory_xact_lock(hashtext('contest_settle'))")
  // A new week has no picks or rerolls (Req 8.9): drop slot rows of earlier weeks.
  await db.query("DELETE FROM contest_slots WHERE week_index < $1", [weekIndexAt(now)])
  const endedWeek = weekIndexAt(now) - 1
  const res = await db.query(
    "SELECT account_id, league, points, settled_week_index, rewards_granted FROM contest_standings WHERE settled_week_index IS NULL OR settled_week_index < $1 FOR UPDATE",
    [endedWeek],
  )
  const before = (res.rows as StandingRow[]).map(toStanding)
  if (before.length === 0) return
  const after = settleContestWeek(before, now)
  for (const s of after) {
    await db.query(
      "UPDATE contest_standings SET league = $2, points = $3, settled_week_index = $4, rewards_granted = $5 WHERE account_id = $1",
      [s.accountId, s.league, s.points, s.settledWeekIndex, s.rewardsGranted],
    )
  }
}
/** Reads (creating on first use) and locks the Account's standing. New rows are stamped as already settled for the ended week. */
async function lockStanding(db: Db, accountId: string, now: number): Promise<ContestStanding> {
  await settleEndedWeek(db, now)
  await db.query("INSERT INTO contest_standings (account_id, settled_week_index) VALUES ($1, $2) ON CONFLICT DO NOTHING", [accountId, weekIndexAt(now) - 1])
  const res = await db.query(
    "SELECT account_id, league, points, settled_week_index, rewards_granted FROM contest_standings WHERE account_id = $1 FOR UPDATE",
    [accountId],
  )
  return toStanding(res.rows[0] as StandingRow)
}
async function loadProgress(db: Db, week: number, accountId: string): Promise<Record<string, number>> {
  const res = await db.query("SELECT template_id, progress FROM contest_assignment_progress WHERE week_index = $1 AND account_id = $2", [week, accountId])
  return Object.fromEntries((res.rows as { template_id: string; progress: number }[]).map((r) => [r.template_id, r.progress]))
}
async function loadClaimed(db: Db, week: number, accountId: string): Promise<string[]> {
  const res = await db.query("SELECT template_id FROM contest_claims WHERE week_index = $1 AND account_id = $2 ORDER BY template_id", [week, accountId])
  return (res.rows as { template_id: string }[]).map((r) => r.template_id)
}
async function loadGranted(db: Db, week: number, accountId: string): Promise<number> {
  const res = await db.query("SELECT points_granted FROM contest_weekly_pass_points WHERE week_index = $1 AND account_id = $2", [week, accountId])
  return (res.rows[0] as { points_granted: number } | undefined)?.points_granted ?? 0
}
async function contestView(db: Db, accountId: string, standing: ContestStanding, now: number) {
  const week = weekIndexAt(now)
  const progress = await loadProgress(db, week, accountId)
  const claimed = await loadClaimed(db, week, accountId)
  const { slots, used, rerollsUsed } = await loadWeekSlots(db, accountId, week, standing.league, now)
  const rerollLimit = rerollsPerWeek(festivalActiveForWeek(week))
  return {
    week: { index: week, ...weekWindow(week) },
    rerollsUsed,
    rerollLimit,
    rerollsRemaining: Math.max(0, rerollLimit - rerollsUsed),
    rerollCost: REROLL_COST_SIMOLEONS,
    league: standing.league,
    points: standing.points,
    rewardsGranted: standing.rewardsGranted,
    assignmentPassPointsGrantedThisWeek: await loadGranted(db, week, accountId),
    festivalActive: festivalActiveForWeek(week),
    slots: slots.map((slot) => ({
      slotIndex: slot.slotIndex,
      status: slot.status,
      pickedId: slot.pickedId ?? null,
      startedAt: slot.startedAt ?? null,
      endsAt: slot.endsAt ?? null,
      slotRerollsUsed: used[slot.slotIndex] ?? 0,
      choices: slot.offered.map((id) => {
        const a = toAssignment(assignmentDefById(id)!)
        return { ...a, progress: progress[id] ?? 0, claimed: claimed.includes(id) }
      }),
    })),
    assignments: slots.flatMap((slot) =>
      slot.offered.map((id) => ({ ...toAssignment(assignmentDefById(id)!), slotIndex: slot.slotIndex, progress: progress[id] ?? 0, claimed: claimed.includes(id) })),
    ),
  }
}
interface SlotRow {
  slot_index: number
  state: ContestSlotState
  rerolls_used: number
}
/**
 * The week's slot states: persisted rows override the derived initial offer. An active slot whose timer ended
 * reads as failed. `used` is the Reroll count per slot; `rerollsUsed` is the week total. With `lock`, rows are
 * locked FOR UPDATE so concurrent Rerolls serialize (Req 8.10).
 */
async function loadWeekSlots(db: Db, accountId: string, week: number, league: number, now: number, lock = false) {
  const res = await db.query(
    `SELECT slot_index, state, rerolls_used FROM contest_slots WHERE account_id = $1 AND week_index = $2${lock ? " FOR UPDATE" : ""}`,
    [accountId, week],
  )
  const rows = new Map((res.rows as SlotRow[]).map((r) => [r.slot_index, r]))
  const slots = weekSlots(week, league).map((initial) => {
    const row = rows.get(initial.slotIndex)
    return row ? expireSlot(row.state, now) : initial
  })
  const used = slots.map((s) => rows.get(s.slotIndex)?.rerolls_used ?? 0)
  return { slots, used, rerollsUsed: used.reduce((a, b) => a + b, 0) }
}
async function saveSlot(db: Db, accountId: string, state: ContestSlotState, rerollsUsed: number): Promise<void> {
  await db.query(
    `INSERT INTO contest_slots (account_id, week_index, slot_index, state, rerolls_used) VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (account_id, week_index, slot_index) DO UPDATE SET state = EXCLUDED.state, rerolls_used = EXCLUDED.rerolls_used`,
    [accountId, state.weekIndex, state.slotIndex, JSON.stringify(state), rerollsUsed],
  )
}
const validSlot = (i: number) => Number.isInteger(i) && i >= 0 && i < CONTEST.assignmentsPerWeek

/** Picks an offered choice for a slot and starts its timer (Req 8.1, 8.5, 8.8). */
export function pickContestSlot(input: MutationInput & { slotIndex: number; choiceId: string }): Promise<StoreOutcome> {
  return mutateStore(input, async (db, stored, now) => {
    if (!validSlot(input.slotIndex)) return storeFail(ERROR_CODES.notFound, { reason: "unknown_slot" })
    const standing = await lockStanding(db, input.accountId, now)
    const week = weekIndexAt(now)
    const { slots, used } = await loadWeekSlots(db, input.accountId, week, standing.league, now, true)
    const slot = slots[input.slotIndex]
    const picked = pickAssignmentChoice(slot, input.choiceId, now)
    if ("error" in picked) {
      const reason = picked.error === "choice_not_offered" ? "option_not_offered" : picked.error
      return storeFail(picked.error === "unknown_assignment" ? ERROR_CODES.notFound : ERROR_CODES.invalidRequest, { reason })
    }
    await saveSlot(db, input.accountId, picked, used[input.slotIndex])
    return {
      ok: true,
      state: stored.state,
      reason: `contest_pick:${input.choiceId}`,
      lines: [],
      audit: { type: "contest_pick", details: { weekIndex: week, slotIndex: input.slotIndex, choiceId: input.choiceId } },
      extra: async () => ({ contest: await contestView(db, input.accountId, standing, now) }),
    }
  })
}

/** Replaces a slot's choices, clears its pick and charges the Reroll cost once (Req 8.2, 8.6, 8.7, 8.8, 8.10). */
export function rerollContestSlot(input: MutationInput & { slotIndex: number }): Promise<StoreOutcome> {
  return mutateStore(input, async (db, stored, now) => {
    if (!validSlot(input.slotIndex)) return storeFail(ERROR_CODES.notFound, { reason: "unknown_slot" })
    const standing = await lockStanding(db, input.accountId, now)
    const week = weekIndexAt(now)
    const { slots, used, rerollsUsed } = await loadWeekSlots(db, input.accountId, week, standing.league, now, true)
    const remaining = Math.max(0, rerollsPerWeek(festivalActiveForWeek(week)) - rerollsUsed)
    const next = reroll(slots[input.slotIndex], remaining)
    if ("error" in next) {
      return next.error === "no_rerolls_remaining"
        ? storeFail(ERROR_CODES.limitExceeded, { reason: "reroll_limit_reached" })
        : storeFail(ERROR_CODES.invalidRequest, { reason: next.error })
    }
    const spent = spendCurrency(stored.state, "simoleons", REROLL_COST_SIMOLEONS, "adjustment", "Contest reroll", now, input.idempotencyKey)
    if (!spent.ok) return storeFail(ERROR_CODES.insufficientFunds, { reason: "insufficient_balance" })
    await saveSlot(db, input.accountId, next.state, used[input.slotIndex] + 1)
    return {
      ok: true,
      state: spent.state,
      reason: "contest_reroll",
      lines: [],
      audit: { type: "contest_reroll", details: { weekIndex: week, slotIndex: input.slotIndex, cost: REROLL_COST_SIMOLEONS } },
      extra: async () => ({ contest: await contestView(db, input.accountId, standing, now) }),
    }
  })
}

/** Slot states for a week: festival choices apply while the week overlaps the Festival_Season (Req 11.2, 11.5). */
function weekSlots(week: number, league: number): ContestSlotState[] {
  const festival = festivalActiveForWeek(week)
  return Array.from({ length: CONTEST.assignmentsPerWeek }, (_, i) => initialSlotState(week, league, i, festival))
}
/** The Account's current Assignments, progress, claim states and League (Req 9.18). */
export async function getContest(accountId: string, clock: () => number = Date.now): Promise<StoreOutcome> {
  return withTransaction(async (client): Promise<StoreOutcome> => {
    const loaded = await loadCity(accountId, { db: client })
    if (!loaded.ok) return storeFail(loaded.error)
    const now = clock()
    const standing = await lockStanding(client, accountId, now)
    return {
      ok: true,
      replayed: false,
      body: { city: loaded.city.state, cityVersion: loaded.city.version, serverTime: now, contest: await contestView(client, accountId, standing, now) },
    }
  })
}
/** Adds progress to one of the Account's current Assignments. Runs in the caller's transaction. */
export async function recordAssignmentProgress(db: Db, accountId: string, templateId: string, amount: number, now: number): Promise<void> {
  if (!Number.isInteger(amount) || amount <= 0) return
  await lockStanding(db, accountId, now)
  await db.query(
    `INSERT INTO contest_assignment_progress (week_index, account_id, template_id, progress) VALUES ($1, $2, $3, $4)
     ON CONFLICT (week_index, account_id, template_id) DO UPDATE SET progress = contest_assignment_progress.progress + EXCLUDED.progress`,
    [weekIndexAt(now), accountId, templateId, amount],
  )
}
/** Claims one completed Assignment once per week; Pass points respect the Weekly_Pass_Cap (Req 9.10 to 9.12). */
export function claimContestAssignment(input: MutationInput & { templateId: string }): Promise<StoreOutcome> {
  return mutateStore(input, async (db, stored, now) => {
    const standing = await lockStanding(db, input.accountId, now)
    const week = weekIndexAt(now)
    const { slots } = await loadWeekSlots(db, input.accountId, week, standing.league, now)
    const slot = slots.find((s) => s.offered.includes(input.templateId))
    const def = slot ? assignmentDefById(input.templateId) : undefined
    if (!slot || !def) return storeFail(ERROR_CODES.notFound, { templateId: "unknown_assignment" })
    const assignment: Assignment = toAssignment(def)
    const progress = (await loadProgress(db, week, input.accountId))[assignment.templateId] ?? 0
    const claimedIds = await loadClaimed(db, week, input.accountId)
    // One completed Assignment per slot per week (the slot is spent once a choice is claimed).
    if (!claimedIds.includes(assignment.templateId) && slot.offered.some((id) => claimedIds.includes(id))) {
      return storeFail(ERROR_CODES.invalidRequest, { claim: "slot_already_claimed" })
    }
    const granted = await loadGranted(db, week, input.accountId)
    const result = claimAssignment(
      {
        pass: { points: 0, premiumUnlocked: false, premiumPlusUnlocked: false },
        weekIndex: week,
        claimedAssignmentIds: claimedIds,
        assignmentPassPointsGrantedThisWeek: granted,
        // Standing points reset at settlement, so they are this week's earned total (weekly cap, Req 10.8).
        contestPointsGrantedThisWeek: standing.points,
      },
      assignment,
      progress,
      week,
    )
    if (!result.ok) return storeFail(ERROR_CODES.invalidRequest, { claim: result.code })
    const ins = await db.query("INSERT INTO contest_claims (week_index, account_id, template_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING", [
      week,
      input.accountId,
      assignment.templateId,
    ])
    if (ins.rowCount !== 1) return storeFail(ERROR_CODES.invalidRequest, { claim: "already_claimed" })
    await db.query(
      `INSERT INTO contest_weekly_pass_points (week_index, account_id, points_granted) VALUES ($1, $2, $3)
       ON CONFLICT (week_index, account_id) DO UPDATE SET points_granted = EXCLUDED.points_granted`,
      [week, input.accountId, result.state.assignmentPassPointsGrantedThisWeek ?? granted + result.passPointsGranted],
    )
    await db.query("UPDATE contest_standings SET points = points + $2 WHERE account_id = $1", [input.accountId, result.contestPointsGranted])
    if (result.passPointsGranted > 0) await awardPassPoints(db, input.accountId, result.passPointsGranted, now)
    const next: ContestStanding = { ...standing, points: standing.points + result.contestPointsGranted }
    return {
      ok: true,
      state: creditFestivalAssignmentTokens(stored.state, assignment.templateId),
      reason: `contest_claim:${assignment.templateId}`,
      lines: [],
      audit: {
        type: "contest_claim",
        details: { weekIndex: week, templateId: assignment.templateId, passPoints: result.passPointsGranted, contestPoints: result.contestPointsGranted },
      },
      extra: async () => ({
        passPointsGranted: result.passPointsGranted,
        contestPointsGranted: result.contestPointsGranted,
        contest: await contestView(db, input.accountId, next, now),
      }),
    }
  })
}
