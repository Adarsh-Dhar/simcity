import { context, reddit } from "@devvit/web/server"
import { ROAD_TYPES, SPECIAL_ITEM_IDS, STORAGE_EXPANSION } from "../game/config"
import { createInitialCity, settle } from "../game/engine"
import type { Building, CityState } from "../game/types"
import { ERROR_CODES } from "../shared/errorCodes"
import {
  COMMUNITY_CITY_ID,
  COMMUNITY_CONFIG,
  COMMUNITY_ERRORS,
  COMMUNITY_KEYS,
  type ActivityEntry,
  type CommunityErrorCode,
  type CommunityMe,
  type CommunityStats,
} from "../shared/community"
import type { CityActionKind, EngineCall } from "./cityActions"
import { commitCity, createCity, loadCity } from "./cities"
import { docGet, docKey, getRedis, type RedisLike } from "./db"
import { checkReplay, IdempotencyMismatchError, recordAppliedInTxn } from "./idempotency"
import { writeLedger, type ZWriter } from "./ledger"
import { findLimitViolation } from "./pipeline"
import { deriveTasks, getRank, recordTasksInTxn } from "./reputation"
import { adminMode as adminModeEnabled } from "./adminMode"
import { WORK_ORDERS_BY_RANK, type CommunityRank } from "../shared/reputation"
import { EMPTY_ALLOWANCE, TREASURY_CONFIG, remainingOf, toAllowanceView, type AllowanceView, type PlayerAllowance, type TreasuryConfig } from "../shared/treasury"
import { currentAllowance, dailySpentKey, getSpentToday, setSpentInTxn } from "./treasury"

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

