"use client"

import { useCallback, useEffect, useState } from "react"
import { ITEM_IDS, MATERIAL_IDS, TRADE } from "@/lib/game/config"
import { depotSlotLimit, priceBand, referencePrice } from "@/lib/game/trade"
import type { CityState, StorableId, TradeListing } from "@/lib/game/types"
import { api, type ApiClient, type MarketOrderView } from "@/lib/client/api"
import PriceStats from "./price-stats"
import { checkOrderForm, marketErrorMessage, ORDER_FORM_LIMITS } from "./ui-logic"

export interface TradeDepotPanelProps {
  city: CityState
  buildingId: string
  now: number
  /** Called with the City the server returned after an order was placed or cancelled. */
  onCity: (city: CityState) => void
  /** Collects proceeds held on a converted Trade_Listing. */
  onCollect: (listingId: string) => void
  /** Cancels a Trade_Listing that has not been moved to the Marketplace yet. */
  onCancel: (listingId: string) => void
  onCollectReturn?: (itemId: StorableId) => void
  /** Buys one additional listing slot for this depot (SimCash). */
  onPurchaseSlot?: () => void
  client?: Pick<ApiClient, "placeOrder" | "cancelOrder" | "listOrders" | "getMarketStats">
}

const STORABLE: readonly StorableId[] = [...MATERIAL_IDS, ...ITEM_IDS]

function remaining(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000))
  return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`
}

export default function TradeDepotPanel({ city, buildingId, now, onCity, onCollect, onCancel, onCollectReturn, onPurchaseSlot, client = api }: TradeDepotPanelProps) {
  const [side, setSide] = useState<"sell" | "buy">("sell")
  const [itemId, setItemId] = useState<StorableId>(STORABLE[0])
  const [qty, setQty] = useState(1)
  const [price, setPrice] = useState(referencePrice(STORABLE[0]))
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [orders, setOrders] = useState<MarketOrderView[]>([])

  const refresh = useCallback(async () => {
    const r = await client.listOrders("open")
    if (r.ok) setOrders(r.orders)
  }, [client])
  useEffect(() => {
    void refresh()
  }, [refresh])

  const band = priceBand(itemId)
  const slotLimit = depotSlotLimit(city, buildingId)
  const depotListings = city.tradeListings.filter((l: TradeListing) => l.buildingId === buildingId && l.qty > 0)
  const legacy = city.tradeListings.filter((l: TradeListing) => l.buildingId === buildingId || l.proceeds > 0)
  const queued = Object.entries(city.tradeReturnQueue).filter(([, q]) => q > 0) as [StorableId, number][]

  const submit = async () => {
    const check = checkOrderForm({ side, itemId, quantity: qty, unitPrice: price, held: city.inventory[itemId] ?? 0, simoleons: city.simoleons })
    if (!check.ok) {
      setError(check.message)
      return
    }
    setBusy(true)
    const r = await client.placeOrder({ side, itemId, quantity: qty, unitPrice: price })
    setBusy(false)
    if (!r.ok) {
      setError(marketErrorMessage(r))
      return
    }
    setError(null)
    onCity(r.city)
    await refresh()
  }
  const cancel = async (id: string) => {
    setBusy(true)
    const r = await client.cancelOrder(id)
    setBusy(false)
    if (!r.ok) {
      setError(marketErrorMessage(r))
      return
    }
    setError(null)
    onCity(r.city)
    await refresh()
  }

  return (
    <section className="mn-card mn-panel" aria-label="Trade Depot">
      <h3 className="mn-card-title">Trade Depot</h3>
      <p className="mn-muted" data-testid="depot-slots">
        Depot listings: {depotListings.length} / {slotLimit} · Open orders: {orders.length}
        {onPurchaseSlot && slotLimit < TRADE.maxDepotSlots ? (
          <button className="mn-panel-btn" data-testid="buy-depot-slot" onClick={onPurchaseSlot}>
            Buy slot ({TRADE.additionalSlotSimCash} SimCash)
          </button>
        ) : null}
      </p>
      <div className="mn-panel-form">
        <select className="mn-panel-input" aria-label="Order type" value={side} onChange={(e) => setSide(e.target.value as "sell" | "buy")}>
          <option value="sell">Sell</option>
          <option value="buy">Buy</option>
        </select>
        <select
          className="mn-panel-input"
          aria-label="Item"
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
        <input className="mn-panel-input" type="number" min={ORDER_FORM_LIMITS.minQuantity} max={ORDER_FORM_LIMITS.maxQuantity} value={qty} aria-label="Quantity" onChange={(e) => setQty(Math.floor(Number(e.target.value)))} />
        <input className="mn-panel-input" type="number" min={ORDER_FORM_LIMITS.minPrice} max={ORDER_FORM_LIMITS.maxPrice} value={price} aria-label="Price per unit" onChange={(e) => setPrice(Math.floor(Number(e.target.value)))} />
        <button className="mn-panel-btn" disabled={busy} onClick={() => void submit()}>
          {side === "sell" ? "List for sale" : "Place buy order"}
        </button>
      </div>
      <small className="mn-muted">Price band: {Math.ceil(band.min)}–{Math.floor(band.max)} per unit</small>
      <PriceStats itemId={itemId} client={client} />
      {error ? <p className="mn-error" role="alert" data-testid="depot-error">{error}</p> : null}
      {orders.length === 0 ? <p className="mn-muted">No open orders.</p> : null}
      {orders.map((o) => (
        <div className="mn-panel-row" key={o.id} data-testid={`order-${o.id}`}>
          <span className="mn-panel-name">{o.side === "sell" ? "Sell" : "Buy"} {o.quantity - o.filledQuantity} × {o.itemId} @ {o.unitPrice}</span>
          <small>{remaining(o.expiresAt - now)}</small>
          <button className="mn-panel-btn danger" disabled={busy} onClick={() => void cancel(o.id)}>Cancel</button>
        </div>
      ))}
      {legacy.length > 0 ? <span className="mn-kicker">EARLIER LISTINGS</span> : null}
      {legacy.map((l) => (
        <div className="mn-panel-row" key={l.id} data-testid={`listing-${l.id}`}>
          <span className="mn-panel-name">{l.qty} × {l.itemId} @ {l.price}</span>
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
