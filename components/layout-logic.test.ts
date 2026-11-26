import { describe, expect, it } from "vitest"
import fc from "fast-check"
import {
  applyPinchToDistance, gestureForPointerCount, hasHorizontalOverflow, isTap, layoutFeatures, layoutModeForWidth,
  meetsTouchTarget, pinchScale, placementControls, relayoutOnOrientation, relayoutWithinDeadline, resolveTilePlacementTap,
  touchTargetSize, viewportSnapshot,
} from "./layout-logic"

describe("layout-logic", () => {
  it("picks layout by width breakpoints", () => {
    expect(layoutModeForWidth(320)).toBe("compact")
    expect(layoutModeForWidth(767)).toBe("compact")
    expect(layoutModeForWidth(768)).toBe("medium")
    expect(layoutModeForWidth(1023)).toBe("medium")
    expect(layoutModeForWidth(1024)).toBe("desktop")
    expect(layoutFeatures("compact").bottomNav).toBe(true)
    expect(layoutFeatures("desktop")).toMatchObject({ bottomNav: false, sidePanels: true })
  })

  it("every width in 320..1920 maps to exactly one mode consistent with the breakpoints", () => {
    fc.assert(fc.property(fc.integer({ min: 320, max: 1920 }), (w) => {
      const m = layoutModeForWidth(w)
      expect(m === "compact").toBe(w < 768)
      expect(m === "desktop").toBe(w >= 1024)
    }))
  })

  it("enforces the 44px touch target", () => {
    expect(meetsTouchTarget(44, 44)).toBe(true)
    expect(meetsTouchTarget(43, 60)).toBe(false)
    fc.assert(fc.property(fc.integer({ min: 0, max: 200 }), fc.integer({ min: 0, max: 200 }), (w, h) => {
      const s = touchTargetSize(w, h)
      expect(meetsTouchTarget(s.width, s.height)).toBe(true)
    }))
  })

  it("classifies gestures", () => {
    expect(gestureForPointerCount(0)).toBe("none")
    expect(gestureForPointerCount(1)).toBe("pan")
    expect(gestureForPointerCount(2)).toBe("pinch")
    expect(isTap(2, 2, 100)).toBe(true)
    expect(isTap(10, 0, 100)).toBe(false)
    expect(isTap(0, 0, 900)).toBe(false)
  })

  it("pinch spreading zooms in and stays clamped", () => {
    expect(pinchScale(100, 200)).toBe(2)
    expect(pinchScale(0, 50)).toBe(1)
    expect(applyPinchToDistance(100, 2, 10, 500)).toBe(50)
    expect(applyPinchToDistance(100, 100, 10, 500)).toBe(10)
    expect(applyPinchToDistance(100, 0.01, 10, 500)).toBe(500)
  })

  it("touch taps preview, mouse clicks commit, confirm/cancel are shown", () => {
    const tile = { x: 3, y: 4 }
    expect(resolveTilePlacementTap(true, tile).kind).toBe("preview")
    expect(resolveTilePlacementTap(true, tile, true).kind).toBe("commit")
    expect(resolveTilePlacementTap(false, tile).kind).toBe("commit")
    expect(placementControls(true, tile)).toEqual({ confirm: true, cancel: true })
    expect(placementControls(true, null).confirm).toBe(false)
  })

  it("orientation change keeps the selection and re-lays out within the deadline", () => {
    const before = viewportSnapshot(390, 844)
    const r = relayoutOnOrientation(before, { width: 844, height: 390 }, "b1")
    expect(r.selection).toBe("b1")
    expect(r.viewport.mode).toBe("medium")
    expect(relayoutWithinDeadline(0, 500)).toBe(true)
    expect(relayoutWithinDeadline(0, 501)).toBe(false)
  })

  it("flags horizontal overflow", () => {
    expect(hasHorizontalOverflow(320, 320)).toBe(false)
    expect(hasHorizontalOverflow(321, 320)).toBe(true)
  })
})