/** `toMe` with the player's stored rank (one extra GET). Use this in routes. */
export async function loadMe(p: PlayerDoc, isModerator: boolean, now: number, r: RedisLike = getRedis()): Promise<CommunityMe> {
  const { allowance } = await currentAllowance(p.id, p.allowance, now, r, { claim: false })
  const view = toAllowanceView(allowance)
  if (isUnrestrictedCommunityUser(p.id, p.username)) view.unlimited = true
  return toMe(p, isModerator, now, await getRank(p.id, r), view)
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
    subredditName: safeSubredditName(),
    rank,
    wallet: p.wallet,
    allowance,
    workOrdersLeft: Math.max(0, perDay - used),
    workOrdersPerDay: perDay,
    isModerator,
    adminMode: adminModeEnabled(),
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

export function safeSubredditName(): string {
  try {
    return context.subredditName || "Community City"
  } catch {
    return "Community City"
  }
}

export const isModerator = (playerId: string, username: string) => moderatorChecker(playerId, username)

/**
 * Accounts exempt from community-city restrictions (dev/admin accounts).
 * Matching is by Reddit account ID (t2_…) or, failing that, username
 * (case-insensitive).
 */
export const UNRESTRICTED_COMMUNITY_USERS = new Set(["t2_pwycdnl8v", "statisticiansure9399"])

export const isUnrestrictedCommunityUser = (playerId: string, username: string): boolean =>
  UNRESTRICTED_COMMUNITY_USERS.has(playerId) || UNRESTRICTED_COMMUNITY_USERS.has(username.toLowerCase())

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

/**
 * Actions the community runner accepts. `expandStorage` is community-only: it has no
 * CityActionSchema entry (the personal city spends a Storage_Expansion_Item for it) and is
 * submitted through POST /api/community/storage-expansion by moderators.
 */
export type CommunityActionKind = CityActionKind | "expandStorage"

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
 *
 * Production: starting a job or delivering construction materials costs one work order; the
 * materials themselves come out of the shared warehouse and are validated against the engine's
 * own recipe/job records (see `communityCostViolation`), never the client's numbers.
 * `purchaseCraftSlot` stays closed: it spends City Cash, which the community city doesn't use.
 */
export const COMMUNITY_POLICY: Partial<Record<CommunityActionKind, Policy>> = {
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
  // Time of day is free and instant, but it changes the shared city's look
  // for everyone — moderator-only until voting exists (unrestricted accounts
  // bypass the mod check).
  setTimeOfDay: { payer: "none", workOrder: false, modOnly: true },
  setRegionTimeOfDay: { payer: "none", workOrder: false, modOnly: true },

  startFactoryJob: { payer: "none", workOrder: true },
  collectFactoryJob: { payer: "none", workOrder: false },
  cancelFactoryJob: { payer: "none", workOrder: false },
  startCraftJob: { payer: "none", workOrder: true },
  collectCraftJob: { payer: "none", workOrder: false },
  cancelCraftJob: { payer: "none", workOrder: false },
  startProductionJob: { payer: "none", workOrder: true },
  collectBuildingOutput: { payer: "none", workOrder: false },
  cancelProductionJob: { payer: "none", workOrder: false },
  setBuildingAutoRun: { payer: "none", workOrder: false },
  // deliverMaterial/startPlanStage can charge Simoleons when the stage timer starts.
  deliverMaterial: { payer: "allowance", workOrder: true },
  startPlanStage: { payer: "allowance", workOrder: true },
  discardItem: { payer: "none", workOrder: false },
  expandStorage: { payer: "none", workOrder: false, modOnly: true },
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

/** Inventory keys an action is allowed to consume, per unit. Empty means "no decrease allowed". */
function allowedInventoryUse(before: CityState, after: CityState, kind: CommunityActionKind, payload: unknown): Record<string, number> {
  const allowed: Record<string, number> = {}
  if (kind === "startCraftJob" || kind === "startProductionJob") {
    // The engine records the exact recipe inputs it deducted on the new job; trust that,
    // not the client's payload. Jobs spawned by settle() are already in `before`.
    const beforeJobIds = new Set(before.buildings.flatMap((b) => b.jobs.map((j) => j.id)))
    for (const b of after.buildings) {
      for (const j of b.jobs) {
        if (beforeJobIds.has(j.id)) continue
        for (const [k, v] of Object.entries(j.inputs ?? {})) {
          if (typeof v === "number" && v > 0) allowed[k] = (allowed[k] ?? 0) + v
        }
      }
    }
  } else if (kind === "deliverMaterial") {
    const p = payload as { material?: unknown; qty?: unknown } | undefined
    if (typeof p?.material === "string" && typeof p.qty === "number" && p.qty > 0) allowed[p.material] = p.qty
  } else if (kind === "discardItem") {
    const p = payload as { itemId?: unknown; qty?: unknown } | undefined
    // Special items are refused separately below; only warehouse stock may be discarded.
    if (
      typeof p?.itemId === "string" &&
      typeof p.qty === "number" &&
      p.qty > 0 &&
      !(SPECIAL_ITEM_IDS as readonly string[]).includes(p.itemId)
    ) {
      allowed[p.itemId] = p.qty
    }
  }
  return allowed
}

/**
 * Action-aware cost guard, replacing the old blanket "no inventory/special-item decrease" rule.
 * The community city still cannot spend City Cash or Special Items, and the warehouse may only
 * shrink by what the action's own server-side records justify:
 *  - start craft/production jobs: exactly the inputs the engine snapshotted onto the new job;
 *  - deliverMaterial: only the delivered material, at most the requested quantity;
 *  - discardItem: only the discarded stock item, at most the requested quantity;
 *  - everything else (collect, cancel, place, ...): no inventory decrease at all.
 * No inventory balance may go negative.
 */
export function communityCostViolation(before: CityState, after: CityState, kind: CommunityActionKind, payload?: unknown): Rejection | null {
  const unsupported = (message: string): Rejection => ({ code: COMMUNITY_ERRORS.unsupportedCost, message })
  if (after.cityCash < before.cityCash) {
    return unsupported("That action needs City Cash, which the community city doesn't use.")
  }
  for (const [k, v] of Object.entries(before.specialItems ?? {})) {
    if (typeof v === "number" && (after.specialItems?.[k as keyof typeof after.specialItems] ?? 0) < v) {
      return unsupported("That action needs a special item the community city doesn't have.")
    }
  }
  const inv = (s: CityState) => (s.inventory ?? {}) as Record<string, number>
  const allowed = allowedInventoryUse(before, after, kind, payload)
  const keys = new Set([...Object.keys(inv(before)), ...Object.keys(inv(after))])
  for (const k of keys) {
    const b = inv(before)[k] ?? 0
    const a = inv(after)[k] ?? 0
    if (a < 0) return unsupported("That would leave the warehouse with a negative balance.")
    if (a < b) {
      const cap = allowed[k] ?? 0
      if (b - a > cap + 1e-9) {
        return unsupported("That action consumed more materials than its recipe allows.")
      }
    }
  }
  return null
}

const CANCEL_JOB_KINDS: ReadonlySet<CommunityActionKind> = new Set(["cancelFactoryJob", "cancelCraftJob", "cancelProductionJob"])

/**
 * Production-job ownership: anyone may start and collect (output lands in the shared warehouse),
 * but only the member who started a job — or a moderator — may cancel it. Jobs without a
 * recorded starter (legacy saves, engine-spawned) stay community-cancellable.
 */
export function jobCancelViolation(before: CityState, kind: CommunityActionKind, payload: unknown, playerId: string, isMod: boolean): Rejection | null {
  if (isMod || !CANCEL_JOB_KINDS.has(kind)) return null
  const p = payload as { buildingId?: unknown; jobId?: unknown } | undefined
  if (typeof p?.jobId !== "string") return null
  for (const b of before.buildings) {
    if (typeof p.buildingId === "string" && b.id !== p.buildingId) continue
    const job = b.jobs.find((j) => j.id === p.jobId)
    if (!job) continue
    if (job.startedByPlayerId && job.startedByPlayerId !== playerId) {
      return { code: COMMUNITY_ERRORS.notOwner, message: "You can only cancel jobs you started." }
    }
    return null
  }
  return null
}

/** Auto-run would let settle() consume shared materials with no work order; keep it off. */
function autoRunViolation(before: CityState, after: CityState): Rejection | null {
  const beforeById = new Map(before.buildings.map((b) => [b.id, b]))
  for (const b of after.buildings) {
    const prev = beforeById.get(b.id)
    if (prev && !(prev.autoRun ?? false) && (b.autoRun ?? false)) {
      return { code: COMMUNITY_ERRORS.unsupportedCost, message: "Automatic production isn't available in the community city." }
    }
  }
  return null
}

/** Stamps owner/time on new pieces and production jobs, and records upgraders as contributors. */
export function stampAuthorship(before: CityState, after: CityState, playerId: string, username: string, now: number): CityState {
  const beforeById = new Map(before.buildings.map((b) => [b.id, b]))
  const jobIds = new Set(before.buildings.flatMap((b) => b.jobs.map((j) => j.id)))
  const buildings = after.buildings.map((b) => {
    const prev = beforeById.get(b.id)
    const jobs = b.jobs.map((j) => (jobIds.has(j.id) || j.startedByPlayerId ? j : { ...j, startedByPlayerId: playerId, startedByUsername: username }))
    if (!prev) return { ...b, jobs, ownerId: playerId, ownerName: username, builtAt: now }
    const levelled = b.level !== prev.level || b.pendingLevel !== prev.pendingLevel
    if (levelled && b.ownerId !== playerId) {
      const list = b.contributors ?? []
      if (!list.includes(playerId) && list.length < 10) return { ...b, jobs, contributors: [...list, playerId] }
    }
    return { ...b, jobs }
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
    case "startFactoryJob":
      return "started factory production"
    case "collectFactoryJob":
      return "collected factory output"
    case "cancelFactoryJob":
      return "cancelled a factory job"
    case "startCraftJob":
      return "started a crafting job"
    case "collectCraftJob":
      return "collected a crafted item"
    case "cancelCraftJob":
      return "cancelled a crafting job"
    case "startProductionJob":
      return "started a production job"
    case "collectBuildingOutput":
      return "collected production output"
    case "cancelProductionJob":
      return "cancelled a production job"
    case "setBuildingAutoRun":
      return "changed production mode"
    case "deliverMaterial":
      return "delivered construction materials"
    case "startPlanStage":
      return "started construction"
    case "discardItem":
      return "discarded items"
    case "expandStorage":
      return "expanded the warehouse"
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
  kind: CommunityActionKind
  idempotencyKey: string
  requestHash: string
  apply: EngineCall
  /** Validated action payload; used by the cost/ownership guards (never trusted for quantities). */
  payload?: unknown
  clock?: () => number
  redis?: RedisLike
  /** Test seam: override the treasury/allowance tuning. */
  treasuryConfig?: TreasuryConfig
}

/**
 * Moderator-only community storage expansion: grants one STORAGE_EXPANSION use directly on the
 * shared city (the personal-city path spends a Storage_Expansion_Item, which the community city
 * cannot obtain yet). Atomic with the rest of the action commit.
 */
export function communityExpandStorage(): EngineCall {
  return (city) => {
    const used = Math.max(0, Math.floor(city.storageExpansionsUsed ?? 0))
    if (used >= STORAGE_EXPANSION.maxUses) {
      return { ok: false, error: { code: "limit_reached", message: "This city cannot take more storage expansions." } }
    }
    return { ok: true, state: { ...city, storageExpansionsUsed: used + 1 }, events: [] }
  }
}

const MAX_ATTEMPTS = 8

export async function runCommunityAction(input: CommunityActionInput): Promise<CommunityResult> {
  const clock = input.clock ?? Date.now
  const r = input.redis ?? getRedis()
  const reject = (code: string, message: string): CommunityResult => ({ kind: "rejected", code, message, serverTime: clock() })

  const policy = COMMUNITY_POLICY[input.kind]
  if (!policy) return reject(COMMUNITY_ERRORS.actionNotAllowed, "That action isn't available in the community city.")
  const mod = await isModerator(input.playerId, input.username)
  const unrestricted = isUnrestrictedCommunityUser(input.playerId, input.username)
  if (policy.modOnly && !mod && !unrestricted) return reject(COMMUNITY_ERRORS.modOnly, "Only moderators can do that for now.")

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
    if (policy.workOrder && used >= WORK_ORDERS_BY_RANK[rank] && !unrestricted) {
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

    // Production guards: job-cancel ownership, no auto-run, action-aware cost rules.
    const cancelViolation = jobCancelViolation(settled, input.kind, input.payload, input.playerId, mod)
    if (cancelViolation) return reject(cancelViolation.code, cancelViolation.message)
    const autoRun = autoRunViolation(settled, next)
    if (autoRun) return reject(autoRun.code, autoRun.message)

    // Ownership rules (from the diff).
    const violation = ownershipViolation(settled, next, input.playerId, mod)
    if (violation) return reject(violation.code, violation.message)

    // Billing. Simoleons follow the payer policy; City Cash, special items and
    // non-recipe inventory consumption are refused.
    const cost = communityCostViolation(settled, next, input.kind, input.payload)
    if (cost) return reject(cost.code, cost.message)
    const delta = next.simoleons - settled.simoleons
    let wallet = player.wallet
    let spent = 0
    if (policy.payer === "player") {
      if (delta < 0) {
        spent = -delta
        if (wallet < spent && !unrestricted) {
          return reject(COMMUNITY_ERRORS.insufficientWallet, `You need ${spent - wallet} more Simoleons in your wallet.`)
        }
        wallet = Math.max(0, wallet - spent)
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
        if (!unrestricted && spent > left) {
          return reject(COMMUNITY_ERRORS.allowanceExceeded, `Your daily allowance has ${Math.floor(left)} Simoleons left; this costs ${spent}.`)
        }
        if (!unrestricted && next.simoleons < alloc.floor) {
          return reject(COMMUNITY_ERRORS.treasuryFloor, "The community treasury is at its protected reserve.")
        }
        allowanceSpent = spent
      }
    } else if (policy.payer === "none" && delta < 0) {
      return reject(COMMUNITY_ERRORS.unsupportedCost, "That action unexpectedly costs money.")
    } else if (policy.payer === "treasury" && delta < 0 && !mod && !unrestricted) {
      return reject(COMMUNITY_ERRORS.modOnly, "Only moderators can spend the treasury for now.")
    }

    if (allowanceSpent > 0 && !unrestricted) {
      const spentToday = await getSpentToday(alloc.day, r)
      const globalLeft = Math.max(0, alloc.budget - spentToday)
      const amount = Math.ceil(allowanceSpent)
      if (amount > globalLeft) {
        return reject(COMMUNITY_ERRORS.dailyBudgetExceeded, `The community's daily spending budget has ${Math.floor(globalLeft)} Simoleons left; this costs ${amount}.`)
      }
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
    let spentAfter = 0
    const committed = await commitCity(COMMUNITY_CITY_ID, next, stored.version, {
      redis: r,
      lastSettledAt: new Date(now),
      watchKeys: [pKey, ...(allowanceSpent > 0 ? [dailySpentKey(alloc.day)] : [])],
      guard: async (rr) => {
        const raw = await rr.get(pKey)
        if (raw === undefined || (JSON.parse(raw) as PlayerDoc).rev !== player.rev) return false
        if (allowanceSpent > 0) {
          const spentToday = await getSpentToday(alloc.day, rr)
          const amount = Math.ceil(allowanceSpent)
          if (!unrestricted && spentToday + amount > alloc.budget) return false
          spentAfter = spentToday + amount
        }
        return true
      },
      extra: async (txn) => {
        const writer: ZWriter = txn
        await writeLedger(writer, input.playerId, stored.id, stored.state, next, input.kind, now)
        await txn.set(pKey, JSON.stringify(nextPlayer))
        await txn.zAdd(COMMUNITY_KEYS.seen, { member: input.playerId, score: now })
        if (allowanceSpent > 0) await setSpentInTxn(txn, alloc.day, spentAfter)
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
