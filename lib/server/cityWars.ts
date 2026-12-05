import { randomUUID } from "node:crypto"
import {
  applyAttackAction,
  applyDisasterCard,
  applyMonsterDamage,
  applyMonsterStrike,
  ATTACK_ACTIONS,
  chargeAttackCost,
  CITY_WARS_POINTS,
  closeMonsterRound,
  cooldownRemaining,
  decideOutcome,
  isRoundActive,
  isRoundPreparing,
  matchClubs,
  matchmakingEligibility,
  monsterDamageOf,
  monsterStrikesDue,
  newRound,
  pickMonsterTarget,
  planMonsterRewards,
  planRewards,
  pointsFor,
  processRoundEnd,
  repairBuilding,
  rewardKey,
  spawnMonster,
  type DisasterEffect,
  type EligibleClub,
  type MonsterState,
  type RewardGrant,
  type WarRound,
} from "../game/cityWars"
import { CITY_WARS_CONFIG } from "../game/tuning"
import { CURRENCY } from "../game/config"
import { settle } from "../game/engine"
import type { CityState } from "../game/types"
import { ERROR_CODES, type ErrorCode } from "../shared/errorCodes"
import { writeAudit } from "./audit"
import { commitCity, loadCity, allCityMeta, type StoredCity } from "./cities"
import { docGet, docSet, getRedis, tableAll, type RedisLike } from "./db"
import { checkReplay, IdempotencyMismatchError, recordAppliedInTxn } from "./idempotency"
import { writeLedger } from "./ledger"
import { getOwnClub, type ClubView } from "./clubs"
import { getAccount } from "./accounts"

/**
 * City Wars orchestration (Req 7, 8), Redis port — simplified.
 * Queue:    `doc:cw_queue:{accountId}` {joinedAt}
 * Rounds:   `doc:cw_round:{id}` {round: WarRound, clubNames, scores, rewards, monster?}
 * Club membership comes from the clubs module.
 */

export type CityWarFailure = { ok: false; error: ErrorCode; fields?: Record<string, string> }
const fail = (error: ErrorCode, fields?: Record<string, string>): CityWarFailure => ({ ok: false, error, ...(fields ? { fields } : {}) })

const QUEUE_TABLE = "cw_queue"
const ROUND_TABLE = "cw_round"

interface QueueDoc { accountId: string; joinedAt: number }
interface RoundDoc {
  id: string
  round: WarRound
  clubNames: Record<string, string>
  /** accountId -> points this round */
  scores: Record<string, number>
  /** accountId -> clubId */
  memberClub: Record<string, string>
  rewards: { accountId: string; type: string; simoleons: number; status: "pending" | "granted" | "failed"; attempts: number }[]
  monster: MonsterState | null
  monsterSeed: string
}

async function allRounds(r: RedisLike = getRedis()): Promise<RoundDoc[]> {
  return tableAll<RoundDoc>(ROUND_TABLE, r)
}
async function saveRound(d: RoundDoc, r: RedisLike): Promise<void> {
  await docSet(ROUND_TABLE, d.id, d, r)
}
async function queueOf(accountId: string, r: RedisLike): Promise<QueueDoc | null> {
  return (await docGet<QueueDoc>(QUEUE_TABLE, accountId, r)) ?? null
}

/** Pairs queued players into Club-vs-Club rounds (Req 8). */
export async function runMatchmaking(now: number = Date.now()): Promise<string[]> {
  const r = getRedis()
  const queue = await tableAll<QueueDoc>(QUEUE_TABLE, r)
  if (queue.length < 2) return []
  // Group by club.
  const byClub = new Map<string, string[]>()
  for (const q of queue) {
    const club = await getOwnClub(q.accountId)
    if (!club) continue
    const list = byClub.get(club.id) ?? []
    list.push(q.accountId)
    byClub.set(club.id, list)
  }
  const clubs: EligibleClub[] = [...byClub.entries()].map(([id, members]) => ({ id, memberCount: members.length }))
  const result = matchClubs(clubs)
  const created: string[] = []
  // matchClubs pairs club ids; fall back to adjacent pairing if none matched.
  const paired = result.pairs.map(([a, b]) => [a, b] as [string, string])
  const clubIds = [...byClub.keys()]
  const roundPairs: [string, string][] = paired.length
    ? paired
    : clubIds.length >= 2 ? [[clubIds[0], clubIds[1]]] : []
  for (const [a, b] of roundPairs) {
    const round = newRound(a, b, now)
    const doc: RoundDoc = {
      id: randomUUID(),
      round,
      clubNames: {},
      scores: {},
      memberClub: {},
      rewards: [],
      monster: null,
      monsterSeed: randomUUID(),
    }
    doc.monsterSeed = doc.id
    for (const cid of [a, b]) {
      const members = byClub.get(cid) ?? []
      for (const m of members) {
        doc.memberClub[m] = cid
        doc.scores[m] = 0
      }
      const club = await getOwnClub(members[0] ?? "")
      doc.clubNames[cid] = club?.name ?? cid
    }
    // Remove paired players from the queue.
    for (const m of [...(byClub.get(a) ?? []), ...(byClub.get(b) ?? [])]) {
      await r.del(`doc:${QUEUE_TABLE}:${m}`)
    }
    await saveRound(doc, r)
    created.push(doc.id)
  }
  return created
}

