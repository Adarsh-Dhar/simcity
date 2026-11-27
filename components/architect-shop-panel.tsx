"use client"
import { architectOffers, architectPurchased, architectWindow } from "@/lib/game/architect"
import { ARCHITECT_ROTATION_MS } from "@/lib/game/architect.catalogue"
import { CURRENCY_LABELS } from "@/lib/game/config"
import type { CityState } from "@/lib/game/types"
import PanelLayout, { PanelSection } from "./panel-layout"
import { formatCountdown } from "./mechanics-panels-logic"
import { SIMULATED_LABEL } from "./store-logic"

export interface ArchitectShopPanelProps {
  city: CityState
  now: number
  onClose: () => void
  /** Sends an Action through the shared `act()` in game-app; resolves true when applied. */
  act: (kind: "buyArchitectOffer", payload: { itemId: string }, okMessage?: string) => Promise<boolean>
}

/** Architect's Shop: the current rotation's offers, bought with SimCash (Simulated; Req 14.1). */
export default function ArchitectShopPanel({ city, now, act, onClose }: ArchitectShopPanelProps) {
  const win = architectWindow(now)
  const offers = architectOffers(win)
  const bought = architectPurchased(city, win)
  const remainingMs = Math.max(0, (win + 1) * ARCHITECT_ROTATION_MS - now)
  return (
    <PanelLayout title="Architect's Shop" panelId="architect-shop" onClose={onClose}>
    <PanelSection title="Current offers">
      <p className="mn-muted">Offers rotate in <span data-testid="architect-rotation-timer">{formatCountdown(remainingMs)}</span>.</p>
      {offers.map((o) => (
        <div key={o.itemId} className="mn-row" data-testid="architect-offer">
          <span>
            {o.name} <small className="mn-muted">({SIMULATED_LABEL})</small>
            {(city.architectItems?.[o.itemId] ?? 0) > 0 && (
              <>
                <br />
                <small className="mn-muted">Owned: {city.architectItems?.[o.itemId]}</small>
              </>
            )}
          </span>
          <button className="mn-btn small primary" disabled={bought.includes(o.itemId)} onClick={() => void act("buyArchitectOffer", { itemId: o.itemId }, `Bought ${o.name}.`)}>
            {bought.includes(o.itemId) ? "Purchased" : `Buy · ${o.price} ${CURRENCY_LABELS.cityCash}`}
          </button>
        </div>
      ))}
    </PanelSection>
    </PanelLayout>
  )
}
