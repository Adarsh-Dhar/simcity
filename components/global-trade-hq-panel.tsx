"use client"

import { useCallback, useEffect, useState } from "react"
import { SPECIAL_ITEMS, SPECIAL_ITEM_IDS, type SpecialItemId } from "@/lib/game/config"
import { MUNICIPAL_SPECIAL_IDS, municipalSpecialPrice } from "@/lib/game/trade"
import type { CityState } from "@/lib/game/types"
import { api, type ApiClient, type RegionListingView } from "@/lib/client/api"
import PriceStats from "./price-stats"
import { marketErrorMessage, ORDER_FORM_LIMITS } from "./ui-logic"

export interface GlobalTradeHQPanelProps {
  city: CityState
  /** Called with the City the server returned after a purchase. */
  onCity: (city: CityState) => void
  /** Buys one unit of a Special_Item from the municipal exchange. */
  onBuyMunicipal: (itemId: SpecialItemId) => void
  /** Opens the seller's City in Visit_Mode (Global_Trade_HQ seller-city navigation). */
  onVisitCity?: (cityId: string) => void
  client?: Pick<ApiClient, "placeOrder" | "listRegionListings" | "getMarketStats">
}

function label(itemId: string): string {
  return (SPECIAL_ITEM_IDS as readonly string[]).includes(itemId) ? SPECIAL_ITEMS[itemId as SpecialItemId].name : itemId.replace(/_/g, " ")
}

export default function GlobalTradeHQPanel({ city, onCity, onBuyMunicipal, onVisitCity, client = api }: GlobalTradeHQPanelProps) {
  const [listings, setListings] = useState<RegionListingView[]>([])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [selected, setSelected] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    const r = await client.listRegionListings()
    if (r.ok) {
      setListings(r.listings)
      setError(null)
    } else {
      setError(marketErrorMessage(r))
    }
  }, [client])
  useEffect(() => {
    void refresh()
  }, [refresh])

  const buy = async (l: RegionListingView) => {
    setBusy(true)
    const quantity = Math.min(l.quantity, ORDER_FORM_LIMITS.maxQuantity)
    const r = await client.placeOrder({ side: "buy", itemId: l.itemId, quantity, unitPrice: l.unitPrice, listingId: l.id })
    setBusy(false)
    if (!r.ok) {
      setError(marketErrorMessage(r))
      await refresh()
      return
    }
    setError(null)
    onCity(r.city)
    await refresh()
  }

  // Special_Items come from the municipal exchange where no Player lists them (Req 15.7).
  const municipal = MUNICIPAL_SPECIAL_IDS.filter((id) => !listings.some((l) => l.itemId === id))

  return (
    <section className="mn-card mn-panel" aria-label="Global Trade HQ">
      <h3 className="mn-card-title">Global Trade HQ</h3>
      {error ? <p className="mn-error" role="alert" data-testid="hq-error">{error}</p> : null}
      {selected ? (
        <div data-testid="hq-stats">
          <span className="mn-kicker">PRICES: {label(selected)}</span>
          <PriceStats itemId={selected} client={client} />
        </div>
      ) : (
        <p className="mn-muted">Select an item to see its price statistics.</p>
      )}
      {listings.length === 0 ? <p className="mn-muted">No Player listings in your Region right now.</p> : null}
      {listings.map((l) => {
        const quantity = Math.min(l.quantity, ORDER_FORM_LIMITS.maxQuantity)
        const total = quantity * l.unitPrice
        return (
          <div className="mn-panel-row" key={l.id} data-testid={`listing-${l.id}`} onClick={() => setSelected(l.itemId)}>
            <span className="mn-panel-name">{quantity} × {label(l.itemId)} @ {l.unitPrice}</span>
            <b>{total}</b>
            {l.cityId && onVisitCity ? (
              <button className="mn-panel-btn" data-testid={`visit-${l.id}`} onClick={(e) => { e.stopPropagation(); onVisitCity(l.cityId!) }}>
                Visit
              </button>
            ) : null}
            <button className="mn-panel-btn" disabled={busy || city.simoleons < total} onClick={() => void buy(l)}>Buy</button>
          </div>
        )
      })}
      {municipal.length > 0 ? <span className="mn-kicker">MUNICIPAL EXCHANGE</span> : null}
      {municipal.map((id) => {
        const price = municipalSpecialPrice(id)
        return (
          <div className="mn-panel-row" key={id} data-testid={`municipal-${id}`} onClick={() => setSelected(id)}>
            <span className="mn-panel-name">1 × {label(id)}</span>
            <b>{price}</b>
            <button className="mn-panel-btn" disabled={city.simoleons < price || (city.specialItems[id] ?? 0) >= SPECIAL_ITEMS[id].maxHeld} onClick={() => onBuyMunicipal(id)}>Buy</button>
          </div>
        )
      })}
    </section>
  )
}
