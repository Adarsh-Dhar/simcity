import fc from "fast-check"
import { describe, expect, it } from "vitest"
import {
  CAMERA_CONFIG,
  animateCentre,
  applyPinch,
  centreOn,
  clampCenter,
  dragUpdate,
  pinchStart,
  pinchZoom,
  snapRotation,
  type CameraState,
  type CityBounds,
} from "./camera-controller"

// Gesture properties for Requirement 24 (24.8).
const bounds: CityBounds = { minX: -40, maxX: 40, minY: -30, maxY: 30 }
const num = (min: number, max: number) => fc.double({ min, max, noNaN: true, noDefaultInfinity: true })
const pt = fc.record({ x: num(-2000, 2000), y: num(-2000, 2000) })
const camArb: fc.Arbitrary<CameraState> = fc.record({
  center: fc.record({ x: num(-40, 40), y: num(-30, 30) }),
  zoom: num(0.5, 2),
  tiltDeg: num(30, 60),
  rotationDeg: fc.constantFrom(0, 90, 180, 270),
})

describe("camera gestures (properties)", () => {
  it("pinch zoom always stays within [zoomMin, zoomMax]", () => {
    // **Validates: Requirements 24.2, 24.6**
    fc.assert(
      fc.property(camArb, pt, pt, pt, pt, (camera, a0, b0, a1, b1) => {
        const start = pinchStart(a0, b0, camera)
        const z = pinchZoom(start, a1, b1)
        expect(z).toBeGreaterThanOrEqual(CAMERA_CONFIG.zoomMin)
        expect(z).toBeLessThanOrEqual(CAMERA_CONFIG.zoomMax)
      }),
    )
  })

  it("pinch beyond each limit holds the limit and keeps tilt and rotation", () => {
    // **Validates: Requirements 24.2, 24.6**
    const camera: CameraState = { center: { x: 0, y: 0 }, zoom: 1, tiltDeg: 45, rotationDeg: 90 }
    const start = pinchStart({ x: 100, y: 400 }, { x: 200, y: 400 }, camera)
    const out = applyPinch(camera, start, { x: 0, y: 400 }, { x: 390, y: 400 }, bounds)
    expect(out.zoom).toBe(CAMERA_CONFIG.zoomMax)
    const inn = applyPinch(camera, start, { x: 149, y: 400 }, { x: 151, y: 400 }, bounds)
    expect(inn.zoom).toBe(CAMERA_CONFIG.zoomMin)
    for (const c of [out, inn]) {
      expect(c.tiltDeg).toBe(45)
      expect(c.rotationDeg).toBe(90)
    }
  })

  it("a drag of at most 8 px never pans; a larger one pans and stays in bounds", () => {
    // **Validates: Requirements 24.3, 24.6**
    fc.assert(
      fc.property(camArb, pt, pt, (camera, p, d) => {
        const start = { point: p, camera, buildingId: null }
        const out = dragUpdate(start, { x: p.x + d.x, y: p.y + d.y }, false, bounds)
        const moved = Math.hypot(d.x, d.y)
        if (moved <= CAMERA_CONFIG.panThresholdPx) {
          expect(out.kind).toBe("none")
          expect(out.camera).toEqual(camera)
        } else {
          expect(out.kind).toBe("pan")
          expect(out.camera.center.x).toBeGreaterThanOrEqual(bounds.minX)
          expect(out.camera.center.x).toBeLessThanOrEqual(bounds.maxX)
          expect(out.camera.center.y).toBeGreaterThanOrEqual(bounds.minY)
          expect(out.camera.center.y).toBeLessThanOrEqual(bounds.maxY)
          expect(out.camera.zoom).toBe(camera.zoom)
          expect(out.camera.tiltDeg).toBe(camera.tiltDeg)
          expect(out.camera.rotationDeg).toBe(camera.rotationDeg)
        }
      }),
    )
  })

  it("a drag starting on a building outside move mode never pans", () => {
    // **Validates: Requirements 24.3, 24.4**
    const camera: CameraState = { center: { x: 0, y: 0 }, zoom: 1, tiltDeg: 45, rotationDeg: 0 }
    const out = dragUpdate({ point: { x: 0, y: 0 }, camera, buildingId: "b" }, { x: 200, y: 200 }, false, bounds)
    expect(out.kind).toBe("none")
  })

  it("centre clamping is idempotent and lands inside the bounds", () => {
    // **Validates: Requirements 24.6, 24.7**
    fc.assert(
      fc.property(pt, num(0, 20), num(0, 20), (c, hx, hy) => {
        const once = clampCenter(c, bounds, { x: hx, y: hy })
        expect(clampCenter(once, bounds, { x: hx, y: hy })).toEqual(once)
        expect(once.x).toBeGreaterThanOrEqual(bounds.minX)
        expect(once.x).toBeLessThanOrEqual(bounds.maxX)
        expect(once.y).toBeGreaterThanOrEqual(bounds.minY)
        expect(once.y).toBeLessThanOrEqual(bounds.maxY)
      }),
    )
  })

  it("rotation snaps to a multiple of 90 within 45 degrees of the input", () => {
    // **Validates: Requirements 24.1**
    fc.assert(
      fc.property(num(-3600, 3600), (deg) => {
        const s = snapRotation(deg)
        expect([0, 90, 180, 270]).toContain(s)
        const diff = Math.abs((((s - deg) % 360) + 540) % 360 - 180)
        expect(diff).toBeLessThanOrEqual(45 + 1e-9)
      }),
    )
  })

  it("double-tap centring reaches the clamped target within 500 ms and never overshoots", () => {
    // **Validates: Requirements 24.5, 24.7**
    fc.assert(
      fc.property(camArb, pt, num(0, 500), (camera, target, t) => {
        const to = centreOn(camera, target, bounds)
        expect(animateCentre(camera, to, CAMERA_CONFIG.centreDurationMs).center).toEqual(to.center)
        const mid = animateCentre(camera, to, t).center
        const lo = (a: number, b: number) => Math.min(a, b) - 1e-9
        const hi = (a: number, b: number) => Math.max(a, b) + 1e-9
        expect(mid.x).toBeGreaterThanOrEqual(lo(camera.center.x, to.center.x))
        expect(mid.x).toBeLessThanOrEqual(hi(camera.center.x, to.center.x))
        expect(mid.y).toBeGreaterThanOrEqual(lo(camera.center.y, to.center.y))
        expect(mid.y).toBeLessThanOrEqual(hi(camera.center.y, to.center.y))
      }),
    )
  })
})
