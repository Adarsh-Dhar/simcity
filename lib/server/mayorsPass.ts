import { randomUUID } from "node:crypto"
import { MAYORS_PASS, MAYORS_PASS_THRESHOLDS, PASS_TRACKS, type PassTrackId } from "../game/config"
import {
  awardSeasonPoints,
  nextSeasonAfter,
  applyPassPurchase,
  applyPassReward,
  checkPassClaim,
  EMPTY_PASS_CLAIMS,
  isTrackUnlocked,
  passReward,
  passSeasonAt,
  seasonWindow,
  passTierState,
  tierForPoints,
  unlockTrack,
  type PassClaims,
  type PassProgress,
  type PassSeason,
} from "../game/mayorsPass"
import { purchaseStoreItem, storePrice } from "../game/store"
import { addEligiblePurchasePoints } from "../game/vip"
import type { CityState } from "../game/types"
import { ERROR_CODES } from "../shared/errorCodes"
import { loadCity } from "./cities"
import { docGet, docSet, getRedis, tableAll, type RedisLike } from "./db"
import { mutateStore, placementErrorOutcome, storeFail, type MutationInput, type StoreOutcome } from "./store"

/**
 * Mayor's Pass orchestration (Req 15), Redis port.
 * Season rows: `doc:pass_season:{startsAt}` -> {id, startsAt, endsAt}
 * Progress:   `doc:pass_progress:{seasonId}:{accountId}` -> PassProgress + claims
 */

type Db = RedisLike

interface SeasonRow extends PassSeason {
  id: string
}

const SEASONS_TABLE = "pass_seasons"
const PROGRESS_TABLE = "pass_progress"

async function ensureSeason(now: number): Promise<SeasonRow | null> {
  const r = getRedis()
  const def = passSeasonAt(now)
  if (!def) return null
  const window = seasonWindow(def)
  const key = `pass_season:${window.startsAt}`
  const existing = await docGet<SeasonRow>(SEASONS_TABLE, key, r)
  if (existing) return existing
  const row: SeasonRow = { id: randomUUID(), ...window }
  await docSet(SEASONS_TABLE, key, row, r)
  return row
}

async function loadSeason(seasonId: string): Promise<SeasonRow | null> {
  const r = getRedis()
  const all = await tableAll<SeasonRow>(SEASONS_TABLE, r)
  return all.find((s) => s.id === seasonId) ?? null
}

interface ProgressDoc extends PassProgress {
  claims: PassClaims
}

async function lockProgress(seasonId: string, accountId: string): Promise<ProgressDoc> {
  const r = getRedis()
  const key = `${seasonId}:${accountId}`
  const existing = await docGet<ProgressDoc>(PROGRESS_TABLE, key, r)
  if (existing) return existing
  const doc: ProgressDoc = {
    points: 0,
    premiumUnlocked: false,
    premiumPlusUnlocked: false,
    weekIndex: 0,
    weeklyPoints: 0,
    claims: { free: [], premium: [], premium_plus: [] },
  }
  await docSet(PROGRESS_TABLE, key, doc, r)
  return doc
}

async function saveProgress(seasonId: string, accountId: string, doc: ProgressDoc): Promise<void> {
  await docSet(PROGRESS_TABLE, `${seasonId}:${accountId}`, doc, getRedis())
}

async function loadClaims(seasonId: string, accountId: string): Promise<PassClaims> {
  const doc = await docGet<ProgressDoc>(PROGRESS_TABLE, `${seasonId}:${accountId}`, getRedis())
  return doc?.claims ?? { free: [], premium: [], premium_plus: [] }
}

export interface PassTierView {
  tier: number
  threshold: number
  reward: ReturnType<typeof passReward>
  state: ReturnType<typeof passTierState>
}

function passView(season: SeasonRow, progress: ProgressDoc, claims: PassClaims, now: number) {
  const tracks = Object.fromEntries(
    PASS_TRACKS.map((track) => [
      track,
      {
        unlocked: isTrackUnlocked(progress, track),
        tiers: MAYORS_PASS_THRESHOLDS.map(
          (threshold, i): PassTierView => ({ tier: i + 1, threshold, reward: passReward(track, i + 1), state: passTierState(progress, claims, track, i + 1, now, season) }),
        ),
      },
    ]),
  )
  const owned = { seasonalBuildings: [] as string[], decorations: [] as string[] }
  for (const track of PASS_TRACKS) {
    for (const tier of claims[track]) {
      const reward = passReward(track, tier)
      if (reward?.seasonalBuilding) owned.seasonalBuildings.push(reward.seasonalBuilding)
      if (reward?.decoration) owned.decorations.push(reward.decoration)
    }
  }
  return {
    simulated: true,
    accrualEnabled: true,
    nextSeasonStartsAt: null as number | null,
    season: { id: season.id, startsAt: season.startsAt, endsAt: season.endsAt, ended: now >= season.endsAt, tiers: MAYORS_PASS.tiers },
    points: progress.points,
    currentTier: tierForPoints(progress.points),
    premiumUnlocked: progress.premiumUnlocked,
    premiumPlusUnlocked: progress.premiumPlusUnlocked,
    price: MAYORS_PASS.price,
    tracks,
    owned,
  }
}

