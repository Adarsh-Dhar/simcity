"use client"

import { useState } from "react"
import { ITEM_IDS, MATERIAL_IDS, TRADE } from "@/lib/game/config"
import { priceBand, referencePrice } from "@/lib/game/trade"
import type { CityState, StorableId, TradeListing } from "@/lib/game/types"

export interface TradeDepotPanelProps {
  city: CityState
  buildingId: string
  now: number
  onCreateListing: (buildingId: string, itemId: StorableId, qty: number, price: number) => void
  onCollect: (listingId: string) => void
  onCancel: (listingId: string) => void
  onCollectReturn?: (itemId: StorableId) => void
}

const STORABLE: readonly StorableId[] = [...MATERIAL_IDS, ...ITEM_IDS]

function remaining(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000))
  return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`
}

export default function TradeDepotPanel({ city, buildingId, now, onCreateListing, onCollect, onCancel, onCollectReturn }: TradeDepotPanelProps) {
  const [itemId, setItemId] = useState<StorableId>(STORABLE[0])
  const [qty, setQty] = useState(1)
  const [price, setPrice] = useState(referencePrice(STORABLE[0]))
  const listings = city.tradeListings.filter((l: TradeListing) => l.buildingId === buildingId)
  const active = listings.filter((l) => l.qty > 0).length
  const held = city.inventory[itemId] ?? 0
  const band = priceBand(itemId)
  const full = active >= TRADE.depotSlots
  const queued = Object.entries(city.tradeReturnQueue).filter(([, q]) => q > 0) as [StorableId, number][]

  return (
    <section className="mn-card mn-panel" aria-label="Trade Depot">
      <h3 className="mn-card-title">Trade Depot</h3>
      <p className="mn-muted" data-testid="depot-slots">Slots in use: {active} / {TRADE.depotSlots}</p>
      <div className="mn-panel-form">
        <select
          className="mn-panel-input"
          aria-label="Item to list"
          value={itemId}
          onChange={(e) => {
            const next = e.target.value as StorableId
            setItemId(next)
            setPrice(referencePrice(next))
          }}
        >
          {STORABLE.map((id) => (
            <option key={id} value={id}>{id} ({city.inventory[id] ?? 0})</option>
          ))}
        </select>
        <input className="mn-panel-input" type="number" min={1} max={held} value={qty} aria-label="Quantity" onChange={(e) => setQty(Math.floor(Number(e.target.value)) || 1)} />
        <input className="mn-panel-input" type="number" min={Math.ceil(band.min)} max={Math.floor(band.max)} value={price} aria-label="Price per unit" onChange={(e) => setPrice(Math.floor(Number(e.target.value)) || 1)} />
        <button className="mn-panel-btn" disabled={full || held < 1 || qty > held} onClick={() => onCreateListing(buildingId, itemId, qty, price)}>
          List
        </button>
      </div>
      <small className="mn-muted">Price band: {Math.ceil(band.min)}–{Math.floor(band.max)} per unit</small>
      {listings.length === 0 ? <p className="mn-muted">No listings.</p> : null}
      {listings.map((l) => (
        <div className="mn-panel-row" key={l.id} data-testid={`listing-${l.id}`}>
          <span className="mn-panel-name">{l.qty} × {l.itemId} @ {l.price}</span>
          <small>{l.qty > 0 ? remaining(l.expiresAt - now) : "ended"}</small>
          <b>{l.proceeds}</b>
          <button className="mn-panel-btn" disabled={l.proceeds <= 0} onClick={() => onCollect(l.id)}>Collect</button>
          <button className="mn-panel-btn danger" disabled={l.qty <= 0} onClick={() => onCancel(l.id)}>Cancel</button>
        </div>
      ))}
      {queued.length > 0 ? <span className="mn-kicker">RETURN QUEUE (WAITING FOR STORAGE)</span> : null}
      {queued.map(([id, q]) => (
        <div className="mn-panel-row" key={id}>
          <span className="mn-panel-name">{q} × {id}</span>
          {onCollectReturn ? <button className="mn-panel-btn" onClick={() => onCollectReturn(id)}>Return</button> : null}
        </div>
      ))}
    </section>
  )
}
