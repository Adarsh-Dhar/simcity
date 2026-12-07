"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { api } from "@/lib/client/api"
import {
  RANKINGS_METRICS,
  RANKINGS_SCOPES,
  applyRankingsResult,
  parseRankings,
  rankingsPlayerLabel,
  rankingsView,
  type RankingsMetric,
  type RankingsRow,
  type RankingsScope,
  type RankingsState,
} from "./ui-logic"

/** Rankings panel: top 100 of the selected Leaderboard plus the Player's own entry (Req 21.2-21.4, 21.7). */
export default function RankingsPanel() {
  const [metric, setMetric] = useState<RankingsMetric>("population")
  const [scope, setScope] = useState<RankingsScope>("region")
  const [state, setState] = useState<RankingsState>({ data: null, error: null })
  const [loading, setLoading] = useState(true)
  const seq = useRef(0)

  const load = useCallback(() => {
    const id = ++seq.current
    setLoading(true)
    const finish = (result: Parameters<typeof applyRankingsResult>[1]) => {
      if (id !== seq.current) return
      setState((prev) => applyRankingsResult(prev, result))
      setLoading(false)
    }
    api.getLeaderboard(metric, scope).then(
      (r) => {
        const data = r.ok ? parseRankings(metric, scope, r) : null
        finish(data ? { ok: true, data } : { ok: false })
      },
      () => finish({ ok: false }),
    )
  }, [metric, scope])

  useEffect(() => {
    load()
    return () => {
      seq.current++
    }
  }, [load])

  const view = state.data ? rankingsView(state.data) : null
  const shown = state.data
  const label = (arr: readonly { id: string; label: string }[], id: string) => arr.find((x) => x.id === id)?.label ?? id
  const row = (r: RankingsRow, own: boolean) => (
    <div key={`${r.rank}-${r.accountId}`} className="mn-item-row" style={own ? { fontWeight: 700 } : undefined}>
      <div className="mn-item-main">
        <b>
          #{r.rank} {own ? "You" : rankingsPlayerLabel(r.accountId)}
        </b>
      </div>
      <span className="mn-item-side">
        <b>{r.value}</b>
      </span>
    </div>
  )

  return (
    <div className="mn-stack">
    <section className="mn-card">
      <h3 className="mn-card-title">Rankings</h3>
      <div className="mn-row">
        <select aria-label="Metric" value={metric} onChange={(e) => setMetric(e.target.value as RankingsMetric)}>
          {RANKINGS_METRICS.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label}
            </option>
          ))}
        </select>
        <select aria-label="Scope" value={scope} onChange={(e) => setScope(e.target.value as RankingsScope)}>
          {RANKINGS_SCOPES.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>
      </div>
      {loading && <p className="mn-muted">Loading…</p>}
      {state.error && (
        <div role="alert">
          <p>{state.error}</p>
          {shown && (
            <p className="mn-muted">
              Showing earlier data: {label(RANKINGS_METRICS, shown.metric)}, {label(RANKINGS_SCOPES, shown.scope)}.
            </p>
          )}
          <button className="mn-btn" onClick={() => load()}>
            Retry
          </button>
        </div>
      )}
      {view && (
        <div>
          {view.rows.length === 0 && <p className="mn-muted">No players on this leaderboard yet.</p>}
          {view.rows.map((r) => row(r, r.isOwn))}
          {view.separateOwn && (
            <>
              <hr />
              {row(view.separateOwn, true)}
            </>
          )}
        </div>
      )}
    </section>
    </div>
  )
}
