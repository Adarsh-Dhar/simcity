import type { PoolClient } from "pg"
import {
  assignmentDefById,
  claimAssignment,
  festivalActiveForWeek,
  initialSlotState,
  settleContestWeek,
  toAssignment,
  weekIndexAt,
  weekWindow,
  type Assignment,
  type ContestSlotState,
  type ContestStanding,
} from "../game/contest"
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
  return {
    week: { index: week, ...weekWindow(week) },
    league: standing.league,
    points: standing.points,
    rewardsGranted: standing.rewardsGranted,
    assignmentPassPointsGrantedThisWeek: await loadGranted(db, week, accountId),
    festivalActive: festivalActiveForWeek(week),
    slots: weekSlots(week, standing.league).map((slot) => ({
      slotIndex: slot.slotIndex,
      choices: slot.offered.map((id) => {
        const a = toAssignment(assignmentDefById(id)!)
        return { ...a, progress: progress[id] ?? 0, claimed: claimed.includes(id) }
      }),
    })),
    assignments: weekSlots(week, standing.league).flatMap((slot) =>
      slot.offered.map((id) => ({ ...toAssignment(assignmentDefById(id)!), slotIndex: slot.slotIndex, progress: progress[id] ?? 0, claimed: claimed.includes(id) })),
    ),
  }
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
    const slot = weekSlots(week, standing.league).find((s) => s.offered.includes(input.templateId))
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
