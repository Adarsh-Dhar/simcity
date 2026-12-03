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
import { loadCity } from "./cities"
import { docGet, docSet, getRedis, type RedisLike, type TxLike } from "./db"
import { awardPassPoints } from "./mayorsPass"
import { mutateStore, storeFail, type MutationInput, type StoreOutcome } from "./store"

/**
 * Weekly Assignments and Contest of Mayors (Req 9.18), Redis port.
 * One doc per account per week: `doc:contest:{weekIndex}:{accountId}` holding
 * standing fields, slot states, assignment progress and claimed ids.
 */

interface ContestDoc {
  weekIndex: number
  league: number
  points: number
  settledWeekIndex: number | null
  rewardsGranted: number
  slots: ContestSlotState[]
  slotRerolls: number[]
  progress: Record<string, number>
  claimed: string[]
  passPointsGranted: number
}

const TABLE = "contest"
const docKey = (week: number, accountId: string) => `${week}:${accountId}`

function emptyDoc(week: number, accountId: string, now: number): ContestDoc {
  return {
    weekIndex: week,
    league: 1,
    points: 0,
    settledWeekIndex: weekIndexAt(now) - 1,
    rewardsGranted: 0,
    slots: weekSlots(week, 1),
    slotRerolls: new Array(CONTEST.assignmentsPerWeek).fill(0),
    progress: {},
    claimed: [],
    passPointsGranted: 0,
  }
}

/** Slot states for a week: festival choices apply while the week overlaps the Festival_Season. */
function weekSlots(week: number, league: number): ContestSlotState[] {
  const festival = festivalActiveForWeek(week)
  return Array.from({ length: CONTEST.assignmentsPerWeek }, (_, i) => initialSlotState(week, league, i, festival))
}

async function loadDoc(accountId: string, week: number, now: number, r: RedisLike = getRedis()): Promise<ContestDoc> {
  const existing = await docGet<ContestDoc>(TABLE, docKey(week, accountId), r)
  if (existing) {
    existing.slots = existing.slots.map((s) => expireSlot(s, now))
    return existing
  }
  const doc = emptyDoc(week, accountId, now)
  await docSet(TABLE, docKey(week, accountId), doc, r)
  return doc
}

function toStanding(doc: ContestDoc): ContestStanding {
  return {
    accountId: "",
    league: doc.league,
    points: doc.points,
    progress: doc.progress,
    settledWeekIndex: doc.settledWeekIndex,
    rewardsGranted: doc.rewardsGranted,
  }
}

/** Settles the ended week for this account (per-account approximation of the global settlement). */
async function settleEnded(accountId: string, doc: ContestDoc, now: number, r: RedisLike): Promise<void> {
  const endedWeek = weekIndexAt(now) - 1
  if (doc.settledWeekIndex !== null && doc.settledWeekIndex >= endedWeek) return
  const before: ContestStanding[] = [toStanding(doc)]
  const after = settleContestWeek(before, now)
  const s = after[0]
  doc.league = s.league
  doc.points = s.points
  doc.settledWeekIndex = s.settledWeekIndex
  doc.rewardsGranted = s.rewardsGranted
  await docSet(TABLE, docKey(doc.weekIndex, accountId), doc, r)
}

