import { BUILDING_BY_ID } from "../game/config"
import { settle } from "../game/engine"
import type { Building, CityState } from "../game/types"
import { COMMUNITY_CITY_ID, COMMUNITY_KEYS, type ActivityEntry } from "../shared/community"
import {
  ACTIVITY_CATEGORIES,
  COMMUNITY_RANKS,
  RANK_LABEL,
  RANK_REQUIREMENTS,
  REPUTATION_CONFIG,
  rankIndex,
  type ActivityCategory,
  type ActivityLeaderRow,
  type ActivityProfile,
  type CommunityRank,
  type LeaderboardBoard,
  type ModAction,
  type RankProgressItem,
  type RankRequirement,
  type TaskKind,
} from "../shared/reputation"
import { loadCity } from "./cities"
import { docGet, docKey, getRedis, type RedisLike, type TxLike } from "./db"

/**
 * Activity ranking (see the plan):
 *
 *  1. When a community action commits, `deriveTasks` records one pending task per new (or upgraded)
 *     non-road building the player owns. This happens inside the same atomic commit as the action.
 *  2. `runReputationJob` (hourly) judges tasks that are 24h old against the live city:
 *     the building must still exist, still be owned by the player, and not be abandoned/suspended.
 *  3. Verified tasks earn points (capped per UTC day); rejected tasks only hurt the acceptance rate.
 *  4. Rank comes from absolute milestones. It never drops automatically; moderators can freeze,
 *     override, or appoint Stewards (Steward is never automatic).
 *
 * Reputation lives in its own document (`doc:rep:{id}`), NOT in the player document, so the job
 * never contends with the wallet's `rev` guard on every action.
 */

// ---------------------------------------------------------------------------
// Keys and documents
// ---------------------------------------------------------------------------

const REP_TABLE = "rep"
const TASK_TABLE = "task"
const repKey = (id: string) => docKey(REP_TABLE, id)
const taskKey = (id: string) => docKey(TASK_TABLE, id)

export const PENDING_KEY = "z:tasks:pending"
export const AUDIT_KEY = "z:rep:audit"
const CURSOR_KEY = "key:rep:cursor"
const LB_30D = "z:lb:activity:30d"
const LB_ALL = "z:lb:activity:all"
const LB_NEWCOMERS = "z:lb:newcomers"
const lbWeekKey = (weekStart: string) => `z:lb:activity:week:${weekStart}`

export interface TaskDoc {
  id: string
  playerId: string
  kind: TaskKind
  buildingId: string
  category: ActivityCategory
  /** Level the building had (or was heading to) when the task was created. */
  level: number
  /** Evolution stage when the task was created. */
  stage: number
  createdAt: number
  verifyAt: number
  status: "pending" | "verified" | "rejected"
}

export interface RepDoc {
  playerId: string
  firstActiveAt: number | null
  rank: CommunityRank
  rankSince: number
  verified: number
  rejected: number
  byCategory: Record<ActivityCategory, number>
  /** Capped points per UTC day (YYYY-MM-DD), pruned to the last ~35 days. */
  daily: Record<string, number>
  pointsAll: number
  stewardAppointed?: boolean
  frozen?: boolean
  /** Moderator-set rank; wins over everything else while present. */
  override?: CommunityRank
  updatedAt: number
}

export const dayKey = (t: number) => new Date(t).toISOString().slice(0, 10)

/** UTC Monday of the week containing `t`, as YYYY-MM-DD. */
export function weekStartKey(t: number): string {
  const d = new Date(t)
  const sinceMonday = (d.getUTCDay() + 6) % 7
  return dayKey(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - sinceMonday))
}

export function emptyRep(playerId: string, now: number): RepDoc {
  return {
    playerId,
    firstActiveAt: null,
    rank: "newcomer",
    rankSince: now,
    verified: 0,
    rejected: 0,
    byCategory: { housing: 0, commerce: 0, industry: 0, services: 0 },
    daily: {},
    pointsAll: 0,
    updatedAt: now,
  }
}

// ---------------------------------------------------------------------------
// Task capture (pure + in-transaction writer)
// ---------------------------------------------------------------------------

