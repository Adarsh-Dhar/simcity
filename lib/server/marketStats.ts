import type { StorableId } from "../game/config"
import { ERROR_CODES } from "../shared/errorCodes"
import { getRedis, docGet, docSet } from "./db"

/** Market price statistics and trade history (simplified Redis port). */

export const HISTORY_PAGE_SIZE = 50

export interface PriceStats {
  itemId: string
  lastPrice: number | null
  avgPrice7d: number | null
  high7d: number | null
  low7d: number | null
  volume7d: number
}

interface StatsDoc {
  prices: { at: number; price: number }[]
  volume: number
}

const statsKey = (itemId: string) => `marketstats:${itemId}`

/** Records an executed trade price for statistics. */
export async function recordTradePrice(itemId: string, price: number, qty: number, r = getRedis()): Promise<void> {
  const doc = (await docGet<StatsDoc>("marketstats", statsKey(itemId), r)) ?? { prices: [], volume: 0 }
  doc.prices.push({ at: Date.now(), price })
  if (doc.prices.length > 500) doc.prices = doc.prices.slice(-500)
  doc.volume += qty
  await docSet("marketstats", statsKey(itemId), doc, r)
}

export async function getPriceStats(regionId: string, itemId: StorableId, now: number = Date.now()): Promise<PriceStats> {
  void regionId
  const doc = await docGet<StatsDoc>("marketstats", statsKey(itemId))
  const week = (doc?.prices ?? []).filter((p) => now - p.at < 7 * 24 * 3600 * 1000)
  const prices = week.map((p) => p.price)
  return {
    itemId,
    lastPrice: prices.length ? prices[prices.length - 1] : null,
    avgPrice7d: prices.length ? Math.round(prices.reduce((a, b) => a + b, 0) / prices.length) : null,
    high7d: prices.length ? Math.max(...prices) : null,
    low7d: prices.length ? Math.min(...prices) : null,
    volume7d: week.reduce((a, p) => a + 1, 0),
  }
}

export async function getPriceStatsWithHistory(regionId: string, itemId: StorableId, now: number = Date.now()) {
  const stats = await getPriceStats(regionId, itemId, now)
  const doc = await docGet<StatsDoc>("marketstats", statsKey(itemId))
  const daily = new Map<string, { volume: number; total: number }>()
  for (const p of doc?.prices ?? []) {
    const day = new Date(p.at).toISOString().slice(0, 10)
    const d = daily.get(day) ?? { volume: 0, total: 0 }
    d.volume++
    d.total += p.price
    daily.set(day, d)
  }
  const history = [...daily.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([day, d]) => ({ day, avgPrice: Math.round(d.total / d.volume), volume: d.volume }))
  return { ...stats, history }
}

export type HistoryEntry = { id: string; itemId: string; side: "buy" | "sell"; qty: number; price: number; at: number; counterparty?: string }

export interface HistoryPage {
  entries: HistoryEntry[]
  page: number
  hasMore: boolean
}

/** The caller's own trade history (newest first). */
export async function getTradeHistory(accountId: string, page = 0): Promise<HistoryPage> {
  const all = await docGet<HistoryEntry[]>("trade_history", accountId)
  const entries = (all ?? []).sort((a, b) => b.at - a.at)
  const start = page * HISTORY_PAGE_SIZE
  return { entries: entries.slice(start, start + HISTORY_PAGE_SIZE), page, hasMore: start + HISTORY_PAGE_SIZE < entries.length }
}

export async function recordTradeHistory(accountId: string, entry: HistoryEntry, r = getRedis()): Promise<void> {
  const all = (await docGet<HistoryEntry[]>("trade_history", accountId, r)) ?? []
  all.push(entry)
  if (all.length > 500) all.splice(0, all.length - 500)
  await docSet("trade_history", accountId, all, r)
}

export { ERROR_CODES }
