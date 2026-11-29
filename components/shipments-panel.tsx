"use client"
import { useEffect, useState } from "react"
import type { CityState } from "@/lib/game/types"
import { RegionSection } from "./region-panel"
import { dealRows, shipmentRows, type ShipmentRowView } from "./phase-e-logic"

export interface ShipmentsPanelProps {
  city: CityState
  /** Sends an Action through the shared `act()` in game-app; resolves true when applied. */
  act: (kind: "refreshCargoAndDeals" | "fulfillCargoShipment" | "completeCitizenDeal" | "declineCitizenDeal", payload: Record<string, string>, okMessage?: string) => Promise<boolean>
  /** Server-synced clock override (tests). */
  now?: number
}

function Row({ row, label, onGo }: { row: ShipmentRowView; label: string; onGo: () => void }) {
  return (
    <div className="mn-row" data-testid={`shipment-${row.id}`}>
      <span>
        {row.items.map((i) => `${i.need} × ${i.label} (${i.have})`).join(", ")}
        <br />
        <small className="mn-muted">
          Reward: {row.rewardText}
          {row.status === "open" ? ` · ${Math.floor(row.secondsLeft / 60)}m ${row.secondsLeft % 60}s left` : ` · ${row.status}`}
        </small>
      </span>
      <button className="mn-btn small primary" disabled={!row.canFulfill} onClick={onGo}>
        {label}
      </button>
    </div>
  )
}

/** Cargo_Shipments and Citizen_Deals (Req 24.1). */
export default function ShipmentsPanel({ city, act, now: nowProp }: ShipmentsPanelProps) {
  const [tick, setTick] = useState(() => Date.now())
  useEffect(() => {
    if (nowProp !== undefined) return
    const id = setInterval(() => setTick(Date.now()), 1000)
    return () => clearInterval(id)
  }, [nowProp])
  const now = nowProp ?? tick
  const shipments = shipmentRows(city, now)
  const deals = dealRows(city, now)
  return (
    <div className="mn-grid">
      <RegionSection title="Cargo shipments">
        {shipments.length === 0 && <p className="mn-muted">No shipments yet. Refresh to request some.</p>}
        {shipments.map((s) => (
          <Row key={s.id} row={s} label="Fulfill" onGo={() => void act("fulfillCargoShipment", { shipmentId: s.id }, "Shipment fulfilled.")} />
        ))}
        <button className="mn-btn" onClick={() => void act("refreshCargoAndDeals", {})}>
          Refresh shipments and deals
        </button>
      </RegionSection>
      <RegionSection title="Citizen deals">
        {deals.length === 0 && <p className="mn-muted">No deals right now.</p>}
        {deals.map((d) => {
          const deal = city.citizenDeals?.find((x) => x.id === d.id)
          const unverified = !deal?.generationProvenance || !["measured_model", "in_game_observation"].includes(deal.generationProvenance)
          return (
            <div key={d.id} className="mn-row">
              <div>
                <Row row={d} label="Complete" onGo={() => void act("completeCitizenDeal", { dealId: d.id }, "Deal completed.")} />
                {unverified && <small className="mn-muted">{deal?.generationProvenance === "test_fixture" ? "SIMULATED OFFER · UNVERIFIED REWARD" : "LEGACY OFFER · UNVERIFIED REWARD"}</small>}
              </div>
              <button className="mn-btn mn-btn-ghost" onClick={() => void act("declineCitizenDeal", { dealId: d.id }, "Deal declined.")}>
                Decline
              </button>
            </div>
          )
        })}
      </RegionSection>
    </div>
  )
}