/** Adds the Account to the matchmaking queue when eligible (Req 8.1). */
export async function joinMatchmaking(accountId: string): Promise<{ ok: true } | CityWarFailure> {
  const r = getRedis()
  const now = Date.now()
  const club = await getOwnClub(accountId)
  if (!club) return fail(ERROR_CODES.notFound, { club: "no_club" })
  const existing = await allRounds(r)
  for (const d of existing) {
    if (!d.round.settled && d.memberClub[accountId]) return fail(ERROR_CODES.invalidRequest, { queue: "already_in_round" })
  }
  const q = await queueOf(accountId, r)
  if (q) return { ok: true }
  const elig = matchmakingEligibility(club.members.length, false)
  if (!elig.ok) return fail(ERROR_CODES.invalidRequest, { queue: elig.reason ?? "ineligible" })
  await docSet(QUEUE_TABLE, accountId, { accountId, joinedAt: now } satisfies QueueDoc, r)
  return { ok: true }
}

export async function cancelMatchmaking(accountId: string): Promise<{ ok: true } | CityWarFailure> {
  const r = getRedis()
  const q = await queueOf(accountId, r)
  if (!q) return fail(ERROR_CODES.notFound)
  await r.del(`doc:${QUEUE_TABLE}:${accountId}`)
  return { ok: true }
}

export async function isSearching(accountId: string): Promise<boolean> {
  return (await queueOf(accountId, getRedis())) !== null
}

/** Records Action scoring inside the Action commit (Req 30.3 equivalent). */
export async function recordCityWarAction(db: unknown, accountId: string, actionKind: string, now: number = Date.now()): Promise<void> {
  const r = getRedis()
  const pts = CITY_WARS_POINTS[actionKind] ?? 0
  if (pts <= 0) return
  const rounds = (await allRounds(r)).filter((d) => !d.round.settled && d.memberClub[accountId] && isRoundActive(d.round, now))
  for (const d of rounds) {
    d.scores[accountId] = (d.scores[accountId] ?? 0) + pts
    const clubId = d.memberClub[accountId]
    const others = Object.entries(d.memberClub).filter(([, c]) => c === clubId).map(([a]) => a)
    d.round = { ...d.round, clubScores: { ...d.round.clubScores, [clubId]: others.reduce((n, a) => n + (d.scores[a] ?? 0), 0) } }
    await saveRound(d, r)
  }
}

/** Settles rounds whose end time passed (Req 8.9). */
export async function settleDueRounds(now: number = Date.now()): Promise<number> {
  const r = getRedis()
  let n = 0
  for (const d of await allRounds(r)) {
    if (d.round.settled || now < d.round.endsAt) continue
    // planRewards reads WarRound.memberScores; derive it from the doc's per-member tracking.
    const round: WarRound = {
      ...d.round,
      memberScores: Object.fromEntries(
        Object.entries(d.memberClub).map(([a, clubId]) => [a, { clubId, points: d.scores[a] ?? 0 }]),
      ),
    }
    const outcome = processRoundEnd(round, now)
    d.round = outcome.round
    const grants = outcome.grants
    for (const g of grants) {
      d.rewards.push({ accountId: g.accountId, type: g.type, simoleons: g.simoleons, status: "pending", attempts: 0 })
    }
    await saveRound(d, r)
    await processDueRewards(now)
    n++
  }
  return n
}

