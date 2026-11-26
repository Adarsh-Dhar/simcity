import { getPool } from "./db"

/**
 * Fixed-window rate limiting backed by PostgreSQL upserts (Req 7.6, 7.7).
 *
 * Expected table (created by the migrations in task 3.2):
 *   rate_limit_windows(
 *     key          text        NOT NULL,   -- e.g. "acct:<id>" or "ip:<addr>"
 *     window_start timestamptz NOT NULL,
 *     count        integer     NOT NULL,
 *     PRIMARY KEY (key, window_start)
 *   )
 *
 * Windows are aligned to multiples of `windowSeconds` using the database
 * clock, so every server instance agrees on window boundaries. All values are
 * passed as query parameters (Req 7.4).
 */

export const ACCOUNT_ACTION_LIMIT = { limit: 120, windowSeconds: 60 } as const
export const ADDRESS_UNAUTH_LIMIT = { limit: 20, windowSeconds: 60 } as const

export interface RateLimitResult {
  /** True when the request is within the limit and may proceed. */
  readonly allowed: boolean
  /** Requests counted in the current window, including this one. */
  readonly count: number
  /** Whole seconds until the window resets, clamped to 1..windowSeconds. */
  readonly retryAfterSeconds: number
}

/** Minimal query surface so callers can pass a pool or a transaction client. */
export interface Queryable {
  query(text: string, params?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>
}

const UPSERT_SQL = `
WITH w AS (
  SELECT to_timestamp(floor(extract(epoch FROM now()) / $2::int) * $2::int) AS start
)
INSERT INTO rate_limit_windows AS r (key, window_start, count)
SELECT $1::text, w.start, 1 FROM w
ON CONFLICT (key, window_start) DO UPDATE SET count = r.count + 1
RETURNING
  r.count AS count,
  extract(epoch FROM (r.window_start + make_interval(secs => $2::int) - now())) AS remaining
`

/**
 * Atomically increments the counter for `bucket` in the current window and
 * reports whether the request is allowed. Rejected requests are also counted,
 * which is harmless because the window expires on its own.
 */
export async function checkAndIncrement(
  bucket: string,
  limit: number,
  windowSeconds: number,
  db?: Queryable,
): Promise<RateLimitResult> {
  const client: Queryable = db ?? (getPool() as unknown as Queryable)
  const res = await client.query(UPSERT_SQL, [bucket, windowSeconds])
  const row = res.rows[0]
  const count = Number(row?.count ?? 1)
  const remaining = Number(row?.remaining ?? windowSeconds)
  return {
    allowed: count <= limit,
    count,
    retryAfterSeconds: clampRetryAfter(remaining, windowSeconds),
  }
}

export function clampRetryAfter(remainingSeconds: number, windowSeconds: number): number {
  const whole = Math.ceil(Number.isFinite(remainingSeconds) ? remainingSeconds : windowSeconds)
  return Math.min(Math.max(whole, 1), windowSeconds)
}

/** Deletes windows that ended more than one window ago. Safe to call occasionally. */
export async function purgeExpiredWindows(windowSeconds = 60, db?: Queryable): Promise<void> {
  const client: Queryable = db ?? (getPool() as unknown as Queryable)
  await client.query(
    "DELETE FROM rate_limit_windows WHERE window_start < now() - make_interval(secs => $1::int)",
    [windowSeconds * 2],
  )
}
