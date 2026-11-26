import { describe, expect, it } from "vitest"
import fc from "fast-check"
import { reconcile } from "./test-manifest.mjs"

const fileArb = fc
  .tuple(fc.constantFrom("lib", "app", "components", "scripts"), fc.stringMatching(/^[a-z]{1,8}$/), fc.constantFrom(".test.ts", ".test.tsx", ".db.test.ts"))
  .map(([dir, name, ext]) => `${dir}/${name}${ext}`)
const setArb = fc.uniqueArray(fileArb, { maxLength: 30 })

describe("test manifest reconciliation", () => {
  // Feature: buildit-parity-completion, Property 75: Test_Manifest mismatches are detected and reported
  // **Validates: Requirements 23.4**
  it("Property 75: reports exactly the symmetric difference and fails iff the sets differ", () => {
    fc.assert(
      fc.property(setArb, setArb, (manifest, executed) => {
        const result = reconcile(manifest, executed)
        const m = new Set(manifest)
        const e = new Set(executed)
        expect(result.missing).toEqual(manifest.filter((f) => !e.has(f)).sort())
        expect(result.unexpected).toEqual(executed.filter((f) => !m.has(f)).sort())
        const differ = result.missing.length + result.unexpected.length > 0
        expect(result.ok).toBe(!differ)
      }),
      { numRuns: 100 },
    )
  })

  it("passes when the executed set equals the manifest in any order", () => {
    fc.assert(
      fc.property(setArb, (manifest) => {
        expect(reconcile(manifest, [...manifest].reverse())).toEqual({ ok: true, missing: [], unexpected: [] })
      }),
      { numRuns: 100 },
    )
  })

  it("lists a single dropped file as missing", () => {
    expect(reconcile(["a.test.ts", "b.test.ts"], ["a.test.ts"])).toEqual({ ok: false, missing: ["b.test.ts"], unexpected: [] })
  })
})
