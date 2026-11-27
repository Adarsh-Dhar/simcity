"use client"
import { useCallback, useEffect, useRef, useState } from "react"
import { api, defaultIdempotencyKey, type ContestResult, type ContestView } from "@/lib/client/api"
import type { CityState } from "@/lib/game/types"
import { RegionSection } from "./region-panel"
import { createKeyBook, storeErrorMessage } from "./store-logic"

export interface ContestPanelProps {
  /** Called with the City returned by the Server after a read or claim. */
  onCity: (city: CityState) => void
}

function formatDate(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10)
}

/** Weekly Assignments and Contest of Mayors: week window, League, points and claimable Assignments (Req 9.18). */
export default function ContestPanel({ onCity }: ContestPanelProps) {
  const [contest, setContest] = useState<ContestView | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const keys = useRef(createKeyBook(defaultIdempotencyKey))

  const apply = useCallback(
    (r: ContestResult) => {
      if (r.ok) {
        setContest(r.contest)
        onCity(r.city)
      }
    },
    [onCity],
  )

  useEffect(() => {
    let live = true
    void api.getContest().then((r) => {
      if (!live) return
      if (r.ok) apply(r)
      else setMessage(storeErrorMessage(r))
    })
    return () => {
      live = false
    }
  }, [apply])

  const claim = async (templateId: string) => {
    const op = `claim:${templateId}`
    setBusy(true)
    const r = await api.claimContestAssignment(templateId, keys.current.keyFor(op))
    keys.current.settle(op, r)
    setBusy(false)
    if (r.ok) {
      apply(r)
      setMessage("Assignment claimed.")
    } else {
      setMessage(storeErrorMessage(r))
    }
  }

  return (
    <div className="mn-grid">
      {message && <p role="status">{message}</p>}
      <RegionSection title="Contest of Mayors">
        {!contest && <p className="mn-muted">Loading…</p>}
        {contest && (
          <>
            <p>
              Week {contest.week.index} ({formatDate(contest.week.startsAt)} to {formatDate(contest.week.endsAt)}) · League <b>{contest.league}</b> · Points{" "}
              <b>{contest.points}</b>
            </p>
            <div data-testid="contest-assignments">
              {contest.assignments.map((a) => {
                const done = a.progress >= a.target
                return (
                  <div key={a.templateId} className="mn-row" data-testid="contest-assignment" data-claimed={a.claimed}>
                    <span>
                      {a.name}
                      <br />
                      <small className="mn-muted">
                        {Math.min(a.progress, a.target)} / {a.target} · {a.contestPoints} contest pts · {a.passPoints} pass pts
                      </small>
                    </span>
                    <button className="mn-btn small primary" disabled={busy || a.claimed || !done} onClick={() => void claim(a.templateId)}>
                      {a.claimed ? "Claimed" : done ? "Claim" : "In progress"}
                    </button>
                  </div>
                )
              })}
            </div>
          </>
        )}
      </RegionSection>
    </div>
  )
}
