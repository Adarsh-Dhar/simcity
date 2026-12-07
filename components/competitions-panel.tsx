"use client"
import { useCallback, useEffect, useState } from "react"
import { api, type CompetitionViewData } from "@/lib/client/api"
import { RegionSection } from "./region-panel"
import { competitionPhaseLabel, phaseEErrorMessage } from "./phase-e-logic"

/** Design_Competition: submit, vote and see ranked entries (Req 27.1). */
export default function CompetitionsPanel() {
  const [comp, setComp] = useState<CompetitionViewData | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const load = useCallback(async () => {
    const r = await api.getCompetition()
    if (r.ok) setComp(r.competition)
    else setMessage(phaseEErrorMessage(r))
  }, [])
  useEffect(() => {
    void load()
  }, [load])
  const submit = async () => {
    const r = await api.submitDesign()
    setMessage(r.ok ? "Design submitted." : phaseEErrorMessage(r))
    if (r.ok) await load()
  }
  const vote = async (accountId: string) => {
    const r = await api.voteForDesign(accountId)
    setMessage(r.ok ? "Vote cast." : phaseEErrorMessage(r))
    if (r.ok) await load()
  }
  return (
    <RegionSection title="Design competition">
      {message && <p role="status">{message}</p>}
      {!comp && <p className="mn-muted">Loading…</p>}
      {comp && (
        <>
          <p>
            {competitionPhaseLabel(comp.phase)} · Rewards: {comp.rewards.join(" / ")} Simoleons
          </p>
          {comp.phase === "open" && (
            <button className="mn-btn primary" disabled={comp.ownSubmitted} onClick={() => void submit()}>
              {comp.ownSubmitted ? "Design submitted" : "Submit my city"}
            </button>
          )}
          {comp.entries.length === 0 && <p className="mn-muted">No entries yet.</p>}
          {comp.entries.map((e) => (
            <div key={e.accountId} className="mn-item-row">
              <div className="mn-item-main">
                <b>
                  #{e.rank} {e.username}
                  {e.own ? " (you)" : ""}
                </b>
              </div>
              <span className="mn-item-side">
                <small>
                  <b>{e.votes} votes</b>
                </small>
                {comp.phase === "voting" && !e.own && (
                  <button className="mn-btn small" disabled={e.votedByMe} onClick={() => void vote(e.accountId)}>
                    {e.votedByMe ? "Voted" : "Vote"}
                  </button>
                )}
              </span>
            </div>
          ))}
        </>
      )}
    </RegionSection>
  )
}
