"use client"
import { useCallback, useEffect, useState } from "react"
import { api, type DesignChallengeData } from "@/lib/client/api"
import type { CityState } from "@/lib/game/types"
import type { TimeOfDayMode } from "@/lib/game/lighting"
import { RegionSection } from "./region-panel"
import TimeOfDayControl from "./time-of-day-control"
import { phaseEErrorMessage } from "./phase-e-logic"
import { grantedDesignBuildings } from "./ui-logic"

export interface DesignChallengePanelProps {
  /** Called with every reward building id granted so far, so the Build_Menu can list them (Req 14.9). */
  onGranted?: (buildingIds: string[]) => void
  /** When provided, Time of Day controls are shown here too (Meteorology Center feature). */
  city?: CityState
  act?: (kind: "setTimeOfDay", payload: { mode: TimeOfDayMode; paused: boolean }, okMessage?: string) => Promise<boolean>
}

/** Text for a rejected Design_Challenge request; names the missing Design_Currency on `insufficient_currency`. */
export function designChallengeErrorMessage(f: { error: string; message?: string; fields?: Record<string, string> }): string {
  const missing = f.fields?.designCurrency ?? f.fields?.missing
  if (f.error === "insufficient_currency" && missing) return `Needs ${missing} more Design Currency.`
  return phaseEErrorMessage(f)
}

function formatRemaining(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000))
  const d = Math.floor(s / 86400)
  const h = Math.floor((s % 86400) / 3600)
  return d > 0 ? `${d}d ${h}h` : `${h}h ${Math.floor((s % 3600) / 60)}m`
}

/** Design_Challenge: objectives with progress, target and reward, the reward track and Leagues (Req 14.3, 14.4, 14.7). */
export default function DesignChallengePanel({ onGranted, city, act }: DesignChallengePanelProps) {
  const [data, setData] = useState<DesignChallengeData | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const apply = useCallback(
    (d: DesignChallengeData) => {
      setData(d)
      onGranted?.(grantedDesignBuildings(d))
    },
    [onGranted],
  )

  const load = useCallback(async () => {
    const r = await api.getDesignChallenge()
    if (r.ok) apply(r.challenge)
    else setMessage(designChallengeErrorMessage(r))
  }, [apply])
  useEffect(() => {
    void load()
  }, [load])

  const claim = async (rewardId: string) => {
    setBusy(true)
    const r = await api.claimChallengeReward(rewardId)
    setBusy(false)
    if (r.ok) {
      apply(r.challenge)
      setMessage("Reward claimed.")
    } else {
      setMessage(designChallengeErrorMessage(r))
    }
  }

  return (
    <>
      {message && <p role="status">{message}</p>}
      {city && act && (
        <RegionSection title="Time of day">
          <TimeOfDayControl city={city} act={act} />
        </RegionSection>
      )}
      <RegionSection title="Design Challenge">
        {!data && <p className="mn-muted">Loading…</p>}
        {data && (
          <>
            <p>
              {formatRemaining(data.challenge.endsAt - data.serverTime)} left · Design Currency <b>{data.designCurrency}</b>
            </p>
            {data.challenge.objectives.map((o) => (
              <div key={o.id} className="mn-item-row" data-testid="design-objective" data-complete={o.completed}>
                <div className="mn-item-main">
                  <b>{o.name}</b>
                  <small>
                    {Math.min(o.progress, o.target)} / {o.target} · Reward {o.designCurrencyReward} Design Currency
                    {o.completed ? " · Done" : ""}
                  </small>
                </div>
                <span className="mn-item-side">
                  <progress value={Math.min(o.progress, o.target)} max={o.target} style={{ width: 110 }} />
                </span>
              </div>
            ))}
          </>
        )}
      </RegionSection>
      {data && (
        <RegionSection title="Reward track">
          {data.track.map((t) => (
            <div key={t.id} className="mn-item-row" data-testid="design-reward">
              <div className="mn-item-main">
                <b>{t.name}</b>
                <small>{t.kind === "blueprint" ? "Blueprint design" : "Decorative building"} · {t.cost} Design Currency</small>
              </div>
              <span className="mn-item-side">
                <button
                  className="mn-btn small primary"
                  disabled={busy || t.claimed || data.designCurrency < t.cost}
                  onClick={() => void claim(t.id)}
                >
                  {t.claimed ? "Claimed" : `Claim (${t.cost})`}
                </button>
              </span>
            </div>
          ))}
        </RegionSection>
      )}
      {data && (
        <RegionSection title="Leagues">
          <ol className="mn-league-list">
            {data.leagues.map((l) => (
              <li key={l.id} data-testid="design-league" data-current={l.id === data.league}>
                {l.id === data.league ? <b>{l.name} (you)</b> : l.name}
                <small className="mn-muted"> · {l.rewardDesignCurrency} Design Currency</small>
              </li>
            ))}
          </ol>
          <small className="mn-muted">The top 20% move up a League and the bottom 20% move down when the challenge ends.</small>
        </RegionSection>
      )}
    </>
  )
}