/** Grants pending round rewards to member Cities (Req 8.10). */
export async function processDueRewards(now: number = Date.now()): Promise<number> {
  const r = getRedis()
  let n = 0
  for (const d of await allRounds(r)) {
    for (const rw of d.rewards) {
      if (rw.status !== "pending") continue
      const loaded = await loadCity(rw.accountId, { redis: r })
      if (!loaded.ok) {
        rw.attempts++
        if (rw.attempts >= 3) rw.status = "failed"
        continue
      }
      const next = { ...loaded.city.state, simoleons: Math.min(CURRENCY.cap, loaded.city.state.simoleons + rw.simoleons) }
      const committed = await commitCity(rw.accountId, next, loaded.city.version, {
        redis: r,
        extra: async (txn) => {
          await writeLedger(txn, rw.accountId, loaded.city.id, loaded.city.state, next, `city_war_reward:${rw.type}`, now)
          await writeAudit(txn, rw.accountId, "city_war_reward", { roundId: d.id, type: rw.type, simoleons: rw.simoleons }, now)
        },
      })
      if (committed.ok) {
        rw.status = "granted"
        n++
      } else {
        rw.attempts++
        if (rw.attempts >= 3) rw.status = "failed"
      }
    }
    await saveRound(d, r)
  }
  return n
}

export async function sweepCityWars(now: number = Date.now()): Promise<void> {
  await settleDueRounds(now)
  await runMatchmaking(now)
}

// ---------------------------------------------------------------------------
// Views
// ---------------------------------------------------------------------------

export interface CityWarClubView {
  clubId: string
  name: string
  score: number
}
export interface CityWarView {
  id: string
  startsAt: number
  attackStartsAt: number
  endsAt: number
  phase: "preparing" | "attack" | "ended"
  active: boolean
  settled: boolean
  result: "win" | "tie" | "loss" | null
  winnerClubId: string | null
  clubs: CityWarClubView[]
  ownClubId: string
  ownScore: number
  members: { accountId: string; username: string; clubId: string; points: number }[]
  rivals: { accountId: string; username: string; clubId: string }[]
  rewards: { type: string; simoleons: number; status: "pending" | "granted" | "failed"; attempts: number }[]
  monster: MonsterView | null
}
export type CityWarResult = { ok: true; war: CityWarView | null; serverTime: number } | CityWarFailure

export interface MonsterView {
  health: number
  maxHealth: number
  status: "alive" | "defeated" | "undefeated"
  strikesLeft: number
}

function monsterView(m: MonsterState | null): MonsterView | null {
  if (!m) return null
  return { health: m.health, maxHealth: m.maxHealth, status: m.status, strikesLeft: 0 }
}

/** The caller's current round (running or awaiting its end), else the latest settled one. */
export async function getCityWar(accountId: string, now: number = Date.now()): Promise<CityWarResult> {
  await sweepCityWars(now)
  const club = await getOwnClub(accountId)
  if (!club) return { ok: false, error: ERROR_CODES.notFound, fields: { club: "no_club" } }
  const rounds = (await allRounds(getRedis())).filter((d) => d.memberClub[accountId])
  const d = rounds.sort((a, b) => Number(a.round.settled) - Number(b.round.settled) || b.round.startsAt - a.round.startsAt)[0]
  if (!d) return { ok: true, war: null, serverTime: now }
  const r = getRedis()
  const ownClubId = d.memberClub[accountId]
  const members = Object.entries(d.memberClub)
    .filter(([, c]) => c === ownClubId)
    .map(async ([aid]) => {
      const account = await getAccount(aid, r)
      return { accountId: aid, username: account?.username ?? aid, clubId: ownClubId, points: d.scores[aid] ?? 0 }
    })
  const memberViews = (await Promise.all(members)).sort((a, b) => b.points - a.points)
  const rivalClubId = Object.values(d.memberClub).find((c) => c !== ownClubId)
  const rivalIds = rivalClubId ? Object.entries(d.memberClub).filter(([, c]) => c === rivalClubId).map(([a]) => a) : []
  const rivals = await Promise.all(rivalIds.map(async (aid) => {
    const account = await getAccount(aid, r)
    return { accountId: aid, username: account?.username ?? aid, clubId: rivalClubId as string }
  }))
  const clubs: CityWarClubView[] = [...new Set(Object.values(d.memberClub))].map((cid) => ({
    clubId: cid,
    name: d.clubNames[cid] ?? cid,
    score: Object.entries(d.memberClub).filter(([, c]) => c === cid).reduce((n, [a]) => n + (d.scores[a] ?? 0), 0),
  }))
  const startsAt = d.round.startsAt
  const attackStartsAt = d.round.attackStartsAt
  const endsAt = d.round.endsAt
  const phase = d.round.settled || now >= endsAt ? "ended" : now >= attackStartsAt ? "attack" : "preparing"
  return {
    ok: true,
    serverTime: now,
    war: {
      id: d.id,
      startsAt,
      attackStartsAt,
      endsAt,
      phase,
      active: !d.round.settled && now >= attackStartsAt && now < endsAt,
      settled: d.round.settled,
      result: (() => {
        if (!d.round.settled) return null
        const outcome = decideOutcome(d.round)
        if (outcome.kind === "tie") return "tie" as const
        return outcome.winner === ownClubId ? ("win" as const) : ("loss" as const)
      })(),
      winnerClubId: (() => {
        if (!d.round.settled) return null
        const outcome = decideOutcome(d.round)
        return outcome.kind === "win" ? outcome.winner : null
      })(),
      clubs,
      ownClubId,
      ownScore: memberViews.reduce((n, m) => n + m.points, 0),
      members: memberViews,
      rivals,
      rewards: d.rewards.filter((x) => x.accountId === accountId).map((x) => ({ type: x.type, simoleons: x.simoleons, status: x.status, attempts: x.attempts })),
      monster: monsterView(d.monster),
    },
  }
}

