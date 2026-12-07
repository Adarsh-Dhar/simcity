"use client"

import { useMemo, useState } from "react"
import { STORABLE_IDS } from "@/lib/game/config"
import { focusChangeCost, municipalQuote, municipalRemainingToday, type MunicipalSide } from "@/lib/game/economy"
import { ECONOMY, FOCUS_DEFS, FOCUS_IDS, MUNICIPAL, TECH_BRANCHES, TECH_BRANCH_LABELS, TECH_DEFS, TECH_TIERS } from "@/lib/game/economy.catalogue"
import { completedTechIds } from "@/lib/game/economyModifiers"
import type { StorableId } from "@/lib/game/types"
import type { CityState } from "@/lib/game/types"
import { formatCountdown } from "./mechanics-panels-logic"
import { PanelSection, type PanelAct } from "./panel-layout"

export interface EconomyPanelProps {
  city: CityState
  now: number
  act: PanelAct
}

const label = (id: string): string => id.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase())

/** Economic focus, the technology tree and the municipal exchange (all rules enforced on the server). */
export default function EconomyPanel({ city, now, act }: EconomyPanelProps) {
  const [side, setSide] = useState<MunicipalSide>("sell")
  const [itemId, setItemId] = useState<StorableId>(STORABLE_IDS[0])
  const [qty, setQty] = useState(1)

  const focusLocked = city.level < ECONOMY.focusUnlockLevel
  const cooldownLeft = city.economicFocus && city.focusChangedAt !== undefined ? Math.max(0, city.focusChangedAt + ECONOMY.focusChangeCooldownMs - now) : 0
  const done = useMemo(() => completedTechIds(city, now), [city, now])
  const active = city.tech?.active && city.tech.active.endsAt > now ? city.tech.active : null
  const techLocked = city.level < ECONOMY.techUnlockLevel

  const safeQty = Number.isInteger(qty) && qty >= 1 ? qty : 1
  const quote = municipalQuote(side, itemId, safeQty)
  const remaining = municipalRemainingToday(city, now)
  const held = city.inventory[itemId as keyof CityState["inventory"]] ?? 0

  return (
    <div className="mn-grid cols-2">
      <PanelSection title="Economic focus" testId="economy-focus">
        {focusLocked ? <p className="mn-muted">Unlocks at level {ECONOMY.focusUnlockLevel}.</p> : null}
        {!focusLocked && city.economicFocus ? (
          <p className="mn-muted">
            Changing costs {focusChangeCost(city)} Simoleons{cooldownLeft > 0 ? ` and is available again in ${formatCountdown(cooldownLeft)}` : ""}.
          </p>
        ) : null}
        {!focusLocked && !city.economicFocus ? <p className="mn-muted">Your first choice is free.</p> : null}
        {FOCUS_IDS.map((id) => {
          const def = FOCUS_DEFS[id]
          const current = city.economicFocus === id
          return (
            <div className="mn-item-row" key={id} data-testid={`focus-${id}`}>
              <div className="mn-item-main">
                <b>
                  {def.name}
                  {current ? " (current)" : ""}
                </b>
                <small>{def.blurb}</small>
              </div>
              <span className="mn-item-side">
                <button
                  className="mn-btn small primary"
                  disabled={focusLocked || current || cooldownLeft > 0}
                  onClick={() => void act("chooseEconomicFocus", { focus: id }, `Focus set to ${def.name}.`)}
                >
                  Choose
                </button>
              </span>
            </div>
          )
        })}
      </PanelSection>

      <PanelSection title="Technology" testId="economy-tech">
        {techLocked ? <p className="mn-muted">Research unlocks at level {ECONOMY.techUnlockLevel}.</p> : null}
        {active ? (
          <p role="status">
            Researching <b>{TECH_DEFS[active.id]?.name}</b> - {formatCountdown(active.endsAt - now)} left
          </p>
        ) : null}
        {TECH_BRANCHES.map((branch) => (
          <div key={branch} className="mn-subcard" data-testid={`tech-branch-${branch}`}>
            <b>{TECH_BRANCH_LABELS[branch].name}</b>
            <small className="mn-muted">{TECH_BRANCH_LABELS[branch].perTier}</small>
            <div className="mn-chip-row">
              {Array.from({ length: TECH_TIERS }, (_, i) => {
                const def = TECH_DEFS[`${branch}_${i + 1}`]
                const isDone = done.includes(def.id)
                const isActive = active?.id === def.id
                const prereq = def.tier === 1 || done.includes(`${branch}_${def.tier - 1}`)
                const blocked = techLocked || city.level < def.minLevel || !prereq || Boolean(active)
                return (
                  <button
                    key={def.id}
                    className="mn-btn small"
                    disabled={isDone || isActive || blocked || city.simoleons < def.cost}
                    title={`Level ${def.minLevel}, ${def.cost} Simoleons, ${formatCountdown(def.durationMs)}`}
                    onClick={() => void act("startTech", { techId: def.id }, `Started ${def.name}.`)}
                  >
                    {isDone ? `${def.name} ✓` : isActive ? `${def.name} …` : `${def.name} · ${def.cost}`}
                  </button>
                )
              })}
            </div>
          </div>
        ))}
      </PanelSection>

      <PanelSection title="Municipal exchange" testId="economy-municipal" className="span-2">
        <p className="mn-muted">
          A guaranteed buyer and seller at worse-than-market prices ({MUNICIPAL.sellFee * 100}% extra fee on sales). Left to trade today: {remaining} Simoleons.
        </p>
        <div className="mn-row">
          <select aria-label="Exchange side" value={side} onChange={(e) => setSide(e.target.value as MunicipalSide)}>
            <option value="sell">Sell to the city</option>
            <option value="buy">Buy from the city</option>
          </select>
          <select aria-label="Exchange item" value={itemId} onChange={(e) => setItemId(e.target.value as StorableId)}>
            {STORABLE_IDS.map((id) => (
              <option key={id} value={id}>
                {label(id)}
              </option>
            ))}
          </select>
          <input aria-label="Exchange quantity" type="number" min={1} value={qty} onChange={(e) => setQty(Math.floor(Number(e.target.value)) || 1)} />
        </div>
        <p>
          {side === "sell" ? "You receive" : "You pay"} <b>{quote.net}</b> Simoleons ({quote.unitPrice} each{quote.fee > 0 ? `, ${quote.fee} fee` : ""}). You hold {held}.
        </p>
        <button
          className="mn-btn primary"
          disabled={quote.gross > remaining || (side === "sell" && held < safeQty)}
          onClick={() => void act("municipalTrade", { side, itemId, qty: safeQty }, side === "sell" ? "Sold to the municipal exchange." : "Bought from the municipal exchange.")}
        >
          {side === "sell" ? "Sell" : "Buy"}
        </button>
      </PanelSection>
    </div>
  )
}
