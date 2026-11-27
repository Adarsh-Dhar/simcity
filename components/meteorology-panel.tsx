"use client"
import { useState } from "react"
import { regionTimeSetting, timeControlUnlocked, TIME_SETTING_MAX } from "@/lib/game/lighting"
import type { CityState } from "@/lib/game/types"
import { formatHour, HOUR_SLIDER, TIME_PRESETS, timeSettingRegions } from "./mechanics-panels-logic"
import PanelLayout, { PanelSection } from "./panel-layout"

export interface MeteorologyPanelProps {
  city: CityState
  /** Sends an Action through the shared `act()` in game-app; resolves true when applied. */
  act: (kind: "setRegionTimeOfDay", payload: { regionId: string; hour: number }, okMessage?: string) => Promise<boolean>
  onClose: () => void
}

const regionLabel = (id: string) => (id === "capital" ? "Capital" : id.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()))

/** Meteorology Center: per-Region hour control and the five presets (Req 15.1, 15.8; task 13.4). */
export default function MeteorologyPanel({ city, act, onClose }: MeteorologyPanelProps) {
  const regions = timeSettingRegions(city)
  const [regionId, setRegionId] = useState(regions[0])
  const unlocked = timeControlUnlocked(city)
  const stored = regionTimeSetting(city, regionId)
  const [draft, setDraft] = useState<number | null>(null)
  const hour = draft ?? stored ?? 12
  return (
    <PanelLayout title="Meteorology Center" panelId="meteorology" onClose={onClose}>
      <PanelSection title="Time of day" testId="meteorology-controls">
        {!unlocked && <p className="mn-muted" data-testid="meteorology-locked">A road-connected Meteorology_Center must be placed first.</p>}
        <label>
          Region{" "}
          <select aria-label="Region" value={regionId} onChange={(e) => { setRegionId(e.target.value); setDraft(null) }}>
            {regions.map((r) => (
              <option key={r} value={r}>
                {regionLabel(r)}
              </option>
            ))}
          </select>
        </label>
        <p data-testid="meteorology-current">
          Saved: {stored === undefined ? "not set" : formatHour(stored)} · Selected: <b>{formatHour(hour)}</b>
        </p>
        <input
          type="range"
          aria-label="Hour"
          min={HOUR_SLIDER.min}
          max={HOUR_SLIDER.max}
          step={HOUR_SLIDER.step}
          value={hour}
          disabled={!unlocked}
          onChange={(e) => setDraft(Number(e.target.value))}
          style={{ width: "100%" }}
        />
        <button
          className="mn-btn primary"
          disabled={!unlocked || draft === null || !Number.isFinite(draft) || draft < 0 || draft > TIME_SETTING_MAX}
          onClick={() => draft !== null && void act("setRegionTimeOfDay", { regionId, hour: draft }, `Time set to ${formatHour(draft)}.`).then((ok) => ok && setDraft(null))}
        >
          Apply hour
        </button>
      </PanelSection>
      <PanelSection title="Presets" testId="meteorology-presets">
        <div className="mn-row" style={{ flexWrap: "wrap" }}>
          {TIME_PRESETS.map((p) => (
            <button
              key={p.id}
              className={`mn-btn small ${stored === p.hour ? "primary" : ""}`}
              disabled={!unlocked}
              onClick={() => void act("setRegionTimeOfDay", { regionId, hour: p.hour }, `${p.label} set (${formatHour(p.hour)}).`).then((ok) => ok && setDraft(null))}
            >
              {p.label} · {formatHour(p.hour)}
            </button>
          ))}
        </div>
      </PanelSection>
    </PanelLayout>
  )
}
