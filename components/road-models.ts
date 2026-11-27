// Road piece model ids and selection (buildit-mechanics-parity-rebuild Req 20.1-20.2).
// Pure and render-free. Geometry is original and built by the scene from these ids.
import { ROAD_TYPE_ORDER, ROAD_TYPES, type RoadTypeId } from "@/lib/game/config"
import { roadPieceForMask, type RoadPieceKind } from "./road-intersections"

export const ROAD_PIECE_KINDS: readonly RoadPieceKind[] = ["straight", "curve", "t", "cross", "end"] as const

export type RoadModelId = `road_${RoadTypeId}_${RoadPieceKind}`

export function roadModelId(level: RoadTypeId, piece: RoadPieceKind): RoadModelId {
  return `road_${level}_${piece}`
}

/** Exactly one model id per piece kind and upgrade level. */
export const ROAD_MODEL_IDS: readonly RoadModelId[] = ROAD_TYPE_ORDER.flatMap((l) => ROAD_PIECE_KINDS.map((p) => roadModelId(l, p)))

export interface RoadModelSelection {
  modelId: RoadModelId
  /** Rotation about the vertical axis in radians, a multiple of PI / 2. */
  rotationY: number
  /** Clockwise quarter turns (0-3). */
  quarterTurns: 0 | 1 | 2 | 3
}

/** Road type for a road building id, or undefined when it is not a road piece. */
export function roadTypeForBuilding(buildingType: string): RoadTypeId | undefined {
  return ROAD_TYPE_ORDER.find((t) => ROAD_TYPES[t].buildingId === buildingType)
}

/** Select the model and rotation matching a 4-neighbour connection mask at a road level. */
export function selectRoadModel(level: RoadTypeId, mask: number): RoadModelSelection {
  const { piece, rotation } = roadPieceForMask(mask)
  // Scene Y rotation is counter-clockwise from above, so clockwise grid turns are negated.
  return { modelId: roadModelId(level, piece), rotationY: -rotation * (Math.PI / 2), quarterTurns: rotation }
}