/** Maps a building type to an activity bucket. Roads and unknown types return null (never count). */
export function categoryBucket(type: string): ActivityCategory | null {
  switch (BUILDING_BY_ID.get(type)?.category) {
    case "housing":
      return "housing"
    case "commercial":
      return "commerce"
    case "industry":
    case "resource":
      return "industry"
    case "service":
    case "utility":
    case "park":
      return "services"
    default:
      return null
  }
}

const progressOf = (b: Building) => Math.max(b.level ?? 1, b.pendingLevel ?? 0)

function isUpgrade(prev: Building, b: Building): boolean {
  return (
    progressOf(b) > progressOf(prev) ||
    (b.evolutionStage ?? 0) > (prev.evolutionStage ?? 0) ||
    (b.tier !== undefined && b.tier !== prev.tier) ||
    (b.plan !== undefined && prev.plan === undefined)
  )
}

/**
 * Tasks created by one committed action: a "build" for every new non-road building the player
 * now owns, and an "upgrade" for every building of theirs that levelled up. Pass the post-stamp
 * state so `ownerId` is set on new buildings.
 */
export function deriveTasks(before: CityState, after: CityState, playerId: string, now: number): TaskDoc[] {
  const beforeById = new Map(before.buildings.map((b) => [b.id, b]))
  const out: TaskDoc[] = []
  for (const b of after.buildings) {
    if (b.ownerId !== playerId) continue
    const category = categoryBucket(b.type)
    if (!category) continue
    const prev = beforeById.get(b.id)
    let kind: TaskKind | null = null
    if (!prev) kind = "build"
    else if (isUpgrade(prev, b)) kind = "upgrade"
    if (!kind) continue
    out.push({
      id: `${b.id}.${kind}.${now}`,
      playerId,
      kind,
      buildingId: b.id,
      category,
      level: progressOf(b),
      stage: b.evolutionStage ?? 0,
      createdAt: now,
      verifyAt: now + REPUTATION_CONFIG.verifyDelayMs,
      status: "pending",
    })
  }
  return out
}

/** Writes pending tasks inside the action's own transaction, so a task exists iff the action committed. */
export async function recordTasksInTxn(tasks: TaskDoc[], txn: Pick<TxLike, "set" | "zAdd">): Promise<void> {
  for (const t of tasks) {
    await txn.set(taskKey(t.id), JSON.stringify(t))
    await txn.zAdd(PENDING_KEY, { member: t.id, score: t.verifyAt })
  }
}

// ---------------------------------------------------------------------------
// Judging, scoring, ranking (pure)
// ---------------------------------------------------------------------------

/** A task verifies if the building still exists, is still theirs, is healthy, and kept its level. */
export function judgeTask(task: TaskDoc, buildingsById: ReadonlyMap<string, Building>): "verified" | "rejected" {
  const b = buildingsById.get(task.buildingId)
  if (!b) return "rejected"
  if (b.ownerId !== task.playerId) return "rejected"
  if (b.abandoned || b.suspended) return "rejected"
  if (progressOf(b) < task.level) return "rejected"
  if ((b.evolutionStage ?? 0) < task.stage) return "rejected"
  return "verified"
}

export interface JudgedTask {
  task: TaskDoc
  outcome: "verified" | "rejected"
}

/**
 * Applies judged tasks to a reputation document. Oldest first, so the per-day cap is deterministic.
 * Pure: returns a new document.
 */
export function applyOutcomes(rep: RepDoc, judged: JudgedTask[], now: number): RepDoc {
  const next: RepDoc = { ...rep, byCategory: { ...rep.byCategory }, daily: { ...rep.daily } }
  const ordered = [...judged].sort((a, b) => a.task.createdAt - b.task.createdAt || a.task.id.localeCompare(b.task.id))
  for (const { task, outcome } of ordered) {
    if (outcome === "rejected") {
      next.rejected += 1
      continue
    }
    const day = dayKey(task.createdAt)
    const have = next.daily[day] ?? 0
    const add = Math.max(0, Math.min(REPUTATION_CONFIG.points[task.kind], REPUTATION_CONFIG.dailyCap - have))
    next.daily[day] = have + add
    next.pointsAll += add
    next.verified += 1
    next.byCategory[task.category] += 1
    next.firstActiveAt = next.firstActiveAt === null ? task.createdAt : Math.min(next.firstActiveAt, task.createdAt)
  }
  // Keep a little more than the window so day boundaries never lose data early.
  const cutoff = dayKey(now - (REPUTATION_CONFIG.windowDays + 5) * REPUTATION_CONFIG.dayMs)
  for (const d of Object.keys(next.daily)) if (d < cutoff) delete next.daily[d]
  next.updatedAt = now
  return next
}

