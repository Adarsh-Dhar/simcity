"use client"

import type { CityState } from "@/lib/game/types"
import { PanelSection, type PanelAct } from "./panel-layout"
import { transitSummary } from "./transit-panels-logic"

/** Rank, Rail_Token balance and Train_Pass progress with claim controls (Req 5.10). Derived from `city`, so it updates with every change. */
export default function TransitSummary({ city, act }: { city: CityState; act: PanelAct }) {
  const s = transitSummary(city)
  return (
    <PanelSection title="Mass Transit" testId="transit-summary">
      <p data-testid="transit-rank">
        Rank {s.rank}/{s.maxRank}
        {s.nextRank ? ` · ${s.nextRank.have.toLocaleString()} / ${s.nextRank.need.toLocaleString()} to next rank` : " · top rank"}
      </p>
      <p data-testid="transit-rail-tokens">Rail_Tokens: {s.railTokens.toLocaleString()}</p>
      <p data-testid="transit-pass-progress">Train_Pass progress: {s.passProgress.toLocaleString()}</p>
      {s.tiers.map((t) => (
        <div key={t.tier} className="mn-item-row" data-testid={`pass-tier-${t.tier}`} data-status={t.status}>
          <div className="mn-item-main">
            <b>Tier {t.tier}</b>
            <small>
              {t.threshold.toLocaleString()} · {t.reward}
            </small>
          </div>
          {t.status === "claimed" ? (
            <span className="mn-item-side mn-muted">Claimed</span>
          ) : (
            <span className="mn-item-side">
              <button className="mn-btn small primary" disabled={t.status !== "claimable"} onClick={() => void act("claimTrainPassTier", { tier: t.tier }, `Train_Pass tier ${t.tier} claimed.`)}>
                Claim
              </button>
            </span>
          )}
        </div>
      ))}
    </PanelSection>
  )
}
