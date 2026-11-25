// Feature: simcity-buildit-parity, Property 16: Unserved sewage/garbage penalties are applied consistently
// **Validates: Requirements 6.6**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { SERVICE_PENALTIES } from "../config"
import { NET_KINDS, unservedPenalty, type Coverage } from "../coverage"

function makeCoverage(unservedSewage: string[], unservedGarbage: string[]): Coverage {
  const served = {} as Coverage["served"]
  const unserved = {} as Coverage["unserved"]
  for (const k of NET_KINDS) {
    served[k] = new Set()
    unserved[k] = []
  }
  unserved.sewage = unservedSewage
  unserved.garbage = unservedGarbage
  return { served, unserved, load: {} }
}

const arbId = fc.stringMatching(/^z[0-9]{1,3}$/)

describe("Property 16: Unserved sewage/garbage penalties are applied consistently", () => {
  it("a zone gets exactly the configured penalties for each network it is unserved by, and none when served", () => {
    const sew = SERVICE_PENALTIES.sewage!
    const gar = SERVICE_PENALTIES.garbage!
    fc.assert(
      fc.property(arbId, fc.boolean(), fc.boolean(), fc.array(arbId, { maxLength: 6 }), (id, noSewage, noGarbage, others) => {
        const filler = others.filter((o) => o !== id)
        const cov = makeCoverage(noSewage ? [...filler, id] : filler, noGarbage ? [...filler, id] : filler)
        const p = unservedPenalty(cov, id)
        const expTax = (noSewage ? sew.taxMultiplier : 1) * (noGarbage ? gar.taxMultiplier : 1)
        const expHappy = (noSewage ? sew.happiness : 0) + (noGarbage ? gar.happiness : 0)
        expect(p.taxMultiplier).toBeCloseTo(expTax, 12)
        expect(p.happiness).toBe(expHappy)
        if (!noSewage && !noGarbage) {
          expect(p).toEqual({ taxMultiplier: 1, happiness: 0 })
        }
      }),
      { numRuns: 100 },
    )
  })

  it("is deterministic and independent of other zones' status", () => {
    fc.assert(
      fc.property(arbId, fc.array(arbId, { maxLength: 8 }), fc.array(arbId, { maxLength: 8 }), (id, s, g) => {
        const cov = makeCoverage(s, g)
        const a = unservedPenalty(cov, id)
        const b = unservedPenalty(cov, id)
        expect(a).toEqual(b)
        const alone = unservedPenalty(makeCoverage(s.includes(id) ? [id] : [], g.includes(id) ? [id] : []), id)
        expect(a).toEqual(alone)
      }),
      { numRuns: 100 },
    )
  })
})