const sumDays = (rep: RepDoc, fromDay: string): number =>
  Object.entries(rep.daily).reduce((n, [d, p]) => (d >= fromDay ? n + p : n), 0)
const countDays = (rep: RepDoc, fromDay: string): number =>
  Object.entries(rep.daily).reduce((n, [d, p]) => (d >= fromDay && p > 0 ? n + 1 : n), 0)
const windowStart = (now: number, days: number) => dayKey(now - (days - 1) * REPUTATION_CONFIG.dayMs)

export interface Score {
  points30: number
  pointsAll: number
  /** points x reliability multiplier */
  score30: number
  scoreAll: number
  scoreWeek: number
  acceptance: number | null
  multiplier: number
  activeDays30: number
}

export function scoreRep(rep: RepDoc, now: number): Score {
  const resolved = rep.verified + rep.rejected
  const acceptance = resolved > 0 ? rep.verified / resolved : null
  const multiplier =
    acceptance !== null && resolved >= REPUTATION_CONFIG.minResolvedForMultiplier ? 0.5 + 0.5 * acceptance : 1
  const from30 = windowStart(now, REPUTATION_CONFIG.windowDays)
  const points30 = sumDays(rep, from30)
  return {
    points30,
    pointsAll: rep.pointsAll,
    score30: Math.round(points30 * multiplier),
    scoreAll: Math.round(rep.pointsAll * multiplier),
    scoreWeek: Math.round(sumDays(rep, weekStartKey(now)) * multiplier),
    acceptance,
    multiplier,
    activeDays30: countDays(rep, from30),
  }
}

const categoriesWithWork = (rep: RepDoc): ActivityCategory[] => ACTIVITY_CATEGORIES.filter((c) => rep.byCategory[c] > 0)

function requirementItems(req: RankRequirement, rep: RepDoc, s: Score, now: number): RankProgressItem[] {
  const days = rep.firstActiveAt === null ? 0 : Math.floor((now - rep.firstActiveAt) / REPUTATION_CONFIG.dayMs)
  const pct = (v: number) => Math.round(v * 100)
  return [
    { label: "Verified tasks", have: rep.verified, need: req.verified, met: rep.verified >= req.verified },
    { label: "Days since first task", have: days, need: req.daysSinceFirst, met: days >= req.daysSinceFirst },
    { label: "Active days (last 30)", have: s.activeDays30, need: req.activeDays, met: s.activeDays30 >= req.activeDays },
    {
      label: "Acceptance rate %",
      have: s.acceptance === null ? 0 : pct(s.acceptance),
      need: pct(req.acceptance),
      met: s.acceptance !== null && s.acceptance >= req.acceptance,
    },
    {
      label: "Activity categories",
      have: categoriesWithWork(rep).length,
      need: req.categories,
      met: categoriesWithWork(rep).length >= req.categories,
    },
  ]
}

const meets = (req: RankRequirement, rep: RepDoc, s: Score, now: number) =>
  requirementItems(req, rep, s, now).every((i) => i.met)

/** Highest rank the player has EARNED from activity alone (ignores history, freezes and overrides). */
export function computeRank(rep: RepDoc, now: number): CommunityRank {
  const s = scoreRep(rep, now)
  let best: CommunityRank = "newcomer"
  for (const rank of ["resident", "contributor", "proven"] as const) {
    if (meets(RANK_REQUIREMENTS[rank], rep, s, now)) best = rank
    else break
  }
  if (best === "proven" && rep.stewardAppointed && meets(RANK_REQUIREMENTS.steward, rep, s, now)) best = "steward"
  return best
}

