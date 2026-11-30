"use client"
// Original Train and 11 Train_Car models (Req 20.4, 20.5, 20.9).
import { TRAIN_CARS } from "@/lib/game/trains.catalogue"
import type { TrainConfig } from "@/lib/game/types"
import type { ModelPart } from "./vehicle-models"

export const TRAIN_MODEL_ID = "train"
export const PLACEHOLDER_CAR_ID = "placeholder_car"
/** Car length along the track, plus coupling gap. */
export const CAR_LENGTH = 0.8
export const CAR_SPACING = 0.9

export interface TrainPartModel { id: string; parts: readonly ModelPart[] }

const bogies = (): ModelPart[] => [-0.25, 0.25].map((z): ModelPart => ({ size: [0.24, 0.05, 0.14], position: [0, 0.04, z], color: "#26262c" }))
const body = (h: number, color: string, len = CAR_LENGTH, w = 0.26): ModelPart => ({ size: [w, h, len], position: [0, 0.07 + h / 2, 0], color })

export const TRAIN_MODEL: TrainPartModel = {
  id: TRAIN_MODEL_ID,
  parts: [
    ...bogies(),
    body(0.26, "#2f4f8f", 0.9),
    { size: [0.2, 0.12, 0.3], position: [0, 0.42, -0.2], color: "#1f355f" },
    { size: [0.08, 0.14, 0.08], position: [0, 0.45, 0.3], color: "#222" },
    { size: [0.2, 0.04, 0.04], position: [0, 0.14, 0.47], color: "#f5d04a" },
  ],
}

/** One model per catalogue car id; each differs in silhouette (height, extras) and colour. */
const CAR_STYLE: Record<string, { h: number; color: string; extras?: ModelPart[] }> = {
  economy_car: { h: 0.22, color: "#8fb8d8" },
  first_class_car: { h: 0.24, color: "#5f9ccf" },
  economy_sleeper_car: { h: 0.4, color: "#4a7fb8", extras: [{ size: [0.27, 0.03, 0.7], position: [0, 0.3, 0], color: "#d9e8f2" }] },
  first_class_sleeper_car: { h: 0.2, color: "#d94a4a", extras: [{ size: [0.1, 0.1, 0.1], position: [0, 0.34, 0.35], color: "#a02c2c" }] },
  restaurant_car: { h: 0.26, color: "#b8903a", extras: [{ size: [0.28, 0.03, 0.8], position: [0, 0.36, 0], color: "#f2d98a" }] },
  materials_car: { h: 0.28, color: "#8a5a3a" },
  construction_car: { h: 0.2, color: "#6b6b70", extras: [{ size: [0.2, 0.14, 0.5], position: [0, 0.38, 0], color: "#4f4f54" }] },
  rustic_car: { h: 0.14, color: "#d9d9d2", extras: [{ size: [0.24, 0.24, 0.7], position: [0, 0.26, 0], color: "#e8e4c8" }] },
  home_goods_car: { h: 0.3, color: "#e9f4f8" },
  refrigerated_car: { h: 0.06, color: "#7a6a4a", extras: [{ size: [0.2, 0.12, 0.2], position: [0, 0.19, 0.2], color: "#c0803a" }, { size: [0.2, 0.12, 0.2], position: [0, 0.19, -0.2], color: "#3a8a8f" }] },
  lifestyle_car: { h: 0.3, color: "#3c4a3a", extras: [{ size: [0.1, 0.05, 0.1], position: [0, 0.43, 0], color: "#2a342a" }] },
}

export const TRAIN_CAR_MODELS: readonly TrainPartModel[] = TRAIN_CARS.map((c) => {
  const s = CAR_STYLE[c.id] ?? { h: 0.24, color: "#999999" }
  return { id: c.id, parts: [...bogies(), body(s.h, s.color), ...(s.extras ?? [])] }
})
export const TRAIN_CAR_MODELS_BY_ID: ReadonlyMap<string, TrainPartModel> = new Map(TRAIN_CAR_MODELS.map((m) => [m.id, m]))

export const PLACEHOLDER_CAR_MODEL: TrainPartModel = {
  id: PLACEHOLDER_CAR_ID,
  parts: [...bogies(), body(0.24, "#ff00ff")],
}

export interface ResolvedCar {
  /** Position in the Train_Config (0 = front). */
  index: number
  /** The id requested by the Train_Config. */
  carId: string
  model: TrainPartModel
  placeholder: boolean
  /** Offset along the track behind the locomotive (negative z, front to rear). */
  offset: number
}
export interface ResolvedTrain {
  cars: ResolvedCar[]
  /** One message per missing car type, naming it (Req 20.9). */
  errors: string[]
}

/** Req 20.5/20.9: one entry per config car, in config order; unknown ids use the placeholder and report an error. */
export function resolveTrainCars(config: TrainConfig): ResolvedTrain {
  const errors: string[] = []
  const cars = config.carIds.map((carId, index): ResolvedCar => {
    const model = TRAIN_CAR_MODELS_BY_ID.get(carId)
    if (!model) errors.push(`Missing train car model: ${carId}`)
    return { index, carId, model: model ?? PLACEHOLDER_CAR_MODEL, placeholder: !model, offset: -(index + 1) * CAR_SPACING }
  })
  return { cars, errors }
}

function PartMesh({ part }: { part: ModelPart }) {
  return (
    <mesh position={part.position}>
      <boxGeometry args={part.size} />
      <meshStandardMaterial color={part.color} />
    </mesh>
  )
}
export function TrainPartsModel({ model }: { model: TrainPartModel }) {
  return (
    <group>
      {model.parts.map((p, i) => (
        <PartMesh key={i} part={p} />
      ))}
    </group>
  )
}

/** Renders the locomotive and its cars front-to-rear; the group origin is the locomotive. Travel direction is +z. */
export function TrainModel({ config, position, rotationY = 0 }: { config: TrainConfig; position?: [number, number, number]; rotationY?: number }) {
  const { cars } = resolveTrainCars(config)
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <TrainPartsModel model={TRAIN_MODEL} />
      {cars.map((c) => (
        <group key={c.index} position={[0, 0, c.offset]}>
          <TrainPartsModel model={c.model} />
        </group>
      ))}
    </group>
  )
}
