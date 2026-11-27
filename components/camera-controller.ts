// Camera, zoom and touch behavior (buildit-mechanics-parity-rebuild Req 24).
// Pure functions only: the scene (wired in task 15.9) feeds pointer events in and applies the returned camera.

/**
 * The one configuration source for camera limits and gesture thresholds (Req 24.1).
 * Provenance of every value: the first six come from the acceptance criteria of Req 24 and are recorded
 * as `unsourced` rows in docs/parity-sources.md (no published original value retrieved); the animation
 * and view-size values are implementation choices (TUNE) with rows in the same file.
 */
export const CAMERA_CONFIG = {
  /** Req 24.1; unsourced, set by the requirement. */
  zoomMin: 0.5,
  /** Req 24.1; unsourced, set by the requirement. */
  zoomMax: 2.0,
  /** Req 24.1, degrees; unsourced, set by the requirement. */
  tiltMinDeg: 30,
  /** Req 24.1, degrees; unsourced, set by the requirement. */
  tiltMaxDeg: 60,
  /** Req 24.1, degrees; rotation is 0-360 in steps of this size; unsourced, set by the requirement. */
  rotationStepDeg: 90,
  /** Req 24.3, pixels; a one-finger drag pans only after moving more than this; unsourced. */
  panThresholdPx: 8,
  /** Req 24.5, ms; maximum gap between the two taps of a double-tap; unsourced. */
  doubleTapMaxGapMs: 300,
  /** Req 24.5, pixels; maximum distance between the two taps; unsourced. */
  doubleTapMaxDistancePx: 24,
  /** Req 24.5, ms; the centring movement completes within this time; unsourced. */
  centreDurationMs: 500,
  /** Req 24.2, ms; the camera updates within this time of each touch move; unsourced. */
  pinchUpdateBudgetMs: 100,
  /** Screen pixels per world unit at zoom 1 (TUNE, implementation choice). */
  basePixelsPerUnit: 48,
} as const

export interface Vec2 {
  x: number
  y: number
}

/** Camera centre is a ground point (x, y) in world units. */
export interface CameraState {
  center: Vec2
  zoom: number
  tiltDeg: number
  rotationDeg: number
}

export interface CityBounds {
  minX: number
  maxX: number
  minY: number
  maxY: number
}

const finiteOr = (value: number, fallback: number): number => (Number.isFinite(value) ? value : fallback)
const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value))

export function clampZoom(zoom: number): number {
  return clamp(finiteOr(zoom, 1), CAMERA_CONFIG.zoomMin, CAMERA_CONFIG.zoomMax)
}

export function clampTilt(tiltDeg: number): number {
  return clamp(finiteOr(tiltDeg, CAMERA_CONFIG.tiltMaxDeg), CAMERA_CONFIG.tiltMinDeg, CAMERA_CONFIG.tiltMaxDeg)
}

/** Snaps to the nearest multiple of the rotation step, normalised to [0, 360). */
export function snapRotation(rotationDeg: number): number {
  const step = CAMERA_CONFIG.rotationStepDeg
  const snapped = Math.round(finiteOr(rotationDeg, 0) / step) * step
  return ((snapped % 360) + 360) % 360
}

/** Rotates by whole steps (+1 clockwise, -1 counter-clockwise). */
export function rotateBySteps(rotationDeg: number, steps: number): number {
  return snapRotation(snapRotation(rotationDeg) + Math.round(steps) * CAMERA_CONFIG.rotationStepDeg)
}

/**
 * Clamps the camera centre to the city bounds (Req 24.6, 24.7). With `halfView` (world units visible on
 * each side of the centre) the whole view stays inside the bounds where it fits; on an axis where the
 * view is larger than the city the centre is the midpoint. Without it the centre stays inside the bounds.
 */
export function clampCenter(center: Vec2, bounds: CityBounds, halfView: Vec2 = { x: 0, y: 0 }): Vec2 {
  const axis = (v: number, min: number, max: number, half: number): number => {
    const lo = min + half
    const hi = max - half
    if (lo > hi) return (min + max) / 2
    return clamp(finiteOr(v, (min + max) / 2), lo, hi)
  }
  return {
    x: axis(center.x, bounds.minX, bounds.maxX, halfView.x),
    y: axis(center.y, bounds.minY, bounds.maxY, halfView.y),
  }
}

/** Returns a camera whose zoom, tilt, rotation and centre all respect the limits. */
export function clampCamera(camera: CameraState, bounds: CityBounds, halfView?: Vec2): CameraState {
  return {
    center: clampCenter(camera.center, bounds, halfView),
    zoom: clampZoom(camera.zoom),
    tiltDeg: clampTilt(camera.tiltDeg),
    rotationDeg: snapRotation(camera.rotationDeg),
  }
}

/** Pixels per world unit along the screen x axis at this camera. */
export function pixelsPerUnit(zoom: number): number {
  return CAMERA_CONFIG.basePixelsPerUnit * clampZoom(zoom)
}

/** Converts a screen-pixel offset into a ground (world) offset for the given zoom, tilt and rotation. */
export function screenDeltaToWorld(delta: Vec2, camera: Pick<CameraState, "zoom" | "tiltDeg" | "rotationDeg">): Vec2 {
  const ppu = pixelsPerUnit(camera.zoom)
  const u = delta.x / ppu
  // Ground depth is foreshortened by the sine of the tilt.
  const v = delta.y / (ppu * Math.sin((clampTilt(camera.tiltDeg) * Math.PI) / 180))
  const r = (camera.rotationDeg * Math.PI) / 180
  const cos = Math.cos(r)
  const sin = Math.sin(r)
  return { x: u * cos - v * sin, y: u * sin + v * cos }
}

