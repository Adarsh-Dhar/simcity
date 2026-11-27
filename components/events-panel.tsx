"use client"

import { useEffect, useState } from "react"
import { CURRENCY_LABELS, EVENT_TEMPLATES, SPECIAL_ITEMS } from "@/lib/game/config"
import { nextEventStart } from "@/lib/game/events"
import type { CityState } from "@/lib/game/types"

export interface EventsPanelProps {
  city: CityState
  onClaim: () => void
  /** Clock override (tests); defaults to a live clock ticking every second. */
  now?: number
}

export function formatCountdown(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  return `${h}h ${String(m).padStart(2, "0")}m ${String(s % 60).padStart(2, "0")}s`
}

export default function EventsPanel({ city, onClaim, now: nowProp }: EventsPanelProps) {
  const [tick, setTick] = useState(() => Date.now())
  useEffect(() => {
    if (nowProp !== undefined) return
    const id = setInterval(() => setTick(Date.now()), 1000)
    return () => clearInterval(id)
  }, [nowProp])
  const now = nowProp ?? tick

  const event = city.event
  const template = event ? EVENT_TEMPLATES.find((t) => t.id === event.templateId) : undefined
  const running = !!event && !!template && now >= event.startsAt && now < event.endsAt
  const next = nextEventStart(city.level, now)

  const rewardParts: string[] = []
  if (template) {
    const r = template.reward
    if (r.simoleons) rewardParts.push(`${r.simoleons} §`)
    if (r.cityCash) rewardParts.push(`${r.cityCash} ${CURRENCY_LABELS.cityCash}`)
    for (const [id, q] of Object.entries(r.specialItems ?? {})) rewardParts.push(`${q} × ${SPECIAL_ITEMS[id as keyof typeof SPECIAL_ITEMS].name}`)
  }

  return (
    <section className="mn-card mn-panel" aria-label="Events">
      <h3 className="mn-card-title">Events</h3>
      {event && template && (running || event.claimable) ? (
        <>
          <b data-testid="event-name">{template.name}</b>
          {running ? <small className="mn-muted" data-testid="event-countdown">Ends in {formatCountdown(event.endsAt - now)}</small> : <small className="mn-muted">Event ended</small>}
          {event.tasks.map((t) => {
            const def = template.tasks.find((d) => d.id === t.id)
            return (
              <div className="mn-meter" key={t.id} data-testid={`event-task-${t.id}`}>
                <span className="mn-meter-label">{def?.description ?? t.id}</span>
                <div className="mn-meter-track slim"><i style={{ width: `${Math.min(100, (t.progress / t.target) * 100)}%` }} /></div>
                <b>{t.expired ? "Expired" : `${t.progress} / ${t.target}`}</b>
              </div>
            )
          })}
          <div className="mn-panel-row">
            <span className="mn-panel-name mn-reward" data-testid="event-reward">Reward: {rewardParts.join(", ")}</span>
            {event.claimed ? <span className="mn-claimed">Claimed</span> : (
              <button className="mn-panel-btn" disabled={!event.claimable} onClick={onClaim}>Claim</button>
            )}
          </div>
        </>
      ) : (
        <p className="mn-muted" data-testid="event-idle">
          No Event is running.{next !== null ? ` Next starts ${new Date(next).toLocaleString()} (in ${formatCountdown(next - now)}).` : ""}
        </p>
      )}
    </section>
  )
}
