import { computeDailySeries, computePriceStats, WEEK_WINDOW_MS, type DailyPoint, type PriceStats } from "../game/priceStats"
import { referencePrice } from "../game/trade"
import type { StorableId } from "../game/types"
import { query } from "./db"

/**
 * Price_Statistics and trade history (Req 17.3-17.5, 17.8, 17.9). Executions
 * themselves are recorded by `placeOrder` in the same transaction as the fill
 * (Req 17.1); a failing insert throws and rolls the whole fill back (17.2).
 */

export const HISTORY_PAGE_SIZE = 50
const MAX_PAGE = 1000

export async function getPriceStats(regionId: string, itemId: StorableId, now: number = Date.now()): Promise<PriceStats> {
  return (await getPriceStatsWithHistory(regionId, itemId, now)).stats
}
/** Price_Statistics plus the 7-point daily price series (Req 17.3-17.6) from one query. */
export async function getPriceStatsWithHistory(
  regionId: string,
  itemId: StorableId,
  now: number = Date.now(),
): Promise<{ stats: PriceStats; history: DailyPoint[] }> {
  const res = await query<{ unit_price: string; quantity: number; ms: string }>(
    `SELECT unit_price::text AS unit_price, quantity, floor(extract(epoch FROM executed_at) * 1000)::text AS ms
       FROM trade_executions
      WHERE region_id = $1 AND item_id = $2
        AND executed_at >= to_timestamp(($3::float8 - $4::float8) / 1000.0)
        AND executed_at <= to_timestamp($3::float8 / 1000.0)`,
    [regionId, itemId, now, WEEK_WINDOW_MS],
  )
  const executions = res.rows.map((r) => ({ unitPrice: Number(r.unit_price), quantity: r.quantity, executedAt: Number(r.ms) }))
  return { stats: computePriceStats(executions, now, referencePrice(itemId)), history: computeDailySeries(executions, now) }
}

export type HistoryEntry =
  | {
      kind: "execution"
      id: string
      itemId: string
      regionId: string
      quantity: number
      unitPrice: number
      side: "buy" | "sell"
      counterpartyAccountId: string
      counterpartyName?: string
      serverTime: number
    }
  | {
      kind: "contract"
      id: string
      status: string
      proposerAccountId: string
      recipientAccountId: string
      offered: unknown
      requested: unknown
      serverTime: number
    }

export interface HistoryPage {
  entries: HistoryEntry[]
  hasMore: boolean
}

/** Executions and Contracts of the Account, newest first, `page` is 0-based. */
export async function getTradeHistory(accountId: string, page = 0): Promise<HistoryPage> {
  const p = Math.min(Math.max(0, Math.floor(page)), MAX_PAGE)
  const offset = p * HISTORY_PAGE_SIZE
  const take = offset + HISTORY_PAGE_SIZE + 1
  const [ex, co] = await Promise.all([
    query<{
      id: string
      item_id: string
      region_id: string
      quantity: number
      unit_price: string
      buyer_account_id: string
      seller_account_id: string
      ms: string
    }>(
      `SELECT id, item_id, region_id, quantity, unit_price::text AS unit_price, buyer_account_id, seller_account_id,
              floor(extract(epoch FROM executed_at) * 1000)::text AS ms
         FROM trade_executions
        WHERE buyer_account_id = $1 OR seller_account_id = $1
        ORDER BY executed_at DESC, id DESC LIMIT $2`,
      [accountId, take],
    ),
    query<{
      id: string
      status: string
      proposer_account_id: string
      recipient_account_id: string
      offered: unknown
      requested: unknown
      ms: string
    }>(
      `SELECT id, status, proposer_account_id, recipient_account_id, offered, requested,
              floor(extract(epoch FROM created_at) * 1000)::text AS ms
         FROM trade_contracts
        WHERE proposer_account_id = $1 OR recipient_account_id = $1
        ORDER BY created_at DESC, id DESC LIMIT $2`,
      [accountId, take],
    ),
  ])
  const all: HistoryEntry[] = [
    ...ex.rows.map(
      (r): HistoryEntry => ({
        kind: "execution",
        id: r.id,
        itemId: r.item_id,
        regionId: r.region_id,
        quantity: r.quantity,
        unitPrice: Number(r.unit_price),
        side: r.buyer_account_id === accountId ? "buy" : "sell",
        counterpartyAccountId: r.buyer_account_id === accountId ? r.seller_account_id : r.buyer_account_id,
        serverTime: Number(r.ms),
      }),
    ),
    ...co.rows.map(
      (r): HistoryEntry => ({
        kind: "contract",
        id: r.id,
        status: r.status,
        proposerAccountId: r.proposer_account_id,
        recipientAccountId: r.recipient_account_id,
        offered: r.offered,
        requested: r.requested,
        serverTime: Number(r.ms),
      }),
    ),
  ].sort((a, b) => b.serverTime - a.serverTime || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0))
  const slice = all.slice(offset, offset + HISTORY_PAGE_SIZE)
  const ids = [...new Set(slice.flatMap((e) => (e.kind === "execution" ? [e.counterpartyAccountId] : [])))]
  if (ids.length > 0) {
    const names = await query<{ id: string; username: string }>("SELECT id, username FROM accounts WHERE id = ANY($1::uuid[])", [ids])
    const byId = new Map(names.rows.map((r) => [r.id, r.username]))
    for (const e of slice) if (e.kind === "execution") e.counterpartyName = byId.get(e.counterpartyAccountId)
  }
  return { entries: slice, hasMore: all.length > offset + HISTORY_PAGE_SIZE }
}
