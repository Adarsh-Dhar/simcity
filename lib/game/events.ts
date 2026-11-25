// Events (Req 16). Windows are a pure function of (template, timestamp) derived from
// EVENT_EPOCH_MS, so every client computes the same window without coordination.

import { CITY_CASH_REWARDS, EVENT_EPOCH_MS, EVENT_TEMPLATES, SPECIAL_ITEMS, type EventTaskTemplate, type EventTemplate, type SpecialItemId } from "./config"
import { addCurrency, addSpecialItem, duplicateAction, withIdempotencyKey } from "./engine"
import type { ActionResult, CityState, EventInstance } from "./types"

const HOUR_MS = 3_600_000

export type EventActionKind = EventTaskTemplate["action"]

export interface EventWindow {
  startsAt: number
  endsAt: number
}

function templateById(templateId: string): EventTemplate | undefined {
  return EVENT_TEMPLATES.find((t) => t.id === templateId)
}

/** Start time of the latest window of `t` that began at or before `now` (may already be closed). */
function latestStart(t: EventTemplate, now: number): number {
  const first = EVENT_EPOCH_MS + t.offsetHours * HOUR_MS
  const period = t.periodHours * HOUR_MS
  return first + Math.floor((now - first) / period) * period
}

/**
 * The window of a template at `now`: the one containing `now` when an Event is
 * running, otherwise the next upcoming window. Deterministic in (templateId, now).
 * Throws for an unknown template id.
 */
export function currentEventWindow(templateId: string, now: number): EventWindow {
  const t = templateById(templateId)
  if (!t) throw new Error(`Unknown event template: ${templateId}`)
  const start = latestStart(t, now)
  const duration = t.durationHours * HOUR_MS
  if (now < start + duration) return { startsAt: start, endsAt: start + duration }
  const next = start + t.periodHours * HOUR_MS
  return { startsAt: next, endsAt: next + duration }
}

/** True when `now` lies inside the template's window [startsAt, endsAt). */
export function isEventWindowOpen(templateId: string, now: number): boolean {
  const w = currentEventWindow(templateId, now)
  return w.startsAt <= now && now < w.endsAt
}

/** Earliest upcoming start across the templates the player has unlocked, or null if none. */
export function nextEventStart(level: number, now: number): number | null {
  let best: number | null = null
  for (const t of EVENT_TEMPLATES) {
    if (t.unlockLevel > level) continue
    const w = currentEventWindow(t.id, now)
    const start = w.startsAt > now ? w.startsAt : w.startsAt + t.periodHours * HOUR_MS
    if (best === null || start < best) best = start
  }
  return best
}

function openInstance(t: EventTemplate, w: EventWindow): EventInstance {
  return {
    templateId: t.id,
    startsAt: w.startsAt,
    endsAt: w.endsAt,
    tasks: t.tasks.map((task) => ({ id: task.id, progress: 0, target: task.target })),
    claimed: false,
    claimable: false,
  }
}

/** Mark unfinished tasks expired and discard their progress; keeps an already-claimable reward. */
function closeInstance(event: EventInstance): EventInstance {
  if (event.tasks.every((t) => t.expired || t.progress >= t.target)) return event
  return { ...event, tasks: event.tasks.map((t) => (t.progress >= t.target || t.expired ? t : { ...t, progress: 0, expired: true })) }
}

/**
 * Settle hook: opens the active window, closes a finished one, and forfeits an
 * unclaimed reward once a later Event has started. At most one instance exists.
 */
export function settleEvents(city: CityState, now: number): CityState {
  let event = city.event
  let lastEventEndedAt = city.lastEventEndedAt
  const eligible = EVENT_TEMPLATES.filter((t) => t.unlockLevel <= city.level)

  // Closed windows: expire unfinished tasks, remember when it ended.
  if (event && now >= event.endsAt) {
    event = closeInstance(event)
    lastEventEndedAt = Math.max(lastEventEndedAt, event.endsAt)
  }

  // A later window has started (open or already over): the previous reward is forfeited.
  if (event) {
    const prev = event
    if (now >= prev.endsAt && eligible.some((t) => latestStart(t, now) > prev.startsAt)) event = null
  }

  // Open the active window if it isn't the current instance. Earliest start wins; ties go to config order.
  let active: { t: EventTemplate; w: EventWindow } | null = null
  for (const t of eligible) {
    const w = currentEventWindow(t.id, now)
    if (!(w.startsAt <= now && now < w.endsAt)) continue
    if (!active || w.startsAt < active.w.startsAt) active = { t, w }
  }
  if (active && (!event || event.templateId !== active.t.id || event.startsAt !== active.w.startsAt)) {
    if (!event || now >= event.endsAt) event = openInstance(active.t, active.w)
  }

  if (event === city.event && lastEventEndedAt === city.lastEventEndedAt) return city
  return { ...city, event, lastEventEndedAt }
}

/**
 * Advance matching tasks of the active Event by `count` (default 1), capped at
 * each target. Ignores actions outside the Event's window. Completing every task
 * makes the reward claimable.
 */
export function bumpEventTask(city: CityState, actionKind: string, now: number, count = 1): CityState {
  const event = city.event
  if (!event || event.claimed) return city
  if (now < event.startsAt || now >= event.endsAt) return city
  if (!Number.isFinite(count) || count <= 0) return city
  const template = templateById(event.templateId)
  if (!template) return city
  const amount = Math.floor(count)
  if (amount <= 0) return city
  const matching = new Set(template.tasks.filter((t) => t.action === actionKind).map((t) => t.id))
  if (!matching.size) return city

  let changed = false
  const tasks = event.tasks.map((t) => {
    if (!matching.has(t.id) || t.expired || t.progress >= t.target) return t
    changed = true
    return { ...t, progress: Math.min(t.target, t.progress + amount) }
  })
  if (!changed) return city
  const claimable = event.claimable || tasks.every((t) => !t.expired && t.progress >= t.target)
  return { ...city, event: { ...event, tasks, claimable } }
}

export function claimEventReward(city: CityState, now = Date.now(), idempotencyKey?: string): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  const event = city.event
  if (!event) return { ok: false, error: { code: "invalid_state", message: "There is no Event reward to claim." } }
  if (event.claimed) return { ok: false, error: { code: "already_settled", message: "Reward already claimed." } }
  if (!event.claimable) return { ok: false, error: { code: "invalid_state", message: "The Event isn't complete yet." } }
  const template = templateById(event.templateId)
  if (!template) return { ok: false, error: { code: "not_found", message: "Event not found." } }

  const reward = template.reward
  const items = Object.entries(reward.specialItems ?? {}) as [SpecialItemId, number][]
  for (const [id, qty] of items) {
    if ((city.specialItems[id] ?? 0) + qty > SPECIAL_ITEMS[id].maxHeld) {
      return { ok: false, error: { code: "storage_full", message: `No room for ${SPECIAL_ITEMS[id].name}.` } }
    }
  }

  const reason = `Event: ${template.name}`
  let state: CityState = { ...city, event: { ...event, claimed: true } }
  if (reward.simoleons) state = addCurrency(state, "simoleons", reward.simoleons, reason, now, idempotencyKey, "currency_award").state
  const cityCash = (reward.cityCash ?? 0) + CITY_CASH_REWARDS.event
  if (cityCash > 0) state = addCurrency(state, "cityCash", cityCash, reason, now, idempotencyKey, "currency_award").state
  for (const [id, qty] of items) if (qty > 0) state = addSpecialItem(state, id, qty, reason, now, idempotencyKey).state
  return { ok: true, state: withIdempotencyKey(state, idempotencyKey) }
}
