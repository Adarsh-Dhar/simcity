"use client"
import { useMemo } from "react"
import type { CityState } from "@/lib/game/types"
import { findRailLines } from "@/lib/game/rail"
import { TRAIN_SHOP_TRAIN } from "@/lib/game/trains.catalogue"
import { TRAINS } from "@/lib/game/tuning"
import { RegionSection } from "./region-panel"

export interface RailPanelProps {
  city: CityState
  /** Sends an Action through the shared `act()` in game-app; resolves true when applied. */
  act: (kind: "buyTrain", payload: Record<string, string>, okMessage?: string) => Promise<boolean>
}

/** Rail: Rail_Lines, their trains and buy controls (Req 6.14). */
export default function RailPanel({ city, act }: RailPanelProps) {
  const lines = useMemo(() => findRailLines(city.buildings), [city.buildings])
  return (
    <div className="mn-grid">
      <RegionSection title="Rail_Tokens">
        <p data-testid="rail-balance">Rail_Tokens: {(city.massTransit?.railTokens ?? 0).toLocaleString()}</p>
      </RegionSection>
      <RegionSection title="Rail lines">
        {lines.length === 0 && <p className="mn-muted">No rail lines yet. Connect two train stations with track.</p>}
        {lines.map((line, i) => {
          const entry = city.rail?.lines[line.id]
          const trains = entry?.trains ?? []
          const canBuy = trains.length < TRAINS.maxTrains && city.simoleons >= TRAIN_SHOP_TRAIN.price
          return (
            <div key={line.id} className="mn-row" data-testid={`rail-line-${line.id}`}>
              <span>
                <b>Line {i + 1}</b> · {line.stationIds.length} stations · {Math.round(line.length)} tiles
                <br />
                <small className="mn-muted">
                  Trains {trains.length}/{TRAINS.maxTrains}
                </small>
                {trains.map((t) => (
                  <span key={t.id} style={{ display: "block" }} data-testid={`train-${t.id}`}>
                    Train · {t.config?.carIds.length ?? 0} cars
                  </span>
                ))}
              </span>
              <button className="mn-btn small primary" disabled={!canBuy} onClick={() => void act("buyTrain", { lineId: line.id }, "Train bought.")}>
                Buy train ({TRAIN_SHOP_TRAIN.price.toLocaleString()} §)
              </button>
            </div>
          )
        })}
      </RegionSection>
    </div>
  )
}
