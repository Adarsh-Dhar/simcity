"use client"

import { useCallback, useEffect, useState } from "react"
import { api } from "@/lib/client/api"
import type {
  GlobalLeaderboardResult,
  GlobalNewsResult,
  GlobalSeasonDetailResult,
  GlobalSeasonView,
  GlobalSeasonsResult,
  GlobalSubmissionsResult,
} from "@/lib/client/api"

const fmt = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 0 })
const short = (id: string) => (id.length > 14 ? `${id.slice(0, 12)}…` : id)
const ts = (ms: number | null | undefined) => (ms ? new Date(ms).toLocaleDateString() : "—")

const CATEGORIES: { key: string; label: string }[] = [
  { key: "worlds_best", label: "World's Best" },
  { key: "fastest_growing", label: "Fastest Growing" },
  { key: "economic_powerhouse", label: "Economic" },
  { key: "industrial_giant", label: "Industrial" },
  { key: "trade_champion", label: "Trade" },
  { key: "greenest", label: "Greenest" },
  { key: "happiest", label: "Happiest" },
  { key: "infrastructure_champion", label: "Infrastructure" },
  { key: "best_designed", label: "Designed" },
]

/**
 * Mayor's World Phase 5 — verified rankings, seasons & competitions.
 * Live boards are provisional percentiles over verified metrics; settled
 * seasons are immutable and reproducible. Scores are computed server-side.
 */
