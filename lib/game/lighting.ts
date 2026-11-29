/** Lighting presets and time-of-day resolution (gap-closure Req 13). Pure; no I/O. */

import { duplicateAction, withIdempotencyKey } from "./engine"
import type { ActionResult, Building, CityState } from "./types"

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
  /** Precise Time_Setting hour (0.00-23.99). When set it overrides `mode` (mechanics-parity Req 15.9). */
  hour?: number
}

/** Region id of the Capital in `CityState.regionTimeSettings` (Req 15.2). */
export const CAPITAL_REGION_ID = "capital"
/** Smallest Time_Setting increment, in hours. Unsourced placeholder; see docs/parity-sources.md. */
export const TIME_SETTING_STEP = 0.01
/** Highest accepted Time_Setting, in hours (Req 15.1). */
export const TIME_SETTING_MAX = 23.99
/** Fixed Time_Setting hour of each of the five modes (Req 15.8). Unsourced placeholders. */
export const PRESET_HOURS: Readonly<Record<TimeOfDayMode, number>> = {
  cycle: 9,
  sunrise: 6,
  noon: 12,
  sunset: 18,
  midnight: 0,
}

const HOUR_ANCHORS: readonly { hour: number; preset: LightingPresetId }[] = [
  { hour: 0, preset: "midnight" },
  { hour: 6, preset: "sunrise" },
  { hour: 12, preset: "noon" },
  { hour: 18, preset: "sunset" },
  { hour: 24, preset: "midnight" },
]

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

function lerpColor(a: string, b: string, t: number): string {
  const ch = (hex: string, i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16)
  let out = "#"
  for (let i = 0; i < 3; i++) out += Math.round(lerp(ch(a, i), ch(b, i), t)).toString(16).padStart(2, "0")
  return out
}

/** Lighting for a precise hour: blends the two neighbouring presets (sun, sky, windows; Req 15.9). */
export function lightingAtHour(hour: number): LightingPreset {
  const h = Number.isFinite(hour) ? Math.min(TIME_SETTING_MAX, Math.max(0, hour)) : 12
  let i = HOUR_ANCHORS.findIndex((a, idx) => idx < HOUR_ANCHORS.length - 1 && h < HOUR_ANCHORS[idx + 1].hour)
  if (i < 0) i = HOUR_ANCHORS.length - 2
  const lo = HOUR_ANCHORS[i]
  const hi = HOUR_ANCHORS[i + 1]
  const t = (h - lo.hour) / (hi.hour - lo.hour)
  const a = LIGHTING_PRESETS[lo.preset]
  const b = LIGHTING_PRESETS[hi.preset]
  return {
    id: (t < 0.5 ? lo.preset : hi.preset),
    ambientIntensity: lerp(a.ambientIntensity, b.ambientIntensity, t),
    ambientColor: lerpColor(a.ambientColor, b.ambientColor, t),
    sunIntensity: lerp(a.sunIntensity, b.sunIntensity, t),
    sunColor: lerpColor(a.sunColor, b.sunColor, t),
    sunDirection: [0, 1, 2].map((k) => lerp(a.sunDirection[k], b.sunDirection[k], t)) as [number, number, number],
    skyColor: lerpColor(a.skyColor, b.skyColor, t),
    nightLights: h < 6 || h >= 18,
  }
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
  if (typeof timeOfDay.hour === "number" && Number.isFinite(timeOfDay.hour)) return lightingAtHour(timeOfDay.hour)
  if (timeOfDay.mode !== "cycle") return LIGHTING_PRESETS[timeOfDay.mode]
  if (timeOfDay.paused) return cyclePreset(Number.isFinite(timeOfDay.pausedAt) ? (timeOfDay.pausedAt as number) : 0)
  return cyclePreset(Number.isFinite(now) ? now : 0)
}

const TIME_OF_DAY_MODES: readonly TimeOfDayMode[] = ["cycle", "sunrise", "noon", "sunset", "midnight"]

