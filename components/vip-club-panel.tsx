"use client"
import { useCallback, useEffect, useRef, useState } from "react"
import { api, defaultIdempotencyKey, type VipClubView, type VipResult } from "@/lib/client/api"
import type { CityState } from "@/lib/game/types"
import { CURRENCY_LABELS } from "@/lib/game/config"
import PanelLayout, { PanelSection } from "./panel-layout"
import { createKeyBook, SIMULATED_LABEL, storeErrorMessage } from "./store-logic"

export interface VipClubPanelProps {
  /** Called with the City returned by the Server after a read or claim. */
  onCity: (city: CityState) => void
  onClose: () => void
}

function rewardText(r: { simoleons?: number; cityCash?: number }): string {
  const parts: string[] = []
  if (r.simoleons) parts.push(`${r.simoleons.toLocaleString()} §`)
  if (r.cityCash) parts.push(`${r.cityCash} ${CURRENCY_LABELS.cityCash}`)
  return parts.join(" + ")
}

/** VIP Club: monthly points, tier claims, next tier and time remaining (Req 14.1, 14.9). */
export default function VipClubPanel({ onCity, onClose }: VipClubPanelProps) {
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
    <PanelLayout title="VIP Club" panelId="vip-club" onClose={onClose}>
    <PanelSection title="Monthly points">
      {message && <p role="status">{message}</p>}
      {!vip && <p className="mn-muted">Loading…</p>}
      {vip && (
        <>
          <p>
            Monthly VIP points <b>{vip.points}</b> <small className="mn-muted">({SIMULATED_LABEL})</small>
          </p>
          <p data-testid="vip-next-tier">
            {vip.nextTier
              ? `Next tier: ${vip.nextTier.threshold} points (${vip.nextTier.pointsNeeded} more), ${rewardText(vip.nextTier.reward)}`
              : "No next tier"}
          </p>
          <p data-testid="vip-time-remaining" className="mn-muted">
            Month ends in {vip.timeRemaining.days}d {vip.timeRemaining.hours}h {vip.timeRemaining.minutes}m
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
    </PanelSection>
    </PanelLayout>
  )
}
