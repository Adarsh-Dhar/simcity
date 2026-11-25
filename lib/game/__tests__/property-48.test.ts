// Feature: simcity-buildit-parity, Property 48: Objective reroll is gated by the daily limit and resets progress
// **Validates: Requirements 14.9, 14.10**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { PROGRESSION } from "../config"
import { rerollObjectives } from "../engine"
import { arbTimestamp, freshCity } from "../test-utils"

describe("Property 48: Objective reroll is gated by the daily limit and resets progress", () => {
  it("allows rerolls up to the daily limit, then rejects with state unchanged", () => {
    fc.assert(
      fc.property(arbTimestamp, fc.boolean(), (now, targeted) => {
        let city = freshCity("p48", now)
        const first = rerollObjectives(city, now, undefined, undefined)
        expect(first.ok).toBe(true)
        if (!first.ok) return
        city = first.state
        expect(city.rerollsUsed).toBe(1)
        for (let i = 1; i < PROGRESSION.freeRerollsPerDay; i++) {
          const r = rerollObjectives(city, now)
          expect(r.ok).toBe(true)
          if (r.ok) city = r.state
        }
        const id = targeted ? city.objectives[0].id : undefined
        const rejected = rerollObjectives(city, now, undefined, id)
        expect(rejected.ok).toBe(false)
        if (!rejected.ok) expect(rejected.error.code).toBe("invalid_state")
        expect(city.rerollsUsed).toBe(PROGRESSION.freeRerollsPerDay)
      }),
      { numRuns: 100 },
    )
  })

  it("replaces the targeted objective with a different one at progress 0 and leaves others intact", () => {
    fc.assert(
      fc.property(arbTimestamp, fc.nat(100), (now, pick) => {
        const base = freshCity("p48b", now)
        const rolled = rerollObjectives(base, now) // first reroll just to learn the objectives
        expect(rolled.ok).toBe(true)
        // Use a fresh city with objectives ensured but no reroll consumed.
        const probe = rerollObjectives(base, now, undefined, "missing-id")
        expect(probe.ok).toBe(false) // not_found, no reroll consumed
        if (!rolled.ok) return
        // Seed objectives with non-zero progress via a city whose rerolls are unused.
        const city0 = { ...rolled.state, rerollsUsed: 0 }
        const withProgress = {
          ...city0,
          objectives: city0.objectives.map((o) => ({ ...o, progress: Math.max(1, Math.floor(o.goal / 2)) })),
        }
        const target = withProgress.objectives[pick % withProgress.objectives.length]
        const result = rerollObjectives(withProgress, now, undefined, target.id)
        expect(result.ok).toBe(true)
        if (!result.ok) return
        expect(result.state.rerollsUsed).toBe(1)
        expect(result.state.objectives).toHaveLength(withProgress.objectives.length)
        const replacedList = result.state.objectives.filter((o) => !withProgress.objectives.some((p) => p.id === o.id))
        expect(replacedList).toHaveLength(1)
        const replacement = replacedList[0]
        expect(replacement.progress).toBe(0)
        expect(replacement.claimed).toBe(false)
        expect(`${replacement.kind}:${replacement.target}`).not.toBe(`${target.kind}:${target.target}`)
        for (const o of withProgress.objectives) {
          if (o.id !== target.id) expect(result.state.objectives).toContainEqual(o)
        }
      }),
      { numRuns: 100 },
    )
  })
})