function noSeasonView(now: number) {
  const next = nextSeasonAfter(now)
  return {
    simulated: true,
    accrualEnabled: false,
    nextSeasonStartsAt: next ? seasonWindow(next).startsAt : null,
    season: null,
    points: 0,
    currentTier: 0,
    premiumUnlocked: false,
    premiumPlusUnlocked: false,
    price: MAYORS_PASS.price,
    tracks: Object.fromEntries(PASS_TRACKS.map((track) => [track, { unlocked: false, tiers: [] as PassTierView[] }])),
    owned: { seasonalBuildings: [] as string[], decorations: [] as string[] },
  }
}

/** The current season with the Account's points, tiers and claim states (Req 15.1, 15.2, 15.8). */
export async function getMayorsPass(accountId: string, clock: () => number = Date.now): Promise<StoreOutcome> {
  const loaded = await loadCity(accountId, { redis: getRedis() })
  if (!loaded.ok) return storeFail(loaded.error)
  const now = clock()
  const season = await ensureSeason(now)
  if (!season) {
    return { ok: true, replayed: false, body: { city: loaded.city.state, cityVersion: loaded.city.version, serverTime: now, pass: noSeasonView(now) } }
  }
  const progress = await lockProgress(season.id, accountId)
  const claims = await loadClaims(season.id, accountId)
  return { ok: true, replayed: false, body: { city: loaded.city.state, cityVersion: loaded.city.version, serverTime: now, pass: passView(season, progress, claims, now) } }
}

/** Adds Pass points to the Account's current season. */
export async function awardPassPoints(db: Db, accountId: string, points: number, now: number): Promise<PassProgress> {
  const r = db
  const season = await ensureSeason(now)
  if (!season) return { points: 0, premiumUnlocked: false, premiumPlusUnlocked: false }
  const doc = await lockProgress(season.id, accountId)
  const award = awardSeasonPoints(doc, points, now)
  doc.points = award.progress.points
  doc.weekIndex = award.progress.weekIndex ?? 0
  doc.weeklyPoints = award.progress.weeklyPoints ?? 0
  await saveProgress(season.id, accountId, doc)
  return doc
}

/** Claims one tier reward once (Req 15.3, 15.5, 15.6). */
export function claimMayorsPass(input: MutationInput & { track: PassTrackId; tier: number; seasonId?: string }): Promise<StoreOutcome> {
  return mutateStore(input, async (db, stored, now) => {
    const season = input.seasonId ? await loadSeason(input.seasonId) : await ensureSeason(now)
    if (!season) return storeFail(ERROR_CODES.notFound, { seasonId: "unknown_season" })
    const doc = await lockProgress(season.id, input.accountId)
    const claims = doc.claims
    const check = checkPassClaim(doc, claims, input.track, input.tier, now, season)
    if (!check.ok) {
      return storeFail(ERROR_CODES.invalidRequest, { claim: check.code })
    }
    const granted = applyPassReward(stored.state, check.reward, now, input.idempotencyKey)
    if (!granted.ok) return placementErrorOutcome(granted.error)
    // Claim rows are unique per (season, account, track, tier).
    const claimKey = `${season.id}:${input.accountId}:${input.track}:${input.tier}`
    const existing = await docGet<{ claimed: boolean }>("pass_claim", claimKey, db)
    if (existing) return storeFail(ERROR_CODES.invalidRequest, { claim: "already_claimed" })
    await docSet("pass_claim", claimKey, { claimed: true, at: now }, db)
    const nextClaims: PassClaims = { ...claims, [input.track]: [...claims[input.track], input.tier].sort((a, b) => a - b) }
    doc.claims = nextClaims
    await saveProgress(season.id, input.accountId, doc)
    return {
      ok: true,
      state: granted.state,
      reason: `mayors_pass_claim:${input.track}:${input.tier}`,
      lines: [],
      audit: { type: "mayors_pass_claim", details: { seasonId: season.id, track: input.track, tier: input.tier } },
      extra: async () => ({
        reward: check.reward,
        pass: passView(season, doc, nextClaims, now),
      }),
    }
  })
}

/** Simulated purchase of the Premium or Premium_Plus track with City_Cash (Req 15.4, 15.5, 17.2). */
export function purchaseMayorsPass(input: MutationInput & { track: "premium" | "premium_plus" }): Promise<StoreOutcome> {
  return mutateStore(input, async (db, stored, now) => {
    const season = await ensureSeason(now)
    if (!season) return storeFail(ERROR_CODES.invalidRequest, { season: "no_active_season" })
    const doc = await lockProgress(season.id, input.accountId)
    const r = applyPassPurchase(stored.state, doc, input.track, now, input.idempotencyKey)
    if (!r.ok) {
      return r.error.code === "already_unlocked" ? storeFail(ERROR_CODES.invalidRequest, { track: "already_unlocked" }) : placementErrorOutcome(r.error)
    }
    const next = r.progress
    const { itemId, price } = r
    doc.premiumUnlocked = next.premiumUnlocked
    doc.premiumPlusUnlocked = next.premiumPlusUnlocked
    await saveProgress(season.id, input.accountId, doc)
    return {
      ok: true,
      state: r.city,
      reason: `store_purchase:${itemId}`,
      lines: r.lines,
      storeRows: [{ itemId, currency: price.resource, amount: price.amount }],
      audit: { type: "mayors_pass_purchase", details: { seasonId: season.id, track: input.track, price } },
      extra: async () => ({ pass: passView(season, doc, doc.claims, now) }),
    }
  })
}

export { EMPTY_PASS_CLAIMS }
export { purchaseStoreItem, storePrice, addEligiblePurchasePoints }
export type { Db }