// ---------------------------------------------------------------------------
// Combat (Req 7.1, 7.4-7.7, 7.9, 8.2, 8.3, 8.5)
// ---------------------------------------------------------------------------

export interface CombatSuccess {
  ok: true
  city: CityState
  cityVersion: number
  serverTime: number
  points: number
  damaged?: string[]
  effect?: DisasterEffect
  repaired?: { buildingId: string; cost: number }
  monster?: MonsterView
}
export type CombatOutcome = CombatSuccess | CityWarFailure

interface CombatBase {
  accountId: string
  cityVersion: number
  idempotencyKey: string
  requestHash: string
  clock?: () => number
}
export interface AttackInput extends CombatBase {
  actionId: string
  targetAccountId?: string
}
export interface DisasterInput extends CombatBase {
  cardId: string
  targetAccountId: string
}
export interface RepairInput extends CombatBase {
  buildingId: string
}
export interface MonsterAttackInput extends CombatBase {
  actionId: string
}

interface RoundContext {
  doc: RoundDoc
  clubId: string
  now: number
}

async function loadRoundContext(accountId: string, now: number): Promise<RoundContext | { error: CityWarFailure }> {
  const r = getRedis()
  const club = await getOwnClub(accountId)
  if (!club) return { error: fail(ERROR_CODES.notFound, { club: "no_club" }) }
  const rounds = (await allRounds(r)).filter((d) => d.memberClub[accountId] && !d.round.settled)
  const active = rounds.find((d) => isRoundActive(d.round, now)) ?? rounds.find((d) => isRoundPreparing(d.round, now))
  if (!active) return { error: fail(ERROR_CODES.invalidRequest, { round: "no_active_round" }) }
  return { doc: active, clubId: club.id, now }
}

/** Shared replay + version + round checks for combat ops. */
async function combatGuard(input: CombatBase): Promise<{ ctx: RoundContext; loaded: StoredCity } | { error: CombatOutcome }> {
  const r = getRedis()
  const clock = input.clock ?? Date.now
  const now = clock()
  const kv = r
  let replay
  try {
    replay = await checkReplay(input.accountId, input.idempotencyKey, input.requestHash, kv)
  } catch (e) {
    if (e instanceof IdempotencyMismatchError) return { error: fail(ERROR_CODES.invalidRequest, { idempotencyKey: "reused_with_different_content" }) }
    throw e
  }
  if (replay) return { error: { ok: true, city: (replay.result as CombatSuccess).city, cityVersion: (replay.result as CombatSuccess).cityVersion, serverTime: now, points: (replay.result as CombatSuccess).points ?? 0 } }
  const loaded = await loadCity(input.accountId, { redis: r })
  if (!loaded.ok) return { error: fail(ERROR_CODES.notFound) }
  if (loaded.city.version !== input.cityVersion) {
    return { error: fail(ERROR_CODES.versionConflict) }
  }
  const rc = await loadRoundContext(input.accountId, now)
  if ("error" in rc) return { error: rc.error }
  return { ctx: rc, loaded: loaded.city }
}