/** Inverse of {@link screenDeltaToWorld}. */
export function worldDeltaToScreen(delta: Vec2, camera: Pick<CameraState, "zoom" | "tiltDeg" | "rotationDeg">): Vec2 {
  const ppu = pixelsPerUnit(camera.zoom)
  const r = (camera.rotationDeg * Math.PI) / 180
  const cos = Math.cos(r)
  const sin = Math.sin(r)
  const u = delta.x * cos + delta.y * sin
  const v = -delta.x * sin + delta.y * cos
  return { x: u * ppu, y: v * ppu * Math.sin((clampTilt(camera.tiltDeg) * Math.PI) / 180) }
}

// ---------------------------------------------------------------------------------------------
// Pinch (Req 24.2, 24.6)
// ---------------------------------------------------------------------------------------------

export const distance = (a: Vec2, b: Vec2): number => Math.hypot(a.x - b.x, a.y - b.y)

export interface PinchStart {
  startDistance: number
  startZoom: number
}

export function pinchStart(a: Vec2, b: Vec2, camera: CameraState): PinchStart {
  return { startDistance: distance(a, b), startZoom: clampZoom(camera.zoom) }
}

/** Zoom proportional to current/start finger distance, held at the limits. */
export function pinchZoom(start: PinchStart, a: Vec2, b: Vec2): number {
  if (!(start.startDistance > 0)) return clampZoom(start.startZoom)
  return clampZoom(start.startZoom * (distance(a, b) / start.startDistance))
}

/** Applies a pinch to the camera; the centre is re-clamped because the view size changed. */
export function applyPinch(camera: CameraState, start: PinchStart, a: Vec2, b: Vec2, bounds: CityBounds, halfViewAt?: (zoom: number) => Vec2): CameraState {
  const zoom = pinchZoom(start, a, b)
  return { ...camera, zoom, center: clampCenter(camera.center, bounds, halfViewAt?.(zoom)) }
}

// ---------------------------------------------------------------------------------------------
// One-finger drag: pan or move-mode building drag (Req 24.3, 24.4)
// ---------------------------------------------------------------------------------------------

export interface DragStart {
  /** Screen position at touch start. */
  point: Vec2
  /** Camera at touch start. */
  camera: CameraState
  /** Building under the finger at touch start, if any. */
  buildingId: string | null
}

export type DragOutcome =
  | { kind: "none"; camera: CameraState }
  | { kind: "pan"; camera: CameraState }
  | { kind: "moveBuilding"; buildingId: string; camera: CameraState }

/**
 * Classifies and applies a one-finger drag. Move mode on a building moves the building and returns the
 * start camera unchanged. Otherwise a drag of more than the pan threshold pans so the ground point under
 * the finger at touch start stays under the finger (before bounds clamping).
 */
export function dragUpdate(start: DragStart, current: Vec2, moveMode: boolean, bounds: CityBounds, halfView?: Vec2): DragOutcome {
  const dx = current.x - start.point.x
  const dy = current.y - start.point.y
  const moved = Math.hypot(dx, dy)
  if (moveMode && start.buildingId !== null) {
    // Movement of the building is decided by the scene; any non-zero drag counts.
    return moved > 0
      ? { kind: "moveBuilding", buildingId: start.buildingId, camera: start.camera }
      : { kind: "none", camera: start.camera }
  }
  if (start.buildingId !== null || moved <= CAMERA_CONFIG.panThresholdPx) return { kind: "none", camera: start.camera }
  const world = screenDeltaToWorld({ x: dx, y: dy }, start.camera)
  const center = clampCenter({ x: start.camera.center.x - world.x, y: start.camera.center.y - world.y }, bounds, halfView)
  return { kind: "pan", camera: { ...start.camera, center } }
}

// ---------------------------------------------------------------------------------------------
// Double-tap centring (Req 24.5, 24.7)
// ---------------------------------------------------------------------------------------------

export interface Tap {
  point: Vec2
  timeMs: number
  buildingId: string | null
}

/** Two taps within 300 ms, each within 24 px of the other, both on the same building. */
export function isDoubleTap(first: Tap, second: Tap): boolean {
  if (first.buildingId === null || first.buildingId !== second.buildingId) return false
  const gap = second.timeMs - first.timeMs
  return gap >= 0 && gap <= CAMERA_CONFIG.doubleTapMaxGapMs && distance(first.point, second.point) <= CAMERA_CONFIG.doubleTapMaxDistancePx
}

/** Camera centred on a building centre, clamped to the city bounds. */
export function centreOn(camera: CameraState, target: Vec2, bounds: CityBounds, halfView?: Vec2): CameraState {
  return { ...camera, center: clampCenter(target, bounds, halfView) }
}

/** Camera along a centring movement; reaches `to` exactly once `elapsedMs` reaches the duration. */
export function animateCentre(from: CameraState, to: CameraState, elapsedMs: number, durationMs: number = CAMERA_CONFIG.centreDurationMs): CameraState {
  const duration = clamp(finiteOr(durationMs, CAMERA_CONFIG.centreDurationMs), 1, CAMERA_CONFIG.centreDurationMs)
  const t = clamp(finiteOr(elapsedMs, 0) / duration, 0, 1)
  if (t >= 1) return { ...to, center: { ...to.center } }
  const eased = t * t * (3 - 2 * t)
  return {
    ...to,
    center: {
      x: from.center.x + (to.center.x - from.center.x) * eased,
      y: from.center.y + (to.center.y - from.center.y) * eased,
    },
  }
}
