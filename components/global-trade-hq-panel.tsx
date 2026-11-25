"use client"

import { SPECIAL_ITEMS, SPECIAL_ITEM_IDS, TRADE, type SpecialItemId } from "@/lib/game/config"
import type { CityState } from "@/lib/game/types"

export interface GlobalTradeHQPanelProps {
  city: CityState
  now: number
  onBuy: (offerId: string) => void
}

function label(itemId: string): string {
  return (SPECIAL_ITEM_IDS as readonly string[]).includes(itemId) ? SPECIAL_ITEMS[itemId as SpecialItemId].name : itemId.replace(/_/g, " ")
}

export default function GlobalTradeHQPanel({ city, now, onBuy }: GlobalTradeHQPanelProps) {
  const nextRefresh = city.globalOffersRefreshedAt > 0 ? city.globalOffersRefreshedAt + TRADE.hq.refreshIntervalMinutes * 60_000 : null
  const secs = nextRefresh === null ? null : Math.max(0, Math.ceil((nextRefresh - now) / 1000))
  return (
    <section className="mn-card mn-panel" aria-label="Global Trade HQ">
      <h3 className="mn-card-title">Global Trade HQ</h3>
      {secs !== null ? <p className="mn-muted" data-testid="hq-refresh">Offers refresh in {Math.floor(secs / 60)}m {secs % 60}s</p> : null}
      {city.globalOffers.length === 0 ? <p className="mn-muted">No offers right now.</p> : null}
      {city.globalOffers.map((o) => (
        <div className="mn-panel-row" key={o.id} data-testid={`offer-${o.id}`}>
          <span className="mn-panel-name">{o.qty} × {label(o.itemId)}</span>
          <b>{o.price}</b>
          <button className="mn-panel-btn" disabled={o.sold || city.simoleons < o.price} onClick={() => onBuy(o.id)}>
            {o.sold ? "Sold" : "Buy"}
          </button>
        </div>
      ))}
    </section>
  )
}
