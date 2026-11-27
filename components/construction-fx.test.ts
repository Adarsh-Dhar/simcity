import { describe, expect, it } from "vitest"
import { confineToRadius, constructionState, CONSTRUCTION_STAGE_COUNT, effectOpacity, EFFECT_REMOVAL_MS, upgradeState, UPGRADE_ANIM_MS } from "./construction-fx"
import { headlightsLit, lampsLit, litWindowCount, litWindows, windowsForTime } from "./night-lighting"

describe("construction (Req 22.2)", () => {
  it("has 3+ stages and ends on the final step at the duration", () => {
    expect(CONSTRUCTION_STAGE_COUNT).toBeGreaterThanOrEqual(3)
    expect(constructionState(0, 1000).scaffolding).toBe(true)
    const end = constructionState(1000, 1000)
    expect(end).toMatchObject({ done: true, heightFraction: 1, scaffolding: false })
  })
  it("advances monotonically", () => {
    let prev = -1
    for (let t = 0; t <= 1000; t += 50) {
      const h = constructionState(t, 1000).heightFraction
      expect(h).toBeGreaterThanOrEqual(prev)
      prev = h
    }
  })
  it("reduced motion uses discrete stage heights", () => {
    const hs = new Set<number>()
    for (let t = 0; t < 1000; t += 10) hs.add(constructionState(t, 1000, true).heightFraction)
    expect(hs.size).toBeLessThanOrEqual(CONSTRUCTION_STAGE_COUNT)
  })
})

describe("upgrade (Req 22.3, 22.8)", () => {
  it("lasts 1-3 s and shows the new level at the end", () => {
    expect(UPGRADE_ANIM_MS).toBeGreaterThanOrEqual(1000)
    expect(UPGRADE_ANIM_MS).toBeLessThanOrEqual(3000)
    expect(upgradeState(10, 1, 2).displayLevel).toBe(1)
    expect(upgradeState(UPGRADE_ANIM_MS, 1, 2)).toMatchObject({ displayLevel: 2, done: true })
  })
  it("completes immediately under reduced motion", () => {
    expect(upgradeState(0, 1, 2, true)).toMatchObject({ displayLevel: 2, done: true, scale: 1 })
  })
})

describe("effects (Req 22.6, 22.7)", () => {
  it("is removed within 2 s after ending", () => {
    expect(effectOpacity(500, null)).toBe(1)
    expect(effectOpacity(1000 + EFFECT_REMOVAL_MS, 1000)).toBe(0)
    expect(EFFECT_REMOVAL_MS).toBeLessThanOrEqual(2000)
    expect(effectOpacity(1001, 1000, true)).toBe(0)
  })
  it("confines positions to the radius", () => {
    const p = confineToRadius(10, 0, 0, 0, 3)
    expect(Math.hypot(p.x, p.z)).toBeCloseTo(3)
    expect(confineToRadius(1, 1, 0, 0, 3)).toEqual({ x: 1, z: 1 })
  })
})

describe("night lighting (Req 22.4, 22.5)", () => {
  it("lights 30-70% of windows deterministically", () => {
    for (let i = 0; i < 200; i++) {
      const id = `b-${i}`
      for (const n of [2, 3, 5, 8, 12, 40]) {
        const lit = litWindows(id, n)
        const c = lit.filter(Boolean).length
        expect(c).toBe(litWindowCount(id, n))
        expect(c / n).toBeGreaterThanOrEqual(0.3 - 1e-9)
        expect(c / n).toBeLessThanOrEqual(0.7 + 1e-9)
        expect(litWindows(id, n)).toEqual(lit)
      }
    }
  })
  it("lights nothing by day and all lamps/headlights at night", () => {
    expect(windowsForTime("x", 10, false).some(Boolean)).toBe(false)
    expect(windowsForTime("x", 10, true).some(Boolean)).toBe(true)
    expect(lampsLit(true) && headlightsLit(true)).toBe(true)
    expect(lampsLit(false) || headlightsLit(false)).toBe(false)
  })
})
