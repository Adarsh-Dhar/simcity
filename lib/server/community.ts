import { context, reddit } from "@devvit/web/server"
import { ROAD_TYPES } from "../game/config"
import { createInitialCity, settle } from "../game/engine"
import type { Building, CityState } from "../game/types"
import { ERROR_CODES } from "../shared/errorCodes"
import {
  COMMUNITY_CITY_ID,
  COMMUNITY_CONFIG,
  COMMUNITY_ERRORS,
  COMMUNITY_KEYS,
  COMMUNITY_ROLES,
  type ActivityEntry,
  type CommunityErrorCode,
  type CommunityMe,
  type CommunityRole,
  type CommunityStats,
} from "../shared/community"
import type { CityActionKind, EngineCall } from "./cityActions"
import { commitCity, createCity, loadCity } from "./cities"
import { docGet, docKey, getRedis, type RedisLike } from "./db"
import { checkReplay, IdempotencyMismatchError, recordAppliedInTxn } from "./idempotency"
import { writeLedger, type ZWriter } from "./ledger"
import { findLimitViolation } from "./pipeline"
import { deriveTasks, getRank, recordTasksInTxn } from "./reputation"
import { WORK_ORDERS_BY_RANK, type CommunityRank } from "../shared/reputation"
import { EMPTY_ALLOWANCE, TREASURY_CONFIG, remainingOf, toAllowanceView, type AllowanceView, type PlayerAllowance, type TreasuryConfig } from "../shared/treasury"
import { currentAllowance, spendInTxn } from "./treasury"

/**
 * Community City: ONE persistent city per subreddit installation, edited by many players.
 *
 * Design (see the plan):
 *  - The shared city is an ordinary `StoredCity` stored under `COMMUNITY_CITY_ID`, so the whole
 *    existing engine, renderer and settle() logic keep working unchanged.
 *  - Every City Action goes through `runCommunityAction`, which (1) allowlists the action kind,
 *    (2) checks ownership/moderator rules from a before/after diff, (3) bills the PLAYER'S wallet
 *    (not the treasury) from the Simoleon delta, (4) consumes a daily work order, and (5) commits
 *    city + player + activity feed atomically.
 *  - The client's `cityVersion` is NOT used for concurrency. With many players it would conflict
 *    on almost every request. The server retries on fresh state and validates semantically
 *    (plot empty, wallet funded, ownership) instead.
 */

// ---------------------------------------------------------------------------
// Keys
// ---------------------------------------------------------------------------

const PLAYER_TABLE = COMMUNITY_KEYS.playerTable
const playerKey = (id: string) => docKey(PLAYER_TABLE, id)
export const ACTIVITY_KEY = COMMUNITY_KEYS.activity
export const CONTRIB_KEY = COMMUNITY_KEYS.contrib
const MODS_CACHE_KEY = "key:community:mods"

// ---------------------------------------------------------------------------
// Player documents
// ---------------------------------------------------------------------------

export interface PlayerDoc {
  id: string
  username: string
  role: CommunityRole
  /** Personal wallet in Simoleons. Never negative. */
  wallet: number
  /** Optimistic-concurrency counter; bumped on every write. */
  rev: number
  workOrders: { date: string; used: number }
  stats: CommunityStats
  joinedAt: number
  /** Daily treasury allowance (see lib/server/treasury.ts). Absent until the first action or visit of a day. */
  allowance?: PlayerAllowance
}

export const dayKey = (now: number) => new Date(now).toISOString().slice(0, 10)

function newPlayer(id: string, username: string, now: number): PlayerDoc {
  return {
    id,
    username,
    role: "builder",
    wallet: COMMUNITY_CONFIG.starterWallet,
    rev: 0,
    workOrders: { date: dayKey(now), used: 0 },
    stats: { built: 0, spent: 0 },
    joinedAt: now,
  }
}

/** Creates the player on first use. Atomic: concurrent first requests converge on one document. */
export async function ensurePlayer(
  id: string,
  username: string,
  now: number = Date.now(),
  r: RedisLike = getRedis(),
): Promise<PlayerDoc> {
  const key = playerKey(id)
  for (let attempt = 0; attempt < 5; attempt++) {
    const existing = await r.get(key)
    if (existing !== undefined) return JSON.parse(existing) as PlayerDoc
    const txn = await r.watch(key)
    if ((await r.get(key)) !== undefined) {
      await txn.discard().catch(() => undefined)
      continue
    }
    const doc = newPlayer(id, username, now)
    await txn.multi()
    await txn.set(key, JSON.stringify(doc))
    await txn.zAdd(COMMUNITY_KEYS.players, { member: id, score: now }) // lets the ranking job iterate all players
    await txn.zAdd(COMMUNITY_KEYS.seen, { member: id, score: now })
    const res = await txn.exec()
    if (res !== null && res !== undefined) return doc
  }
  const final = await r.get(key)
  if (final === undefined) throw new Error("could not create player")
  return JSON.parse(final) as PlayerDoc
}