/** Commits a combat outcome: city delta, round score update, idempotency record. */
async function commitCombat(
  input: CombatBase,
  ctx: RoundContext,
  stored: import("./cities").StoredCity,
  next: CityState,
  points: number,
  reason: string,
  extra: Record<string, unknown> = {},
): Promise<CombatOutcome> {
  const r = getRedis()
  const now = (input.clock ?? Date.now)()
  const clubId = ctx.clubId
  ctx.doc.scores[input.accountId] = (ctx.doc.scores[input.accountId] ?? 0) + points
  const members = Object.entries(ctx.doc.memberClub).filter(([, c]) => c === clubId).map(([a]) => a)
  ctx.doc.round = { ...ctx.doc.round, clubScores: { ...ctx.doc.round.clubScores, [clubId]: members.reduce((n, a) => n + (ctx.doc.scores[a] ?? 0), 0) } }
  let body: CombatSuccess | undefined
  const committed = await commitCity(input.accountId, next, stored.version, {
    redis: r,
    lastSettledAt: new Date(now),
    extra: async (txn) => {
      await writeLedger(txn, input.accountId, stored.id, stored.state, next, reason, now)
      await saveRound(ctx.doc, r)
      await writeAudit(txn, input.accountId, reason, { roundId: ctx.doc.id, points, ...extra }, now)
      body = { ok: true, city: next, cityVersion: stored.version + 1, serverTime: now, points, ...extra }
      await recordAppliedInTxn(input.accountId, input.idempotencyKey, input.requestHash, body, txn)
    },
  })
  if (committed.ok) return body!
  if (committed.error === ERROR_CODES.versionConflict) return fail(ERROR_CODES.versionConflict)
  return fail(committed.error)
}

/** Attacks a rival member (or plays a defence action) for Club points (Req 7.1-7.7). */
export async function performAttack(input: AttackInput): Promise<CombatOutcome> {
  const guard = await combatGuard(input)
  if ("error" in guard) return guard.error
  const { ctx, loaded } = guard
  const now = (input.clock ?? Date.now)()
  if (!isRoundActive(ctx.doc.round, now)) return fail(ERROR_CODES.invalidRequest, { round: "not_active" })
  const settled = settle(loaded.state, now).state
  // Defence actions have no target; attack actions need a rival target.
  const def = ATTACK_ACTIONS[input.actionId]
  const isDefence = def?.kind === "defence"
  if (isDefence) {
    const remaining_cd = cooldownRemaining(input.actionId, undefined, now)
    if (remaining_cd > 0) return fail(ERROR_CODES.invalidRequest, { cooldown: String(remaining_cd) })
  } else {
    if (!def || def.kind !== "attack") return fail(ERROR_CODES.invalidRequest, { action: "unknown_action" })
    if (!input.targetAccountId) return fail(ERROR_CODES.invalidRequest, { target: "required" })
    const targetClub = ctx.doc.memberClub[input.targetAccountId]
    if (!targetClub || targetClub === ctx.clubId) return fail(ERROR_CODES.invalidRequest, { target: "invalid" })
  }
  const charged = chargeAttackCost(settled, input.actionId)
  if (!charged.ok) return fail(ERROR_CODES.insufficientFunds)
  // The attack damages the target's City; the actor only pays the cost and scores points.
  let damaged: string[] | undefined
  const targetId = input.targetAccountId
  if (!isDefence && targetId) {
    const targetLoaded = await loadCity(targetId, { redis: getRedis() })
    if (targetLoaded.ok) {
      const targetSettled = settle(targetLoaded.city.state, now).state
      const applied = applyAttackAction(targetSettled, input.actionId, `${ctx.doc.id}:${input.accountId}:${now}`)
      if (applied.ok) {
        damaged = [...applied.damaged]
        await commitCity(targetId, applied.state, targetLoaded.city.version, {
          redis: getRedis(),
          extra: async (txn) => {
            await writeLedger(txn, targetId, targetLoaded.city.id, targetLoaded.city.state, applied.state, "city_war_attack_received", now)
          },
        })
      }
    }
  }
  const points = pointsFor(input.actionId)
  return commitCombat(input, ctx, loaded, charged.state, points, "city_war_attack", { actionId: input.actionId, ...(damaged ? { damaged } : {}) })
}

