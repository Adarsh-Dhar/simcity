"use client"
import { useCallback, useEffect, useState } from "react"
import { api, type SeasonViewData } from "@/lib/client/api"
import { RegionSection } from "./region-panel"
import { phaseEErrorMessage, seasonProgressFraction, seasonTierState } from "./phase-e-logic"

export interface SeasonPanelProps {
  /** Reloads the City after a claim so the Simoleons reward shows. */
  onClaimed?: () => void
}

/** Season track: progress and tier rewards (Req 27.9). */
export default function SeasonPanel({ onClaimed }: SeasonPanelProps) {
  const [season, setSeason] = useState<SeasonViewData | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const load = useCallback(async () => {
    const r = await api.getSeason()
    if (r.ok) setSeason(r.season)
    else setMessage(phaseEErrorMessage(r))
  }, [])
  useEffect(() => {
    void load()
  }, [load])
  const claim = async (tier: number) => {
    const r = await api.claimSeasonTier(tier)
    if (r.ok) {
      setMessage(`Claimed ${r.simoleons} Simoleons.`)
      onClaimed?.()
      await load()
    } else setMessage(phaseEErrorMessage(r))
  }
  return (
    <RegionSection title="Season track">
      {message && <p role="status">{message}</p>}
      {!season && <p className="mn-muted">Loading…</p>}
      {season && (
        <>
          <p>
            Season {season.season} · {Math.ceil(season.remainingSeconds / 86400)} days left · Progress {season.progress}
          </p>
          <progress value={seasonProgressFraction(season.progress, season.tiers)} max={1} style={{ width: "100%" }} />
          {season.tiers.map((t) => {
            const state = seasonTierState(t)
            return (
              <div key={t.index} className="mn-item-row">
                <div className="mn-item-main">
                  <b>Tier {t.index + 1}</b>
                  <small>{t.threshold} points</small>
                </div>
                <span className="mn-item-side">
                  <button className="mn-btn small primary" disabled={state !== "claimable"} onClick={() => void claim(t.index)}>
                    {state === "claimed" ? "Claimed" : state === "claimable" ? `Claim ${t.simoleons}` : `${t.simoleons} Simoleons`}
                  </button>
                </span>
              </div>
            )
          })}
        </>
      )}
    </RegionSection>
  )
}