export async function getPlayer(id: string, r: RedisLike = getRedis()): Promise<PlayerDoc | undefined> {
  return docGet<PlayerDoc>(PLAYER_TABLE, id, r)
}

/** Sets the player's (cosmetic) role. Roles are specialisations, not permissions, in this release. */
export async function setPlayerRole(id: string, role: CommunityRole, r: RedisLike = getRedis()): Promise<PlayerDoc | undefined> {
  if (!COMMUNITY_ROLES.includes(role)) return undefined
  const key = playerKey(id)
  for (let attempt = 0; attempt < 5; attempt++) {
    const txn = await r.watch(key)
    const raw = await r.get(key)
    if (raw === undefined) {
      await txn.discard().catch(() => undefined)
      return undefined
    }
    const doc = JSON.parse(raw) as PlayerDoc
    const next: PlayerDoc = { ...doc, role, rev: doc.rev + 1 }
    await txn.multi()
    await txn.set(key, JSON.stringify(next))
    const res = await txn.exec()
    if (res !== null && res !== undefined) return next
  }
  return undefined
}

/** `toMe` with the player's stored rank (one extra GET). Use this in routes. */
export async function loadMe(p: PlayerDoc, isModerator: boolean, now: number, r: RedisLike = getRedis()): Promise<CommunityMe> {
  const { allowance } = await currentAllowance(p.id, p.allowance, now, r, { claim: false })
  return toMe(p, isModerator, now, await getRank(p.id, r), toAllowanceView(allowance))
}

export function toMe(
  p: PlayerDoc,
  isModerator: boolean,
  now: number,
  rank: CommunityRank = "newcomer",
  allowance: AllowanceView = EMPTY_ALLOWANCE,
): CommunityMe {
  const used = p.workOrders.date === dayKey(now) ? p.workOrders.used : 0
  const perDay = WORK_ORDERS_BY_RANK[rank]
  return {
    id: p.id,
    username: p.username,
    role: p.role,
    rank,
    wallet: p.wallet,
    allowance,
    workOrdersLeft: Math.max(0, perDay - used),
    workOrdersPerDay: perDay,
    isModerator,
    stats: p.stats,
  }
}

// ---------------------------------------------------------------------------
// Moderators
// ---------------------------------------------------------------------------

export type ModeratorChecker = (playerId: string, username: string) => Promise<boolean>

async function redditModeratorChecker(_playerId: string, username: string): Promise<boolean> {
  const r = getRedis()
  try {
    const cached = await r.get(MODS_CACHE_KEY)
    if (cached !== undefined) return (JSON.parse(cached) as string[]).includes(username.toLowerCase())
    const subredditName = context.subredditName
    if (!subredditName) return false
    const mods = await reddit.getModerators({ subredditName }).all()
    const names = mods.map((m) => m.username.toLowerCase())
    await r.set(MODS_CACHE_KEY, JSON.stringify(names), { expireInSeconds: 600 })
    return names.includes(username.toLowerCase())
  } catch {
    return false
  }
}

let moderatorChecker: ModeratorChecker = redditModeratorChecker

/** Test seam: replace how moderators are identified. Pass undefined to restore the default. */
export function setModeratorChecker(fn: ModeratorChecker | undefined): void {
  moderatorChecker = fn ?? redditModeratorChecker
}

export const isModerator = (playerId: string, username: string) => moderatorChecker(playerId, username)

// ---------------------------------------------------------------------------
// Shared city bootstrap
// ---------------------------------------------------------------------------

/** Creates the one shared city if it doesn't exist. Idempotent and race-safe (createCity is atomic). */
export async function ensureCommunityCity(now: number = Date.now(), r: RedisLike = getRedis()): Promise<void> {
  const base = createInitialCity(COMMUNITY_CITY_ID, now)
  const state: CityState = { ...base, simoleons: COMMUNITY_CONFIG.starterTreasury }
  await createCity(COMMUNITY_CITY_ID, state, { username: "community", redis: r })
}

