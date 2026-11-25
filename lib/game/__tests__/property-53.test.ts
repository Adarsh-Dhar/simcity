// Feature: simcity-buildit-parity, Property 53: Event lifecycle — single active instance, in-window task progress, claimable reward
// **Validates: Requirements 16.2, 16.3, 16.4**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { EVENT_TEMPLATES } from "../config"
import { bumpEventTask, currentEventWindow, isEventWindowOpen, settleEvents } from "../events"
import type { CityState } from "../types"
import { freshCity } from "../test-utils"
const HOUR_MS = 3_600_000
const EPOCH = currentEventWindow(EVENT_TEMPLATES[0].id, 0).startsAt // any anchor; windows are deterministic
const arbTemplate = fc.constantFrom(...EVENT_TEMPLATES)
const arbNow = fc.integer({ min: EPOCH, max: EPOCH + 400 * 24 * HOUR_MS })
const highLevel = (): CityState => ({ ...freshCity(), level: 99 })
/** A city with the template's window open, settled at a time inside it. */
function openCity(templateId: string, around: number): { city: CityState; now: number } {
  const w = currentEventWindow(templateId, around)
  const now = w.startsAt + Math.floor((w.endsAt - w.startsAt) / 2)
  return { city: settleEvents(highLevel(), w.startsAt), now }
}
describe("Property 53: Event lifecycle", () => {
  it("keeps one instance, and a newly opened instance has zeroed, unclaimable tasks inside its window", () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: 0, max: 200 * HOUR_MS }), { minLength: 1, maxLength: 15 }), arbNow, (steps, t0) => {
        let city = highLevel()
        let now = t0
        let prev = city.event
        for (const step of steps) {
          now += step
          city = settleEvents(city, now)
          const ev = city.event
          if (ev && ev !== prev && (!prev || prev.startsAt !== ev.startsAt || prev.templateId !== ev.templateId)) {
            if (now >= ev.startsAt && now < ev.endsAt) {
              expect(ev.tasks.every((t) => t.progress === 0 && !t.expired)).toBe(true)
              expect(ev.claimable).toBe(false)
              expect(ev.claimed).toBe(false)
            }
          }
          if (ev && now < ev.endsAt) {
            expect(isEventWindowOpen(ev.templateId, now)).toBe(true)
            expect(ev.startsAt).toBeLessThanOrEqual(now)
          }
          prev = ev
        }
      }),
      { numRuns: 100 },
    )
  })
  it("increments matching tasks by 1 up to target in-window, and is claimable exactly when all tasks are complete", () => {
    fc.assert(
      fc.property(arbTemplate, arbNow, fc.array(fc.integer({ min: 0, max: 3 }), { minLength: 0, maxLength: 120 }), (tpl, around, picks) => {
        const { city: start, now } = openCity(tpl.id, around)
        expect(start.event?.templateId).toBe(tpl.id)
        const actions = [...new Set(tpl.tasks.map((t) => t.action))]
        const counts = new Map<string, number>()
        let city = start
        for (const p of picks) {
          // index past actions.length is an unrelated action that must not change anything
          const kind = p < actions.length ? actions[p] : "unrelated_action"
          const before = city
          city = bumpEventTask(city, kind, now)
          if (kind === "unrelated_action") expect(city).toBe(before)
          else counts.set(kind, (counts.get(kind) ?? 0) + 1)
        }
        const ev = city.event!
        for (const task of tpl.tasks) {
          const expected = Math.min(task.target, counts.get(task.action) ?? 0)
          expect(ev.tasks.find((t) => t.id === task.id)!.progress).toBe(expected)
        }
        const allDone = tpl.tasks.every((task) => (counts.get(task.action) ?? 0) >= task.target)
        expect(ev.claimable).toBe(allDone)
      }),
      { numRuns: 100 },
    )
  })
  it("ignores matching actions outside the Event's window", () => {
    fc.assert(
      fc.property(arbTemplate, arbNow, fc.boolean(), fc.integer({ min: 0, max: 50 * HOUR_MS }), (tpl, around, before, offset) => {
        const { city } = openCity(tpl.id, around)
        const ev = city.event!
        const outside = before ? ev.startsAt - 1 - offset : ev.endsAt + offset
        for (const task of tpl.tasks) expect(bumpEventTask(city, task.action, outside)).toBe(city)
      }),
      { numRuns: 100 },
    )
  })
})
