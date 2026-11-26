import { randomUUID } from "node:crypto"
import type { PoolClient } from "pg"
import { hasLegacyTrade, splitLegacyTrade } from "../game/trade"
import type { CityState } from "../game/types"
import { writeAudit } from "./audit"
import { loadCity, updateCity } from "./cities"
import { withTransaction } from "./db"
import { writeLedger } from "./ledger"
import { creditItem } from "./market"

/**
 * Converts a City's simulated trade state to the online Marketplace
 * (Req 15.8, 15.9).
 *
 * - Each open Trade_Listing becomes an open Sell_Listing with the same item,
 *   remaining quantity, price and expiry. Its accumulated proceeds stay on a
 *   proceeds-only Trade_Listing, so `collectListingProceeds` still pays them.
 *   A listing already past its expiry returns its units to the Inventory (or
 *   the return queue) instead.
 * - Each open `globalOffers` entry is marked expired. No goods or coins are
 *   returned for it.
 * - A City without a Region cannot hold orders yet: its listings are left
 *   as they are (nothing simulated runs on them while the Marketplace is
 *   enabled, and `cancelListing` still returns the units) and only the
 *   offers are expired.
 *
 * The conversion is idempotent: once nothing simulated is open it does nothing.
 */
export interface LegacyConversion {
  listings: number
  offersExpired: number
}

const NONE: LegacyConversion = { listings: 0, offersExpired: 0 }

export async function convertLegacyTradeIn(client: PoolClient, accountId: string, now: number): Promise<LegacyConversion> {
  const loaded = await loadCity(accountId, { db: client, forUpdate: true })
  if (!loaded.ok || !hasLegacyTrade(loaded.city.state)) return NONE
  const stored = loaded.city
  const before = stored.state

  let state: CityState
  let listings = 0
  if (stored.regionId) {
    const split = splitLegacyTrade(before)
    state = split.city
    const items = [...new Set(split.listings.map((l) => l.itemId))].sort()
    for (const itemId of items) {
      await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [`market:${stored.regionId}:${itemId}`])
    }
    for (const l of split.listings) {
      if (l.expiresAt <= now) {
        state = creditItem(state, l.itemId, l.qty)
        continue
      }
      await client.query(
        `INSERT INTO market_orders (id, account_id, city_id, region_id, item_id, side, quantity, filled_quantity, unit_price, status, created_at, expires_at)
         VALUES ($1, $2, $3, $4, $5, 'sell', $6, 0, $7, 'open', to_timestamp($8::float8 / 1000.0), to_timestamp($9::float8 / 1000.0))`,
        [randomUUID(), accountId, stored.id, stored.regionId, l.itemId, l.qty, l.price, now, l.expiresAt],
      )
      listings++
    }
  } else {
    if (!before.globalOffers.some((o) => !o.sold && !o.expired)) return NONE
    state = { ...before, globalOffers: before.globalOffers.map((o) => (o.sold || o.expired ? o : { ...o, expired: true })) }
  }

  const offersExpired = state.globalOffers.filter((o, i) => o.expired && !before.globalOffers[i].expired).length
  const updated = await updateCity(accountId, state, stored.version, { db: client })
  if (!updated.ok) throw new Error(`city update rejected: ${updated.error}`)
  await writeLedger(client, accountId, stored.id, before, state, "legacy_trade_conversion")
  await writeAudit(client, accountId, "legacy_trade_conversion", { listings, offersExpired })
  return { listings, offersExpired }
}

/** Converts in its own transaction. Cheap no-op for a City with no simulated trade left. */
export async function convertLegacyTrade(accountId: string, clock: () => number = Date.now): Promise<LegacyConversion> {
  const peek = await loadCity(accountId)
  if (!peek.ok || !hasLegacyTrade(peek.city.state)) return NONE
  return withTransaction((client) => convertLegacyTradeIn(client, accountId, clock()))
}