// ---------------------------------------------------------------------------
// Policy: which actions exist in the community game, and who pays
// ---------------------------------------------------------------------------

interface Policy {
  /** Who pays Simoleons. "allowance": the treasury pays, capped by the player's daily allowance. "player": their wallet. "none": must be free. */
  payer: "player" | "allowance" | "treasury" | "none"
  /** Consumes one of the player's daily work orders. */
  workOrder: boolean
  /** Only moderators may do this (until proposals/votes exist for it). */
  modOnly?: boolean
}

/**
 * Allowlist. Anything NOT listed is rejected, which keeps the 60+ BuildIt actions (trade, clubs,
 * omega, disasters...) out of the shared city. Edit this table to open or close gameplay.
 */
export const COMMUNITY_POLICY: Partial<Record<CityActionKind, Policy>> = {
  placeBuilding: { payer: "allowance", workOrder: true },
  placeRoadPath: { payer: "allowance", workOrder: true },
  upgradeRoad: { payer: "allowance", workOrder: true },
  upgradeBuilding: { payer: "allowance", workOrder: true },
  requestResidentialUpgrade: { payer: "allowance", workOrder: true },
  moveBuilding: { payer: "none", workOrder: false },
  demolishBuilding: { payer: "none", workOrder: false },
  bulldozeBuilding: { payer: "none", workOrder: false },
  bulldozeRoadPath: { payer: "none", workOrder: false },
  collectTaxes: { payer: "none", workOrder: false },
  expandPlot: { payer: "treasury", workOrder: false, modOnly: true },
}

const ROAD_BUILDING_IDS: ReadonlySet<string> = new Set(Object.values(ROAD_TYPES).map((r) => r.buildingId))
const isRoadPiece = (b: Building) => ROAD_BUILDING_IDS.has(b.type)

// ---------------------------------------------------------------------------
// Pure helpers (exported for tests)
// ---------------------------------------------------------------------------

export type Rejection = { code: CommunityErrorCode | string; message: string }

/**
 * Ownership rule, computed from the before/after diff so it holds for every action kind:
 *  - removing any building requires owning it (or being a moderator);
 *  - moving/rotating a building, or changing its level/tier/plan, requires owning it,
 *    except road pieces, which anyone may upgrade (they pay for it).
 * Pieces without an owner (the starter City Hall, legacy data) can only be touched by moderators.
 */
export function ownershipViolation(before: CityState, after: CityState, playerId: string, isMod: boolean): Rejection | null {
  if (isMod) return null
  const afterById = new Map(after.buildings.map((b) => [b.id, b]))
  for (const b of before.buildings) {
    const a = afterById.get(b.id)
    const mine = b.ownerId === playerId
    if (!a) {
      if (!mine) return { code: COMMUNITY_ERRORS.notOwner, message: "You can only remove buildings you built." }
      continue
    }
    const moved = a.x !== b.x || a.y !== b.y || a.rotation !== b.rotation || a.type !== b.type
    const levelled =
      a.level !== b.level ||
      a.pendingLevel !== b.pendingLevel ||
      a.tier !== b.tier ||
      a.evolutionStage !== b.evolutionStage ||
      a.plan !== b.plan
    if (isRoadPiece(b)) {
      // Road upgrades change `type` (dirt -> street -> avenue -> highway); position/rotation still require ownership.
      const roadMoved = a.x !== b.x || a.y !== b.y || a.rotation !== b.rotation
      if (roadMoved && !mine) return { code: COMMUNITY_ERRORS.notOwner, message: "You can only move roads you built." }
      continue
    }
    if ((moved || levelled) && !mine) {
      return { code: COMMUNITY_ERRORS.notOwner, message: "You can only change buildings you built." }
    }
  }
  return null
}

/** True when the action took cityCash, inventory or special items. The community game doesn't support that. */
export function nonSimoleonCost(before: CityState, after: CityState): boolean {
  if (after.cityCash < before.cityCash) return true
  for (const [k, v] of Object.entries(before.inventory ?? {})) {
    if (typeof v === "number" && (after.inventory?.[k as keyof typeof after.inventory] ?? 0) < v) return true
  }
  for (const [k, v] of Object.entries(before.specialItems ?? {})) {
    if (typeof v === "number" && (after.specialItems?.[k as keyof typeof after.specialItems] ?? 0) < v) return true
  }
  return false
}

