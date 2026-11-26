// Landmarks (mayors-network-online Req 28.1-28.3). Landmarks are Specialization
// buildings, so the Engine applies their bonus through `specializations.ts`
// (same radius, stacking and caps). A Landmark contributes only while
// operational (complete, connected, not suspended), which includes the settle
// pass in which its construction finishes.

import { LANDMARKS, type LandmarkDef } from "./config"
import { isSpecializationOperational } from "./specializations"
import type { Building } from "./types"

const LANDMARK_BY_ID = new Map<string, LandmarkDef>(LANDMARKS.map((l) => [l.id, l]))

export function landmarkFor(buildingType: string): LandmarkDef | undefined {
  return LANDMARK_BY_ID.get(buildingType)
}

/** Landmarks whose bonus currently applies (Req 28.2, 28.3). */
export function operationalLandmarks(buildings: readonly Building[]): Building[] {
  return buildings.filter((b) => LANDMARK_BY_ID.has(b.type) && isSpecializationOperational(b))
}
