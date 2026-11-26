import type { PoolClient } from "pg"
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
import { loadCity, updateCity } from "./cities"
import { query, withTransaction } from "./db"
import { writeLedger } from "./ledger"

/**
 * Seasons persistence (Req 27.9-27.12). Progress lives in one row per
 * (Season, Account). `recordSeasonAction` adds progress with an atomic upsert
 * inside the Action's transaction. `claimSeasonTier` locks the City and then
 * the Season row, so a tier is granted at most once even under concurrent
 * claims. Claims only ever target the current Season; rows of ended Seasons are
 * forfeited by `forfeitEndedSeasons` and the new Season starts from no row, so
 * every Player's progress is zero.
 *
 * Lock order: City row, then season_progress row.
 */
type Db = Pick<PoolClient, "query">

export type SeasonFailure = { ok: false; error: ErrorCode; fields?: Record<string, string> }
const fail = (error: ErrorCode, fields?: Record<string, string>): SeasonFailure => ({ ok: false, error, fields })

/** Adds the Config progress for a qualifying Action to the current Season (Req 27.9). */
export async function recordSeasonAction(db: Db, accountId: string, actionKind: string, now: number = Date.now()): Promise<void> {
  const pts = SEASON_CONFIG.points[actionKind]
  if (!(pts > 0)) return
  await db.query(
    `INSERT INTO season_progress (season, account_id, progress) VALUES ($1, $2, $3)
     ON CONFLICT (season, account_id) DO UPDATE SET progress = season_progress.progress + EXCLUDED.progress`,
    [seasonAt(now), accountId, pts],
  )
}

/** Req 27.12: forfeits unclaimed rewards of every ended Season. Returns rows forfeited. Safe to repeat. */
export async function forfeitEndedSeasons(now: number = Date.now()): Promise<number> {
  const current = seasonAt(now)
  const due = await query<{ season: number; account_id: string }>(
    "SELECT season, account_id FROM season_progress WHERE season < $1 AND forfeited_at IS NULL ORDER BY season, account_id",
    [current],
  )
  let n = 0
  for (const d of due.rows) {
    n += await withTransaction(async (client) => {
      const res = await client.query(
        "SELECT progress, claimed_tiers FROM season_progress WHERE season = $1 AND account_id = $2 AND forfeited_at IS NULL FOR UPDATE",
        [d.season, d.account_id],
      )
      const row = res.rows[0] as { progress: number; claimed_tiers: number[] } | undefined
      if (!row) return 0
      const p: SeasonProgress = { season: d.season, progress: row.progress, claimed: row.claimed_tiers }
      const { forfeited } = rolloverProgress(p, current)
      await client.query(
        "UPDATE season_progress SET forfeited_tiers = $3::jsonb, forfeited_at = now() WHERE season = $1 AND account_id = $2",
        [d.season, d.account_id, JSON.stringify(forfeited)],
      )
      await writeAudit(client, d.account_id, "season_forfeit", { season: d.season, forfeitedTiers: forfeited })
      return 1
    })
  }
  return n
}

async function readProgress(db: Db, accountId: string, season: number, lock = false): Promise<SeasonProgress> {
  const res = await db.query(
    `SELECT progress, claimed_tiers FROM season_progress WHERE season = $1 AND account_id = $2${lock ? " FOR UPDATE" : ""}`,
    [season, accountId],
  )
  const row = res.rows[0] as { progress: number; claimed_tiers: number[] } | undefined
  return { season, progress: row?.progress ?? 0, claimed: row?.claimed_tiers ?? [] }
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
  await forfeitEndedSeasons(now)
  const season = seasonAt(now)
  const p = await readProgress({ query: ((t: string, v?: unknown[]) => query(t, v)) as Db["query"] }, accountId, season)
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
  return withTransaction(async (client) => {
    const city = await loadCity(accountId, { db: client, forUpdate: true })
    if (!city.ok) return fail(ERROR_CODES.notFound)
    const season = seasonAt(now)
    const p = await readProgress(client, accountId, season, true)
    const r = claimTier(p, tier)
    if (!r.ok) return fail(r.error === "unknown_tier" ? ERROR_CODES.notFound : ERROR_CODES.invalidRequest, { reason: r.error })
    const before = city.city.state
    const after = { ...before, simoleons: Math.min(CURRENCY.cap, before.simoleons + r.simoleons) }
    const updated = await updateCity(accountId, after, city.city.version, { db: client })
    if (!updated.ok) throw new Error(`city update rejected: ${updated.error}`)
    await client.query(
      `INSERT INTO season_progress (season, account_id, progress, claimed_tiers) VALUES ($1, $2, 0, $3::jsonb)
       ON CONFLICT (season, account_id) DO UPDATE SET claimed_tiers = EXCLUDED.claimed_tiers`,
      [season, accountId, JSON.stringify(r.progress.claimed)],
    )
    await writeLedger(client, accountId, city.city.id, before, after, "season_reward")
    await writeAudit(client, accountId, "season_reward", { season, tier, simoleons: r.simoleons })
    return { ok: true, simoleons: r.simoleons } as const
  })
}