/**
 * Sets the mode of this city (Req 13.5, 13.6). Needs unlocked time control, else `invalid_state`. Pausing the cycle stores `pausedAt = now`.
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
  if (!timeControlUnlocked(city, now)) return { ok: false, error: { code: "invalid_state", message: LOCKED_MESSAGE } }
  const timeOfDay: TimeOfDaySetting = paused ? { mode, paused: true, pausedAt: now } : { mode, paused: false }
  return { ok: true, state: withIdempotencyKey({ ...city, timeOfDay }, idempotencyKey) }
}

const LOCKED_MESSAGE = "Place a Meteorology_Center first."

/** A center counts once it is active or its construction completes by `now`. */
function meteorologyCenterReady(b: Building, now: number): boolean {
  if (b.status === "active") return true
  if (b.status !== "under_construction") return false
  return b.endsAt === null || b.endsAt <= now
}

/**
 * Whether time control is unlocked (Req 15.3, 15.5). The persisted flag is the source of truth, so
 * storing or demolishing the center keeps it. A finished (or finishing) Meteorology_Center also
 * counts, which covers cities saved before the flag existed. Road connection is not required:
 * per the EA announcement the unlock needs only the level-7, one-per-Region building itself.
 */
export function timeControlUnlocked(city: CityState, now: number = Date.now()): boolean {
  return (
    city.timeControlUnlocked === true ||
    city.buildings.some((b) => b.type === METEOROLOGY_CENTER_ID && meteorologyCenterReady(b, now))
  )
}

/** Time_Setting hour of a Region, or undefined when none was stored (Req 15.2, 15.4). */
export function regionTimeSetting(city: Pick<CityState, "regionTimeSettings">, regionId: string): number | undefined {
  const v = city.regionTimeSettings?.[regionId]
  return typeof v === "number" ? v : undefined
}

/** Scene setting for a Region: its stored hour when present, else the city's legacy setting (Req 15.4, 15.9). */
export function regionTimeOfDay(
  city: Pick<CityState, "timeOfDay" | "regionTimeSettings">,
  regionId: string,
): TimeOfDaySetting | undefined {
  const hour = regionTimeSetting(city, regionId)
  return hour === undefined ? city.timeOfDay : { mode: "cycle", paused: true, hour }
}

/** Rounds to the nearest `TIME_SETTING_STEP`, free of float noise. */
export function roundToTimeStep(hour: number): number {
  return Number((Math.round(hour / TIME_SETTING_STEP) * TIME_SETTING_STEP).toFixed(2))
}

/**
 * Sets one Region's Time_Setting (Req 15.1, 15.2, 15.4, 15.6-15.8).
 * `value` is a precise hour or a mode id (mapped through `PRESET_HOURS`). Rejects, leaving the city
 * unchanged, when time control is locked, the region is not in `ownedRegionIds`, or the hour is not
 * a finite number within 0.00-23.99. One value per Region; unlock persists on success.
 */
export function setRegionTimeOfDay(
  city: CityState,
  regionId: string,
  value: number | TimeOfDayMode,
  ownedRegionIds: readonly string[],
  idempotencyKey?: string,
): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  if (!timeControlUnlocked(city)) return { ok: false, error: { code: "invalid_state", message: LOCKED_MESSAGE } }
  if (typeof regionId !== "string" || !ownedRegionIds.includes(regionId)) {
    return { ok: false, error: { code: "rule_violation", message: `Invalid Region: ${String(regionId)} is not owned.` } }
  }
  let hour: number
  if (typeof value === "string") {
    if (!Object.prototype.hasOwnProperty.call(PRESET_HOURS, value)) {
      return { ok: false, error: { code: "rule_violation", message: `Invalid time value: ${value}.` } }
    }
    hour = PRESET_HOURS[value]
  } else if (typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= TIME_SETTING_MAX) {
    hour = roundToTimeStep(value)
  } else {
    return { ok: false, error: { code: "rule_violation", message: `Invalid time value: ${String(value)}. Use 0.00 to ${TIME_SETTING_MAX}.` } }
  }
  const next: CityState = {
    ...city,
    timeControlUnlocked: true,
    regionTimeSettings: { ...city.regionTimeSettings, [regionId]: hour },
  }
  return { ok: true, state: withIdempotencyKey(next, idempotencyKey) }
}
