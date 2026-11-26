"use client"
import { PLOTS } from "@/lib/game/config"
import { adjacentUnlockedPlot, isPlotUnlocked } from "@/lib/game/plots"
import type { CityState } from "@/lib/game/types"
import { RegionSection } from "./region-panel"
import { heldSpecialItems } from "./store-logic"

export interface SpecialItemsPanelProps {
  city: CityState
  busy: boolean
  plotId: string
  onPlotChange: (plotId: string) => void
  onOpenKey: (tier: "golden_key" | "platinum_key") => void
  onExpandStorage: () => void
  onExpandLand: (plotId: string) => void
}

/** Plots that a Land_Expansion_Item can unlock: locked and sharing an edge with unlocked land (Req 16.8). */
export function expandablePlots(city: Pick<CityState, "unlockedPlots">): string[] {
  return PLOTS.filter((p) => !isPlotUnlocked(city, p.id) && adjacentUnlockedPlot(city, p.id)).map((p) => p.id)
}

/** Special_Item inventory: counts, descriptions and use controls (Req 16.9). */
export default function SpecialItemsPanel({ city, busy, plotId, onPlotChange, onOpenKey, onExpandStorage, onExpandLand }: SpecialItemsPanelProps) {
  const items = heldSpecialItems(city.specialItems)
  const plots = expandablePlots(city)
  const selected = plots.includes(plotId) ? plotId : (plots[0] ?? "")
  return (
    <RegionSection title="Special items">
      {items.length === 0 && <p className="mn-muted">No special items.</p>}
      {items.map(({ def, count }) => (
        <div key={def.id} className="mn-row" data-testid={`special-item-${def.id}`}>
          <span>
            {def.name} × <b>{count}</b>
            <br />
            <small className="mn-muted">{def.description}</small>
          </span>
          {(def.use === "open_keyed_reward" && (def.id === "golden_key" || def.id === "platinum_key")) && (
            <button className="mn-btn small primary" disabled={busy} onClick={() => onOpenKey(def.id as "golden_key" | "platinum_key")}>
              Open reward
            </button>
          )}
          {def.use === "expand_storage" && (
            <button className="mn-btn small primary" disabled={busy} onClick={onExpandStorage}>
              Expand storage
            </button>
          )}
          {def.use === "expand_land" && (
            <span>
              <select aria-label="Plot to unlock" value={selected} onChange={(e) => onPlotChange(e.target.value)} disabled={plots.length === 0}>
                {plots.map((id) => (
                  <option key={id} value={id}>
                    {id}
                  </option>
                ))}
              </select>
              <button className="mn-btn small primary" disabled={busy || !selected} onClick={() => onExpandLand(selected)}>
                Unlock plot
              </button>
            </span>
          )}
        </div>
      ))}
    </RegionSection>
  )
}
