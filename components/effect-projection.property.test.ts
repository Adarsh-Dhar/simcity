import { describe, expect, it } from "vitest"
import fc from "fast-check"
import { PerspectiveCamera, Matrix4, Vector3 } from "three"
import { GRID } from "@/lib/game/config"
import { buildingEffectWorld, effectScreenPoint, projectToScreen, tileWorldX, tileWorldZ } from "./effect-projection"

const SPAN = Math.max(GRID.width, GRID.height)

function makeCamera(px: number, py: number, pz: number) {
  const cam = new PerspectiveCamera(40, 1.5, 0.5, SPAN * 8)
  cam.position.set(px, py, pz)
  cam.lookAt(0, 0, 0)
  cam.updateMatrixWorld()
  const m = new Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)
  return { cam, m: m.elements }
}

const camArb = fc.record({
  px: fc.double({ min: 10, max: 60, noNaN: true }),
  py: fc.double({ min: 10, max: 60, noNaN: true }),
  pz: fc.double({ min: 10, max: 60, noNaN: true }),
})

function expectScreenPercent(actual: number, expected: number) {
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(Math.max(5e-5, Math.abs(expected) * 1e-12))
}

describe("effect projection", () => {
  // **Validates: Requirements 22.1, 22.2, 22.3, 22.4**
  it("matches three.js Vector3.project for any camera and world point", () => {
    fc.assert(
      fc.property(camArb, fc.double({ min: -20, max: 20, noNaN: true }), fc.double({ min: 0, max: 3, noNaN: true }), fc.double({ min: -20, max: 20, noNaN: true }), (c, x, y, z) => {
        const { cam, m } = makeCamera(c.px, c.py, c.pz)
        const ref = new Vector3(x, y, z).project(cam)
        const p = projectToScreen(m, { x, y, z })
        expectScreenPercent(p.x, ((ref.x + 1) / 2) * 100)
        expectScreenPercent(p.y, ((1 - ref.y) / 2) * 100)
      }),
    )
  })

  // **Validates: Requirements 22.1**
  it("projects the look-at point to the canvas centre", () => {
    fc.assert(
      fc.property(camArb, (c) => {
        const { m } = makeCamera(c.px, c.py, c.pz)
        const p = projectToScreen(m, { x: 0, y: 0, z: 0 })
        expect(p.x).toBeCloseTo(50, 4)
        expect(p.y).toBeCloseTo(50, 4)
        expect(p.visible).toBe(true)
      }),
    )
  })

  // **Validates: Requirements 22.1, 22.2**
  it("hides points behind the camera", () => {
    const { m } = makeCamera(30, 30, 30)
    expect(projectToScreen(m, { x: 200, y: 200, z: 200 }).visible).toBe(false)
  })

  // **Validates: Requirements 22.1**
  it("places effects over the building footprint centre, accounting for rotation", () => {
    expect(buildingEffectWorld({ type: "no_such_type", x: 3, y: 4 })).toEqual({ x: tileWorldX(3), y: 1, z: tileWorldZ(4) })
    const { m } = makeCamera(30, 30, 30)
    const near = effectScreenPoint({ type: "no_such_type", x: 24, y: 24 }, m)
    expect(near.visible).toBe(true)
  })

  // Falls back to the linear mapping before the scene publishes a camera.
  it("falls back to a linear tile mapping without a camera", () => {
    const p = effectScreenPoint({ type: "x", x: 0, y: 0 }, null)
    expect(p.x).toBeCloseTo((0.5 / GRID.width) * 100)
  })
})
