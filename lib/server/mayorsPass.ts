import { randomUUID } from "node:crypto"
import type { PoolClient } from "pg"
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
import { withTransaction } from "./db"
import { loadCity } from "./cities"
import { mutateStore, placementErrorOutcome, storeFail, type MutationInput, type StoreOutcome } from "./store"

/**
 * Mayor's Pass orchestration (Req 15). Seasons are fixed windows (see `passSeasonAt`);
 * rows are created lazily. A claim inserts its `mayors_pass_claims` row (primary key =
 * once per season, account, track and tier) in the same transaction as the reward grant.
 * After `ends_at` no new claim is accepted, but claimed rewards and ownership stay
 * (Req 15.7). Track purchases are Simulated and charge City_Cash only (Req 17.2).
 */

type Db = PoolClient

interface SeasonRow extends PassSeason {
  id: string
}

/** The row of the calendar season containing `now`, created on first use; null outside every season (Req 12.3). */
async function ensureSeason(db: Db, now: number): Promise<SeasonRow | null> {
  const def = passSeasonAt(now)
  if (!def) return null
  const window = seasonWindow(def)
  await db.query("SELECT pg_advisory_xact_lock(hashtext('mayors_pass_seasons'))")
  const found = await db.query("SELECT id FROM mayors_pass_seasons WHERE starts_at = to_timestamp($1::float8 / 1000.0)", [window.startsAt])
  let id = found.rows[0]?.id as string | undefined
  if (!id) {
    id = randomUUID()
    await db.query(
      "INSERT INTO mayors_pass_seasons (id, starts_at, ends_at) VALUES ($1, to_timestamp($2::float8 / 1000.0), to_timestamp($3::float8 / 1000.0))",
      [id, window.startsAt, window.endsAt],
    )
  }
  return { id, ...window }
}

async function loadSeason(db: Db, seasonId: string): Promise<SeasonRow | null> {
  const res = await db.query(
    "SELECT id, (extract(epoch FROM starts_at) * 1000)::float8 AS s, (extract(epoch FROM ends_at) * 1000)::float8 AS e FROM mayors_pass_seasons WHERE id = $1",
    [seasonId],
  )
  const row = res.rows[0] as { id: string; s: number; e: number } | undefined
  return row ? { id: row.id, startsAt: Math.round(row.s), endsAt: Math.round(row.e) } : null
}

/** Reads (creating on first use) and locks the Account's progress row for the season. */
async function lockProgress(db: Db, seasonId: string, accountId: string): Promise<PassProgress> {
  await db.query("INSERT INTO mayors_pass_progress (season_id, account_id) VALUES ($1, $2) ON CONFLICT DO NOTHING", [seasonId, accountId])
  const res = await db.query(
    "SELECT points, premium_unlocked, premium_plus_unlocked, week_index, weekly_points FROM mayors_pass_progress WHERE season_id = $1 AND account_id = $2 FOR UPDATE",
    [seasonId, accountId],
  )
  const r = res.rows[0] as { points: number; premium_unlocked: boolean; premium_plus_unlocked: boolean; week_index: number; weekly_points: number }
  return { points: r.points, premiumUnlocked: r.premium_unlocked, premiumPlusUnlocked: r.premium_plus_unlocked, weekIndex: r.week_index, weeklyPoints: r.weekly_points }
}

async function loadClaims(db: Db, seasonId: string, accountId: string): Promise<PassClaims> {
  const res = await db.query("SELECT track, tier FROM mayors_pass_claims WHERE season_id = $1 AND account_id = $2 ORDER BY tier", [seasonId, accountId])
  const out: Record<PassTrackId, number[]> = { free: [], premium: [], premium_plus: [] }
  for (const r of res.rows as { track: PassTrackId; tier: number }[]) out[r.track].push(r.tier)
  return out
}

export interface PassTierView {
  tier: number
  threshold: number
  reward: ReturnType<typeof passReward>
  state: ReturnType<typeof passTierState>
}

function passView(season: SeasonRow, progress: PassProgress, claims: PassClaims, now: number) {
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
  // Seasonal buildings and decorations are ownership grants recorded by the claim rows (Req 15.7).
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

/** The view outside every season: no accrual, no claims, the next season's start or null (Req 12.3). */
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
  return withTransaction(async (client): Promise<StoreOutcome> => {
    const loaded = await loadCity(accountId, { db: client })
    if (!loaded.ok) return storeFail(loaded.error)
    const now = clock()
    const season = await ensureSeason(client, now)
    if (!season) return { ok: true, replayed: false, body: { city: loaded.city.state, cityVersion: loaded.city.version, serverTime: now, pass: noSeasonView(now) } }
    const progress = await lockProgress(client, season.id, accountId)
    const claims = await loadClaims(client, season.id, accountId)
    return { ok: true, replayed: false, body: { city: loaded.city.state, cityVersion: loaded.city.version, serverTime: now, pass: passView(season, progress, claims, now) } }
  })
}

