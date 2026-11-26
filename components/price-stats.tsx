"use client"

import { useCallback, useEffect, useState } from "react"
import type { ApiClient, MarketStatsResult } from "@/lib/client/api"
import { historyChartPoints, loadWithTimeout, STATS_UNAVAILABLE_MESSAGE } from "./ui-logic"

export type StatsClient = Pick<ApiClient, "getMarketStats">

/** Price_Statistics and the 7-day price history for the selected item (Req 17.6, 17.7). */
export default function PriceStats({ itemId, client }: { itemId: string; client: StatsClient }) {
  const [state, setState] = useState<
    { status: "loading" } | { status: "ready"; data: MarketStatsResult } | { status: "error"; message: string }
  >({ status: "loading" })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false
    setState({ status: "loading" })
    void loadWithTimeout<MarketStatsResult>(() => client.getMarketStats(itemId) as Promise<MarketStatsResult | { ok: false }>).then((o) => {
      if (cancelled) return
      setState(o.ok ? { status: "ready", data: o.data } : { status: "error", message: o.message || STATS_UNAVAILABLE_MESSAGE })
    })
    return () => {
      cancelled = true
    }
  }, [client, itemId, attempt])

  const retry = useCallback(() => setAttempt((n) => n + 1), [])

  if (state.status === "loading") return <p className="mn-muted" data-testid="stats-loading">Loading price statistics…</p>
  if (state.status === "error") {
    return (
      <div data-testid="stats-error">
        <p className="mn-error" role="alert">{state.message}</p>
        <button className="mn-panel-btn" onClick={retry}>Retry</button>
      </div>
    )
  }
  const { stats, history } = state.data
  const points = historyChartPoints(history)
  return (
    <div data-testid="price-stats">
      <small className="mn-muted">
        Last {stats.last} · Day high {stats.dailyHigh} · Day low {stats.dailyLow} · Day volume {stats.dailyVolume} · 7-day avg {Math.round(stats.weeklyAverage * 100) / 100}
      </small>
      <div aria-label="7-day price history" style={{ display: "flex", alignItems: "flex-end", gap: 4, height: 60 }}>
        {points.map((p, i) => (
          <div key={i} data-testid={`history-point-${i}`} title={p.label} style={{ flex: 1, textAlign: "center" }}>
            <div style={{ height: `${p.height}%`, minHeight: p.value === null ? 0 : 2, background: "currentColor", opacity: 0.6 }} />
            <small>{p.label}</small>
          </div>
        ))}
      </div>
    </div>
  )
}