/**
 * The rank to store. A moderator override wins; a freeze keeps the current rank; otherwise rank
 * never drops automatically (inactivity is shown in the UI, it doesn't demote).
 */
export function evaluateRank(rep: RepDoc, now: number): CommunityRank {
  if (rep.override) return rep.override
  if (rep.frozen) return rep.rank
  const earned = computeRank(rep, now)
  return rankIndex(earned) > rankIndex(rep.rank) ? earned : rep.rank
}

export function votingEligible(rep: RepDoc, now: number): boolean {
  if (rankIndex(rep.rank) < rankIndex("resident")) return false
  return countDays(rep, windowStart(now, REPUTATION_CONFIG.votingWindowDays)) >= REPUTATION_CONFIG.votingMinActiveDays
}

export function profileFromRep(rep: RepDoc, username: string, pending: number, now: number): ActivityProfile {
  const s = scoreRep(rep, now)
  const nextRank = rep.rank === "steward" ? null : COMMUNITY_RANKS[rankIndex(rep.rank) + 1] ?? null
  const progress = nextRank && nextRank !== "newcomer" ? requirementItems(RANK_REQUIREMENTS[nextRank], rep, s, now) : []
  return {
    playerId: rep.playerId,
    username,
    rank: rep.rank,
    points30: s.points30,
    pointsAll: s.pointsAll,
    score30: s.score30,
    verified: rep.verified,
    rejected: rep.rejected,
    pending,
    acceptance: s.acceptance,
    activeDays30: s.activeDays30,
    categories: categoriesWithWork(rep),
    firstActiveAt: rep.firstActiveAt,
    nextRank,
    progress,
    needsAppointment: nextRank === "steward",
    frozen: rep.frozen === true,
    votingEligible: votingEligible(rep, now),
  }
}

// ---------------------------------------------------------------------------
// Redis-backed reads
// ---------------------------------------------------------------------------

export async function getRep(playerId: string, r: RedisLike = getRedis()): Promise<RepDoc | undefined> {
  return docGet<RepDoc>(REP_TABLE, playerId, r)
}

/** Current rank (Newcomer when the player has no reputation document yet). Cheap: one GET. */
export async function getRank(playerId: string, r: RedisLike = getRedis()): Promise<CommunityRank> {
  return (await getRep(playerId, r))?.rank ?? "newcomer"
}

const usernameOf = async (id: string, r: RedisLike): Promise<string> =>
  (await docGet<{ username?: string }>(COMMUNITY_KEYS.playerTable, id, r))?.username ?? id

/** Counts a player's not-yet-judged tasks (scan of the pending set; fine at community scale). */
async function pendingCountFor(playerId: string, r: RedisLike): Promise<number> {
  const rows = await r.zRange(PENDING_KEY, 0, -1, { by: "rank" })
  if (rows.length === 0) return 0
  const docs = await r.mGet(rows.map((x) => taskKey(x.member)))
  return docs.filter((d) => d !== undefined && (JSON.parse(d) as TaskDoc).playerId === playerId).length
}

export async function getActivityProfile(
  playerId: string,
  now: number = Date.now(),
  r: RedisLike = getRedis(),
): Promise<ActivityProfile> {
  const rep = (await getRep(playerId, r)) ?? emptyRep(playerId, now)
  return profileFromRep(rep, await usernameOf(playerId, r), await pendingCountFor(playerId, r), now)
}

export async function getLeaderboard(
  board: LeaderboardBoard,
  limit = 20,
  now: number = Date.now(),
  r: RedisLike = getRedis(),
): Promise<ActivityLeaderRow[]> {
  const key = board === "30d" ? LB_30D : board === "all" ? LB_ALL : board === "newcomers" ? LB_NEWCOMERS : lbWeekKey(weekStartKey(now))
  const rows = await r.zRange(key, 0, Math.max(0, limit - 1), { reverse: true, by: "rank" })
  const out: ActivityLeaderRow[] = []
  for (const row of rows) {
    if (row.score <= 0) continue
    out.push({
      playerId: row.member,
      username: await usernameOf(row.member, r),
      rank: await getRank(row.member, r),
      score: row.score,
    })
  }
  return out
}