/** Plays a disaster card on a rival (Req 8.2, 8.3). */
export async function playDisasterCard(input: DisasterInput): Promise<CombatOutcome> {
  const guard = await combatGuard(input)
  if ("error" in guard) return guard.error
  const { ctx, loaded } = guard
  const now = (input.clock ?? Date.now)()
  if (!isRoundActive(ctx.doc.round, now)) return fail(ERROR_CODES.invalidRequest, { round: "not_active" })
  const targetClub = ctx.doc.memberClub[input.targetAccountId]
  if (!targetClub || targetClub === ctx.clubId) return fail(ERROR_CODES.invalidRequest, { target: "invalid" })
  const owned = (loaded.state.disasterCards?.[input.cardId as keyof typeof loaded.state.disasterCards] ?? 0) as number
  const r = applyDisasterCard(input.cardId, owned, now)
  if (!r.ok) return fail(ERROR_CODES.invalidRequest, { card: String(r.error) })
  const points = r.points
  const next = {
    ...loaded.state,
    disasterCards: { ...(loaded.state.disasterCards ?? {}), [input.cardId]: r.remaining },
  } as CityState
  return commitCombat(input, ctx, loaded, next, points, "city_war_disaster", { cardId: input.cardId, effect: r.effect })
}

/** Repairs war damage on one of the actor's buildings (Req 8.5). */
export async function repairWarDamage(input: RepairInput): Promise<CombatOutcome> {
  const guard = await combatGuard(input)
  if ("error" in guard) return guard.error
  const { ctx, loaded } = guard
  const now = (input.clock ?? Date.now)()
  if (!isRoundActive(ctx.doc.round, now)) return fail(ERROR_CODES.invalidRequest, { round: "not_active" })
  const settled = settle(loaded.state, now).state
  const r = repairBuilding(settled, input.buildingId)
  if (!r.ok) return fail(ERROR_CODES.invalidRequest, { repair: String(r.error) })
  return commitCombat(input, ctx, loaded, r.state, 0, "city_war_repair", { repaired: { buildingId: input.buildingId, cost: r.cost } })
}

/** Attacks the round's monster for Club points (Req 8.6). */
export async function attackMonster(input: MonsterAttackInput): Promise<CombatOutcome> {
  const guard = await combatGuard(input)
  if ("error" in guard) return guard.error
  const { ctx, loaded } = guard
  const now = (input.clock ?? Date.now)()
  if (!isRoundActive(ctx.doc.round, now)) return fail(ERROR_CODES.invalidRequest, { round: "not_active" })
  if (!ctx.doc.monster || ctx.doc.monster.status !== "alive") {
    return fail(ERROR_CODES.invalidRequest, { monster: "none" })
  }
  const settled = settle(loaded.state, now).state
  const def = ATTACK_ACTIONS[input.actionId]
  if (!def || def.kind !== "defence" || (def.monsterDamage ?? 0) <= 0) {
    return fail(ERROR_CODES.invalidRequest, { action: "not_a_monster_action" })
  }
  const charged = chargeAttackCost(settled, input.actionId)
  if (!charged.ok) return fail(ERROR_CODES.insufficientFunds)
  const damage = monsterDamageOf(input.actionId)
  ctx.doc.monster = applyMonsterDamage(ctx.doc.monster, input.accountId, damage)
  if (ctx.doc.monster.status === "defeated") ctx.doc.monster = closeMonsterRound(ctx.doc.monster)
  const points = Math.floor(damage / 10)
  return commitCombat(input, ctx, loaded, charged.state, points, "city_war_monster", { monster: monsterView(ctx.doc.monster) })
}

/** Monster counter-strikes against a random participant (scheduler). */
export async function processMonsterStrikes(now: number = Date.now()): Promise<number> {
  const r = getRedis()
  let n = 0
  for (const d of await allRounds(r)) {
    if (!d.monster || d.monster.status !== "alive" || !isRoundActive(d.round, now)) continue
    const due = monsterStrikesDue(d.round.startsAt, now)
    if (due <= 0) continue
    const participants = Object.keys(d.memberClub)
    const targetId = pickMonsterTarget(participants, d.monsterSeed)
    if (!targetId) continue
    const loaded = await loadCity(targetId, { redis: r })
    if (!loaded.ok) continue
    const strike = applyMonsterStrike(settle(loaded.city.state, now).state, `${d.monsterSeed}:${now}`)
    if (!strike.ok) continue
    const committed = await commitCity(targetId, strike.state, loaded.city.version, {
      redis: r,
      extra: async (txn) => {
        await writeLedger(txn, targetId, loaded.city.id, loaded.city.state, strike.state, "city_war_monster_strike", now)
        await writeAudit(txn, targetId, "city_war_monster_strike", { roundId: d.id, damaged: strike.damaged }, now)
      },
    })
    if (committed.ok) n++
  }
  return n
}

export { spawnMonster, planMonsterRewards, planRewards, rewardKey, decideOutcome, isRoundPreparing, isRoundActive, pointsFor, CITY_WARS_CONFIG }
export type { RewardGrant }
