import { LEADERBOARD_TOP_N, rankEntries, type LeaderboardMetric, type RankedEntry } from "../game/leaderboard"
import { withTransaction, query } from "./db"

/**
 * Leaderboards (Req 21). Metric values are derived from `cities` and
 * `trade_executions` into `leaderboard_metrics`, which also records the time
 * each value was reached (the tie-break of Req 21.5). Reads refresh the table
 * when it is older than `REFRESH_INTERVAL_MS`, so changes show up well within
 * 60 seconds (Req 21.6).
 */
export const REFRESH_INTERVAL_MS = 15_000

const REFRESH_SQL = `
WITH volume AS (
  SELECT account_id, sum(amount) AS total FROM (
    SELECT buyer_account_id AS account_id, quantity::numeric * unit_price AS amount FROM trade_executions
    UNION ALL
    SELECT seller_account_id, quantity::numeric * unit_price FROM trade_executions
  ) t GROUP BY account_id
),
exports AS (
  SELECT seller_account_id AS account_id, sum(quantity::numeric * unit_price) AS total
    FROM trade_executions GROUP BY seller_account_id
),
weekly AS (
  SELECT account_id, sum(amount) AS total FROM (
    SELECT buyer_account_id AS account_id, quantity::numeric * unit_price AS amount
      FROM trade_executions WHERE executed_at > now() - interval '7 days'
    UNION ALL
    SELECT seller_account_id, quantity::numeric * unit_price
      FROM trade_executions WHERE executed_at > now() - interval '7 days'
  ) t GROUP BY account_id
),
computed AS (
  SELECT c.account_id, c.region_id, m.metric, m.value
    FROM cities c
    CROSS JOIN LATERAL (VALUES
      ('population', GREATEST(0, COALESCE((c.state->>'population')::numeric, 0))),
      ('level', GREATEST(0, COALESCE((c.state->>'level')::numeric, 0))),
      ('achievements', COALESCE((
          SELECT sum(jsonb_array_length(COALESCE(a.value->'claimedTiers', '[]'::jsonb)))
            FROM jsonb_each(CASE WHEN jsonb_typeof(c.state->'achievements') = 'object' THEN c.state->'achievements' ELSE '{}'::jsonb END) a
        ), 0)),
      ('trade_volume', COALESCE((SELECT floor(v.total) FROM volume v WHERE v.account_id = c.account_id), 0)),
      ('exports', COALESCE((SELECT floor(e.total) FROM exports e WHERE e.account_id = c.account_id), 0)),
      ('wealth', GREATEST(0, COALESCE((c.state->>'simoleons')::numeric, 0))),
      ('buildings', CASE WHEN jsonb_typeof(c.state->'buildings') = 'array' THEN jsonb_array_length(c.state->'buildings') ELSE 0 END),
      ('weekly_trade_volume', COALESCE((SELECT floor(w.total) FROM weekly w WHERE w.account_id = c.account_id), 0))
    ) AS m(metric, value)
)
INSERT INTO leaderboard_metrics (account_id, metric, region_id, value, reached_at)
SELECT account_id, metric, region_id, floor(value)::bigint, date_trunc('milliseconds', clock_timestamp()) FROM computed
ON CONFLICT (account_id, metric) DO UPDATE
   SET value = EXCLUDED.value,
       region_id = EXCLUDED.region_id,
       reached_at = CASE WHEN leaderboard_metrics.value = EXCLUDED.value THEN leaderboard_metrics.reached_at ELSE EXCLUDED.reached_at END
 WHERE leaderboard_metrics.value IS DISTINCT FROM EXCLUDED.value
    OR leaderboard_metrics.region_id IS DISTINCT FROM EXCLUDED.region_id`

/**
 * Recomputes metric values when the last refresh is older than `maxAgeMs`
 * (0 forces a refresh). Serialized by an advisory lock. Returns whether it ran.
 */
