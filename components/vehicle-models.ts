// Original vehicle models (Req 20.3) and LOD/culling helpers (Req 20.6-20.8).
// Models are box-part descriptors authored for this project; no third-party assets.
import type { Vehicle } from "@/lib/game/vehicles"

export type VehicleCategory = "car" | "bus" | "truck" | "service"
export const VEHICLE_CATEGORIES: readonly VehicleCategory[] = ["car", "bus", "truck", "service"]

export interface ModelPart {
  /** Box size [x, y, z] in tile units. */
  size: [number, number, number]
  /** Box centre offset from the model origin (y is up, z is the travel direction). */
  position: [number, number, number]
  color: string
}
export interface VehicleModel {
  id: string
  category: VehicleCategory
  parts: readonly ModelPart[]
}

const wheels = (w: number, len: number, r = 0.05): ModelPart[] =>
  [-1, 1].flatMap((sx) => [-1, 1].map((sz): ModelPart => ({ size: [0.04, r * 2, r * 2], position: [sx * (w / 2), r, sz * (len / 2 - 0.1)], color: "#1c1c22" })))

export const VEHICLE_MODELS: readonly VehicleModel[] = [
  {
    id: "car_compact", category: "car",
    parts: [
      { size: [0.2, 0.08, 0.38], position: [0, 0.1, 0], color: "#d9483b" },
      { size: [0.16, 0.07, 0.2], position: [0, 0.17, -0.02], color: "#a8d4e6" },
      ...wheels(0.2, 0.38),
    ],
  },
  {
    id: "bus_city", category: "bus",
    parts: [
      { size: [0.22, 0.2, 0.7], position: [0, 0.17, 0], color: "#f2b632" },
      { size: [0.225, 0.06, 0.6], position: [0, 0.2, 0], color: "#9fd0e4" },
      ...wheels(0.22, 0.7),
    ],
  },
  {
    id: "truck_box", category: "truck",
    parts: [
      { size: [0.2, 0.14, 0.14], position: [0, 0.14, 0.26], color: "#3f6fb5" },
      { size: [0.22, 0.2, 0.42], position: [0, 0.17, -0.1], color: "#e8e8e2" },
      ...wheels(0.22, 0.7),
    ],
  },
  {
    id: "service_ambulance", category: "service",
    parts: [
      { size: [0.2, 0.15, 0.45], position: [0, 0.14, 0], color: "#f7f7f7" },
      { size: [0.205, 0.03, 0.45], position: [0, 0.14, 0], color: "#d62f3a" },
      { size: [0.1, 0.04, 0.06], position: [0, 0.24, 0.1], color: "#4aa3ff" },
      ...wheels(0.2, 0.45),
    ],
  },
]
export const VEHICLE_MODELS_BY_ID: ReadonlyMap<string, VehicleModel> = new Map(VEHICLE_MODELS.map((m) => [m.id, m]))

/** Models of one category (always at least one). */
export function modelsForCategory(category: VehicleCategory): VehicleModel[] {
  return VEHICLE_MODELS.filter((m) => m.category === category)
}

/** Deterministic category and model for a vehicle id; mostly cars. */
export function vehicleModelFor(vehicleId: string): VehicleModel {
  let h = 0
  for (let i = 0; i < vehicleId.length; i++) h = (h * 31 + vehicleId.charCodeAt(i)) >>> 0
  const roll = h % 10
  const category: VehicleCategory = roll < 6 ? "car" : roll < 8 ? "bus" : roll < 9 ? "truck" : "service"
  const list = modelsForCategory(category)
  return list[Math.floor(h / 10) % list.length]
}

/** Req 20.6: clamp a position to within `maxOffset` (default 0.5 tile) of the lane centreline point. */
export function clampToCenterline(pos: { x: number; z: number }, center: { x: number; z: number }, maxOffset = 0.5): { x: number; z: number } {
  const dx = pos.x - center.x
  const dz = pos.z - center.z
  const d = Math.hypot(dx, dz)
  if (d <= maxOffset || d === 0) return { x: pos.x, z: pos.z }
  const k = maxOffset / d
  return { x: center.x + dx * k, z: center.z + dz * k }
}

export interface Bounds2D { minX: number; maxX: number; minZ: number; maxZ: number }
/** Req 20.7: true when the vehicle bounds intersect the (ground-projected) camera frustum rectangle. */
export function intersectsFrustum(bounds: Bounds2D, frustum: Bounds2D): boolean {
  return bounds.maxX >= frustum.minX && bounds.minX <= frustum.maxX && bounds.maxZ >= frustum.minZ && bounds.minZ <= frustum.maxZ
}
/** Req 20.7: ids of the vehicles that must be rendered (those intersecting the frustum). */
export function cullVehicles<T extends { id: string }>(items: readonly T[], boundsOf: (item: T) => Bounds2D, frustum: Bounds2D): T[] {
  return items.filter((v) => intersectsFrustum(boundsOf(v), frustum))
}

/** Central 50% of screen area: a centred rectangle with half the width and height of the full screen is 25%, so use sqrt(0.5) per axis. */
const CENTRAL_AXIS_FRACTION = Math.SQRT1_2
export function inCentralScreenArea(ndcX: number, ndcY: number): boolean {
  return Math.abs(ndcX) <= CENTRAL_AXIS_FRACTION && Math.abs(ndcY) <= CENTRAL_AXIS_FRACTION
}

export const FRAME_DROP_WINDOW_SECONDS = 1

/**
 * Req 20.8: how many vehicles outside the central 50% to keep.
 * `lowFrameSeconds` is how long the frame rate has been under budget. Returns the fraction of
 * outer vehicles to keep (1 = all). Inside-centre vehicles and trains are never reduced.
 */
export function outerVehicleKeepFraction(lowFrameSeconds: number, step = 0.15, floor = 0): number {
  if (lowFrameSeconds <= FRAME_DROP_WINDOW_SECONDS) return 1
  const extra = lowFrameSeconds - FRAME_DROP_WINDOW_SECONDS
  return Math.max(floor, 1 - extra * step)
}

export interface ScreenVehicle { id: string; ndcX: number; ndcY: number }
/** Ids of vehicles to render after budget reduction. Central vehicles are always kept; outer ones are thinned deterministically by index. */
export function reduceVehicles(vehicles: readonly ScreenVehicle[], keepFraction: number): string[] {
  const kept: string[] = []
  let outerSeen = 0
  let outerKept = 0
  for (const v of vehicles) {
    if (inCentralScreenArea(v.ndcX, v.ndcY)) {
      kept.push(v.id)
      continue
    }
    outerSeen++
    if (outerKept < Math.ceil(outerSeen * keepFraction - 1e-9)) {
      outerKept++
      kept.push(v.id)
    }
  }
  return kept
}

export type SceneVehicle = Pick<Vehicle, "id">