async function contestView(db: TxLike, accountId: string, doc: ContestDoc, now: number) {
  const r = getRedis()
  const week = doc.weekIndex
  const progress = doc.progress
  const claimed = doc.claimed
  const slots = doc.slots
  const used = doc.slotRerolls
  const rerollsUsed = used.reduce((a, b) => a + b, 0)
  const rerollLimit = rerollsPerWeek(festivalActiveForWeek(week))
  return {
    week: { index: week, ...weekWindow(week) },
    rerollsUsed,
    rerollLimit,
    rerollsRemaining: Math.max(0, rerollLimit - rerollsUsed),
    rerollCost: REROLL_COST_SIMOLEONS,
    league: doc.league,
    points: doc.points,
    rewardsGranted: doc.rewardsGranted,
    assignmentPassPointsGrantedThisWeek: doc.passPointsGranted,
    festivalActive: festivalActiveForWeek(week),
    slots: slots.map((slot, i) => ({
      slotIndex: slot.slotIndex,
      status: slot.status,
      pickedId: slot.pickedId ?? null,
      startedAt: slot.startedAt ?? null,
      endsAt: slot.endsAt ?? null,
      slotRerollsUsed: used[i] ?? 0,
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

const validSlot = (i: number) => Number.isInteger(i) && i >= 0 && i < CONTEST.assignmentsPerWeek

/** Picks an offered choice for a slot and starts its timer (Req 8.1, 8.5, 8.8). */
export function pickContestSlot(input: MutationInput & { slotIndex: number; choiceId: string }): Promise<StoreOutcome> {
  return mutateStore(input, async (db, stored, now) => {
    if (!validSlot(input.slotIndex)) return storeFail(ERROR_CODES.notFound, { reason: "unknown_slot" })
    const r = getRedis()
    const week = weekIndexAt(now)
    const doc = await loadDoc(input.accountId, week, now, r)
    await settleEnded(input.accountId, doc, now, r)
    const slot = doc.slots[input.slotIndex]
    const picked = pickAssignmentChoice(slot, input.choiceId, now)
    if ("error" in picked) {
      const reason = picked.error === "choice_not_offered" ? "option_not_offered" : picked.error
      return storeFail(picked.error === "unknown_assignment" ? ERROR_CODES.notFound : ERROR_CODES.invalidRequest, { reason })
    }
    doc.slots[input.slotIndex] = picked
    await docSet(TABLE, docKey(week, input.accountId), doc, r)
    return {
      ok: true,
      state: stored.state,
      reason: `contest_pick:${input.choiceId}`,
      lines: [],
      audit: { type: "contest_pick", details: { weekIndex: week, slotIndex: input.slotIndex, choiceId: input.choiceId } },
      extra: async () => ({ contest: await contestView(db, input.accountId, doc, now) }),
    }
  })
}

/** Replaces a slot's choices, clears its pick and charges the Reroll cost once (Req 8.2, 8.6, 8.7, 8.8, 8.10). */
export function rerollContestSlot(input: MutationInput & { slotIndex: number }): Promise<StoreOutcome> {
  return mutateStore(input, async (db, stored, now) => {
    if (!validSlot(input.slotIndex)) return storeFail(ERROR_CODES.notFound, { reason: "unknown_slot" })
    const r = getRedis()
    const week = weekIndexAt(now)
    const doc = await loadDoc(input.accountId, week, now, r)
    await settleEnded(input.accountId, doc, now, r)
    const rerollsUsed = doc.slotRerolls.reduce((a, b) => a + b, 0)
    const remaining = Math.max(0, rerollsPerWeek(festivalActiveForWeek(week)) - rerollsUsed)
    const next = reroll(doc.slots[input.slotIndex], remaining)
    if ("error" in next) {
      return next.error === "no_rerolls_remaining"
        ? storeFail(ERROR_CODES.limitExceeded, { reason: "reroll_limit_reached" })
        : storeFail(ERROR_CODES.invalidRequest, { reason: next.error })
    }
    const spent = spendCurrency(stored.state, "simoleons", REROLL_COST_SIMOLEONS, "adjustment", "Contest reroll", now, input.idempotencyKey)
    if (!spent.ok) return storeFail(ERROR_CODES.insufficientFunds, { reason: "insufficient_balance" })
    doc.slots[input.slotIndex] = next.state
    doc.slotRerolls[input.slotIndex] = (doc.slotRerolls[input.slotIndex] ?? 0) + 1
    await docSet(TABLE, docKey(week, input.accountId), doc, r)
    return {
      ok: true,
      state: spent.state,
      reason: "contest_reroll",
      lines: [],
      audit: { type: "contest_reroll", details: { weekIndex: week, slotIndex: input.slotIndex, cost: REROLL_COST_SIMOLEONS } },
      extra: async () => ({ contest: await contestView(db, input.accountId, doc, now) }),
    }
  })
}

/** The Account's current Assignments, progress, claim states and League (Req 9.18). */
export async function getContest(accountId: string, clock: () => number = Date.now): Promise<StoreOutcome> {
  const loaded = await loadCity(accountId, { redis: getRedis() })
  if (!loaded.ok) return storeFail(loaded.error)
  const now = clock()
  const r = getRedis()
  const week = weekIndexAt(now)
  const doc = await loadDoc(accountId, week, now, r)
  await settleEnded(accountId, doc, now, r)
  return {
    ok: true,
    replayed: false,
    body: { city: loaded.city.state, cityVersion: loaded.city.version, serverTime: now, contest: await contestView(r, accountId, doc, now) },
  }
}

/** Adds progress to one of the Account's current Assignments. */
export async function recordAssignmentProgress(db: TxLike, accountId: string, templateId: string, amount: number, now: number): Promise<void> {
  if (!Number.isInteger(amount) || amount <= 0) return
  const r = getRedis()
  const week = weekIndexAt(now)
  const doc = await loadDoc(accountId, week, now, r)
  doc.progress[templateId] = (doc.progress[templateId] ?? 0) + amount
  await docSet(TABLE, docKey(week, accountId), doc, r)
}

/** Claims one completed Assignment once per week; Pass points respect the Weekly_Pass_Cap (Req 9.10 to 9.12). */
export function claimContestAssignment(input: MutationInput & { templateId: string }): Promise<StoreOutcome> {
  return mutateStore(input, async (db, stored, now) => {
    const r = getRedis()
    const week = weekIndexAt(now)
    const doc = await loadDoc(input.accountId, week, now, r)
    await settleEnded(input.accountId, doc, now, r)
    const slot = doc.slots.find((s) => s.offered.includes(input.templateId))
    const def = slot ? assignmentDefById(input.templateId) : undefined
    if (!slot || !def) return storeFail(ERROR_CODES.notFound, { templateId: "unknown_assignment" })
    const assignment: Assignment = toAssignment(def)
    const progress = doc.progress[assignment.templateId] ?? 0
    const claimedIds = doc.claimed
    if (!claimedIds.includes(assignment.templateId) && slot.offered.some((id) => claimedIds.includes(id))) {
      return storeFail(ERROR_CODES.invalidRequest, { claim: "slot_already_claimed" })
    }
    const granted = doc.passPointsGranted
    const standing = toStanding(doc)
    standing.accountId = input.accountId
    const result = claimAssignment(
      {
        pass: { points: 0, premiumUnlocked: false, premiumPlusUnlocked: false },
        weekIndex: week,
        claimedAssignmentIds: claimedIds,
        assignmentPassPointsGrantedThisWeek: granted,
        contestPointsGrantedThisWeek: doc.points,
      },
      assignment,
      progress,
      week,
    )
    if (!result.ok) return storeFail(ERROR_CODES.invalidRequest, { claim: result.code })
    if (claimedIds.includes(assignment.templateId)) return storeFail(ERROR_CODES.invalidRequest, { claim: "already_claimed" })
    doc.claimed.push(assignment.templateId)
    doc.passPointsGranted = result.state.assignmentPassPointsGrantedThisWeek ?? granted + result.passPointsGranted
    doc.points += result.contestPointsGranted
    await docSet(TABLE, docKey(week, input.accountId), doc, r)
    if (result.passPointsGranted > 0) await awardPassPoints(r, input.accountId, result.passPointsGranted, now)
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
        contest: await contestView(db, input.accountId, doc, now),
      }),
    }
  })
}
