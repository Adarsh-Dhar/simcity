"use client"
import { useCallback, useEffect, useState } from "react"
import { api, type SatelliteLoaded, type TransferDirection } from "@/lib/client/api"
import type { CityState } from "@/lib/game/types"
import { RegionSection } from "./region-panel"
import { itemName, parseTransferItems, phaseEErrorMessage } from "./phase-e-logic"

export interface SatellitePanelProps {
  city: CityState
  /** Called with the main City returned by a successful transfer. */
  onCity: (city: CityState) => void
}

function heldItems(c: CityState): [string, number][] {
  return Object.entries(c.inventory as unknown as Record<string, number>)
    .filter(([, q]) => Math.floor(q) > 0)
    .map(([id, q]): [string, number] => [id, Math.floor(q)])
}

/** Satellite_City founding and item transfers (Req 26.1, 26.6). */
export default function SatellitePanel({ city, onCity }: SatellitePanelProps) {
  const [data, setData] = useState<SatelliteLoaded | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [direction, setDirection] = useState<TransferDirection>("to_satellite")
  const [qty, setQty] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const r = await api.getSatellite()
    if (r.ok) setData(r)
    else setMessage(phaseEErrorMessage(r))
  }, [])
  useEffect(() => {
    void load()
  }, [load])

  const create = async (themeId: string) => {
    setBusy(true)
    const r = await api.createSatellite(themeId)
    setBusy(false)
    if (!r.ok) return setMessage(phaseEErrorMessage(r))
    setMessage("Satellite city founded.")
    await load()
  }
  const transfer = async () => {
    const parsed = parseTransferItems(qty)
    if (!parsed.ok) return setMessage(parsed.message)
    setBusy(true)
    const r = await api.transferItems(direction, parsed.items)
    setBusy(false)
    if (!r.ok) {
      const held = api.getCity()
      if (r.error === "version_conflict" && held) onCity(held)
      return setMessage(phaseEErrorMessage(r))
    }
    onCity(r.city)
    setQty({})
    setMessage("Items transferred.")
    await load()
  }

  const sat = data?.satellite ?? null
  const source = direction === "to_satellite" ? city : sat?.city
  return (
    <div className="mn-grid">
      {message && <p role="status">{message}</p>}
      <RegionSection title="Satellite city">
        {!data && <p className="mn-muted">Loading…</p>}
        {data && !sat && (
          <div>
            <p className="mn-muted">Choose a themed region for your satellite city.</p>
            {data.themes.map((t) => (
              <div key={t.id} className="mn-row">
                <span>
                  {t.name}
                  <br />
                  <small className="mn-muted">{Object.entries(t.outputMultipliers).map(([k, v]) => `${itemName(k)} ×${v}`).join(", ")}</small>
                </span>
                <button className="mn-btn small primary" disabled={busy} onClick={() => void create(t.id)}>
                  Found here
                </button>
              </div>
            ))}
          </div>
        )}
        {sat && (
          <p>
            Theme: <b>{data?.themes.find((t) => t.id === sat.theme)?.name ?? sat.theme}</b> · Level {sat.city.level} · Simoleons {Math.floor(sat.city.simoleons)}
          </p>
        )}
      </RegionSection>
      {sat && (
        <RegionSection title="Transfer items">
          <div className="mn-row">
            <button className={`mn-btn small ${direction === "to_satellite" ? "primary" : ""}`} onClick={() => { setDirection("to_satellite"); setQty({}) }}>
              Main → Satellite
            </button>
            <button className={`mn-btn small ${direction === "to_main" ? "primary" : ""}`} onClick={() => { setDirection("to_main"); setQty({}) }}>
              Satellite → Main
            </button>
          </div>
          {source && heldItems(source).length === 0 && <p className="mn-muted">Nothing to move from this city.</p>}
          {source &&
            heldItems(source).map(([id, have]) => (
              <label key={id} className="mn-row">
                <span>
                  {itemName(id)} ({have})
                </span>
                <input
                  className="mn-panel-input"
                  style={{ width: 80 }}
                  inputMode="numeric"
                  value={qty[id] ?? ""}
                  onChange={(e) => setQty((q) => ({ ...q, [id]: e.target.value }))}
                />
              </label>
            ))}
          <button className="mn-btn primary" disabled={busy} onClick={() => void transfer()}>
            Transfer
          </button>
        </RegionSection>
      )}
    </div>
  )
}
