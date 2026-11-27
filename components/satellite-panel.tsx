"use client"
import { useCallback, useEffect, useMemo, useState } from "react"
import { api, type RegionUnlockView, type SatelliteLoaded, type SatelliteView, type TransferDirection } from "@/lib/client/api"
import { THEMED_REGIONS } from "@/lib/game/config"
import { sceneRegionForTheme } from "./regional-props"
import { FUTURE_DISTRICT_CAPITAL_LEVEL, FUTURE_DISTRICT_ID, FUTURE_DISTRICT_THEME } from "@/lib/game/future"
import type { CityState } from "@/lib/game/types"
import { RegionSection } from "./region-panel"
import CityScene3D from "./city-scene-3d"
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

function unlockText(u: RegionUnlockView | undefined): string {
  if (!u) return ""
  const what = u.condition === "capital_level" ? "Capital City level" : "total Population"
  return u.unlocked ? `Unlocked (${what} ${u.required})` : `Locked: reach ${what} ${u.required} (now ${Math.floor(u.progress)})`
}

const CAPITAL = "capital"

/** Region ladder, Satellite_City founding, city switching and item transfers (Req 10.1, 10.6-10.8, 26.1, 26.6). */
export default function SatellitePanel({ city, onCity }: SatellitePanelProps) {
  const [data, setData] = useState<SatelliteLoaded | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [direction, setDirection] = useState<TransferDirection>("to_satellite")
  const [qty, setQty] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  /** Which City is on show: the Capital or a Satellite_City's themeId. Switching changes only this. */
  const [viewing, setViewing] = useState<string>(CAPITAL)

  const load = useCallback(async () => {
    const r = await api.getSatellite()
    if (r.ok) setData(r)
    else setMessage(phaseEErrorMessage(r))
  }, [])
  useEffect(() => {
    void load()
  }, [load])

  const satellites: SatelliteView[] = useMemo(() => data?.satellites ?? [], [data])
  const viewedSat = satellites.find((s) => s.theme === viewing) ?? null
  const transferSat = viewedSat ?? satellites[0] ?? null
  const viewedRegion = viewedSat ? sceneRegionForTheme(viewedSat.theme) : null
  const viewedCity = viewedSat ? viewedSat.city : city

  const create = async (themeId: string) => {
    setBusy(true)
    const r = await api.createSatellite(themeId)
    setBusy(false)
    if (!r.ok) return setMessage(phaseEErrorMessage(r))
    setMessage("Satellite city founded.")
    await load()
    setViewing(themeId)
  }
  const transfer = async () => {
    if (!transferSat) return
    const parsed = parseTransferItems(qty)
    if (!parsed.ok) return setMessage(parsed.message)
    setBusy(true)
    const r = await api.transferItems(direction, parsed.items, undefined, transferSat.theme)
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

  const source = direction === "to_satellite" ? city : transferSat?.city
  return (
    <div className="mn-grid">
      {message && <p role="status">{message}</p>}
      <RegionSection title="Regions">
        {!data && <p className="mn-muted">Loading…</p>}
        {data &&
          THEMED_REGIONS.map((def) => {
            const theme = data.themes.find((t) => t.id === def.id)
            const unlock = data.regions.find((u) => u.themeId === def.id)
            const founded = satellites.some((s) => s.theme === def.id)
            const multipliers = Object.entries(theme?.outputMultipliers ?? def.outputMultipliers)
              .map(([k, v]) => `${itemName(k)} ×${v}`)
              .join(", ")
            return (
              <div key={def.id} className="mn-row" data-region={def.id} data-locked={!unlock?.unlocked && !founded}>
                <span>
                  <b>{def.name}</b> <small className="mn-muted">({def.mapLayout.terrain})</small>
                  <br />
                  <small className="mn-muted">{def.theme}</small>
                  <br />
                  <small className="mn-muted">{multipliers}</small>
                  <br />
                  <small>{founded ? "Founded" : unlockText(unlock)}</small>
                </span>
                {!founded && (
                  <button className="mn-btn small primary" disabled={busy || !unlock?.unlocked} onClick={() => void create(def.id)}>
                    {unlock?.unlocked ? "Found here" : "Locked"}
                  </button>
                )}
              </div>
            )
          })}
        {data && (() => {
          const founded = satellites.some((s) => s.theme === FUTURE_DISTRICT_ID)
          const unlocked = city.level >= FUTURE_DISTRICT_CAPITAL_LEVEL
          return (
            <div className="mn-row" data-region={FUTURE_DISTRICT_ID} data-locked={!unlocked && !founded}>
              <span>
                <b>{FUTURE_DISTRICT_THEME.name}</b>
                <br />
                <small className="mn-muted">{FUTURE_DISTRICT_THEME.theme}</small>
                <br />
                <small>
                  {founded
                    ? "Founded"
                    : unlocked
                      ? `Unlocked (Capital City level ${FUTURE_DISTRICT_CAPITAL_LEVEL})`
                      : `Locked: reach Capital City level ${FUTURE_DISTRICT_CAPITAL_LEVEL} (now ${city.level})`}
                </small>
              </span>
              {!founded && (
                <button className="mn-btn small primary" disabled={busy || !unlocked} onClick={() => void create(FUTURE_DISTRICT_ID)}>
                  {unlocked ? "Found here" : "Locked"}
                </button>
              )}
            </div>
          )
        })()}
      </RegionSection>
      {satellites.length > 0 && (
        <RegionSection title="Cities">
          <div className="mn-row">
            <button className={`mn-btn small ${viewing === CAPITAL ? "primary" : ""}`} onClick={() => setViewing(CAPITAL)}>
              Capital
            </button>
            {satellites.map((s) => (
              <button key={s.id} className={`mn-btn small ${viewing === s.theme ? "primary" : ""}`} onClick={() => setViewing(s.theme)}>
                {data?.themes.find((t) => t.id === s.theme)?.name ?? s.theme}
              </button>
            ))}
          </div>
          <p>
            Level {viewedCity.level} · Simoleons {Math.floor(viewedCity.simoleons)}
          </p>
          <div style={{ height: 260, position: "relative" }} aria-label="City preview">
            <CityScene3D
              buildings={viewedCity.buildings}
              selectedId={null}
              ghostTiles={null}
              ghostOk={false}
              now={viewedCity.lastSettledAt ?? 0}
              region={viewedRegion}
              onTileClick={() => {}}
              onTileHover={() => {}}
              visiting
            />
          </div>
        </RegionSection>
      )}
      {transferSat && (
        <RegionSection title="Transfer items">
          <p className="mn-muted">With {data?.themes.find((t) => t.id === transferSat.theme)?.name ?? transferSat.theme}</p>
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
