"use client"
import { timeControlUnlocked, type TimeOfDayMode } from "@/lib/game/lighting"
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

/** Time-of-day mode select and pause toggle; enabled only with a Meteorology Center (Req 13.8). */
export default function TimeOfDayControl({ city, act }: TimeOfDayControlProps) {
  const enabled = timeControlUnlocked(city)
  const mode = city.timeOfDay?.mode ?? "cycle"
  const paused = city.timeOfDay?.paused ?? false
  return (
    <div className="mn-overlay-bar mn-time-of-day" data-testid="time-of-day-control">
      <span className="mn-overlay-label">Time of day</span>
      <div className="mn-time-of-day-modes" role="group" aria-label="Time of day mode">
        {MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            className={`mn-btn small ${mode === m.id && !paused ? "primary" : ""}`}
            disabled={!enabled}
            aria-pressed={mode === m.id}
            title={m.label}
            onClick={() => void act("setTimeOfDay", { mode: m.id, paused }, "Time of day set.")}
          >
            {m.label}
          </button>
        ))}
      </div>
      <button
        className={`mn-btn small ${paused ? "primary" : ""}`}
        disabled={!enabled}
        aria-pressed={paused}
        onClick={() => void act("setTimeOfDay", { mode, paused: !paused }, paused ? "Cycle resumed." : "Cycle paused.")}
      >
        {paused ? "Resume" : "Pause"}
      </button>
      {!enabled && <small className="mn-muted mn-time-of-day-hint">Build a Meteorology Center to change the time of day.</small>}
    </div>
  )
}
