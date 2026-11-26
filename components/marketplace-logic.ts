/** Pure helpers for the Marketplace tab (Req 1). No React, no I/O. */

export const MARKET_TAB_LIMITS = { minQuantity: 1, maxQuantity: 999_999, minPrice: 1, maxPrice: 999_999_999 } as const

export const MARKET_REFRESH_MS = 10_000
export const MARKET_REQUEST_TIMEOUT_MS = 10_000
export const HISTORY_PAGE_SIZE_UI = 25
/** Entries per server history page (`/api/market/history`). */
export const SERVER_HISTORY_PAGE_SIZE = 50

export interface OrderInputCheck {
  ok: boolean
  quantity?: string
  price?: string
}

const inRange = (n: unknown, min: number, max: number): boolean =>
  typeof n === "number" && Number.isInteger(n) && n >= min && n <= max

/**
 * Hard range gate for the order form (Req 1.5, 1.6): accepted if and only if
 * quantity is an integer in [1, 999999] and unit price an integer in
 * [1, 999999999]. Messages are keyed by the invalid field.
 */
export function validateOrderInput(quantity: number, unitPrice: number): OrderInputCheck {
  const L = MARKET_TAB_LIMITS
  const out: OrderInputCheck = { ok: true }
  if (!inRange(quantity, L.minQuantity, L.maxQuantity)) {
    out.ok = false
    out.quantity = `Quantity must be a whole number from ${L.minQuantity} to ${L.maxQuantity.toLocaleString("en-US")}.`
  }
  if (!inRange(unitPrice, L.minPrice, L.maxPrice)) {
    out.ok = false
    out.price = `Unit price must be a whole number from ${L.minPrice} to ${L.maxPrice.toLocaleString("en-US")}.`
  }
  return out
}

/** Parses a text field to a number; empty or non-numeric text becomes NaN (and so fails validation). */
export function parseWholeNumber(text: string): number {
  return /^\s*\d+\s*$/.test(text) ? Number(text) : Number.NaN
}

/** Age in whole seconds, minutes, hours or days (Req 1.2). */
export function formatAge(createdAt: number, now: number): string {
  const s = Math.max(0, Math.floor((now - createdAt) / 1000))
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  if (m < 60) return `${m}m`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h}h`
  return `${Math.floor(h / 24)}d`
}

/** Maps a UI page (25 entries) onto the server page (50 entries) and the slice within it. */
export function historyPageMapping(uiPage: number): { serverPage: number; start: number; end: number } {
  const per = SERVER_HISTORY_PAGE_SIZE / HISTORY_PAGE_SIZE_UI
  const start = (uiPage % per) * HISTORY_PAGE_SIZE_UI
  return { serverPage: Math.floor(uiPage / per), start, end: start + HISTORY_PAGE_SIZE_UI }
}
