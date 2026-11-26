"use client"
import { useCallback, useEffect, useState } from "react"
import { api, type CityWarData } from "@/lib/client/api"
import { RegionSection } from "./region-panel"
import { cityWarStatus, phaseEErrorMessage } from "./phase-e-logic"

/** City_Wars: the Club's current or latest round with scores and rewards (Req 30.3). */
export default function CityWarsPanel() {
  const [war, setWar] = useState<CityWarData | null | undefined>(undefined)
  const [message, setMessage] = useState<string | null>(null)
  const load = useCallback(async () => {
    const r = await api.getCityWar()
    if (r.ok) setWar(r.war)
    else setMessage(phaseEErrorMessage(r))
  }, [])
  useEffect(() => {
    void load()
  }, [load])
  return (
    <RegionSection title="City wars">
      {message && <p role="status">{message}</p>}
      {war === undefined && !message && <p className="mn-muted">Loading…</p>}
      {war === null && <p className="mn-muted">Your Club has no City war round yet.</p>}
      {war && (
        <>
          <p>
            {cityWarStatus(war)} · Your Club score {war.ownScore}
          </p>
          {war.clubs.map((c) => (
            <div key={c.clubId} className="mn-row">
              <span>{c.name}</span>
              <b>{c.score}</b>
            </div>
          ))}
          <h4 className="mn-card-title">Your Club members</h4>
          {war.members.filter((m) => m.clubId === war.ownClubId).map((m) => (
            <div key={m.accountId} className="mn-row">
              <span>{m.username}</span>
              <b>{m.points}</b>
            </div>
          ))}
          {war.rewards.length > 0 && (
            <p className="mn-muted">Rewards: {war.rewards.map((r) => `${r.simoleons} (${r.status})`).join(", ")}</p>
          )}
          <button className="mn-btn small" onClick={() => void load()}>
            Refresh
          </button>
        </>
      )}
    </RegionSection>
  )
}