export async function refreshLeaderboards(maxAgeMs: number = REFRESH_INTERVAL_MS): Promise<boolean> {
  return withTransaction(async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(hashtext('leaderboard_refresh'))")
    const last = await client.query<{ fresh: boolean }>(
      "SELECT refreshed_at > clock_timestamp() - ($1::float8 * interval '1 millisecond') AS fresh FROM leaderboard_refresh",
      [maxAgeMs],
    )
    if (last.rows[0]?.fresh) return false
    await client.query(REFRESH_SQL)
    await client.query(
      `INSERT INTO leaderboard_refresh (id, refreshed_at) VALUES (true, clock_timestamp())
       ON CONFLICT (id) DO UPDATE SET refreshed_at = EXCLUDED.refreshed_at`,
    )
    return true
  })
}

export interface LeaderboardEntry extends RankedEntry {}
export interface LeaderboardResult {
  metric: LeaderboardMetric
  /** Region the board is limited to; null for all Regions. */
  regionId: string | null
  /** True when the board only lists the caller and their accepted Friends. */
  friendsOnly: boolean
  top: LeaderboardEntry[]
  own: LeaderboardEntry | null
  serverTime: number
}

interface Row {
  account_id: string
  value: string
  ms: string
}

/** Top 100 of a Leaderboard plus the caller's own rank and value (Req 21.2-21.4). */
export async function getLeaderboard(
  metric: LeaderboardMetric,
  regionId: string | null,
  accountId: string,
  friendsOnly = false,
): Promise<LeaderboardResult> {
  await refreshLeaderboards()
  const cols = `account_id, value::text AS value, floor(extract(epoch FROM reached_at) * 1000)::text AS ms`
  // $4 is the caller's id when the board is limited to the caller and their accepted Friends, else NULL.
  const friendsOf = friendsOnly ? accountId : null
  const friendFilter = (col: string) => `($4::uuid IS NULL OR ${col} = $4::uuid OR ${col} IN (
      SELECT friend_account_id FROM friends WHERE account_id = $4::uuid AND status = 'accepted'
      UNION SELECT account_id FROM friends WHERE friend_account_id = $4::uuid AND status = 'accepted'))`
  const scope = `metric = $1 AND ($2::uuid IS NULL OR region_id = $2::uuid) AND ${friendFilter("account_id")}`
  const topRes = await query<Row>(
    `SELECT ${cols} FROM leaderboard_metrics WHERE ${scope}
      ORDER BY value DESC, reached_at ASC, account_id ASC LIMIT $3`,
    [metric, regionId, LEADERBOARD_TOP_N, friendsOf],
  )
  const toInput = (r: Row) => ({ accountId: r.account_id, value: Number(r.value), reachedAt: Number(r.ms) })
  // Rows are already in rank order; rankEntries assigns 1..n and keeps that order.
  const top = rankEntries(topRes.rows.map(toInput))
  let own: LeaderboardEntry | null = top.find((e) => e.accountId === accountId) ?? null
  if (!own) {
    const ownRes = await query<Row & { rank: string }>(
      `SELECT ${cols},
              (SELECT count(*) + 1 FROM leaderboard_metrics o
                WHERE o.metric = $1 AND ($2::uuid IS NULL OR o.region_id = $2::uuid)
                  AND ${friendFilter("o.account_id")}
                  AND (o.value > m.value
                    OR (o.value = m.value AND o.reached_at < m.reached_at)
                    OR (o.value = m.value AND o.reached_at = m.reached_at AND o.account_id < m.account_id)))::text AS rank
         FROM leaderboard_metrics m
        WHERE m.metric = $1 AND ($2::uuid IS NULL OR m.region_id = $2::uuid) AND m.account_id = $3`,
      [metric, regionId, accountId, friendsOf],
    )
    const r = ownRes.rows[0]
    if (r) own = { ...toInput(r), rank: Number(r.rank) }
  }
  return { metric, regionId, friendsOnly, top, own, serverTime: Date.now() }
}

/** The Region the Account's City belongs to, or null. */
export async function accountRegion(accountId: string): Promise<string | null> {
  const res = await query<{ region_id: string | null }>("SELECT region_id FROM cities WHERE account_id = $1", [accountId])
  return res.rows[0]?.region_id ?? null
}