export function WorldCompetitions() {
  const [category, setCategory] = useState("worlds_best")
  const [board, setBoard] = useState<GlobalLeaderboardResult | null>(null)
  const [seasons, setSeasons] = useState<GlobalSeasonView[] | null>(null)
  const [detail, setDetail] = useState<GlobalSeasonDetailResult | null>(null)
  const [subs, setSubs] = useState<GlobalSubmissionsResult | null>(null)
  const [news, setNews] = useState<GlobalNewsResult | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [designTitle, setDesignTitle] = useState("")

  const load = useCallback(async () => {
    const [b, s, n] = await Promise.all([
      api.getGlobalLeaderboard({ category, limit: 20 }),
      api.getGlobalSeasons(),
      api.getGlobalNews(10),
    ])
    if (b.ok) setBoard(b)
    if (s.ok) setSeasons(s.seasons)
    if (n.ok) setNews(n)
  }, [category])

  useEffect(() => {
    void load()
  }, [load])

  const openSeason = async (id: string) => {
    const d = await api.getGlobalSeason(id)
    if (d.ok) {
      setDetail(d)
      if (d.season.kind === "design") {
        const sub = await api.getGlobalSubmissions(id)
        if (sub.ok) setSubs(sub)
      } else setSubs(null)
    }
  }

  const act = async (fn: () => Promise<{ ok: boolean; error?: string }>) => {
    setBusy(true)
    setMsg(null)
    const r = await fn()
    setBusy(false)
    if (r.ok) {
      setMsg("Done.")
      void load()
      if (detail) void openSeason(detail.season.seasonId)
    } else setMsg(r.error === "unauthenticated" ? "Log in to participate." : "Request failed.")
  }

  const openSeasons = (seasons ?? []).filter((s) => s.status !== "settled" && s.status !== "cancelled")
  const pastSeasons = (seasons ?? []).filter((s) => s.status === "settled").slice(0, 8)

  return (
    <div className="mn-card" data-testid="world-competitions">
      <h3 className="mn-card-title">Rankings & competitions</h3>
      <p className="mn-muted">
        Provisional live standings use percentile normalisation over verified metrics (methodology {board?.methodology ?? "…"}).
        Settled seasons freeze their inputs and never recompute.
      </p>
      {msg ? <p role="status">{msg}</p> : null}

      <div className="mn-row" role="tablist" aria-label="Ranking category">
        {CATEGORIES.map((c) => (
          <button
            key={c.key}
            role="tab"
            aria-selected={category === c.key}
            className={`mn-btn small${category === c.key ? " primary" : ""}`}
            onClick={() => setCategory(c.key)}
          >
            {c.label}
          </button>
        ))}
      </div>

      {board && (
        <div>
          <p className="mn-muted">
            {board.category.replace(/_/g, " ")} · {board.eligible} eligible cities · live (updates from verified snapshots)
          </p>
          {board.entries.length === 0 && <p className="mn-muted">No ranked cities yet.</p>}
          {board.entries.slice(0, 10).map((e) => (
            <div className="mn-row" key={e.cityId} data-testid={`leader-${e.rank}`}>
              <span>#{e.rank} <b>{short(e.cityId)}</b> — {e.score.toFixed(1)}</span>
            </div>
          ))}
        </div>
      )}

      <div>
        <h4 className="mn-card-title">Seasons ({openSeasons.length} open)</h4>
        {openSeasons.length === 0 && <p className="mn-muted">No open seasons.</p>}
        {openSeasons.map((s) => (
          <div className="mn-row" key={s.seasonId} data-testid={`season-${s.seasonId}`}>
            <span><b>{s.title}</b> · {s.kind} · {s.status} · {ts(s.startsAt)}→{ts(s.endsAt)}{s.rewardPoolCc > 0 ? ` · ${fmt(s.rewardPoolCc)} CC pool` : ""}</span>
            <button className="mn-btn small" onClick={() => void openSeason(s.seasonId)}>Open</button>
          </div>
        ))}
        {pastSeasons.length > 0 && (
          <details>
            <summary className="mn-muted">Settled seasons ({pastSeasons.length})</summary>
            {pastSeasons.map((s) => (
              <div className="mn-row" key={s.seasonId}>
                <span>{s.title} · settled {ts(s.settledAt)}</span>
                <button className="mn-btn small" onClick={() => void openSeason(s.seasonId)}>Results</button>
              </div>
            ))}
          </details>
        )}
      </div>

      {detail && (
        <div data-testid="season-detail">
          <h4 className="mn-card-title">{detail.season.title}</h4>
          <p className="mn-muted">
            {detail.season.kind} · {detail.season.status} · methodology {detail.season.methodology} · pool {fmt(detail.season.rewardPoolCc)} CC
          </p>

          {detail.rankings.length > 0 && (
            <div>
              <h4 className="mn-card-title">Standings</h4>
              {Object.entries(
                detail.rankings.reduce<Record<string, typeof detail.rankings>>((acc, r) => {
                  ;(acc[r.category] ??= []).push(r)
                  return acc
                }, {}),
              ).map(([cat, rows]) => (
                <div key={cat}>
                  <p className="mn-muted"><b>{cat.replace(/_/g, " ")}</b></p>
                  {rows.slice(0, 10).map((r) => (
                    <div className="mn-row" key={`${cat}-${r.cityId}`}>
                      <span>#{r.rank} {short(r.cityId)} — {r.score.toFixed(1)}{r.tieBreak ? <small className="mn-muted"> · {r.tieBreak}</small> : null}</span>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}

          {detail.season.kind === "design" && subs && (
            <div>
              <h4 className="mn-card-title">Submissions {subs.votingOpen ? "(voting open)" : ""}</h4>
              {subs.submissions.map((s) => (
                <div className="mn-row" key={s.submissionId} data-testid={`submission-${s.submissionId}`}>
                  <span><b>{s.title}</b> · {short(s.cityId)} · {s.votes} vote{s.votes === 1 ? "" : "s"} · {s.status}</span>
                  {subs.votingOpen && s.status === "active" && (
                    <button className="mn-btn small primary" disabled={busy} onClick={() => void act(() => api.voteGlobalDesign(detail.season.seasonId, s.submissionId))}>Vote</button>
                  )}
                </div>
              ))}
              <div className="mn-row">
                <input aria-label="Design title" placeholder="Entry title" value={designTitle} onChange={(e) => setDesignTitle(e.target.value)} />
                <button
                  className="mn-btn small primary"
                  disabled={busy || !designTitle.trim() || subs.votingOpen}
                  onClick={() => void act(async () => {
                    const r = await api.submitGlobalDesign(detail.season.seasonId, { title: designTitle.trim() })
                    return r.ok ? { ok: true } : { ok: false, error: r.error }
                  })}
                >
                  Enter
                </button>
              </div>
            </div>
          )}

          {detail.season.kind === "challenge" && detail.challenges.length > 0 && (
            <div>
              <h4 className="mn-card-title">Challenge progress</h4>
              {detail.challenges.slice(0, 10).map((c) => (
                <div className="mn-row" key={c.cityId}>
                  <span>{short(c.cityId)} — {Math.round(c.progress * 100)}%{c.completedAt ? " · completed" : ""}</span>
                </div>
              ))}
            </div>
          )}

          {detail.rewards.length > 0 && (
            <div>
              <h4 className="mn-card-title">Rewards granted</h4>
              {detail.rewards.map((r) => (
                <div className="mn-row" key={r.grantId}>
                  <span>{short(r.cityId)} — {fmt(r.amountCc)} CC · {r.kind}{r.rank ? ` #${r.rank}` : ""}</span>
                </div>
              ))}
            </div>
          )}
          <button className="mn-btn small" onClick={() => { setDetail(null); setSubs(null) }}>Close</button>
        </div>
      )}

      {news && news.items.length > 0 && (
        <div>
          <h4 className="mn-card-title">World news</h4>
          {news.items.slice(0, 6).map((n) => (
            <div className="mn-row" key={n.id}>
              <span><b>{n.title}</b><small className="mn-muted"> — {n.body ?? ""} · {ts(n.createdAt)}</small></span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
