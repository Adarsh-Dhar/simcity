"use client"
import { CURRENCY_LABELS } from "@/lib/game/config"
import { useCallback, useEffect, useRef, useState } from "react"
import { api, defaultIdempotencyKey, type MayorsPassResult, type MayorsPassView, type PassTrackKey } from "@/lib/client/api"
import type { CityState } from "@/lib/game/types"
import PanelLayout, { PanelSection } from "./panel-layout"
import { createKeyBook, describePassReward, SIMULATED_LABEL, storeErrorMessage } from "./store-logic"

export interface MayorsPassPanelProps {
  /** Called with the City returned by the Server after a claim or purchase. */
  onCity: (city: CityState) => void
  onClose: () => void
}

const TRACK_LABEL: Record<PassTrackKey, string> = { free: "Free", premium: "Premium", premium_plus: "Premium Plus" }

function formatRemaining(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000))
  const d = Math.floor(s / 86400)
  const h = Math.floor((s % 86400) / 3600)
  return d > 0 ? `${d}d ${h}h` : `${h}h ${Math.floor((s % 3600) / 60)}m`
}

/** Mayor's Pass: three parallel tracks whose tiers are claimed, claimable or locked (Req 15.8). */
export default function MayorsPassPanel({ onCity, onClose }: MayorsPassPanelProps) {
  const [pass, setPass] = useState<MayorsPassView | null>(null)
  const [serverTime, setServerTime] = useState(0)
  const [message, setMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const keys = useRef(createKeyBook(defaultIdempotencyKey))

  const apply = useCallback(
    (r: MayorsPassResult) => {
      if (r.ok) {
        setPass(r.pass)
        setServerTime(r.serverTime)
        onCity(r.city)
      }
    },
    [onCity],
  )

  useEffect(() => {
    let live = true
    void api.getMayorsPass().then((r) => {
      if (!live) return
      if (r.ok) apply(r)
      else setMessage(storeErrorMessage(r))
    })
    return () => {
      live = false
    }
  }, [apply])

  const run = async (op: string, call: (key: string) => Promise<MayorsPassResult>, done: string) => {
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

  const season = pass?.season ?? null
  return (
    <PanelLayout title="Mayor's Pass" panelId="mayors-pass" onClose={onClose}>
      {message && <p role="status">{message}</p>}
      <PanelSection title="Season">
        {!pass && <p className="mn-muted">Loading…</p>}
        {pass && !pass.season && (
          <p data-testid="pass-no-season">
            Point accrual is paused. {pass.nextSeasonStartsAt !== null ? `Next season starts ${new Date(pass.nextSeasonStartsAt).toUTCString()}.` : "No upcoming season."}
          </p>
        )}
        {pass && season && (
          <>
            <p>
              Points <b>{pass.points}</b> · Tier <b>{pass.currentTier}</b> / {season.tiers} ·{" "}
              {season.ended ? "Season ended, new claims are closed" : `${formatRemaining(season.endsAt - serverTime)} left`}
            </p>
            <div className="mn-row">
              {(["premium", "premium_plus"] as const).map((t) => {
                const owned = t === "premium" ? pass.premiumUnlocked || pass.premiumPlusUnlocked : pass.premiumPlusUnlocked
                return (
                  <button
                    key={t}
                    className="mn-btn small primary"
                    disabled={busy || owned || season.ended}
                    onClick={() => void run(`unlock:${t}`, (k) => api.purchasePassTrack(t, k), `${TRACK_LABEL[t]} unlocked (${SIMULATED_LABEL}).`)}
                  >
                    {owned ? `${TRACK_LABEL[t]} unlocked` : `Unlock ${TRACK_LABEL[t]} (${pass.price[t]} ${CURRENCY_LABELS.cityCash}, ${SIMULATED_LABEL})`}
                  </button>
                )
              })}
            </div>
            <small className="mn-muted">The Free track needs no purchase. Purchases are {SIMULATED_LABEL}: no real money is used.</small>
          </>
        )}
      </PanelSection>
      {pass && season && (
        <div className="mn-grid cols-3" data-testid="pass-tracks" style={{ gridColumn: "1 / -1" }}>
          {(["free", "premium", "premium_plus"] as const).map((track) => (
            <PanelSection key={track} title={`${TRACK_LABEL[track]} track`}>
              {pass.tracks[track].tiers.map((t) => (
                <div key={t.tier} className="mn-row" data-testid="pass-tier" data-track={track} data-state={t.state}>
                  <span>
                    Tier {t.tier}{" "}
                    <br />
                    <small className="mn-muted">
                      {t.threshold} pts · {describePassReward(t.reward)}
                    </small>
                  </span>
                  <button
                    className="mn-btn small primary"
                    disabled={busy || t.state !== "claimable"}
                    onClick={() => void run(`claim:${track}:${t.tier}`, (k) => api.claimPassTier(track, t.tier, season.id, k), "Reward claimed.")}
                  >
                    {t.state === "claimed" ? "Claimed" : t.state === "claimable" ? "Claim" : "Locked"}
                  </button>
                </div>
              ))}
            </PanelSection>
          ))}
        </div>
      )}
      {pass && (pass.owned.seasonalBuildings.length > 0 || pass.owned.decorations.length > 0) && (
        <PanelSection title="Owned from the pass">
          <p>{[...pass.owned.seasonalBuildings, ...pass.owned.decorations].map((s) => s.replace(/_/g, " ")).join(", ")}</p>
        </PanelSection>
      )}
    </PanelLayout>
  )
}
