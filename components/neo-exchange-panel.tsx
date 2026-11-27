"use client"
import { useState } from "react"
import type { CityState } from "@/lib/game/types"
import { FUTURE_DISTRICT_ID, NEO_EXCHANGE, NEO_EXCHANGE_BUILDING_ID, neoCreditsBalance } from "@/lib/game/future"
import { RegionSection } from "./region-panel"

export interface NeoExchangePanelProps {
  city: CityState
  /** Sends an Action through the shared `act()` in game-app; resolves true when applied. */
  act: (kind: "buyNeoCredits" | "sellNeoCredits", payload: Record<string, number>, okMessage?: string) => Promise<boolean>
}

/** Neo Exchange: Neo Credit balance plus buy and sell controls, Future_District only (Req 8.14). */
export default function NeoExchangePanel({ city, act }: NeoExchangePanelProps) {
  const [text, setText] = useState("10")
  const inFuture = city.satelliteTheme === FUTURE_DISTRICT_ID
  const hasExchange = city.buildings.some((b) => b.type === NEO_EXCHANGE_BUILDING_ID && b.status === "active")
  const balance = neoCreditsBalance(city)
  const amount = Number(text)
  const valid = Number.isInteger(amount) && amount >= 1 && amount <= NEO_EXCHANGE.maxPerTransaction
  const buyCost = valid ? amount * NEO_EXCHANGE.simoleonsPerCreditBuy : 0
  const canUse = inFuture && hasExchange && valid
  return (
    <div className="mn-grid">
      <RegionSection title="Neo Exchange">
        <p data-testid="neo-balance">Neo Credits: {balance.toLocaleString()}</p>
        {!inFuture && <p className="mn-muted">Neo Credits are used only in a Future District.</p>}
        {inFuture && !hasExchange && <p className="mn-muted">Build a Neo Exchange to trade Neo Credits.</p>}
        <p className="mn-muted">
          Buy at {NEO_EXCHANGE.simoleonsPerCreditBuy} § per credit, sell at {NEO_EXCHANGE.simoleonsPerCreditSell} §. Up to{" "}
          {NEO_EXCHANGE.maxPerTransaction.toLocaleString()} per transaction.
        </p>
        <label className="mn-row">
          <span>Amount</span>
          <input
            className="mn-panel-input"
            style={{ width: 100 }}
            inputMode="numeric"
            aria-label="Neo Credit amount"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        <div className="mn-row">
          <button
            className="mn-btn primary"
            disabled={!canUse || city.simoleons < buyCost}
            onClick={() => void act("buyNeoCredits", { amount }, "Neo Credits bought.")}
          >
            Buy{valid ? ` (${buyCost.toLocaleString()} §)` : ""}
          </button>
          <button
            className="mn-btn"
            disabled={!canUse || balance < amount}
            onClick={() => void act("sellNeoCredits", { amount }, "Neo Credits sold.")}
          >
            Sell
          </button>
        </div>
      </RegionSection>
    </div>
  )
}