/** Stamps owner/time on new pieces, and records upgraders as contributors on changed ones. */
export function stampAuthorship(before: CityState, after: CityState, playerId: string, username: string, now: number): CityState {
  const beforeById = new Map(before.buildings.map((b) => [b.id, b]))
  const buildings = after.buildings.map((b) => {
    const prev = beforeById.get(b.id)
    if (!prev) return { ...b, ownerId: playerId, ownerName: username, builtAt: now }
    const levelled = b.level !== prev.level || b.pendingLevel !== prev.pendingLevel
    if (levelled && b.ownerId !== playerId) {
      const list = b.contributors ?? []
      if (!list.includes(playerId) && list.length < 10) return { ...b, contributors: [...list, playerId] }
    }
    return b
  })
  return { ...after, buildings }
}

/** "built 2 Cottage, 1 Dirt Road"-style summary of what an action added. */
export function describeChange(before: CityState, after: CityState, kind: string): string {
  const beforeIds = new Set(before.buildings.map((b) => b.id))
  const afterIds = new Set(after.buildings.map((b) => b.id))
  const added = after.buildings.filter((b) => !beforeIds.has(b.id))
  const removed = before.buildings.filter((b) => !afterIds.has(b.id))
  const tally = (list: Building[]) => {
    const m = new Map<string, number>()
    for (const b of list) m.set(b.type, (m.get(b.type) ?? 0) + 1)
    return [...m.entries()].map(([t, n]) => `${n} ${t}`).join(", ")
  }
  if (added.length) return `built ${tally(added)}`
  if (removed.length) return `removed ${tally(removed)}`
  switch (kind) {
    case "upgradeBuilding":
    case "requestResidentialUpgrade":
    case "upgradeRoad":
      return "upgraded a building"
    case "moveBuilding":
      return "moved a building"
    case "collectTaxes":
      return "collected taxes"
    case "expandPlot":
      return "expanded the city"
    default:
      return kind
  }
}

// ---------------------------------------------------------------------------
// The action runner
// ---------------------------------------------------------------------------

export interface CommunityActionBody {
  city: CityState
  cityVersion: number
  serverTime: number
  events: unknown[]
  me: CommunityMe
}

export type CommunityResult =
  | { kind: "applied"; body: CommunityActionBody }
  | { kind: "replayed"; body: unknown }
  | { kind: "rejected"; code: string; message: string; serverTime: number }
  | { kind: "key_reuse" }
  | { kind: "busy"; serverTime: number }
  | { kind: "not_found" }
  | { kind: "newer_version" }

export interface CommunityActionInput {
  playerId: string
  username: string
  kind: CityActionKind
  idempotencyKey: string
  requestHash: string
  apply: EngineCall
  clock?: () => number
  redis?: RedisLike
  /** Test seam: override the treasury/allowance tuning. */
  treasuryConfig?: TreasuryConfig
}

const MAX_ATTEMPTS = 8

