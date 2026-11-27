import { describe, expect, it } from "vitest"
import {
  CAMERA_CONFIG,
  animateCentre,
  centreOn,
  clampCamera,
  clampCenter,
  distance,
  dragUpdate,
  isDoubleTap,
  pinchStart,
  pinchZoom,
  rotateBySteps,
  screenDeltaToWorld,
  snapRotation,
  worldDeltaToScreen,
  type CameraState,
  type CityBounds,
} from "./camera-controller"

const bounds: CityBounds = { minX: 0, maxX: 100, minY: 0, maxY: 100 }
const cam: CameraState = { center: { x: 50, y: 50 }, zoom: 1, tiltDeg: 45, rotationDeg: 0 }

describe("camera-controller", () => {
  it("holds pinch zoom at the limits and scales proportionally", () => {
    const start = pinchStart({ x: 0, y: 0 }, { x: 100, y: 0 }, cam)
    expect(pinchZoom(start, { x: 0, y: 0 }, { x: 150, y: 0 })).toBeCloseTo(1.5)
    expect(pinchZoom(start, { x: 0, y: 0 }, { x: 1000, y: 0 })).toBe(CAMERA_CONFIG.zoomMax)
    expect(pinchZoom(start, { x: 0, y: 0 }, { x: 1, y: 0 })).toBe(CAMERA_CONFIG.zoomMin)
  })

  it("clamps tilt and snaps rotation to 90-degree steps", () => {
    const c = clampCamera({ ...cam, tiltDeg: 80, rotationDeg: 130, center: { x: -5, y: 400 } }, bounds)
    expect(c.tiltDeg).toBe(60)
    expect(c.rotationDeg).toBe(90)
    expect(c.center).toEqual({ x: 0, y: 100 })
    expect(snapRotation(-90)).toBe(270)
    expect(rotateBySteps(270, 1)).toBe(0)
  })

  it("keeps the view inside bounds when it fits, else centres", () => {
    expect(clampCenter({ x: 0, y: 0 }, bounds, { x: 10, y: 10 })).toEqual({ x: 10, y: 10 })
    expect(clampCenter({ x: 0, y: 0 }, bounds, { x: 80, y: 10 })).toEqual({ x: 50, y: 10 })
  })

  it("pans so the ground point under the finger stays under it, at any rotation", () => {
    for (const rotationDeg of [0, 90, 180, 270]) {
      const camera = { ...cam, rotationDeg }
      const start = { point: { x: 200, y: 300 }, camera, buildingId: null }
      const end = { x: 260, y: 350 }
      const out = dragUpdate(start, end, false, bounds)
      expect(out.kind).toBe("pan")
      const shifted = {
        x: start.camera.center.x - out.camera.center.x,
        y: start.camera.center.y - out.camera.center.y,
      }
      const px = worldDeltaToScreen(shifted, camera)
      expect(px.x).toBeCloseTo(60, 6)
      expect(px.y).toBeCloseTo(50, 6)
    }
  })

  it("does not pan within 8 px, and clamps a pan past the bounds", () => {
    const start = { point: { x: 0, y: 0 }, camera: cam, buildingId: null }
    expect(dragUpdate(start, { x: 8, y: 0 }, false, bounds).kind).toBe("none")
    const far = dragUpdate(start, { x: 100000, y: 100000 }, false, bounds)
    expect(far.camera.center).toEqual({ x: 0, y: 0 })
  })

  it("moves a building in move mode without changing the camera", () => {
    const start = { point: { x: 0, y: 0 }, camera: cam, buildingId: "b1" }
    const out = dragUpdate(start, { x: 50, y: 50 }, true, bounds)
    expect(out).toEqual({ kind: "moveBuilding", buildingId: "b1", camera: cam })
  })

  it("detects double taps by time, distance and building", () => {
    const a = { point: { x: 10, y: 10 }, timeMs: 0, buildingId: "b" }
    expect(isDoubleTap(a, { point: { x: 20, y: 10 }, timeMs: 300, buildingId: "b" })).toBe(true)
    expect(isDoubleTap(a, { point: { x: 20, y: 10 }, timeMs: 301, buildingId: "b" })).toBe(false)
    expect(isDoubleTap(a, { point: { x: 40, y: 10 }, timeMs: 100, buildingId: "b" })).toBe(false)
    expect(isDoubleTap(a, { point: { x: 12, y: 10 }, timeMs: 100, buildingId: "c" })).toBe(false)
    expect(isDoubleTap({ ...a, buildingId: null }, { ...a, buildingId: null, timeMs: 50 })).toBe(false)
  })

  it("centres on a building exactly within 500 ms", () => {
    const to = centreOn(cam, { x: 20, y: 30 }, bounds)
    expect(to.center).toEqual({ x: 20, y: 30 })
    expect(animateCentre(cam, to, 250).center.x).toBeGreaterThan(20)
    expect(animateCentre(cam, to, 500).center).toEqual({ x: 20, y: 30 })
    expect(centreOn(cam, { x: -9, y: 500 }, bounds).center).toEqual({ x: 0, y: 100 })
  })

  it("round-trips screen and world deltas", () => {
    const camera = { zoom: 1.3, tiltDeg: 40, rotationDeg: 180 }
    const w = screenDeltaToWorld({ x: 12, y: -7 }, camera)
    const s = worldDeltaToScreen(w, camera)
    expect(s.x).toBeCloseTo(12)
    expect(s.y).toBeCloseTo(-7)
    expect(distance({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(5)
  })
})
