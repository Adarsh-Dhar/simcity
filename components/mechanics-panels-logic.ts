// Pure helpers for the Vu, Contest, Meteorology panels (buildit-mechanics-parity-rebuild task 13.4).
import { advanceSlotProgress, expireSlot, initialSlotState, pickAssignmentChoice, reroll, rerollsPerWeek, type ContestSlotState, type SlotError } from "@/lib/game/contest"
import { PRESET_HOURS, TIME_SETTING_MAX, TIME_SETTING_STEP, type TimeOfDayMode } from "@/lib/game/lighting"
import type { CityState } from "@/lib/game/types"

/** "1h 02m 03s" style countdown; never negative. */
export function formatCountdown(ms: number): string {
  const s = Math.max(0, Math.ceil((Number.isFinite(ms) ? ms : 0) / 1000))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  const pad = (n: number) => String(n).padStart(2, "0")
  return h > 0 ? `${h}h ${pad(m)}m ${pad(sec)}s` : `${m}m ${pad(sec)}s`
}

/** "HH:MM" clock text for a Time_Setting hour (0.00 to 23.99). */
export function formatHour(hour: number): string {
  const h = Math.min(TIME_SETTING_MAX, Math.max(0, Number.isFinite(hour) ? hour : 0))
  let whole = Math.floor(h)
  let min = Math.round((h - whole) * 60)
  if (min === 60) {
    whole = Math.min(23, whole + 1)
    min = whole === 23 && h >= 23.99 ? 59 : 0
  }
  return `${String(whole).padStart(2, "0")}:${String(min).padStart(2, "0")}`
}

export const HOUR_SLIDER = { min: 0, max: TIME_SETTING_MAX, step: TIME_SETTING_STEP } as const

/** The five lighting presets with their fixed hour (Req 15.8). */
export const TIME_PRESETS: readonly { id: TimeOfDayMode; label: string; hour: number }[] = [
  { id: "cycle", label: "Day cycle", hour: PRESET_HOURS.cycle },
  { id: "sunrise", label: "Sunrise", hour: PRESET_HOURS.sunrise },
  { id: "noon", label: "Noon", hour: PRESET_HOURS.noon },
  { id: "sunset", label: "Sunset", hour: PRESET_HOURS.sunset },
  { id: "midnight", label: "Midnight", hour: PRESET_HOURS.midnight },
]

export interface RecoveryRow {
  buildingId: string
  buildingType: string
  actions: { id: string; materialId: string; quantity: number; done: boolean; affordable: boolean }[]
  rewardSimoleons: number
}

/** Vu-damaged buildings with their Recovery_Loop actions and completion state (Req 9.10). */
export function recoveryRows(city: CityState): RecoveryRow[] {
  const inv = city.inventory as Record<string, number | undefined>
  const rows: RecoveryRow[] = []
  for (const b of city.buildings) {
    const d = b.damage
    if (!d?.recoveryActions || d.recoveryActions.length === 0) continue
    const done = d.completedActionIds ?? []
    rows.push({
      buildingId: b.id,
      buildingType: b.type,
      rewardSimoleons: d.recoveryRewardSimoleons ?? 0,
      actions: d.recoveryActions.map((a) => ({ ...a, done: done.includes(a.id), affordable: (inv[a.materialId] ?? 0) >= a.quantity })),
    })
  }
  return rows
}

/** Client-held state of the weekly assignment slots. Server persistence of pick and reroll is not implemented yet. */
export interface ContestSlotsState {
  weekIndex: number
  league: number
  festivalActive: boolean
  slots: ContestSlotState[]
  rerollsUsed: number
}

export function initialContestSlots(weekIndex: number, league: number, festivalActive: boolean, slotCount: number): ContestSlotsState {
  return {
    weekIndex,
    league,
    festivalActive,
    slots: Array.from({ length: slotCount }, (_, i) => initialSlotState(weekIndex, league, i, festivalActive)),
    rerollsUsed: 0,
  }
}

export function rerollsRemaining(s: ContestSlotsState): number {
  return Math.max(0, rerollsPerWeek(s.festivalActive) - s.rerollsUsed)
}

const isError = (r: unknown): r is SlotError => typeof r === "object" && r !== null && "error" in r

export function pickSlot(s: ContestSlotsState, slotIndex: number, choiceId: string, now: number): { state: ContestSlotsState; error?: string } {
  const slot = s.slots[slotIndex]
  if (!slot) return { state: s, error: "Unknown slot." }
  const r = pickAssignmentChoice(expireSlot(slot, now), choiceId, now)
  if (isError(r)) return { state: s, error: r.error === "slot_already_picked" ? "This slot already has a picked assignment." : "That choice is not offered for this slot." }
  return { state: { ...s, slots: s.slots.map((x, i) => (i === slotIndex ? r : x)) } }
}

export function rerollSlot(s: ContestSlotsState, slotIndex: number): { state: ContestSlotsState; error?: string } {
  const slot = s.slots[slotIndex]
  if (!slot) return { state: s, error: "Unknown slot." }
  const r = reroll(slot, rerollsRemaining(s))
  if (isError(r)) return { state: s, error: r.error === "no_rerolls_remaining" ? "No rerolls remain (0 left)." : "A completed slot cannot be rerolled." }
  return { state: { ...s, rerollsUsed: s.rerollsUsed + 1, slots: s.slots.map((x, i) => (i === slotIndex ? r.state : x)) } }
}

/** Applies server-reported progress of the picked assignment to a slot (fails the slot when its timer has ended). */
export function syncSlotProgress(slot: ContestSlotState, progress: number, now: number): ContestSlotState {
  const expired = expireSlot(slot, now)
  if (expired.status !== "active") return expired
  return progress > expired.progress ? advanceSlotProgress(expired, progress - expired.progress, now) : expired
}

/** Regions whose Time_Setting can change; mirrors `ownedRegionIdsFor` on the server (Capital first). */
export function timeSettingRegions(city: CityState): string[] {
  return [...new Set(["capital", ...Object.keys(city.regionalCurrency ?? {}), ...Object.keys(city.regionTimeSettings ?? {})])]
}
