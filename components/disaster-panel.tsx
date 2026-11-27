"use client"
import type { CityState } from "@/lib/game/types"
import { RegionSection } from "./region-panel"
import { damagedBuildings } from "./phase-e-logic"

export interface DisasterPanelProps {
  city: CityState
  act: (kind: "repairBuilding" | "setDisastersEnabled", payload: { buildingId: string } | { enabled: boolean }, okMessage?: string) => Promise<boolean>
}

/** Disaster setting and repair of damaged buildings (Req 28.8). */
export default function DisasterPanel({ city, act }: DisasterPanelProps) {
  const enabled = city.disastersEnabled === true
  const damaged = damagedBuildings(city)
  return (
    <RegionSection title="Disasters (legacy)">
      <div className="mn-row">
        <span>Legacy random disasters are {enabled ? "on" : "off"} (off by default; use the Vu Tower to launch disasters)</span>
        <button className="mn-btn small" aria-pressed={enabled} onClick={() => void act("setDisastersEnabled", { enabled: !enabled }, enabled ? "Disasters turned off." : "Disasters turned on.")}>
          Turn {enabled ? "off" : "on"}
        </button>
      </div>
      {damaged.length === 0 && <p className="mn-muted">No damaged buildings.</p>}
      {damaged.map((d) => (
        <div key={d.id} className="mn-row" data-testid={`damaged-${d.id}`}>
          <span>{d.label}</span>
          <button className="mn-btn small primary" disabled={!d.canAfford} onClick={() => void act("repairBuilding", { buildingId: d.id }, "Building repaired.")}>
            Repair ({d.cost} Simoleons)
          </button>
        </div>
      ))}
    </RegionSection>
  )
}
