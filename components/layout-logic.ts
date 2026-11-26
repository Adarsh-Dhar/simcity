// Compact_Layout and touch input decisions (buildit-parity-completion Req 21).
// Pure functions only: the React components read these, tests exercise them directly.

/** Viewports narrower than this use the Compact_Layout (Req 21.1). */
export const COMPACT_MAX_WIDTH = 768
/** Viewports at least this wide use the desktop layout with side panels (Req 21.6). */
export const DESKTOP_MIN_WIDTH = 1024
/** Minimum interactive control size in the Compact_Layout, in CSS pixels (Req 21.4). */
export const MIN_TOUCH_TARGET = 44
/** Orientation changes must be laid out within this many milliseconds (Req 21.7). */
export const RELAYOUT_DEADLINE_MS = 500
/** Resize/orientation events are coalesced for this long; well inside the deadline. */
export const RELAYOUT_DEBOUNCE_MS = 100
/** Supported viewport widths with no horizontal page scroll (Req 21.8). */
export const MIN_SUPPORTED_WIDTH = 320
export const MAX_SUPPORTED_WIDTH = 1920
/** A touch that moves farther than this many CSS pixels is a drag, not a tap. */
export const TAP_SLOP_PX = 6
/** A touch held longer than this is not a tap. */
export const TAP_MAX_MS = 500

export type LayoutMode = "compact" | "medium" | "desktop"

/** compact < 768, desktop >= 1024, medium in between (side panels stack under the map). */
export function layoutModeForWidth(width: number): LayoutMode {
  if (!Number.isFinite(width) || width < COMPACT_MAX_WIDTH) return "compact"
  return width >= DESKTOP_MIN_WIDTH ? "desktop" : "medium"
}

export function isCompactLayout(width: number): boolean {
  return layoutModeForWidth(width) === "compact"
}

/** Bottom navigation bar and full-screen panels only in the Compact_Layout (Req 21.1). */
export function layoutFeatures(mode: LayoutMode): { bottomNav: boolean; fullScreenPanels: boolean; sidePanels: boolean } {
  return { bottomNav: mode === "compact", fullScreenPanels: mode === "compact", sidePanels: mode === "desktop" }
}

/** Whether a control of this size satisfies the 44 by 44 minimum (Req 21.4). */
export function meetsTouchTarget(width: number, height: number): boolean {
  return width >= MIN_TOUCH_TARGET && height >= MIN_TOUCH_TARGET
}

/** Grows a control's size up to the minimum touch target. */
export function touchTargetSize(width: number, height: number): { width: number; height: number } {
  return { width: Math.max(width, MIN_TOUCH_TARGET), height: Math.max(height, MIN_TOUCH_TARGET) }
}

/** Whether the page would scroll horizontally: content wider than the viewport (Req 21.8). */
export function hasHorizontalOverflow(contentWidth: number, viewportWidth: number): boolean {
  return contentWidth > viewportWidth
}

// ---------- gestures (Req 21.2) ----------

export type GestureKind = "none" | "pan" | "pinch"

/** One active pointer pans, two or more pinch. */
export function gestureForPointerCount(count: number): GestureKind {
  if (count <= 0) return "none"
  return count === 1 ? "pan" : "pinch"
}

/** A touch is a tap (select) when it barely moved and was short. */
export function isTap(dx: number, dy: number, durationMs: number = 0): boolean {
  return dx * dx + dy * dy <= TAP_SLOP_PX * TAP_SLOP_PX && durationMs <= TAP_MAX_MS
}

export interface Point {
  x: number
  y: number
}

export function pointerDistance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

/** Zoom factor of a pinch: > 1 when the fingers spread apart (zoom in), < 1 when they close. */
export function pinchScale(startDistance: number, currentDistance: number): number {
  if (!(startDistance > 0) || !(currentDistance >= 0)) return 1
  return currentDistance / startDistance
}

/** Applies a pinch to a camera distance: spreading fingers moves the camera closer. Clamped to [min, max]. */
export function applyPinchToDistance(distance: number, scale: number, min: number, max: number): number {
  const next = scale > 0 ? distance / scale : distance
  return Math.min(max, Math.max(min, next))
}

// ---------- tap-to-place preview (Req 21.3, 21.5) ----------

export type TapPlacementResult = { kind: "preview"; tile: Point } | { kind: "commit"; tile: Point }

/**
 * A tap on a build tile with a building selected. With touch input it only shows
 * the placement preview; the Player commits with the Confirm control. With a
 * mouse the click places directly. Road paint strokes always commit.
 */
export function resolveTilePlacementTap(touchMode: boolean, tile: Point, isRoad: boolean = false): TapPlacementResult {
  return touchMode && !isRoad ? { kind: "preview", tile } : { kind: "commit", tile }
}

/** Confirm and cancel controls are shown while a preview tile is waiting (Req 21.3). */
export function placementControls(touchMode: boolean, preview: Point | null): { confirm: boolean; cancel: boolean } {
  return { confirm: touchMode && preview !== null, cancel: touchMode }
}

// ---------- orientation (Req 21.7) ----------

export interface ViewportSnapshot {
  width: number
  height: number
  mode: LayoutMode
}

export function viewportSnapshot(width: number, height: number): ViewportSnapshot {
  return { width, height, mode: layoutModeForWidth(width) }
}

/** A rotation swaps width and height. The selection is never part of the layout, so it carries over unchanged. */
export function relayoutOnOrientation<S>(_before: ViewportSnapshot, after: { width: number; height: number }, selection: S): { viewport: ViewportSnapshot; selection: S } {
  return { viewport: viewportSnapshot(after.width, after.height), selection }
}

/** True when a re-layout started at `eventAt` and applied at `appliedAt` met the 500 ms deadline. */
export function relayoutWithinDeadline(eventAt: number, appliedAt: number): boolean {
  return appliedAt - eventAt <= RELAYOUT_DEADLINE_MS
}
