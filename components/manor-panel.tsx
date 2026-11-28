"use client"
import { useCallback, useEffect, useRef, useState } from "react"
import { api, defaultIdempotencyKey, type ManorView } from "@/lib/client/api"
import { MAXIS_MANOR_MAX_COUNT, MAXIS_MANOR_UNLOCK_LEVEL } from "@/lib/game/maxisManor.catalogue"
import { RegionSection } from "./region-panel"
import { createKeyBook, storeErrorMessage } from "./store-logic"

export interface ManorPanelProps {
  /** Called after a read or build so the host can adopt the returned City. */
  onChanged?: () => void
}

/** Manor: locked or unlocked state, manors built out of the maximum, next SimCash cost and the build action (Req 17). */
export default function ManorPanel({ onChanged }: ManorPanelProps) {
  const [view, setView] = useState<ManorView | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const keys = useRef(createKeyBook(defaultIdempotencyKey))

  const load = useCallback(async () => {
    const r = await api.getManor()
    if (r.ok) setView(r)
    else setMessage(storeErrorMessage(r))
  }, [])
  useEffect(() => {
    void load()
  }, [load])

  const count = view?.manor.level ?? 0
  const atMax = count >= MAXIS_MANOR_MAX_COUNT
  const canBuild = !!view && view.available && !atMax && view.nextCost !== null

  const build = async () => {
    setBusy(true)
    const key = keys.current.keyFor(`build:${count}`)
    const r = await api.buildManor(key)
    keys.current.settle(`build:${count}`, r)
    setBusy(false)
    if (r.ok) {
      setView(r)
      setMessage("Manor built.")
      onChanged?.()
    } else {
      setMessage(storeErrorMessage(r))
    }
  }

  return (
    <div className="mn-grid">
      {message && <p role="status">{message}</p>}
      <RegionSection title="Manor">
        {!view && <p className="mn-muted">Loading…</p>}
        {view && (
          <>
            <p data-testid="manor-state">
              {view.available ? "Unlocked" : `Locked: requires level ${MAXIS_MANOR_UNLOCK_LEVEL} and a completed Vu Tower.`}
            </p>
            <p data-testid="manor-count">
              Manors built <b>{count}</b> / {MAXIS_MANOR_MAX_COUNT}
            </p>
            <p data-testid="manor-cost">{view.nextCost === null ? "Maximum reached." : `Next cost: ${view.nextCost} SimCash`}</p>
            <button className="mn-btn small primary" disabled={busy || !canBuild} onClick={() => void build()} data-testid="manor-build">
              Build Manor
            </button>
          </>
        )}
      </RegionSection>
    </div>
  )
}
