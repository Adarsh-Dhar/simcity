"use client"

import { useCallback, useEffect, useState } from "react"
import type { CityState } from "@/lib/game/types"
import { api, type ApiClient, type RegionListingView } from "@/lib/client/api"
import { marketErrorMessage } from "./ui-logic"

export interface GlobalTradeHQPanelProps {
  city: CityState
  /** Opens the seller's City in Visit_Mode; purchases happen at the seller's Trade Depot. */
  onVisitCity?: (cityId: string) => void
  client?: Pick<ApiClient, "listRegionListings">
}

function label(itemId: string): string {
  return itemId.replace(/_/g, " ")
}

export default function GlobalTradeHQPanel({ onVisitCity, client = api }: GlobalTradeHQPanelProps) {
  const [listings, setListings] = useState<RegionListingView[]>([])
  const [error, setError] = useState<string | null>(null)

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

  return (
    <section className="mn-card mn-panel" aria-label="Global Trade HQ">
      <h3 className="mn-card-title">Global Trade HQ</h3>
      {error ? <p className="mn-error" role="alert" data-testid="hq-error">{error}</p> : null}
      {listings.length === 0 ? <p className="mn-muted">No Player listings in your Region right now.</p> : null}
      {listings.map((l) => {
        const quantity = Math.min(l.quantity, 1000)
        const visitable = !!(l.cityId && onVisitCity)
        return (
          <div
            className="mn-panel-row"
            key={l.id}
            data-testid={`listing-${l.id}`}
            onClick={visitable ? () => onVisitCity!(l.cityId!) : undefined}
          >
            <span className="mn-panel-name">{quantity} × {label(l.itemId)} @ {l.unitPrice}</span>
            {visitable ? (
              <button className="mn-panel-btn" data-testid={`visit-${l.id}`} onClick={(e) => { e.stopPropagation(); onVisitCity!(l.cityId!) }}>
                Visit
              </button>
            ) : (
              <small className="mn-muted">Seller city unavailable</small>
            )}
          </div>
        )
      })}
      <p className="mn-muted">Visit a seller's city and buy from their Trade Depot.</p>
    </section>
  )
}
