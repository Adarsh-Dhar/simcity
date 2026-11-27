"use client"
import { useMemo } from "react"
import type { CityState } from "@/lib/game/types"
import { findRailLines } from "@/lib/game/rail"
import { trainCapacity, trainUpgradeCost } from "@/lib/game/trains"
import { TRAINS } from "@/lib/game/tuning"
import { RegionSection } from "./region-panel"

export interface RailPanelProps {
  city: CityState
  /** Sends an Action through the shared `act()` in game-app; resolves true when applied. */
  act: (kind: "buyTrain" | "upgradeTrain" | "collectRail", payload: Record<string, string>, okMessage?: string) => Promise<boolean>
}

/** Rail: Rail_Lines, their trains, pending Rail_Currency, and buy / upgrade / collect controls (Req 6.14). */
export default function RailPanel({ city, act }: RailPanelProps) {
  const lines = useMemo(() => findRailLines(city.buildings), [city.buildings])
  const balance = Math.floor(city.railCurrency ?? 0)
  const pending = Math.floor(city.railPendingCurrency ?? 0)
  return (
    <div className="mn-grid">
      <RegionSection title="Rail currency">
        <p data-testid="rail-balance">
          Balance: {balance.toLocaleString()} · Pending: {pending.toLocaleString()}
        </p>
        <button className="mn-btn primary" disabled={pending <= 0} onClick={() => void act("collectRail", {}, "Rail currency collected.")}>
          Collect
        </button>
      </RegionSection>
      <RegionSection title="Rail lines">
        {lines.length === 0 && <p className="mn-muted">No rail lines yet. Connect two train stations with track.</p>}
        {lines.map((line, i) => {
          const entry = city.rail?.lines[line.id]
          const trains = entry?.trains ?? []
          const canBuy = trains.length < TRAINS.maxTrains && city.simoleons >= TRAINS.buyCost
          return (
            <div key={line.id} className="mn-row" data-testid={`rail-line-${line.id}`}>
              <span>
                <b>Line {i + 1}</b> · {line.stationIds.length} stations · {Math.round(line.length)} tiles
                <br />
                <small className="mn-muted">
                  Trains {trains.length}/{TRAINS.maxTrains} · Pending {Math.floor(entry?.pendingRailCurrency ?? 0).toLocaleString()}
                </small>
                {trains.map((t) => {
                  const maxed = t.level >= TRAINS.maxLevel
                  const cost = trainUpgradeCost(t.level)
                  return (
                    <span key={t.id} style={{ display: "block" }} data-testid={`train-${t.id}`}>
                      Train level {t.level} · capacity {trainCapacity(t.level)}{" "}
                      <button
                        className="mn-btn small"
                        disabled={maxed || balance < cost}
                        onClick={() => void act("upgradeTrain", { lineId: line.id, trainId: t.id }, "Train upgraded.")}
                      >
                        {maxed ? "Max level" : `Upgrade (${cost} rail)`}
                      </button>
                    </span>
                  )
                })}
              </span>
              <button className="mn-btn small primary" disabled={!canBuy} onClick={() => void act("buyTrain", { lineId: line.id }, "Train bought.")}>
                Buy train ({TRAINS.buyCost.toLocaleString()} §)
              </button>
            </div>
          )
        })}
      </RegionSection>
    </div>
  )
}
