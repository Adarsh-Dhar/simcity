"use client"

import { CURRENCY_LABELS, ACHIEVEMENTS, SPECIAL_ITEMS, type AchievementReward } from "@/lib/game/config"
import type { CityState } from "@/lib/game/types"

export interface AchievementsPanelProps {
  city: CityState
  onClaim: (achievementId: string, tierIndex: number) => void
}

function rewardText(r: AchievementReward | undefined): string {
  if (!r) return ""
  const parts: string[] = []
  if (r.simoleons) parts.push(`${r.simoleons} §`)
  if (r.cityCash) parts.push(`${r.cityCash} ${CURRENCY_LABELS.cityCash}`)
  if (r.xp) parts.push(`${r.xp} XP`)
  for (const [id, q] of Object.entries(r.specialItems ?? {})) parts.push(`${q} × ${SPECIAL_ITEMS[id as keyof typeof SPECIAL_ITEMS].name}`)
  return parts.join(", ")
}

export default function AchievementsPanel({ city, onClaim }: AchievementsPanelProps) {
  return (
    <section className="mn-card mn-panel" aria-label="Achievements">
      <h3 className="mn-card-title">Achievements</h3>
      {ACHIEVEMENTS.filter((a) => a.unlockLevel <= city.level).map((a) => {
        const progress = city.achievements[a.id] ?? { id: a.id, metric: 0, claimedTiers: [] }
        const nextIdx = a.tiers.findIndex((t) => progress.metric < t)
        return (
          <div className="mn-panel-block" key={a.id} data-testid={`achievement-${a.id}`}>
            <b>{a.name}</b>
            <small className="mn-muted">
              {a.metric.replace(/_/g, " ")}: {progress.metric}
              {nextIdx >= 0 ? ` / next ${a.tiers[nextIdx]}` : " (all tiers reached)"}
            </small>
            {a.tiers.map((threshold, i) => {
              const claimed = progress.claimedTiers.includes(i)
              const ready = !claimed && progress.metric >= threshold
              const state = claimed ? "claimed" : ready ? "ready" : "locked"
              return (
                <div className={`mn-panel-row tier-${state}`} key={i} data-testid={`tier-${a.id}-${i}`} data-state={state}>
                  <span className="mn-panel-name">Tier {i + 1}: {threshold}</span>
                  <small className="mn-reward">{rewardText(a.rewards[i])}</small>
                  {claimed ? <span className="mn-claimed">Claimed</span> : (
                    <button className="mn-panel-btn" disabled={!ready} onClick={() => onClaim(a.id, i)}>
                      {ready ? "Claim" : "Locked"}
                    </button>
                  )}
                </div>
              )
            })}
          </div>
        )
      })}
    </section>
  )
}
