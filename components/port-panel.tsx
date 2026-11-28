"use client"
import { CURRENCY_LABELS } from "@/lib/game/config"
import { useCallback, useEffect, useRef, useState } from "react"
import { api, type CargoCrateView, type PortResult, type PortViewData } from "@/lib/client/api"
import type { CityState } from "@/lib/game/types"
import { RegionSection } from "./region-panel"
import { itemName, phaseEErrorMessage } from "./phase-e-logic"

export interface PortPanelProps {
  /** Called with the City returned by the Server (the Port read can settle rewards and bump the version). */
  onCity: (city: CityState) => void
}

/** Text for a rejected Port request; names the missing quantity of each item on `insufficient_input` (Req 13.5). */
export function portErrorMessage(f: { error: string; message?: string; fields?: Record<string, string> }): string {
  if (f.error === "insufficient_input" && f.fields) {
    const parts = Object.entries(f.fields).map(([id, qty]) => `${qty} more ${itemName(id)}`)
    if (parts.length > 0) return `Missing ${parts.join(", ")}.`
  }
  if (f.error === "insufficient_funds" && f.fields?.cityCash) return `Skipping needs ${f.fields.cityCash} ${CURRENCY_LABELS.cityCash}.`
  if (f.error === "version_conflict") return "The Port changed. It has been refreshed."
  return phaseEErrorMessage(f)
}

function formatWait(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  return h > 0 ? `${h}h ${m}m` : `${m}m ${s % 60}s`
}

function CrateTile({ crate, held, moving, busy, onLoad }: { crate: CargoCrateView; held: number; moving: boolean; busy: boolean; onLoad: () => void }) {
  const short = Math.max(0, crate.quantity - held)
  return (
    <li className={`mn-crate ${crate.loaded ? "loaded" : "pending"}${moving ? " moving" : ""}`} data-testid="port-crate" data-state={crate.loaded ? "loaded" : "pending"}>
      <span>
        <b>{crate.quantity} × {itemName(crate.itemId)}</b>
        <br />
        <small className="mn-muted">
          {crate.loaded ? "Loaded" : "Pending"} · Reward {crate.rewardSimoleons.toLocaleString()} §
          {!crate.loaded && short > 0 ? ` · need ${short} more` : ""}
        </small>
      </span>
      {!crate.loaded && (
        <button className="mn-btn small primary" disabled={busy || short > 0} onClick={onLoad}>
          Load
        </button>
      )}
    </li>
  )
}

/** The Port: Cargo_Ship, its Crates (pending or loaded), crate loading and skipping the wait (Req 13.3, 13.4, 13.5, 13.8). */
export default function PortPanel({ onCity }: PortPanelProps) {
  const [port, setPort] = useState<PortViewData | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [city, setCityState] = useState<CityState | null>(null)
  const [movingId, setMovingId] = useState<string | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const offset = useRef(0)

  const apply = useCallback(
    (r: PortResult): r is Extract<PortResult, { ok: true }> => {
      if (!r.ok) return false
      offset.current = r.serverTime ? r.serverTime - Date.now() : offset.current
      setPort(r.port)
      setCityState(r.city)
      onCity(r.city)
      return true
    },
    [onCity],
  )

  const load = useCallback(async () => {
    const r = await api.getPort()
    if (!apply(r) && !r.ok) setMessage(portErrorMessage(r))
  }, [apply])
  useEffect(() => {
    void load()
  }, [load])
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now() + offset.current), 1000)
    return () => clearInterval(t)
  }, [])

  const run = async (call: () => Promise<PortResult>, done: string, crateId?: string) => {
    setBusy(true)
    const r = await call()
    setBusy(false)
    if (apply(r)) {
      setMessage(done)
      if (crateId) {
        setMovingId(crateId)
        setTimeout(() => setMovingId(null), 900)
      }
      return
    }
    if (!r.ok) {
      setMessage(portErrorMessage(r))
      if (r.error === "version_conflict") await load()
    }
  }

  const ship = port?.ship ?? null
  const inventory = (city?.inventory ?? {}) as unknown as Record<string, number>
  const loadedCount = ship?.crates.filter((c) => c.loaded).length ?? 0

  return (
    <div className="mn-grid">
      {message && <p role="status">{message}</p>}
      <RegionSection title="Port">
        {!port && <p className="mn-muted">Loading…</p>}
        {port && ship && (
          <>
            <div className="mn-ship" aria-label="Cargo ship at the port">
              <div className={`mn-ship-hull${movingId ? " loading" : ""}`}>
                {ship.crates.map((c) => (
                  <span key={c.id} className={`mn-ship-slot${c.loaded ? " filled" : ""}`} />
                ))}
              </div>
            </div>
            <p>
              {loadedCount} of {ship.crates.length} Crates loaded · departs in {formatWait(ship.departsAt - now)}
              <br />
              <small className="mn-muted">
                Full load bonus: {ship.bonusGoldenKeys} Golden Key{ship.bonusGoldenKeys === 1 ? "" : "s"}
              </small>
            </p>
            {loadedCount === 0 && (
              <button className="mn-btn" disabled={busy} onClick={() => void run(() => api.requestCargoShip(), "A new Cargo Ship was requested.")}>
                Request New Ship
              </button>
            )}
            <ul className="mn-crate-list">
              {ship.crates.map((c) => (
                <CrateTile
                  key={c.id}
                  crate={c}
                  held={Math.floor(inventory[c.itemId] ?? 0)}
                  moving={movingId === c.id}
                  busy={busy}
                  onLoad={() => void run(() => api.loadCrate(c.id), "Crate loaded.", c.id)}
                />
              ))}
            </ul>
          </>
        )}
        {port && !ship && (
          <>
            <p>
              No Cargo Ship at the Port.
              {port.nextArrivalAt !== null && ` Next arrival in ${formatWait(port.nextArrivalAt - now)}.`}
            </p>
            <button className="mn-btn primary" disabled={busy} onClick={() => void run(() => api.skipCargoShipWait(), "A Cargo Ship arrived.")}>
              Skip the wait{port.skipCost !== null ? ` (${port.skipCost} ${CURRENCY_LABELS.cityCash})` : ""}
            </button>
          </>
        )}
      </RegionSection>
    </div>
  )
}
