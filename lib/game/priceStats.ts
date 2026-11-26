// Price_Statistics over Trade_Executions (Req 17.3-17.5, 17.10, 17.11). Pure.

import { HOUR_MS } from "./config"

export const DAILY_WINDOW_MS = 24 * HOUR_MS
export const WEEK_WINDOW_MS = 7 * 24 * HOUR_MS

export interface PricedExecution {
  unitPrice: number
  quantity: number
  /** Server_Time in epoch milliseconds. */
  executedAt: number
}

export interface PriceStats {
  last: number
  dailyHigh: number
  dailyLow: number
  dailyVolume: number
  /** Volume-weighted average over the 168 hours ending at Server_Time. */
  weeklyAverage: number
}

/**
 * `now` is the current Server_Time. "Daily" is [now - 24h, now] and "7-day" is
 * [now - 168h, now]. Executions outside the 7-day window are ignored.
 * - Nothing in 7 days: the reference price for every figure, volume 0 (17.4).
 * - Nothing in 24 hours: last = most recent execution price, volume 0,
 *   high = low = last (17.5).
 */
export function computePriceStats(executions: readonly PricedExecution[], now: number, referencePrice: number): PriceStats {
  const week = executions.filter((e) => e.executedAt >= now - WEEK_WINDOW_MS && e.executedAt <= now && e.quantity > 0)
  if (week.length === 0) {
    return { last: referencePrice, dailyHigh: referencePrice, dailyLow: referencePrice, dailyVolume: 0, weeklyAverage: referencePrice }
  }
  let latest = week[0]
  let value = 0
  let volume = 0
  let lo = Infinity
  let hi = -Infinity
  for (const e of week) {
    if (e.executedAt >= latest.executedAt) latest = e
    value += e.unitPrice * e.quantity
    volume += e.quantity
    lo = Math.min(lo, e.unitPrice)
    hi = Math.max(hi, e.unitPrice)
  }
  const weeklyAverage = Math.min(hi, Math.max(lo, value / volume))

  const day = week.filter((e) => e.executedAt >= now - DAILY_WINDOW_MS)
  if (day.length === 0) {
    return { last: latest.unitPrice, dailyHigh: latest.unitPrice, dailyLow: latest.unitPrice, dailyVolume: 0, weeklyAverage }
  }
  return {
    last: latest.unitPrice,
    dailyHigh: Math.max(...day.map((e) => e.unitPrice)),
    dailyLow: Math.min(...day.map((e) => e.unitPrice)),
    dailyVolume: day.reduce((n, e) => n + e.quantity, 0),
    weeklyAverage,
  }
}

/** One day of the price history: the volume-weighted average price, or null when the day has no execution. */
export interface DailyPoint {
  /** Start of the 24-hour bucket (Server_Time ms). */
  dayStart: number
  averagePrice: number | null
}

export const HISTORY_DAYS = 7

/**
 * Seven 24-hour buckets ending at `now`, oldest first (Req 17.6). Bucket i covers
 * (now - (7-i)*24h, now - (6-i)*24h], so the last bucket matches the "daily" window.
 */
export function computeDailySeries(executions: readonly PricedExecution[], now: number): DailyPoint[] {
  const value = new Array<number>(HISTORY_DAYS).fill(0)
  const volume = new Array<number>(HISTORY_DAYS).fill(0)
  for (const e of executions) {
    if (e.quantity <= 0 || e.executedAt > now || e.executedAt <= now - WEEK_WINDOW_MS) continue
    const i = HISTORY_DAYS - 1 - Math.floor((now - e.executedAt) / DAILY_WINDOW_MS)
    if (i < 0 || i >= HISTORY_DAYS) continue
    value[i] += e.unitPrice * e.quantity
    volume[i] += e.quantity
  }
  return value.map((v, i) => ({
    dayStart: now - (HISTORY_DAYS - i) * DAILY_WINDOW_MS,
    averagePrice: volume[i] > 0 ? v / volume[i] : null,
  }))
}