// ---------------------------------------------------------------------------
// Atomic reputation updates
// ---------------------------------------------------------------------------

interface RepWrite {
  rep: RepDoc
  /** Extra writes done inside the same MULTI (task docs, feed entries, audit). */
  writes?: (txn: TxLike) => Promise<void>
}

/**
 * Read-modify-write of one reputation document under WATCH, retried on conflict. `build` may read
 * through `r` (reads happen after WATCH, so they're covered) and returns null to abort.
 */
async function withRep(
  playerId: string,
  now: number,
  r: RedisLike,
  extraWatch: string[],
  build: (rep: RepDoc) => Promise<RepWrite | null>,
): Promise<RepDoc | null> {
  const key = repKey(playerId)
  for (let attempt = 0; attempt < 6; attempt++) {
    const txn = await r.watch(key, ...extraWatch)
    const raw = await r.get(key)
    const rep = raw === undefined ? emptyRep(playerId, now) : (JSON.parse(raw) as RepDoc)
    const result = await build(rep)
    if (!result) {
      await txn.discard().catch(() => undefined)
      return null
    }
    await txn.multi()
    await txn.set(key, JSON.stringify(result.rep))
    if (result.writes) await result.writes(txn)
    const res = await txn.exec()
    if (res !== null && res !== undefined) return result.rep
  }
  throw new Error(`reputation update conflict for ${playerId}`)
}

function promotionEntry(playerId: string, username: string, rank: CommunityRank, now: number): ActivityEntry {
  return {
    id: `rank-${now}-${playerId}-${rank}`,
    at: now,
    playerId,
    username,
    kind: "rank",
    summary: `reached ${RANK_LABEL[rank]}`,
  }
}

async function recordPromotion(txn: TxLike, entry: ActivityEntry): Promise<void> {
  await txn.zAdd(COMMUNITY_KEYS.activity, { member: JSON.stringify(entry), score: entry.at })
}

// ---------------------------------------------------------------------------
// Verification job
// ---------------------------------------------------------------------------

export interface VerifyResult {
  verified: number
  rejected: number
  skipped: number
  /** True when a full batch was processed, so more due tasks may remain. */
  more: boolean
}

/** Judges up to `limit` tasks that are due, against the settled live city. Idempotent. */
export async function verifyDueTasks(now: number, r: RedisLike = getRedis(), limit: number = REPUTATION_CONFIG.taskBatch): Promise<VerifyResult> {
  const result: VerifyResult = { verified: 0, rejected: 0, skipped: 0, more: false }
  const due = await r.zRange(PENDING_KEY, 0, now, { by: "score", limit: { offset: 0, count: limit } })
  if (due.length === 0) return result
  result.more = due.length >= limit

  const loaded = await loadCity(COMMUNITY_CITY_ID, { redis: r })
  if (!loaded.ok) return result // nothing to judge against; leave tasks pending
  const city = settle(loaded.city.state, now).state
  const buildingsById = new Map(city.buildings.map((b) => [b.id, b]))

  const docs = await r.mGet(due.map((d) => taskKey(d.member)))
  const orphans: string[] = []
  const byPlayer = new Map<string, TaskDoc[]>()
  due.forEach((d, i) => {
    const raw = docs[i]
    const task = raw === undefined ? undefined : (JSON.parse(raw) as TaskDoc)
    if (!task || task.status !== "pending") {
      orphans.push(d.member)
      return
    }
    const list = byPlayer.get(task.playerId) ?? []
    list.push(task)
    byPlayer.set(task.playerId, list)
  })
  if (orphans.length) await r.zRem(PENDING_KEY, orphans) // already judged or missing: just drop from the queue

  for (const [playerId, tasks] of byPlayer) {
    const username = await usernameOf(playerId, r)
    let judgedNow: JudgedTask[] = []
    const applied = await withRep(
      playerId,
      now,
      r,
      tasks.map((t) => taskKey(t.id)),
      async (rep) => {
        // Re-read the tasks now that they're WATCHed: a concurrent run may already have judged them.
        const fresh = await r.mGet(tasks.map((t) => taskKey(t.id)))
        const live: TaskDoc[] = []
        fresh.forEach((raw) => {
          if (raw === undefined) return
          const t = JSON.parse(raw) as TaskDoc
          if (t.status === "pending") live.push(t)
        })
        if (live.length === 0) return null
        const judged: JudgedTask[] = live.map((task) => ({ task, outcome: judgeTask(task, buildingsById) }))
        let next = applyOutcomes(rep, judged, now)
        const rank = evaluateRank(next, now)
        const promoted = rank !== next.rank
        if (promoted) next = { ...next, rank, rankSince: now }
        judgedNow = judged // counted only after the commit succeeds (this closure can be retried)
        return {
          rep: next,
          writes: async (txn) => {
            for (const j of judged) {
              await txn.set(taskKey(j.task.id), JSON.stringify({ ...j.task, status: j.outcome }))
              await txn.zRem(PENDING_KEY, [j.task.id])
            }
            if (promoted) await recordPromotion(txn, promotionEntry(playerId, username, rank, now))
          },
        }
      },
    )
    if (!applied) result.skipped += tasks.length
    else for (const j of judgedNow) j.outcome === "verified" ? result.verified++ : result.rejected++
  }
  return result
}

