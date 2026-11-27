"use client"
import { architectOffers, architectWindow } from "@/lib/game/architect"
import { ARCHITECT_SHOP } from "@/lib/game/tuning"
import { CURRENCY_LABELS } from "@/lib/game/config"
import type { CityState } from "@/lib/game/types"
import { RegionSection } from "./region-panel"
import { SIMULATED_LABEL } from "./store-logic"

export interface ArchitectShopPanelProps {
  city: CityState
  now: number
  /** Sends an Action through the shared `act()` in game-app; resolves true when applied. */
  act: (kind: "buyArchitectOffer", payload: { itemId: string }, okMessage?: string) => Promise<boolean>
}

/** Architect's Shop: the current rotation's offers, bought with SimCash (Simulated; Req 14.1). */
export default function ArchitectShopPanel({ city, now, act }: ArchitectShopPanelProps) {
  const win = architectWindow(now)
  const offers = architectOffers(win)
  const remainingMs = Math.max(0, (win + 1) * ARCHITECT_SHOP.rotationMs - now)
  const hours = Math.ceil(remainingMs / 3_600_000)
  return (
    <RegionSection title="Architect's Shop">
      <p className="mn-muted">Offers rotate in about {hours} h.</p>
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
          <button className="mn-btn small primary" onClick={() => void act("buyArchitectOffer", { itemId: o.itemId }, `Bought ${o.name}.`)}>
            Buy · {o.price} {CURRENCY_LABELS.cityCash}
          </button>
        </div>
      ))}
    </RegionSection>
  )
}
