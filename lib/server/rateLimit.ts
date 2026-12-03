import { getRedis, type RedisLike } from "./db"

/**
 * Fixed-window rate limiting backed by Redis counters.
 * Each window is a key `rl:{bucket}:{windowStart}` with an expiry; INCR is
 * atomic so concurrent requests are counted correctly.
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

/**
 * Atomically increments the counter for `bucket` in the current window and
 * reports whether the request is allowed. Rejected requests are also counted,
 * which is harmless because the window expires on its own.
 */
export async function checkAndIncrement(
  bucket: string,
  limit: number,
  windowSeconds: number,
  r: RedisLike = getRedis(),
): Promise<RateLimitResult> {
  const nowSeconds = Math.floor(Date.now() / 1000)
  const windowStart = Math.floor(nowSeconds / windowSeconds) * windowSeconds
  const key = `rl:${bucket}:${windowStart}`
  const count = await r.incrBy(key, 1)
  await r.expire(key, windowSeconds * 2)
  const remaining = windowStart + windowSeconds - nowSeconds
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

/** No-op kept for API compatibility; Redis keys expire on their own. */
export async function purgeExpiredWindows(_windowSeconds = 60, _r?: RedisLike): Promise<void> {}
