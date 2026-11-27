"use client"
import { useCallback, useEffect, useRef, useState } from "react"
import { api, defaultIdempotencyKey, type VipClubView, type VipResult } from "@/lib/client/api"
import type { CityState } from "@/lib/game/types"
import { CURRENCY_LABELS } from "@/lib/game/config"
import { RegionSection } from "./region-panel"
import { createKeyBook, SIMULATED_LABEL, storeErrorMessage } from "./store-logic"

export interface VipClubPanelProps {
  /** Called with the City returned by the Server after a read or claim. */
  onCity: (city: CityState) => void
}

function rewardText(r: { simoleons?: number; cityCash?: number }): string {
  const parts: string[] = []
  if (r.simoleons) parts.push(`${r.simoleons.toLocaleString()} §`)
  if (r.cityCash) parts.push(`${r.cityCash} ${CURRENCY_LABELS.cityCash}`)
  return parts.join(" + ")
}

/** VIP Club: points and milestone claims (Req 14.5). */
export default function VipClubPanel({ onCity }: VipClubPanelProps) {
  const [vip, setVip] = useState<VipClubView | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const keys = useRef(createKeyBook(defaultIdempotencyKey))
  const apply = useCallback(
    (r: VipResult) => {
      if (r.ok) {
        setVip(r.vip)
        onCity(r.city)
      }
    },
    [onCity],
  )
  useEffect(() => {
    let live = true
    void api.getVipClub().then((r) => {
      if (!live) return
      if (r.ok) apply(r)
      else setMessage(storeErrorMessage(r))
    })
    return () => {
      live = false
    }
  }, [apply])
  const claim = async (id: string) => {
    const op = `vip:${id}`
    setBusy(true)
    const r = await api.claimVipMilestone(id, keys.current.keyFor(op))
    keys.current.settle(op, r)
    setBusy(false)
    if (r.ok) {
      apply(r)
      setMessage("Milestone claimed.")
    } else {
      setMessage(storeErrorMessage(r))
    }
  }
  return (
    <RegionSection title="VIP Club">
      {message && <p role="status">{message}</p>}
      {!vip && <p className="mn-muted">Loading…</p>}
      {vip && (
        <>
          <p>
            VIP points <b>{vip.points}</b> <small className="mn-muted">({SIMULATED_LABEL})</small>
          </p>
          {vip.milestones.map((m) => (
            <div key={m.id} className="mn-row" data-testid="vip-milestone" data-claimed={m.claimed}>
              <span>
                {m.points} points
                <br />
                <small className="mn-muted">{rewardText(m.reward)}</small>
              </span>
              <button className="mn-btn small primary" disabled={busy || !m.claimable} onClick={() => void claim(m.id)}>
                {m.claimed ? "Claimed" : m.claimable ? "Claim" : "Locked"}
              </button>
            </div>
          ))}
        </>
      )}
    </RegionSection>
  )
}