// ---------------------------------------------------------------------------
// Leaderboards and the periodic refresh
// ---------------------------------------------------------------------------

async function writeBoards(rep: RepDoc, now: number, r: RedisLike): Promise<void> {
  const s = scoreRep(rep, now)
  const id = rep.playerId
  const weekKey = lbWeekKey(weekStartKey(now))
  await r.zAdd(LB_30D, { member: id, score: s.score30 })
  await r.zAdd(LB_ALL, { member: id, score: s.scoreAll })
  if (s.scoreWeek > 0) {
    await r.zAdd(weekKey, { member: id, score: s.scoreWeek })
    await r.expire(weekKey, REPUTATION_CONFIG.weeklyBoardTtlSeconds)
  }
  // The newcomers board only lists players who haven't passed Resident, so veterans can't crowd it.
  if (rankIndex(rep.rank) <= rankIndex("resident")) await r.zAdd(LB_NEWCOMERS, { member: id, score: s.score30 })
  else await r.zRem(LB_NEWCOMERS, [id])
}

/** Players who acted before the index existed are found through the old spend board. */
async function backfillPlayerIndex(r: RedisLike): Promise<void> {
  const rows = await r.zRange(COMMUNITY_KEYS.contrib, 0, -1, { by: "rank" })
  for (const row of rows) {
    if ((await r.zScore(COMMUNITY_KEYS.players, row.member)) === undefined) {
      await r.zAdd(COMMUNITY_KEYS.players, { member: row.member, score: 0 })
    }
  }
}

export interface RefreshResult {
  refreshed: number
  /** True when the whole player list was covered in this run. */
  complete: boolean
}

/** Re-scores players page by page (old days fall out of the window), resuming from a saved cursor. */
export async function refreshPlayers(
  now: number,
  r: RedisLike = getRedis(),
  budgetMs: number = REPUTATION_CONFIG.jobBudgetMs,
  clock: () => number = Date.now,
): Promise<RefreshResult> {
  const started = clock()
  let cursor = Number((await r.get(CURSOR_KEY)) ?? 0) || 0
  let refreshed = 0
  for (;;) {
    const page = await r.zRange(COMMUNITY_KEYS.players, cursor, cursor + REPUTATION_CONFIG.refreshPage - 1, { by: "rank" })
    if (page.length === 0) {
      await r.set(CURSOR_KEY, "0")
      return { refreshed, complete: true }
    }
    for (const row of page) {
      const raw = await r.get(repKey(row.member))
      if (raw === undefined) continue // never judged: nothing to score
      const stored = JSON.parse(raw) as RepDoc
      const rank = evaluateRank(stored, now)
      let rep = stored
      if (rank !== stored.rank) {
        const username = await usernameOf(row.member, r)
        const updated = await withRep(row.member, now, r, [], async (cur) => {
          const next = evaluateRank(cur, now)
          if (next === cur.rank) return null
          return {
            rep: { ...cur, rank: next, rankSince: now, updatedAt: now },
            writes: async (txn) => recordPromotion(txn, promotionEntry(row.member, username, next, now)),
          }
        })
        rep = updated ?? stored
      }
      await writeBoards(rep, now, r)
      refreshed += 1
    }
    cursor += page.length
    if (clock() - started > budgetMs) {
      await r.set(CURSOR_KEY, String(cursor))
      return { refreshed, complete: false }
    }
  }
}