/** Adds Pass points to the Account's current season. Runs in the caller's transaction. */
export async function awardPassPoints(db: Db, accountId: string, points: number, now: number): Promise<PassProgress> {
  const season = await ensureSeason(db, now)
  // Outside every season no points accrue (Req 12.3).
  if (!season) return { points: 0, premiumUnlocked: false, premiumPlusUnlocked: false }
  // The weekly cap clamps the award; the rest is discarded (Req 12.7, 12.8).
  const award = awardSeasonPoints(await lockProgress(db, season.id, accountId), points, now)
  const progress = award.progress
  await db.query(
    "UPDATE mayors_pass_progress SET points = $3, week_index = $4, weekly_points = $5 WHERE season_id = $1 AND account_id = $2",
    [season.id, accountId, progress.points, progress.weekIndex ?? 0, progress.weeklyPoints ?? 0],
  )
  return progress
}

/**
 * Claims one tier reward once (Req 15.3, 15.5, 15.6). When `seasonId` names a season that has
 * ended the claim is rejected with the season_ended reason; granted content is kept (Req 15.7).
 */
export function claimMayorsPass(input: MutationInput & { track: PassTrackId; tier: number; seasonId?: string }): Promise<StoreOutcome> {
  return mutateStore(input, async (db, stored, now) => {
    const season = input.seasonId ? await loadSeason(db, input.seasonId) : await ensureSeason(db, now)
    if (!season) return storeFail(ERROR_CODES.notFound, { seasonId: "unknown_season" })
    const progress = await lockProgress(db, season.id, input.accountId)
    const claims = await loadClaims(db, season.id, input.accountId)
    const check = checkPassClaim(progress, claims, input.track, input.tier, now, season)
    if (!check.ok) {
      return storeFail(ERROR_CODES.invalidRequest, { claim: check.code })
    }
    const granted = applyPassReward(stored.state, check.reward, now, input.idempotencyKey)
    if (!granted.ok) return placementErrorOutcome(granted.error)
    const ins = await db.query(
      "INSERT INTO mayors_pass_claims (season_id, account_id, track, tier) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING",
      [season.id, input.accountId, input.track, input.tier],
    )
    if (ins.rowCount !== 1) return storeFail(ERROR_CODES.invalidRequest, { claim: "already_claimed" })
    return {
      ok: true,
      state: granted.state,
      reason: `mayors_pass_claim:${input.track}:${input.tier}`,
      lines: [],
      audit: { type: "mayors_pass_claim", details: { seasonId: season.id, track: input.track, tier: input.tier } },
      extra: async () => ({
        reward: check.reward,
        pass: passView(season, progress, await loadClaims(db, season.id, input.accountId), now),
      }),
    }
  })
}

/** Simulated purchase of the Premium or Premium_Plus track with City_Cash (Req 15.4, 15.5, 17.2). */
export function purchaseMayorsPass(input: MutationInput & { track: "premium" | "premium_plus" }): Promise<StoreOutcome> {
  return mutateStore(input, async (db, stored, now) => {
    const season = await ensureSeason(db, now)
    if (!season) return storeFail(ERROR_CODES.invalidRequest, { season: "no_active_season" })
    const progress = await lockProgress(db, season.id, input.accountId)
    const r = applyPassPurchase(stored.state, progress, input.track, now, input.idempotencyKey)
    if (!r.ok) {
      return r.error.code === "already_unlocked" ? storeFail(ERROR_CODES.invalidRequest, { track: "already_unlocked" }) : placementErrorOutcome(r.error)
    }
    const next = r.progress
    const { itemId, price } = r
    await db.query(
      "UPDATE mayors_pass_progress SET premium_unlocked = $3, premium_plus_unlocked = $4 WHERE season_id = $1 AND account_id = $2",
      [season.id, input.accountId, next.premiumUnlocked, next.premiumPlusUnlocked],
    )
    return {
      ok: true,
      state: r.city,
      reason: `store_purchase:${itemId}`,
      lines: r.lines,
      storeRows: [{ itemId, currency: price.resource, amount: price.amount }],
      audit: { type: "mayors_pass_purchase", details: { seasonId: season.id, track: input.track, price } },
      extra: async () => ({ pass: passView(season, next, await loadClaims(db, season.id, input.accountId), now) }),
    }
  })
}

export { EMPTY_PASS_CLAIMS }
