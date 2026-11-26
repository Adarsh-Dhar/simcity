import { describe, it, expect } from "vitest"
import * as fc from "fast-check"
import {
  EffectQueue,
  EFFECT_PRIORITY,
  MAX_ACTIVE_EFFECTS,
  STATIC_INDICATOR,
  shouldUseStaticIndicator,
  type EffectRequest,
  type EffectType,
} from "./visual-effects-logic"

const TYPES: EffectType[] = ["production", "construction", "upgrade", "trade"]
const typeArb = fc.constantFrom(...TYPES)
const target = { kind: "hud", element: "currency" } as const
const opts = { numRuns: 100 }

describe("visual effects properties", () => {
  // Feature: buildit-parity-completion, Property 72: Reduced motion replaces animated effects with static indicators
  it("Property 72: reduced motion yields static effects with a static indicator for every type", () => {
    // **Validates: Requirements 22.5**
    fc.assert(
      fc.property(typeArb, fc.boolean(), (type, reduced) => {
        expect(shouldUseStaticIndicator(reduced)).toBe(reduced)
        const q = new EffectQueue(MAX_ACTIVE_EFFECTS, reduced)
        const e = q.request({ type, target }, 0)!
        expect(e.isStatic).toBe(reduced)
        const ind = STATIC_INDICATOR[type]
        expect(ind.glyph.length).toBeGreaterThan(0)
        expect(ind.label.length).toBeGreaterThan(0)
      }),
      opts,
    )
  })

  // Feature: buildit-parity-completion, Property 73: Effect queue enforces its cap by priority
  it("Property 73: active count never exceeds the cap and lowest priority is dropped first", () => {
    // **Validates: Requirements 22.6**
    fc.assert(
      fc.property(fc.array(typeArb, { minLength: 0, maxLength: 120 }), (types) => {
        const q = new EffectQueue(MAX_ACTIVE_EFFECTS)
        types.forEach((type, i) => {
          const activeBefore = q.list()
          const full = activeBefore.length >= MAX_ACTIVE_EFFECTS
          const minPrio = full ? Math.min(...activeBefore.map((a) => a.priority)) : -1
          const res = q.request({ type, target }, i)
          expect(q.size).toBeLessThanOrEqual(MAX_ACTIVE_EFFECTS)
          if (full) {
            if (EFFECT_PRIORITY[type] <= minPrio) {
              expect(res).toBeNull()
              expect(q.size).toBe(MAX_ACTIVE_EFFECTS)
            } else {
              expect(res).not.toBeNull()
              expect(q.size).toBe(MAX_ACTIVE_EFFECTS)
            }
          } else {
            expect(res).not.toBeNull()
          }
        })
      }),
      opts,
    )
  })

  // Feature: buildit-parity-completion, Property 74: Every completed effect disposes its resources exactly once
  it("Property 74: each effect is disposed exactly once after ending, ticking, or clearing", () => {
    // **Validates: Requirements 22.7**
    fc.assert(
      fc.property(
        fc.array(typeArb, { minLength: 1, maxLength: 60 }),
        fc.array(fc.nat(100), { maxLength: 20 }),
        (types, extraEnds) => {
          const q = new EffectQueue(MAX_ACTIVE_EFFECTS)
          const counts = new Map<number, number>()
          types.forEach((type, i) => {
            const req: EffectRequest = { type, target, dispose: () => counts.set(i, (counts.get(i) ?? 0) + 1) }
            q.request(req, 0)
          })
          // redundant manual ends must not double-dispose
          for (const id of extraEnds) {
            q.end(id)
            q.end(id)
          }
          q.tick(1_000_000)
          q.tick(2_000_000)
          q.clear()
          expect(q.size).toBe(0)
          for (let i = 0; i < types.length; i++) expect(counts.get(i)).toBe(1)
        },
      ),
      opts,
    )
  })
})
