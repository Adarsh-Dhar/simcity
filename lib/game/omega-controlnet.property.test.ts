import { describe, expect, it } from "vitest"
import fc from "fast-check"
import { BUILDING_BY_ID } from "./config"
import { controlNetCoverageFor, isOmegaUncovered } from "./omega"
import { OMEGA_BUILDING_TYPES } from "./omega.catalogue"
import type { Building } from "./types"
function active(id: string, type: string, x: number, y: number, rotation: 0 | 1 | 2 | 3 = 0): Building {
  return { id, type, x, y, rotation, level: 1, status: "active", endsAt: null, buffer: 0, connected: true, jobs: [] } as Building
}
function centerOf(b: Building): { x: number; y: number } {
  const def = BUILDING_BY_ID.get(b.type)!
  const swap = b.rotation === 1 || b.rotation === 3
  return { x: b.x + ((swap ? def.height : def.width) - 1) / 2, y: b.y + ((swap ? def.width : def.height) - 1) / 2 }
}
const HUB = active("hub", "control_hub", 50, 50)
const PLANT = active("plant", "power_plant", 44, 50)
const RADIUS = BUILDING_BY_ID.get("control_hub")!.service!.radius
const podArb = fc.record({
  type: fc.constantFrom(...OMEGA_BUILDING_TYPES),
  x: fc.integer({ min: 0, max: 95 }),
  y: fc.integer({ min: 0, max: 95 }),
  rotation: fc.constantFrom<0 | 1 | 2 | 3>(0, 1, 2, 3),
})
const podsArb = fc.array(podArb, { minLength: 1, maxLength: 20 })
const toBuildings = (pods: { type: string; x: number; y: number; rotation: 0 | 1 | 2 | 3 }[]) =>
  pods.map((p, i) => active(`pod${String(i).padStart(2, "0")}`, p.type, p.x, p.y, p.rotation))
describe("ControlNet coverage determines OMEGA service effects", () => {
  // Feature: buildit-mechanics-parity-rebuild, Property 8: ControlNet coverage determines OMEGA service effects
  // **Validates: Requirements 7.6, 7.7**
  it("an OMEGA building is covered iff it lies within range of a powered Control Hub", () => {
    fc.assert(
      fc.property(podsArb, (pods) => {
        const omega = toBuildings(pods)
        const covered = controlNetCoverageFor([PLANT, HUB, ...omega])
        const hubCenter = centerOf(HUB)
        for (const b of omega) {
          const c = centerOf(b)
          const expected = Math.hypot(c.x - hubCenter.x, c.y - hubCenter.y) <= RADIUS
          expect(covered.has(b.id)).toBe(expected)
          expect(isOmegaUncovered([PLANT, HUB, ...omega], b.id)).toBe(!expected)
        }
      }),
      { numRuns: 100 },
    )
  })
  it("without a powered hub nothing is covered, and moving a building updates coverage on the next evaluation", () => {
    fc.assert(
      fc.property(podsArb, fc.integer({ min: 0, max: 95 }), fc.integer({ min: 0, max: 95 }), (pods, nx, ny) => {
        const omega = toBuildings(pods)
        expect(controlNetCoverageFor([HUB, ...omega]).size).toBe(0)
        const moved = omega.map((b, i) => (i === 0 ? { ...b, x: nx, y: ny } : b))
        const c = centerOf(moved[0])
        const hc = centerOf(HUB)
        const expected = Math.hypot(c.x - hc.x, c.y - hc.y) <= RADIUS
        expect(controlNetCoverageFor([PLANT, HUB, ...moved]).has(moved[0].id)).toBe(expected)
      }),
      { numRuns: 100 },
    )
  })
})
