"use client"

import { useState } from "react"
import { SPECIAL_ITEMS, SPECIAL_ITEM_IDS, type SpecialItemId } from "@/lib/game/config"
import { storageCapacity, storageUsed } from "@/lib/game/engine"
import type { CityState, InventoryKey } from "@/lib/game/types"

export interface InventoryPanelProps {
  city: CityState
  onDiscard: (itemId: InventoryKey | SpecialItemId, qty: number) => void
}

export default function InventoryPanel({ city, onDiscard }: InventoryPanelProps) {
  const [qtys, setQtys] = useState<Record<string, number>>({})
  const used = storageUsed(city.inventory)
  const total = storageCapacity(city)
  const stored = (Object.entries(city.inventory) as [InventoryKey, number][]).filter(([, q]) => q > 0)
  const specials = SPECIAL_ITEM_IDS.filter((id) => (city.specialItems[id] ?? 0) > 0)

  const row = (id: InventoryKey | SpecialItemId, label: string, held: number) => {
    const qty = Math.min(Math.max(1, qtys[id] ?? 1), held)
    return (
      <div className="mn-panel-row" key={id} data-testid={`inventory-row-${id}`}>
        <span className="mn-panel-name">{label}</span>
        <b>{held}</b>
        <input
          className="mn-panel-input"
          type="number"
          min={1}
          max={held}
          value={qty}
          aria-label={`Quantity to discard of ${label}`}
          onChange={(e) => setQtys({ ...qtys, [id]: Math.floor(Number(e.target.value)) || 1 })}
        />
        <button className="mn-panel-btn danger" onClick={() => onDiscard(id, qty)}>
          Discard
        </button>
      </div>
    )
  }

  return (
    <section className="mn-card mn-panel" aria-label="Inventory">
      <h3 className="mn-card-title">Inventory</h3>
      <div className="mn-meter">
        <span className="mn-meter-label">Storage</span>
        <div className="mn-meter-track">
          <i style={{ width: `${total > 0 ? Math.min(100, (used / total) * 100) : 0}%` }} />
        </div>
        <b data-testid="inventory-usage">{used} / {total}</b>
      </div>
      <span className="mn-kicker">MATERIALS &amp; ITEMS</span>
      {stored.length === 0 ? <p className="mn-muted">Nothing in storage.</p> : stored.map(([id, q]) => row(id, id.replace(/_/g, " "), q))}
      <span className="mn-kicker">SPECIAL ITEMS (NOT COUNTED IN STORAGE)</span>
      {specials.length === 0 ? <p className="mn-muted">No special items.</p> : specials.map((id) => row(id, SPECIAL_ITEMS[id].name, city.specialItems[id]))}
    </section>
  )
}
