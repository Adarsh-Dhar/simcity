// Night lighting (buildit-mechanics-parity-rebuild Req 22.4, 22.5). Pure and deterministic.

import { hashString } from "@/lib/game/rng"

/** Lit-window share bounds per building (Req 22.4). */
export const LIT_MIN_FRACTION = 0.3
export const LIT_MAX_FRACTION = 0.7

/** Number of windows to light for a building: always within 30-70% when an integer fits. */
export function litWindowCount(buildingId: string, windowCount: number): number {
  const n = Math.max(0, Math.floor(windowCount))
  if (n === 0) return 0
  const frac = LIT_MIN_FRACTION + (LIT_MAX_FRACTION - LIT_MIN_FRACTION) * ((hashString(`${buildingId}:frac`) % 1000) / 999)
  const lo = Math.ceil(LIT_MIN_FRACTION * n - 1e-9)
  const hi = Math.floor(LIT_MAX_FRACTION * n + 1e-9)
  const k = Math.round(frac * n)
  if (lo > hi) return Math.min(n, Math.max(0, k)) // n === 1: no integer fits the band
  return Math.min(hi, Math.max(lo, k))
}

/** Deterministic lit flags, one per window. Same id and count give the same result on every call. */
export function litWindows(buildingId: string, windowCount: number): boolean[] {
  const n = Math.max(0, Math.floor(windowCount))
  const k = litWindowCount(buildingId, n)
  const order = Array.from({ length: n }, (_, i) => ({ i, h: hashString(`${buildingId}#${i}`) }))
    .sort((a, b) => a.h - b.h || a.i - b.i)
  const lit = new Array<boolean>(n).fill(false)
  for (let j = 0; j < k; j++) lit[order[j].i] = true
  return lit
}

/** Lamps and headlights are all on at night, all off otherwise (Req 22.5). */
export function lampsLit(isNight: boolean): boolean {
  return isNight
}

export function headlightsLit(isNight: boolean): boolean {
  return isNight
}

/** Lit window flags for a building; empty when it is not night. */
export function windowsForTime(buildingId: string, windowCount: number, isNight: boolean): boolean[] {
  return isNight ? litWindows(buildingId, windowCount) : new Array<boolean>(Math.max(0, Math.floor(windowCount))).fill(false)
}
