// Pure Visit view logic (Req 20.3, 20.11).
export const VISIT_ACTION_LABELS = ["Build", "Move", "Upgrade", "Collect", "Trade"] as const
export interface VisitActionControl {
  readonly label: string
  readonly disabled: true
}
/** Every Action control shown during a Visit; all are disabled until the Visit is closed (Req 20.3). */
export function visitActionControls(): VisitActionControl[] {
  return VISIT_ACTION_LABELS.map((label) => ({ label, disabled: true as const }))
}
export const GIFT_UNAVAILABLE_MESSAGE = "You can gift each Friend once per day (UTC), and only Friends."
export const VISIT_UNAVAILABLE_MESSAGE = "This city is no longer available."
/** Player-facing message for a failed visit or gift. */
export function visitErrorMessage(error: string | undefined, kind: "visit" | "gift"): string {
  if (error === "gift_unavailable") return GIFT_UNAVAILABLE_MESSAGE
  if (error === "not_found") return VISIT_UNAVAILABLE_MESSAGE
  return kind === "gift" ? "The gift could not be sent. Try again." : "The visit could not be loaded. Try again."
}

// --- Visit_Mode rendering (Req 5.1, 5.2, 5.5) ---
import type { Building, Rotation } from "@/lib/game/types"
import type { GlobalVisitResult, VisitSnapshotView } from "@/lib/client/api"

/** Converts a Mayor's World visit response into the snapshot shape Visit_Mode renders. */
export function globalVisitToSnapshot(r: GlobalVisitResult): VisitSnapshotView {
  const p = r.snapshot.payload
  return {
    cityId: r.city.cityId,
    ownerId: `global:${r.city.cityId}`,
    ownerName: p.cityName ?? r.city.displayName,
    level: p.level ?? r.city.level ?? 1,
    population: p.population ?? r.city.population ?? 0,
    buildings: (p.buildings ?? []).map((b) => ({ id: b.id, type: b.type, x: b.x, y: b.y, rotation: b.rotation, level: b.level })),
  }
}

/** Public building fields a visit snapshot carries. */
export interface VisitBuildingLike {
  readonly id: string
  readonly type: string
  readonly x: number
  readonly y: number
  readonly rotation: number
  readonly level: number
}

/** Expands public visit fields into complete Buildings so the existing renderer can draw them. Nothing private is invented. */
export function visitBuildingsToScene(buildings: readonly VisitBuildingLike[]): Building[] {
  return buildings.map((b) => ({
    id: b.id,
    type: b.type,
    x: b.x,
    y: b.y,
    rotation: (((Math.floor(b.rotation) % 4) + 4) % 4) as Rotation,
    level: b.level,
    status: "active" as const,
    endsAt: null,
    buffer: 0,
    connected: true,
    jobs: [],
  }))
}

/** True while a visited City is set; every mutating Action is refused then (Req 5.2). */
export function isVisiting(visitedCityId: string | null | undefined): boolean {
  return typeof visitedCityId === "string" && visitedCityId.length > 0
}
