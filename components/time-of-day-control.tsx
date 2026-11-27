"use client"
import { METEOROLOGY_CENTER_ID, type TimeOfDayMode } from "@/lib/game/lighting"
import type { CityState } from "@/lib/game/types"

const MODES: { id: TimeOfDayMode; label: string }[] = [
  { id: "cycle", label: "Day cycle" },
  { id: "sunrise", label: "Sunrise" },
  { id: "noon", label: "Noon" },
  { id: "sunset", label: "Sunset" },
  { id: "midnight", label: "Midnight" },
]

export interface TimeOfDayControlProps {
  city: CityState
  /** Sends an Action through the shared `act()` in game-app; resolves true when applied. */
  act: (kind: "setTimeOfDay", payload: { mode: TimeOfDayMode; paused: boolean }, okMessage?: string) => Promise<boolean>
}

/** Time-of-day mode select and pause toggle; enabled only with a connected Meteorology Center (Req 13.8). */
export default function TimeOfDayControl({ city, act }: TimeOfDayControlProps) {
  const enabled = city.buildings.some((b) => b.type === METEOROLOGY_CENTER_ID && b.status === "active" && b.connected)
  const mode = city.timeOfDay?.mode ?? "cycle"
  const paused = city.timeOfDay?.paused ?? false
  return (
    <div className="mn-overlay-bar" data-testid="time-of-day-control">
      <span className="mn-overlay-label">Time of day</span>
      <select
        aria-label="Time of day mode"
        value={mode}
        disabled={!enabled}
        onChange={(e) => void act("setTimeOfDay", { mode: e.target.value as TimeOfDayMode, paused }, "Time of day set.")}
      >
        {MODES.map((m) => (
          <option key={m.id} value={m.id}>
            {m.label}
          </option>
        ))}
      </select>
      <button
        className={`mn-btn small ${paused ? "primary" : ""}`}
        disabled={!enabled}
        aria-pressed={paused}
        onClick={() => void act("setTimeOfDay", { mode, paused: !paused }, paused ? "Cycle resumed." : "Cycle paused.")}
      >
        {paused ? "Resume" : "Pause"}
      </button>
      {!enabled && <small className="mn-muted">Build a connected Meteorology Center to change the time of day.</small>}
    </div>
  )
}
