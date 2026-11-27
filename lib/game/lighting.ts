/** Lighting presets and time-of-day resolution (gap-closure Req 13). Pure; no I/O. */

import { duplicateAction, withIdempotencyKey } from "./engine"
import type { ActionResult, CityState } from "./types"

export const METEOROLOGY_CENTER_ID = "meteorology_center"

export type TimeOfDayMode = "cycle" | "sunrise" | "noon" | "sunset" | "midnight"
export type LightingPresetId = Exclude<TimeOfDayMode, "cycle">

export interface LightingPreset {
  id: LightingPresetId
  ambientIntensity: number
  ambientColor: string
  sunIntensity: number
  sunColor: string
  /** Direction the sunlight comes from (unnormalised vector). */
  sunDirection: [number, number, number]
  skyColor: string
  /** Building night lights are on. */
  nightLights: boolean
}

export const LIGHTING_PRESETS: Record<LightingPresetId, LightingPreset> = {
  sunrise: {
    id: "sunrise",
    ambientIntensity: 0.55,
    ambientColor: "#ffd6b0",
    sunIntensity: 0.9,
    sunColor: "#ffb870",
    sunDirection: [-30, 12, 10],
    skyColor: "#f7b98a",
    nightLights: false,
  },
  noon: {
    id: "noon",
    ambientIntensity: 0.8,
    ambientColor: "#ffffff",
    sunIntensity: 1.3,
    sunColor: "#fff6e0",
    sunDirection: [5, 40, 10],
    skyColor: "#87ceeb",
    nightLights: false,
  },
  sunset: {
    id: "sunset",
    ambientIntensity: 0.45,
    ambientColor: "#ffb08a",
    sunIntensity: 0.8,
    sunColor: "#ff7a3c",
    sunDirection: [30, 10, -10],
    skyColor: "#e8755a",
    nightLights: true,
  },
  midnight: {
    id: "midnight",
    ambientIntensity: 0.2,
    ambientColor: "#5a6aa8",
    sunIntensity: 0.15,
    sunColor: "#9fb4ff",
    sunDirection: [-10, 30, -20],
    skyColor: "#0b1230",
    nightLights: true,
  },
}

/** Full day length of the automatic cycle, in milliseconds. */
export const DAY_LENGTH_MS = 4 * 60 * 1000

const CYCLE_ORDER: LightingPresetId[] = ["sunrise", "noon", "sunset", "midnight"]

export interface TimeOfDaySetting {
  mode: TimeOfDayMode
  paused: boolean
  pausedAt?: number
}

function cyclePreset(t: number): LightingPreset {
  const phase = ((t % DAY_LENGTH_MS) + DAY_LENGTH_MS) % DAY_LENGTH_MS
  const idx = Math.min(CYCLE_ORDER.length - 1, Math.floor((phase / DAY_LENGTH_MS) * CYCLE_ORDER.length))
  return LIGHTING_PRESETS[CYCLE_ORDER[idx]]
}

/**
 * Lighting for a city. Absent setting means a running cycle.
 * Non-cycle mode: that mode's preset. Cycle + paused: the preset at `pausedAt`
 * (0 when missing), independent of `now`. Cycle running: derived from `now`.
 */
export function lightingAt(timeOfDay: TimeOfDaySetting | undefined, now: number): LightingPreset {
  if (!timeOfDay) return cyclePreset(Number.isFinite(now) ? now : 0)
  if (timeOfDay.mode !== "cycle") return LIGHTING_PRESETS[timeOfDay.mode]
  if (timeOfDay.paused) return cyclePreset(Number.isFinite(timeOfDay.pausedAt) ? (timeOfDay.pausedAt as number) : 0)
  return cyclePreset(Number.isFinite(now) ? now : 0)
}

const TIME_OF_DAY_MODES: readonly TimeOfDayMode[] = ["cycle", "sunrise", "noon", "sunset", "midnight"]

/**
 * Sets the time of day of this city (Req 13.5, 13.6). Needs an active, connected
 * `meteorology_center`, else `invalid_state`. Pausing the cycle stores `pausedAt = now`.
 * A repeated `key` returns the city unchanged (Idempotency_Guard).
 */
export function setTimeOfDay(
  city: CityState,
  mode: TimeOfDayMode,
  paused: boolean,
  now: number,
  idempotencyKey?: string,
): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  if (!TIME_OF_DAY_MODES.includes(mode) || typeof paused !== "boolean" || !Number.isFinite(now)) {
    return { ok: false, error: { code: "invalid_state", message: "Invalid time of day." } }
  }
  const hasCenter = city.buildings.some((b) => b.type === METEOROLOGY_CENTER_ID && b.status === "active" && b.connected)
  if (!hasCenter) {
    return { ok: false, error: { code: "invalid_state", message: "Build a connected Meteorology Center first." } }
  }
  const timeOfDay: TimeOfDaySetting = paused ? { mode, paused: true, pausedAt: now } : { mode, paused: false }
  return { ok: true, state: withIdempotencyKey({ ...city, timeOfDay }, idempotencyKey) }
}