export async function runCommunityAction(input: CommunityActionInput): Promise<CommunityResult> {
  const clock = input.clock ?? Date.now
  const r = input.redis ?? getRedis()
  const reject = (code: string, message: string): CommunityResult => ({ kind: "rejected", code, message, serverTime: clock() })

  const policy = COMMUNITY_POLICY[input.kind]
  if (!policy) return reject(COMMUNITY_ERRORS.actionNotAllowed, "That action isn't available in the community city.")
  const mod = await isModerator(input.playerId, input.username)
  if (policy.modOnly && !mod) return reject(COMMUNITY_ERRORS.modOnly, "Only moderators can do that for now.")

  await ensureCommunityCity(clock(), r)
  const pKey = playerKey(input.playerId)
  const scopedKey = `${input.playerId}:${input.idempotencyKey}`

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const loaded = await loadCity(COMMUNITY_CITY_ID, { redis: r })
    if (!loaded.ok) return loaded.error === ERROR_CODES.newerVersion ? { kind: "newer_version" } : { kind: "not_found" }
    const stored = loaded.city
    const now = clock()
    const player = await ensurePlayer(input.playerId, input.username, now, r)

    try {
      const replay = await checkReplay(input.playerId, input.idempotencyKey, input.requestHash, r)
      if (replay) return { kind: "replayed", body: replay.result }
    } catch (e) {
      if (e instanceof IdempotencyMismatchError) return { kind: "key_reuse" }
      throw e
    }

    const settled = settle(stored.state, now).state

    // Work orders reset each UTC day.
    const today = dayKey(now)
    const used = player.workOrders.date === today ? player.workOrders.used : 0
    const rank = await getRank(input.playerId, r)
    if (policy.workOrder && used >= WORK_ORDERS_BY_RANK[rank]) {
      return reject(COMMUNITY_ERRORS.noWorkOrders, "You're out of work orders for today. They reset at 00:00 UTC.")
    }

    // Today's frozen allocation and this player's allowance. Only acting players may claim a late-joiner slot.
    const { alloc, allowance } = await currentAllowance(input.playerId, player.allowance, now, r, {
      claim: policy.payer === "allowance",
      treasury: settled.simoleons,
      cfg: input.treasuryConfig ?? TREASURY_CONFIG,
    })
    let allowanceSpent = 0

    const result = input.apply(settled, now, scopedKey, new Set<string>())
    if (!result.ok) return reject(result.error.code, result.error.message)
    let next = result.state

    // Ownership rules (from the diff).
    const violation = ownershipViolation(settled, next, input.playerId, mod)
    if (violation) return reject(violation.code, violation.message)

    // Billing. Only Simoleons are supported; anything else the engine took is refused.
    if (nonSimoleonCost(settled, next)) {
      return reject(COMMUNITY_ERRORS.unsupportedCost, "That action needs resources the community city doesn't support yet.")
    }
    const delta = next.simoleons - settled.simoleons
    let wallet = player.wallet
    let spent = 0
    if (policy.payer === "player") {
      if (delta < 0) {
        spent = -delta
        if (wallet < spent) {
          return reject(COMMUNITY_ERRORS.insufficientWallet, `You need $${spent - wallet} more in your wallet.`)
        }
        wallet -= spent
        next = { ...next, simoleons: settled.simoleons } // treasury untouched
      } else if (delta > 0) {
        wallet += delta // refund goes back to the player, not the treasury
        next = { ...next, simoleons: settled.simoleons }
      }
    } else if (policy.payer === "allowance") {
      // The treasury pays (the engine already debited it); the player's daily allowance caps it. A refund stays in the treasury.
      if (delta < 0) {
        spent = -delta
        const left = remainingOf(allowance)
        if (spent > left) {
          return reject(COMMUNITY_ERRORS.allowanceExceeded, `Your daily allowance has $${Math.floor(left)} left; this costs $${spent}.`)
        }
        if (next.simoleons < alloc.floor) {
          return reject(COMMUNITY_ERRORS.treasuryFloor, "The community treasury is at its protected reserve.")
        }
        allowanceSpent = spent
      }
    } else if (policy.payer === "none" && delta < 0) {
      return reject(COMMUNITY_ERRORS.unsupportedCost, "That action unexpectedly costs money.")
    } else if (policy.payer === "treasury" && delta < 0 && !mod) {
      return reject(COMMUNITY_ERRORS.modOnly, "Only moderators can spend the treasury for now.")
    }

    if (policy.payer === "player") {
      // The wallet paid, not the treasury: the engine still logged the spend against
      // city.simoleons before billing restored it, so those ledger entries are phantom.
      // Entries already in `settled` (real treasury movements) and non-Simoleon grants
      // that actually landed in the city are kept.
      const settledIds = new Set(settled.ledger.map((e) => e.id))
      next = { ...next, ledger: next.ledger.filter((e) => settledIds.has(e.id) || e.resource !== "simoleons") }
    }

    next = stampAuthorship(settled, next, input.playerId, player.username, now)

    const limit = findLimitViolation(stored.state, next)
    if (limit) return reject(limit, "That would exceed a game limit.")

    // Activity ranking: one pending task per new/upgraded building they own. Only actions that spent a
    // work order qualify, so the daily work-order limit also bounds how fast anyone can rank up.
    const tasks = policy.workOrder ? deriveTasks(settled, next, input.playerId, now) : []

    const addedBuildings = next.buildings.filter((b) => !settled.buildings.some((o) => o.id === b.id))
    const builtNonRoad = addedBuildings.filter((b) => !isRoadPiece(b)).length
    const nextPlayer: PlayerDoc = {
      ...player,
      wallet,
      rev: player.rev + 1,
      workOrders: { date: today, used: used + (policy.workOrder ? 1 : 0) },
      stats: { built: player.stats.built + builtNonRoad, spent: player.stats.spent + spent },
      allowance: { ...allowance, spent: allowance.spent + allowanceSpent },
    }
    const entry: ActivityEntry = {
      id: `${now}-${input.playerId}-${input.idempotencyKey}`,
      at: now,
      playerId: input.playerId,
      username: player.username,
      kind: input.kind,
      summary: describeChange(settled, next, input.kind),
      ...(spent > 0 ? { cost: spent } : {}),
    }

    let body: CommunityActionBody | undefined
    const committed = await commitCity(COMMUNITY_CITY_ID, next, stored.version, {
      redis: r,
      lastSettledAt: new Date(now),
      watchKeys: [pKey],
      guard: async (rr) => {
        const raw = await rr.get(pKey)
        return raw !== undefined && (JSON.parse(raw) as PlayerDoc).rev === player.rev
      },
      extra: async (txn) => {
        const writer: ZWriter = txn
        await writeLedger(writer, input.playerId, stored.id, stored.state, next, input.kind, now)
        await txn.set(pKey, JSON.stringify(nextPlayer))
        await txn.zAdd(COMMUNITY_KEYS.seen, { member: input.playerId, score: now })
        if (allowanceSpent > 0) await spendInTxn(txn, alloc.day, allowanceSpent)
        await recordTasksInTxn(tasks, txn)
        if (input.kind !== "collectTaxes") {
          await txn.zAdd(ACTIVITY_KEY, { member: JSON.stringify(entry), score: now })
          await txn.zRemRangeByRank(ACTIVITY_KEY, 0, -(COMMUNITY_CONFIG.activityMax + 1))
        }
        await txn.zAdd(CONTRIB_KEY, { member: input.playerId, score: nextPlayer.stats.spent })
        body = {
          city: next,
          cityVersion: stored.version + 1,
          serverTime: now,
          events: result.events ?? [],
          me: toMe(nextPlayer, mod, now, rank, toAllowanceView(nextPlayer.allowance!)),
        }
        await recordAppliedInTxn(input.playerId, input.idempotencyKey, input.requestHash, { ok: true, ...body }, txn)
      },
    })
    if (committed.ok) return { kind: "applied", body: body! }
    if (committed.error === ERROR_CODES.versionConflict) continue // someone else committed first; retry on fresh state
    return { kind: "not_found" }
  }
  return { kind: "busy", serverTime: clock() }
}

