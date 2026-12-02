// Pure order matching (mayors-network-online, Req 13.12 and 14.2-14.6, 14.9, 14.14).
// No database, no clock, no randomness: the same book and incoming order always
// produce the same result.

import { MARKET } from "./config"
import type { MarketOrder, StorableId, TradeExecution } from "./types"

export interface OrderBook {
  itemId: StorableId
  regionId: string
  /** Resting buys, sorted by price descending, then (createdAt, id) ascending. */
  buys: MarketOrder[]
  /** Resting sells, sorted by price ascending, then (createdAt, id) ascending. */
  sells: MarketOrder[]
}

export interface MatchResult {
  book: OrderBook
  executions: TradeExecution[]
  /** Set when the order was rejected without matching; the book is returned unchanged. */
  error?: { code: "invalid_quantity" | "invalid_price" | "invalid_order"; field: "quantity" | "unitPrice" | "order" }
}

function compareId(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

function timeThenId(a: MarketOrder, b: MarketOrder): number {
  return a.createdAt - b.createdAt || compareId(a.id, b.id)
}

/** Best buy first: highest price, then earliest creation time, then lowest id. */
export function compareBuys(a: MarketOrder, b: MarketOrder): number {
  return b.unitPrice - a.unitPrice || timeThenId(a, b)
}

/** Best sell first: lowest price, then earliest creation time, then lowest id. */
export function compareSells(a: MarketOrder, b: MarketOrder): number {
  return a.unitPrice - b.unitPrice || timeThenId(a, b)
}

/** Seller fee on a gross sale, rounded down to a whole Simoleon (Req 13.12). */
export function sellFee(gross: number, fraction: number = MARKET.sellFeeFraction): number {
  return Math.floor(gross * fraction + 1e-9)
}

/** Optional per-trade fee override (focus, technology and Region links). Defaults to MARKET.sellFeeFraction. */
export interface MatchOptions {
  sellFeeFractionFor?: (sellerAccountId: string, buyerAccountId: string) => number
}

const remaining = (o: MarketOrder) => o.quantity - o.filledQuantity

function reject(book: OrderBook, error: NonNullable<MatchResult["error"]>): MatchResult {
  return { book, executions: [], error }
}

/**
 * Match `incoming` against the opposite side of `book`. Executes at the resting
 * order's price. Fully filled resting orders leave the book; a partially filled
 * resting order stays with its original id and createdAt. An unfilled remainder
 * of the incoming order rests in the book. Inputs are not mutated.
 */
export function matchOrder(book: OrderBook, incoming: MarketOrder, options: MatchOptions = {}): MatchResult {
  if (!Number.isInteger(incoming.quantity) || incoming.quantity <= 0) {
    return reject(book, { code: "invalid_quantity", field: "quantity" })
  }
  if (!Number.isFinite(incoming.unitPrice) || incoming.unitPrice <= 0) {
    return reject(book, { code: "invalid_price", field: "unitPrice" })
  }
  if (
    incoming.filledQuantity < 0 ||
    incoming.filledQuantity >= incoming.quantity ||
    incoming.itemId !== book.itemId ||
    incoming.regionId !== book.regionId
  ) {
    return reject(book, { code: "invalid_order", field: "order" })
  }

  const isBuy = incoming.side === "buy"
  const resting = (isBuy ? book.sells : book.buys).map((o) => ({ ...o }))
  const executions: TradeExecution[] = []
  const taker = { ...incoming }

  // The resting side is already in priority order; re-sort defensively so the
  // result does not depend on the caller's ordering.
  resting.sort(isBuy ? compareSells : compareBuys)

  const keep: MarketOrder[] = []
  for (const maker of resting) {
    const crosses = isBuy ? taker.unitPrice >= maker.unitPrice : maker.unitPrice >= taker.unitPrice
    const left = remaining(taker)
    if (left <= 0 || !crosses || remaining(maker) <= 0) {
      if (remaining(maker) > 0) keep.push(maker)
      continue
    }
    const qty = Math.min(left, remaining(maker))
    const buy = isBuy ? taker : maker
    const sell = isBuy ? maker : taker
    const price = maker.unitPrice
    const gross = price * qty
    const fee = sellFee(gross, options.sellFeeFractionFor?.(sell.accountId, buy.accountId))
    executions.push({
      id: `${incoming.id}:${maker.id}:${executions.length}`,
      buyOrderId: buy.id,
      sellOrderId: sell.id,
      buyerAccountId: buy.accountId,
      sellerAccountId: sell.accountId,
      regionId: book.regionId,
      itemId: book.itemId,
      quantity: qty,
      unitPrice: price,
      fee,
      sellerProceeds: gross - fee,
      buyerRefund: (buy.unitPrice - price) * qty,
      executedAt: incoming.createdAt,
    })
    taker.filledQuantity += qty
    maker.filledQuantity += qty
    if (remaining(maker) > 0) {
      maker.status = "open"
      keep.push(maker)
    }
  }

  const sameSide = (isBuy ? book.buys : book.sells).map((o) => ({ ...o }))
  if (remaining(taker) > 0) {
    taker.status = "open"
    sameSide.push(taker)
  } else {
    taker.status = "filled"
  }
  sameSide.sort(isBuy ? compareBuys : compareSells)

  return {
    book: {
      itemId: book.itemId,
      regionId: book.regionId,
      buys: isBuy ? sameSide : keep,
      sells: isBuy ? keep : sameSide,
    },
    executions,
  }
}