export interface ReputationJobResult {
  verify: VerifyResult
  refresh: RefreshResult
}

/** Hourly job: index backfill, judge due tasks (a few batches), then refresh scores and boards. */
export async function runReputationJob(now: number = Date.now(), r: RedisLike = getRedis(), clock: () => number = Date.now): Promise<ReputationJobResult> {
  await backfillPlayerIndex(r)
  const total: VerifyResult = { verified: 0, rejected: 0, skipped: 0, more: false }
  for (let i = 0; i < REPUTATION_CONFIG.maxBatches; i++) {
    const v = await verifyDueTasks(now, r)
    total.verified += v.verified
    total.rejected += v.rejected
    total.skipped += v.skipped
    total.more = v.more
    if (!v.more) break
  }
  const refresh = await refreshPlayers(now, r, REPUTATION_CONFIG.jobBudgetMs, clock)
  return { verify: total, refresh }
}

// ---------------------------------------------------------------------------
// Moderator actions
// ---------------------------------------------------------------------------

export type ModResult = { ok: true; rep: RepDoc } | { ok: false; code: "invalid_target" }

/** Applies a moderator action and writes an audit entry. The caller must already have checked moderator status. */
export async function applyModAction(
  actorId: string,
  actorName: string,
  act: ModAction,
  now: number = Date.now(),
  r: RedisLike = getRedis(),
): Promise<ModResult> {
  if (!act.playerId || act.playerId.length > 64) return { ok: false, code: "invalid_target" }
  const targetName = await usernameOf(act.playerId, r)
  const exists = (await r.get(docKey(COMMUNITY_KEYS.playerTable, act.playerId))) !== undefined
  if (!exists) return { ok: false, code: "invalid_target" }

  const rep = await withRep(act.playerId, now, r, [], async (cur) => {
    let next: RepDoc = { ...cur, updatedAt: now }
    switch (act.action) {
      case "appoint_steward":
        next.stewardAppointed = true
        break
      case "revoke_steward":
        next.stewardAppointed = false
        next.rank = rankIndex(next.rank) >= rankIndex("steward") ? computeRank(next, now) : next.rank
        break
      case "set_rank":
        if (act.rank === null) {
          delete next.override
          next.rank = computeRank(next, now)
        } else {
          next.override = act.rank
          next.rank = act.rank
        }
        next.rankSince = now
        break
      case "freeze":
        next.frozen = act.frozen
        break
    }
    if (act.action === "appoint_steward") {
      // Appointment alone doesn't skip the requirements: rank only changes if they're met.
      const rank = evaluateRank(next, now)
      if (rank !== next.rank) next = { ...next, rank, rankSince: now }
    }
    const audit = {
      id: `${now}-${actorId}-${act.action}-${act.playerId}`,
      at: now,
      actorId,
      actorName,
      targetId: act.playerId,
      targetName,
      action: act.action,
      detail: act,
    }
    return {
      rep: next,
      writes: async (txn) => {
        await txn.zAdd(AUDIT_KEY, { member: JSON.stringify(audit), score: now })
        await txn.zRemRangeByRank(AUDIT_KEY, 0, -501)
      },
    }
  })
  return rep ? { ok: true, rep } : { ok: false, code: "invalid_target" }
}

export async function getAuditLog(limit = 50, r: RedisLike = getRedis()): Promise<unknown[]> {
  const rows = await r.zRange(AUDIT_KEY, 0, Math.max(0, limit - 1), { reverse: true, by: "rank" })
  return rows.map((row) => JSON.parse(row.member))
}
