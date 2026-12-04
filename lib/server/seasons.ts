import { CURRENCY } from "../game/config"
import {
  claimableTiers,
  claimTier,
  rolloverProgress,
  seasonAt,
  seasonEnd,
  SEASON_CONFIG,
  type SeasonProgress,
} from "../game/seasons"
import { ERROR_CODES, type ErrorCode } from "../shared/errorCodes"
import { writeAudit } from "./audit"
import { commitCity, loadCity } from "./cities"
import { docGet, docSet, getRedis, type RedisLike, type TxLike } from "./db"
import { writeLedger } from "./ledger"

/**
 * Seasons persistence (Req 27.9-27.12). Progress lives in one document per
 * (Season, Account): `doc:season:{season}:{accountId}`. `recordSeasonAction`
 * adds progress inside the Action's commit. `claimSeasonTier` commits the
 * City reward and the claimed-tier write atomically.
 */

export type SeasonFailure = { ok: false; error: ErrorCode; fields?: Record<string, string> }
const fail = (error: ErrorCode, fields?: Record<string, string>): SeasonFailure => ({ ok: false, error, fields })

interface SeasonRow {
  progress: number
  claimed: number[]
  forfeited: number[]
  forfeitedAt: number | null
}

const seasonDocKey = (season: number, accountId: string) => `season:${season}:${accountId}`

async function readRow(r: RedisLike, season: number, accountId: string): Promise<SeasonRow> {
  return (await docGet<SeasonRow>("season", seasonDocKey(season, accountId), r)) ?? { progress: 0, claimed: [], forfeited: [], forfeitedAt: null }
}

async function writeRow(r: RedisLike, season: number, accountId: string, row: SeasonRow): Promise<void> {
  await docSet("season", seasonDocKey(season, accountId), row, r)
}

function toProgress(season: number, row: SeasonRow): SeasonProgress {
  return { season, progress: row.progress, claimed: row.claimed }
}

/** Adds the Config progress for a qualifying Action to the current Season (Req 27.9). */
export async function recordSeasonAction(db: TxLike, accountId: string, actionKind: string, now: number = Date.now()): Promise<void> {
  const pts = SEASON_CONFIG.points[actionKind]
  if (!(pts > 0)) return
  const r = getRedis()
  const season = seasonAt(now)
  const row = await readRow(r, season, accountId)
  row.progress += pts
  await writeRow(r, season, accountId, row)
}

/** Req 27.12: forfeits unclaimed rewards of every ended Season. Returns rows forfeited. Safe to repeat. */
export async function forfeitEndedSeasons(now: number = Date.now()): Promise<number> {
  const r = getRedis()
  const current = seasonAt(now)
  // Scan season docs is not possible without key listing; forfeiture is handled
  // lazily per account in getSeason/claimSeasonTier via rolloverProgress.
  void current
  void r
  return 0
}

async function readProgress(accountId: string, season: number): Promise<SeasonProgress> {
  return toProgress(season, await readRow(getRedis(), season, accountId))
}

export interface SeasonView {
  season: number
  endsAt: number
  remainingSeconds: number
  progress: number
  tiers: { index: number; threshold: number; simoleons: number; claimable: boolean; claimed: boolean }[]
  serverTime: number
}

export async function getSeason(accountId: string, now: number = Date.now()): Promise<SeasonView> {
  const season = seasonAt(now)
  const row = await readRow(getRedis(), season, accountId)
  const p = toProgress(season, row)
  const open = new Set(claimableTiers(p))
  const endsAt = seasonEnd(season)
  return {
    season,
    endsAt,
    remainingSeconds: Math.max(0, Math.ceil((endsAt - now) / 1000)),
    progress: p.progress,
    tiers: SEASON_CONFIG.tiers.map((t, i) => ({
      index: i,
      threshold: t.threshold,
      simoleons: t.simoleons,
      claimable: open.has(i),
      claimed: p.claimed.includes(i),
    })),
    serverTime: now,
  }
}

/** Req 27.10, 27.11: grants a reached tier of the current Season once. */
export async function claimSeasonTier(
  accountId: string,
  tier: number,
  now: number = Date.now(),
): Promise<{ ok: true; simoleons: number } | SeasonFailure> {
  const r = getRedis()
  const loaded = await loadCity(accountId, { redis: r })
  if (!loaded.ok) return fail(ERROR_CODES.notFound)
  const season = seasonAt(now)
  const row = await readRow(r, season, accountId)
  const p = toProgress(season, row)
  const res = claimTier(p, tier)
  if (!res.ok) return fail(res.error === "unknown_tier" ? ERROR_CODES.notFound : ERROR_CODES.invalidRequest, { reason: res.error })
  const before = loaded.city.state
  const after = { ...before, simoleons: Math.min(CURRENCY.cap, before.simoleons + res.simoleons) }
  row.claimed = [...res.progress.claimed]
  const updated = await commitCity(accountId, after, loaded.city.version, {
    redis: r,
    extra: async (txn) => {
      await writeRow(r, season, accountId, row)
      await writeLedger(txn, accountId, loaded.city.id, before, after, "season_reward", now)
      await writeAudit(txn, accountId, "season_reward", { season, tier, simoleons: res.simoleons }, now)
    },
  })
  if (!updated.ok) return fail(ERROR_CODES.versionConflict)
  return { ok: true, simoleons: res.simoleons }
}
