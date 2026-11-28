"use client"
import { useCallback, useEffect, useRef, useState } from "react"
import { api, defaultIdempotencyKey, type AirportResult, type AirportView } from "@/lib/client/api"
import type { CityState } from "@/lib/game/types"
import PanelLayout, { PanelSection } from "./panel-layout"
import { formatCountdown } from "./mechanics-panels-logic"
import { createKeyBook, storeErrorMessage } from "./store-logic"

export interface AirportPanelProps {
  /** Called with the City returned by the Server after a read or action. */
  onCity: (city: CityState) => void
  onClose: () => void
}

/** Cargo planes shown as slots; any other plane id the Server holds is listed too. */
const DEFAULT_PLANE_IDS = ["plane-1", "plane-2"]

const fmt = (n: number) => n.toLocaleString("en-US")
const itemList = (items: Record<string, number>) =>
  Object.entries(items)
    .map(([k, q]) => `${q} ${k}`)
    .join(", ")

/**
 * Airport: build cost, timer, skip price and unlock requirement, then cargo plane dispatch and reward claims
 * (Req 15.1 to 15.15). All state and timers come from GET /api/airport; countdowns tick from server timestamps.
 */
export default function AirportPanel({ onCity, onClose }: AirportPanelProps) {
  const [view, setView] = useState<AirportView | null>(null)
  const [population, setPopulation] = useState<number | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const keys = useRef(createKeyBook(defaultIdempotencyKey))

  const apply = useCallback(
    (r: AirportResult) => {
      if (r.ok) {
        setView({ airport: r.airport, destinations: r.destinations, config: r.config })
        setPopulation(r.city.population)
        setNow(r.serverTime || Date.now())
        onCity(r.city)
      }
    },
    [onCity],
  )

  useEffect(() => {
    let live = true
    void (async () => {
      const r = await api.getAirport()
      if (!live) return
      if (r.ok) apply(r)
      else setMessage(storeErrorMessage(r))
    })()
    return () => {
      live = false
    }
  }, [apply])

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])

  const run = async (op: string, call: (key: string) => Promise<AirportResult>, done: string) => {
    setBusy(true)
    const r = await call(keys.current.keyFor(op))
    keys.current.settle(op, r)
    setBusy(false)
    if (r.ok) {
      apply(r)
      setMessage(done)
    } else {
      setMessage(storeErrorMessage(r))
    }
  }

  const build = () => run("build", (k) => api.buildAirport(k), "Airport construction started.")
  const skip = () => run("skip", (k) => api.skipAirportBuild(k), "Airport completed.")
  const dispatch = (planeId: string, destinationId: string) =>
    run(`dispatch:${planeId}:${destinationId}`, (k) => api.dispatchAirportPlane(planeId, destinationId, k), "Plane dispatched.")
  const claim = (planeId: string, destinationId: string | undefined) =>
    run(`claim:${planeId}:${destinationId ?? ""}`, (k) => api.claimAirportPlane(planeId, k), "Reward claimed.")

  const airport = view?.airport
  const config = view?.config
  const buildEndsAt = airport?.buildEndsAt
  const complete = !!airport && (airport.built || (buildEndsAt !== undefined && now >= buildEndsAt))
  const underConstruction = !!airport && !complete && buildEndsAt !== undefined
  const unlocked = population !== null && config !== undefined && population >= config.unlockPopulation
  const planeIds = airport ? Array.from(new Set([...DEFAULT_PLANE_IDS, ...Object.keys(airport.planes)])) : []
  const destinationName = (id?: string) => view?.destinations.find((d) => d.id === id)?.name ?? id

  return (
    <PanelLayout title="Airport" panelId="airport" onClose={onClose}>
      {message && <p role="status">{message}</p>}
      <PanelSection title="Airport" testId="airport-build">
        {!view && <p className="mn-muted">Loading…</p>}
        {view && airport && config && (
          <>
            <p>
              Cost <b>{fmt(config.cost)}</b> Simoleons · Build time <b>{formatCountdown(config.buildSeconds * 1000)}</b> · Unlocks at population{" "}
              <b>{fmt(config.unlockPopulation)}</b>
              {population !== null ? ` (yours: ${fmt(population)})` : ""}
            </p>
            {complete && <p data-testid="airport-status">The Airport is built.</p>}
            {underConstruction && buildEndsAt !== undefined && (
              <div className="mn-row">
                <span data-testid="airport-timer">Under construction · {formatCountdown(buildEndsAt - now)} left</span>
                <button className="mn-btn small" disabled={busy} onClick={() => void skip()} data-testid="airport-skip">
                  Skip ({config.skipPriceSimCash} SimCash)
                </button>
              </div>
            )}
            {!complete && !underConstruction && (
              <button className="mn-btn small primary" disabled={busy || !unlocked} onClick={() => void build()} data-testid="airport-build-btn">
                {unlocked ? `Build (${fmt(config.cost)} Simoleons)` : `Requires population ${fmt(config.unlockPopulation)}`}
              </button>
            )}
          </>
        )}
      </PanelSection>

      {view && complete && (
        <>
          <PanelSection title="Destinations" testId="airport-destinations">
            {view.destinations.map((d) => (
              <div key={d.id} className="mn-row" data-testid="airport-destination">
                <span>
                  {d.name}
                  <br />
                  <small className="mn-muted">
                    needs {itemList(d.requirements)} · {formatCountdown(d.durationSeconds * 1000)} · reward {fmt(d.reward.amount)} {d.reward.resource}
                  </small>
                </span>
              </div>
            ))}
          </PanelSection>

          {planeIds.map((planeId, i) => {
            const plane = view.airport.planes[planeId] ?? {}
            const busy_ = plane.destinationId !== undefined
            const remaining = plane.busyUntil !== undefined ? plane.busyUntil - now : 0
            const finished = busy_ && remaining <= 0
            const dest = view.destinations.find((d) => d.id === plane.destinationId)
            return (
              <PanelSection key={planeId} title={`Cargo plane ${i + 1}`} testId="airport-plane">
                {!busy_ && (
                  <>
                    <p className="mn-muted">Idle. Send it to a destination.</p>
                    {view.destinations.map((d) => (
                      <button key={d.id} className="mn-btn small" disabled={busy} onClick={() => void dispatch(planeId, d.id)} data-testid="airport-dispatch">
                        Send to {d.name}
                      </button>
                    ))}
                  </>
                )}
                {busy_ && (
                  <div className="mn-row" data-status={finished ? "ready" : "flying"}>
                    <span data-testid="airport-plane-status">
                      {finished ? `Arrived in ${destinationName(plane.destinationId)}` : `To ${destinationName(plane.destinationId)} · ${formatCountdown(remaining)} left`}
                      {dest ? <small className="mn-muted"> · reward {fmt(dest.reward.amount)} {dest.reward.resource}</small> : null}
                    </span>
                    <button className="mn-btn small primary" disabled={busy || !finished} onClick={() => void claim(planeId, plane.destinationId)} data-testid="airport-claim">
                      {finished ? "Claim reward" : "In flight"}
                    </button>
                  </div>
                )}
              </PanelSection>
            )
          })}
        </>
      )}
    </PanelLayout>
  )
}