// ---------------------------------------------------------------------------
// Reads: activity, leaderboard, daily snapshot
// ---------------------------------------------------------------------------

export async function getActivity(limit = 50, r: RedisLike = getRedis()): Promise<ActivityEntry[]> {
  const rows = await r.zRange(ACTIVITY_KEY, 0, Math.max(0, limit - 1), { reverse: true, by: "rank" })
  return rows.map((row) => JSON.parse(row.member) as ActivityEntry)
}

export async function getContributionLeaderboard(
  limit = 20,
  r: RedisLike = getRedis(),
): Promise<{ playerId: string; username: string; spent: number }[]> {
  const rows = await r.zRange(CONTRIB_KEY, 0, Math.max(0, limit - 1), { reverse: true, by: "rank" })
  const out: { playerId: string; username: string; spent: number }[] = []
  for (const row of rows) {
    const p = await getPlayer(row.member, r)
    out.push({ playerId: row.member, username: p?.username ?? row.member, spent: row.score })
  }
  return out
}

export interface DailySnapshot {
  date: string
  population: number
  treasury: number
  buildings: number
  builders: number
}

/** Called by the 00:00 scheduler: records a history row and posts a feed entry. Never mutates the city. */
export async function recordDailySnapshot(now: number = Date.now(), r: RedisLike = getRedis()): Promise<DailySnapshot | null> {
  const loaded = await loadCity(COMMUNITY_CITY_ID, { redis: r })
  if (!loaded.ok) return null
  const city = settle(loaded.city.state, now).state
  const snap: DailySnapshot = {
    date: dayKey(now),
    population: Math.floor(city.population ?? 0),
    treasury: Math.floor(city.simoleons),
    buildings: city.buildings.length,
    builders: await r.zCard(CONTRIB_KEY),
  }
  await r.set(docKey("snapshot", snap.date), JSON.stringify(snap))
  const entry: ActivityEntry = {
    id: `daily-${snap.date}`,
    at: now,
    playerId: "system",
    username: "City Hall",
    kind: "daily",
    summary: `Daily report: ${snap.population} residents, $${snap.treasury} in the treasury, ${snap.buildings} buildings`,
  }
  await r.zAdd(ACTIVITY_KEY, { member: JSON.stringify(entry), score: now })
  await r.zRemRangeByRank(ACTIVITY_KEY, 0, -(COMMUNITY_CONFIG.activityMax + 1))
  return snap
}
