"use client"

// Scene wiring for the visual modules of buildit-mechanics-parity-rebuild (task 15.9):
// landscaping, region styles, model vehicles, model trains and the camera rig.
// Render inside <Canvas>. Pure decisions live in the imported modules.

import { useFrame, useThree } from "@react-three/fiber"
import { Html } from "@react-three/drei"
import { useEffect, useLayoutEffect, useMemo, useRef } from "react"
import { Matrix4, Object3D, Quaternion, Vector3, type Group, type InstancedMesh } from "three"
import { BUILDING_BY_ID, BUILD_MARGIN, GRID, VEHICLES } from "@/lib/game/config"
import { findRailLines } from "@/lib/game/rail"
import { TRAINS } from "@/lib/game/tuning"
import { scaledVehicleCap } from "@/lib/game/visuals"
import { vehiclePositionAt, type Vehicle } from "@/lib/game/vehicles"
import type { Building, CityState, TrainConfig } from "@/lib/game/types"
import {
  CAMERA_CONFIG,
  animateCentre,
  clampCenter,
  isDoubleTap,
  snapRotation,
  type CameraState,
  type CityBounds,
  type Tap,
} from "./camera-controller"
import { roadCentres, vehicleTilePosition } from "./city-scene-overlays"
import { trainPose } from "./city-scene-transit"
import { REGION_STYLES, regionOfBuilding } from "./region-styles"
import { headlightsLit } from "./night-lighting"
import {
  FRAME_DROP_WINDOW_SECONDS,
  VEHICLE_MODELS,
  clampToCenterline,
  inCentralScreenArea,
  outerVehicleKeepFraction,
  reduceVehicles,
  vehicleModelFor,
  type ModelPart,
} from "./vehicle-models"
import {
  PARK_MODELS,
  resolveFestivalElement,
  resolveParkModel,
  resolveTreeSpecies,
  treeParts,
  type LandscapePart,
  type TreePlacement,
  type TreeSize,
} from "./landscaping"
import { shoreTiles } from "./landscaping"
import { CAR_SPACING, TRAIN_MODEL, TrainPartsModel, resolveTrainCars, type TrainPartModel } from "./train-models"

const worldX = (tile: number) => tile - (GRID.width - 1) / 2
const worldZ = (tile: number) => tile - (GRID.height - 1) / 2

// ---------------------------------------------------------------------------
// shared part rendering

type Shape = "box" | "cone" | "sphere" | "cylinder"

/** Unit geometry: 1 tile wide/high, so `size` scales it. Diameter for round shapes. */
function UnitGeometry({ shape }: { shape: Shape }) {
  switch (shape) {
    case "cylinder":
      return <cylinderGeometry args={[0.5, 0.5, 1, 10]} />
    case "cone":
      return <coneGeometry args={[0.5, 1, 8]} />
    case "sphere":
      return <sphereGeometry args={[0.5, 10, 8]} />
    default:
      return <boxGeometry args={[1, 1, 1]} />
  }
}

/** Static parts of one model, drawn as plain meshes. `scale` multiplies sizes and offsets. */
export function PartMeshes({ parts, scale = 1, opacity = 1 }: { parts: readonly LandscapePart[]; scale?: number; opacity?: number }) {
  return (
    <>
      {parts.map((p, i) => (
        <mesh key={i} position={[p.position[0] * scale, p.position[1] * scale, p.position[2] * scale]} scale={[p.size[0] * scale, p.size[1] * scale, p.size[2] * scale]} raycast={() => null} castShadow>
          <UnitGeometry shape={p.shape} />
          <meshStandardMaterial color={p.color} roughness={0.9} transparent={opacity < 1} opacity={opacity} />
        </mesh>
      ))}
    </>
  )
}

export interface Placement {
  x: number
  y?: number
  z: number
  rot?: number
  scale?: number
}

/** One InstancedMesh per part, placed at every placement. */
export function PartInstances({ parts, placements }: { parts: readonly LandscapePart[]; placements: readonly Placement[] }) {
  const refs = useRef<(InstancedMesh | null)[]>([])
  useLayoutEffect(() => {
    const root = new Matrix4()
    const local = new Matrix4()
    const q = new Quaternion()
    const yAxis = new Vector3(0, 1, 0)
    parts.forEach((part, pi) => {
      const mesh = refs.current[pi]
      if (!mesh) return
      placements.forEach((pl, i) => {
        const s = pl.scale ?? 1
        root.compose(new Vector3(pl.x, pl.y ?? 0, pl.z), q.setFromAxisAngle(yAxis, pl.rot ?? 0), new Vector3(s, s, s))
        local.compose(new Vector3(...part.position), q.identity(), new Vector3(...part.size))
        mesh.setMatrixAt(i, root.clone().multiply(local))
      })
      mesh.instanceMatrix.needsUpdate = true
      mesh.computeBoundingSphere()
    })
  }, [parts, placements])
  if (placements.length === 0) return null
  return (
    <>
      {parts.map((p, i) => (
        <instancedMesh key={i} ref={(m) => { refs.current[i] = m }} args={[undefined, undefined, placements.length]} castShadow raycast={() => null}>
          <UnitGeometry shape={p.shape} />
          <meshStandardMaterial color={p.color} roughness={1} />
        </instancedMesh>
      ))}
    </>
  )
}

// ---------------------------------------------------------------------------
// landscaping (Req 21.1, 21.2, 21.5, 21.7)

export interface SceneTreeSpot {
  x: number
  z: number
  rot: number
  /** Deterministic hash used to pick species and size. */
  h: number
}

const SIZE_BY_ROLL: readonly TreeSize[] = ["small", "medium", "large"]

/** Pure: assigns each border spot a species of the region and one of the 3 size variants. */
export function treePlacementsFor(spots: readonly SceneTreeSpot[], speciesIds: readonly string[]): TreePlacement[] {
  if (speciesIds.length === 0) return []
  return spots.map((s, i) => ({
    id: `tree-${i}`,
    x: s.x,
    z: s.z,
    speciesId: speciesIds[s.h % speciesIds.length],
    size: SIZE_BY_ROLL[Math.floor(s.h / 7) % SIZE_BY_ROLL.length],
  }))
}

/** Region species trees on the border ring: one instanced group per species and size. Missing species draw the placeholder. */
export function LandscapeTrees({ placements, rotOf }: { placements: readonly TreePlacement[]; rotOf: (id: string) => number }) {
  const groups = useMemo(() => {
    const map = new Map<string, { parts: LandscapePart[]; list: Placement[] }>()
    for (const p of placements) {
      const key = `${p.speciesId}:${p.size}`
      let g = map.get(key)
      if (!g) {
        g = { parts: treeParts(resolveTreeSpecies(p.speciesId).species, p.size), list: [] }
        map.set(key, g)
      }
      g.list.push({ x: p.x, z: p.z, rot: rotOf(p.id) })
    }
    return [...map.entries()]
  }, [placements, rotOf])
  return (
    <group>
      {groups.map(([key, g]) => (
        <PartInstances key={key} parts={g.parts} placements={g.list} />
      ))}
    </group>
  )
}

/** Park or plaza ground detail on a park-category footprint. Unknown ids draw the placeholder (Req 21.7). */
export function ParkDecor({ kind, buildingId, w, h }: { kind: "park" | "plaza"; buildingId: string; w: number; h: number }) {
  const model = useMemo(() => {
    const ids = PARK_MODELS.filter((m) => m.kind === kind).map((m) => m.id)
    let hash = 0
    for (let i = 0; i < buildingId.length; i++) hash = (hash * 31 + buildingId.charCodeAt(i)) >>> 0
    return resolveParkModel(ids[hash % Math.max(1, ids.length)] ?? "").model
  }, [kind, buildingId])
  return (
    <group name={model.id} scale={[Math.max(1, w * 0.5), 1, Math.max(1, h * 0.5)]}>
      <PartMeshes parts={model.parts} />
    </group>
  )
}

/** Festival lantern and floating lights on a seasonal building while the season is active (Req 21.5). */
export function FestivalDecor({ w, h }: { w: number; h: number }) {
  const lantern = resolveFestivalElement("festival_lantern").element
  const lights = resolveFestivalElement("festival_floating_lights").element
  return (
    <group name="festival-decor">
      <group position={[w * 0.4, 0, h * 0.4]}>
        <PartMeshes parts={lantern.parts} />
      </group>
      <group position={[-w * 0.4, 0, h * 0.4]}>
        <PartMeshes parts={lights.parts} />
      </group>
    </group>
  )
}

/** Soft shoreline band on land tiles beside water features (Req 21.3). */
export function ShoreBlend({ buildings }: { buildings: readonly Building[] }) {
  const tiles = useMemo(() => {
    const water = new Set<string>()
    for (const b of buildings) {
      const def = BUILDING_BY_ID.get(b.type)
      if (!def || !["water", "canal", "bridge"].includes(def.id)) continue
      const swap = b.rotation === 1 || b.rotation === 3
      const w = swap ? def.height : def.width
      const h = swap ? def.width : def.height
      for (let dx = 0; dx < w; dx++) for (let dy = 0; dy < h; dy++) water.add(`${b.x + dx},${b.y + dy}`)
    }
    return water.size === 0 ? [] : shoreTiles(water, GRID.width, GRID.height)
  }, [buildings])
  const ref = useRef<InstancedMesh>(null)
  useLayoutEffect(() => {
    const mesh = ref.current
    if (!mesh) return
    const o = new Object3D()
    o.rotation.x = -Math.PI / 2
    tiles.forEach((t, i) => {
      o.position.set(worldX(t.x), 0.035, worldZ(t.z))
      o.updateMatrix()
      mesh.setMatrixAt(i, o.matrix)
    })
    mesh.instanceMatrix.needsUpdate = true
    mesh.computeBoundingSphere()
  }, [tiles])
  if (tiles.length === 0) return null
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, tiles.length]} raycast={() => null}>
      <planeGeometry args={[1, 1]} />
      <meshBasicMaterial color="#e3d3a0" transparent opacity={tiles[0].blend * 0.6} depthWrite={false} />
    </instancedMesh>
  )
}

// ---------------------------------------------------------------------------
// region styles (Req 19.4)

/** Region material skirt and architectural parts for a regional building, drawn on its roof. */
export function RegionStyleParts({ buildingType, w, h, height }: { buildingType: string; w: number; h: number; height: number }) {
  const regionId = regionOfBuilding(buildingType)
  const style = regionId ? REGION_STYLES[regionId] : undefined
  if (!style) return null
  const wall = style.materials.find((m) => m.slot === "wall")
  return (
    <group name={`region-style-${style.regionId}`}>
      {wall && (
        <mesh position={[0, 0.05, 0]} raycast={() => null}>
          <boxGeometry args={[w * 0.98, 0.1, h * 0.98]} />
          <meshStandardMaterial color={wall.color} roughness={wall.roughness} metalness={wall.metalness} />
        </mesh>
      )}
      {style.parts.map((p) => {
        const mat = style.materials.find((m) => m.id === p.materialId)
        return (
          <mesh key={p.id} position={[p.offset[0] * w, height + p.offset[1] * height, p.offset[2] * h]} scale={[p.size[0] * w, p.size[1] * height, p.size[2] * h]} raycast={() => null} castShadow>
            <UnitGeometry shape={p.shape} />
            <meshStandardMaterial color={mat?.color ?? "#cccccc"} roughness={mat?.roughness ?? 0.9} metalness={mat?.metalness ?? 0} />
          </mesh>
        )
      })}
    </group>
  )
}

// ---------------------------------------------------------------------------
// vehicles (Req 20.3, 20.6, 20.7, 20.8, 22.5)

/** Frame-time budget in ms (Req 25: 33 ms average). */
export const FRAME_BUDGET_MS = 33
/** Margin around the screen, in NDC units, inside which a vehicle's bounds still intersect the frustum. */
const CULL_MARGIN = 1.08

const HEADLIGHT_HALF_WIDTH = 0.06

function frontOf(parts: readonly ModelPart[]): number {
  return parts.reduce((m, p) => Math.max(m, p.position[2] + p.size[2] / 2), 0)
}

/**
 * Original vehicle models on the road network. Vehicles outside the frustum are culled; when the frame
 * time stays over budget for more than one second the vehicles outside the central 50% are thinned.
 * Trains are never touched by this layer.
 */
export function ModelVehicles({
  buildings,
  vehicles,
  congestion,
  level = 0,
  reducedMotion = false,
  isNight = false,
}: {
  buildings: readonly Building[]
  vehicles: readonly Vehicle[]
  congestion: Record<string, number>
  level?: number
  reducedMotion?: boolean
  isNight?: boolean
}) {
  const cap = Math.max(1, VEHICLES.maxVehicles)
  const centres = useMemo(() => roadCentres(buildings), [buildings])
  const shown = useMemo(() => vehicles.slice(0, scaledVehicleCap(cap, level)), [vehicles, cap, level])
  const meshRefs = useRef(new Map<string, InstancedMesh>())
  const lampRef = useRef<InstancedMesh>(null)
  const lowSeconds = useRef(0)
  const frozen = useRef(false)
  const partLocals = useMemo(() => {
    const out = new Map<string, Matrix4[]>()
    for (const m of VEHICLE_MODELS) {
      out.set(m.id, m.parts.map((p) => new Matrix4().compose(new Vector3(...p.position), new Quaternion(), new Vector3(...p.size))))
    }
    return out
  }, [])
  const fronts = useMemo(() => new Map(VEHICLE_MODELS.map((m) => [m.id, frontOf(m.parts)])), [])
  const scratch = useMemo(() => ({ o: new Object3D(), v: new Vector3(), m: new Matrix4(), lamp: new Matrix4(), c: new Matrix4() }), [])
  const lit = headlightsLit(isNight)

  useLayoutEffect(() => {
    frozen.current = false
  }, [shown, centres, congestion])

  useFrame(({ camera }, delta) => {
    // Frame budget tracking: accumulate while slow, recover while fast (Req 20.8).
    const slow = delta * 1000 > FRAME_BUDGET_MS
    lowSeconds.current = slow ? lowSeconds.current + delta : Math.max(0, lowSeconds.current - delta * 2)
    if (reducedMotion && frozen.current) return
    frozen.current = reducedMotion
    const elapsedMs = reducedMotion ? 0 : performance.now()
    const { o, v, m, lamp, c } = scratch

    interface Cand { id: string; modelId: string; x: number; z: number; heading: number; ndcX: number; ndcY: number }
    const cands: Cand[] = []
    let n = 0
    for (const veh of shown) {
      const placed = vehiclePositionAt(veh.route, veh.phase, elapsedMs, congestion)
      const pos = vehicleTilePosition(veh.route, placed.position.segmentIndex, placed.position.progress, centres)
      if (!pos) continue
      const lane = n++ % 2 === 0 ? -0.12 : 0.12
      const alongX = pos.heading === 0
      const base = { x: worldX(pos.x), z: worldZ(pos.z) }
      // Req 20.6: stay within 0.5 tile of the lane centreline.
      const at = clampToCenterline({ x: base.x + (alongX ? 0 : lane), z: base.z + (alongX ? lane : 0) }, base)
      v.set(at.x, 0.14, at.z).project(camera)
      const inFront = v.z < 1
      // Req 20.7: render every vehicle whose bounds intersect the camera frustum.
      if (!inFront || Math.abs(v.x) > CULL_MARGIN || Math.abs(v.y) > CULL_MARGIN) continue
      cands.push({ id: veh.id, modelId: vehicleModelFor(veh.id).id, x: at.x, z: at.z, heading: pos.heading, ndcX: v.x, ndcY: v.y })
    }
    const keepFraction = outerVehicleKeepFraction(lowSeconds.current)
    const keep = keepFraction >= 1 ? null : new Set(reduceVehicles(cands, keepFraction))

    const counts = new Map<string, number>()
    let lamps = 0
    for (const cand of cands) {
      if (keep && !keep.has(cand.id) && !inCentralScreenArea(cand.ndcX, cand.ndcY)) continue
      const idx = counts.get(cand.modelId) ?? 0
      counts.set(cand.modelId, idx + 1)
      // Models travel along +z; heading 0 runs along +x.
      o.position.set(cand.x, 0.14, cand.z)
      o.rotation.set(0, cand.heading + Math.PI / 2, 0)
      o.scale.set(1, 1, 1)
      o.updateMatrix()
      const locals = partLocals.get(cand.modelId) ?? []
      locals.forEach((local, pi) => {
        const mesh = meshRefs.current.get(`${cand.modelId}:${pi}`)
        if (mesh) mesh.setMatrixAt(idx, m.copy(o.matrix).multiply(local))
      })
      const lampMesh = lampRef.current
      if (lampMesh) {
        for (const side of [-1, 1]) {
          lamp.makeTranslation(side * HEADLIGHT_HALF_WIDTH, 0.12, fronts.get(cand.modelId) ?? 0.2)
          c.copy(o.matrix).multiply(lamp)
          lampMesh.setMatrixAt(lamps++, c)
        }
      }
    }
    for (const model of VEHICLE_MODELS) {
      const count = counts.get(model.id) ?? 0
      model.parts.forEach((_, pi) => {
        const mesh = meshRefs.current.get(`${model.id}:${pi}`)
        if (!mesh) return
        mesh.count = count
        mesh.instanceMatrix.needsUpdate = true
      })
    }
    if (lampRef.current) {
      lampRef.current.count = lamps
      lampRef.current.instanceMatrix.needsUpdate = true
    }
  })

  return (
    <group name="vehicles">
      {VEHICLE_MODELS.flatMap((model) =>
        model.parts.map((part, pi) => (
          <instancedMesh
            key={`${model.id}:${pi}`}
            ref={(mesh) => {
              if (mesh) meshRefs.current.set(`${model.id}:${pi}`, mesh)
              else meshRefs.current.delete(`${model.id}:${pi}`)
            }}
            args={[undefined, undefined, cap]}
            raycast={() => null}
            frustumCulled={false}
            castShadow
          >
            <boxGeometry args={[1, 1, 1]} />
            <meshStandardMaterial color={part.color} roughness={0.7} />
          </instancedMesh>
        )),
      )}
      <instancedMesh ref={lampRef} args={[undefined, undefined, cap * 2]} raycast={() => null} frustumCulled={false}>
        <sphereGeometry args={[0.025, 6, 6]} />
        <meshBasicMaterial color={lit ? "#fffbe0" : "#444444"} toneMapped={false} />
      </instancedMesh>
    </group>
  )
}

/** Seconds the frame time may exceed the budget before outer vehicles are thinned (documented for tests). */
export const VEHICLE_REDUCTION_DELAY_SECONDS = FRAME_DROP_WINDOW_SECONDS

// ---------------------------------------------------------------------------
// trains (Req 20.4, 20.5, 20.6, 20.9)

const DEFAULT_TRAIN_CARS = ["passenger_basic", "passenger_standard"] as const

interface TrainInstance {
  key: string
  config: TrainConfig
}

/** Trains to draw on a line: its owned trains that are home, or one default train when none are recorded. */
export function trainsForLine(lineId: string, rail: CityState["rail"], now: number): TrainInstance[] {
  const owned = rail?.lines?.[lineId]?.trains ?? []
  const home = owned.filter((t) => !(t.awayUntil && t.awayUntil > now))
  if (owned.length === 0) return [{ key: `${lineId}:default`, config: { trainId: "train", carIds: DEFAULT_TRAIN_CARS } }]
  return home.map((t) => ({ key: t.id, config: t.config ?? { trainId: "train", carIds: DEFAULT_TRAIN_CARS } }))
}

function TrainRunner({ line, config, startOffsetMs, reducedMotion, isNight }: { line: ReturnType<typeof findRailLines>[number]; config: TrainConfig; startOffsetMs: number; reducedMotion: boolean; isNight: boolean }) {
  const resolved = useMemo(() => resolveTrainCars(config), [config])
  const slots = useMemo(() => [{ key: "loco", model: TRAIN_MODEL as TrainPartModel, behindTiles: 0 }, ...resolved.cars.map((c) => ({ key: `car-${c.index}`, model: c.model, behindTiles: -c.offset }))], [resolved])
  const refs = useRef<(Group | null)[]>([])
  const start = useRef<number | null>(null)
  useFrame(() => {
    const t = performance.now()
    if (start.current === null) start.current = t
    const elapsed = reducedMotion ? 0 : t - start.current + startOffsetMs
    slots.forEach((slot, i) => {
      const g = refs.current[i]
      if (!g) return
      // Each car follows the same path a fixed distance behind, so every car stays on the rail centreline (Req 20.6).
      const p = trainPose(line, elapsed - (slot.behindTiles / TRAINS.speedTilesPerSecond) * 1000)
      g.position.set(p.x - GRID.width / 2, 0.14, p.y - GRID.height / 2)
      if (p.dx !== 0 || p.dy !== 0) g.rotation.y = Math.atan2(p.dx, p.dy)
    })
  })
  const headLit = headlightsLit(isNight)
  return (
    <group name={`train-${line.id}`}>
      {slots.map((slot, i) => (
        <group key={slot.key} ref={(g) => { refs.current[i] = g }} name={slot.model.id}>
          <TrainPartsModel model={slot.model} />
          {i === 0 && (
            <mesh position={[0, 0.2, 0.5]} raycast={() => null}>
              <sphereGeometry args={[0.04, 8, 8]} />
              <meshBasicMaterial color={headLit ? "#fffbe0" : "#444444"} toneMapped={false} />
            </mesh>
          )}
        </group>
      ))}
      {resolved.errors.length > 0 && (
        <TrainErrorBadge line={line} errors={resolved.errors} />
      )}
    </group>
  )
}

/** Error indication naming each missing car type (Req 20.9), anchored at the line's first station. */
function TrainErrorBadge({ line, errors }: { line: ReturnType<typeof findRailLines>[number]; errors: string[] }) {
  const p = line.path[0]
  return (
    <Html position={[p.x - GRID.width / 2, 1.2, p.y - GRID.height / 2]} center zIndexRange={[5, 0]}>
      <div role="alert" data-testid="train-car-error" style={{ background: "#7a1f1f", color: "#fff", padding: "2px 6px", borderRadius: 6, fontSize: 11, whiteSpace: "nowrap" }}>
        {errors.join("; ")}
      </div>
    </Html>
  )
}

/** One or more trains per Rail_Line with their cars in Train_Config order. */
export function ModelTrains({ buildings, rail, now, reducedMotion, isNight }: { buildings: Building[]; rail: CityState["rail"]; now: number; reducedMotion: boolean; isNight: boolean }) {
  const lines = useMemo(() => findRailLines(buildings), [buildings])
  return (
    <>
      {lines.map((line) =>
        trainsForLine(line.id, rail, now).map((t, i) => (
          <TrainRunner key={`${line.id}:${t.key}`} line={line} config={t.config} startOffsetMs={i * ((CAR_SPACING * 8) / TRAINS.speedTilesPerSecond) * 1000} reducedMotion={reducedMotion} isNight={isNight} />
        )),
      )}
    </>
  )
}

// ---------------------------------------------------------------------------
// camera rig (Req 24)
//
// camera-controller.ts maps screen pixels to ground with an orthographic-style scale
// (CAMERA_CONFIG.basePixelsPerUnit). The scene camera is a perspective camera orbiting a target, so
// the rig does not use that pixel mapping. It maps the controller's values onto the orbit:
//   zoom   = referenceDistance / orbitDistance        (0.5x - 2.0x)
//   tilt   = elevation above the ground plane          (30 - 60 degrees, polar = 90 - tilt)
//   rotation = azimuth about the target, snapped to 90 degree steps on release
// OrbitControls performs the pointer/touch pan, pinch and drag; the rig clamps the result with the
// controller's pure functions and runs the double-tap centring with animateCentre.

const DEG = Math.PI / 180
const SPAN = Math.max(GRID.width, GRID.height)
/** Orbit distance that corresponds to zoom 1 (the initial camera distance). */
export const REFERENCE_DISTANCE = SPAN * 0.993
export const MIN_ORBIT_DISTANCE = REFERENCE_DISTANCE / CAMERA_CONFIG.zoomMax
export const MAX_ORBIT_DISTANCE = REFERENCE_DISTANCE / CAMERA_CONFIG.zoomMin
/** OrbitControls polar angle limits for the tilt range (polar = 90 degrees minus tilt). */
export const MIN_POLAR = (90 - CAMERA_CONFIG.tiltMaxDeg) * DEG
export const MAX_POLAR = (90 - CAMERA_CONFIG.tiltMinDeg) * DEG
/** Azimuth of the initial camera (+x, +z corner), the rotation origin for 90 degree steps. */
const BASE_AZIMUTH_DEG = 45

const BUILD_W = GRID.width - BUILD_MARGIN * 2
const BUILD_H = GRID.height - BUILD_MARGIN * 2
export const CITY_BOUNDS: CityBounds = { minX: -BUILD_W / 2, maxX: BUILD_W / 2, minY: -BUILD_H / 2, maxY: BUILD_H / 2 }

export interface CentreRequest {
  /** World-space target (x, z). */
  x: number
  z: number
  /** Increments for each new request. */
  seq: number
}

interface OrbitLike {
  target: Vector3
  update: () => void
  addEventListener: (type: string, fn: () => void) => void
  removeEventListener: (type: string, fn: () => void) => void
}

/** Pure: building under a tile, for double-tap detection. */
export function buildingAtTile(buildings: readonly Building[], tile: { x: number; y: number }): Building | null {
  for (const b of buildings) {
    const def = BUILDING_BY_ID.get(b.type)
    if (!def) continue
    const swap = b.rotation === 1 || b.rotation === 3
    const w = swap ? def.height : def.width
    const h = swap ? def.width : def.height
    if (tile.x >= b.x && tile.x < b.x + w && tile.y >= b.y && tile.y < b.y + h) return b
  }
  return null
}

/** World-space centre (x, z) of a building. */
export function buildingCentre(b: Building): { x: number; z: number } | null {
  const def = BUILDING_BY_ID.get(b.type)
  if (!def) return null
  const swap = b.rotation === 1 || b.rotation === 3
  const w = swap ? def.height : def.width
  const h = swap ? def.width : def.height
  return { x: worldX(b.x + (w - 1) / 2), z: worldZ(b.y + (h - 1) / 2) }
}

/** Double-tap tracking for the ground plane: returns the building centre to move to, or null. */
export function detectDoubleTap(prev: Tap | null, next: Tap, buildings: readonly Building[]): { x: number; z: number } | null {
  if (!prev || !isDoubleTap(prev, next)) return null
  const b = buildings.find((x) => x.id === next.buildingId)
  return b ? buildingCentre(b) : null
}

export function CameraRig({ centreRequest, reducedMotion }: { centreRequest: CentreRequest | null; reducedMotion: boolean }) {
  const camera = useThree((s) => s.camera)
  const controls = useThree((s) => s.controls) as unknown as OrbitLike | null
  const anim = useRef<{ from: CameraState; to: CameraState; startMs: number } | null>(null)
  const lastSeq = useRef(0)
  const offset = useMemo(() => new Vector3(), [])

  const stateOf = (target: Vector3): CameraState => ({ center: { x: target.x, y: target.z }, zoom: 1, tiltDeg: 45, rotationDeg: 0 })

  // Snap the rotation to 90 degree steps once a drag ends.
  useEffect(() => {
    if (!controls) return
    const onEnd = () => {
      offset.copy(camera.position).sub(controls.target)
      const radius = Math.hypot(offset.x, offset.z)
      if (radius === 0) return
      const azimuth = Math.atan2(offset.x, offset.z) / DEG
      const snapped = snapRotation(azimuth - BASE_AZIMUTH_DEG) + BASE_AZIMUTH_DEG
      const rad = snapped * DEG
      camera.position.x = controls.target.x + Math.sin(rad) * radius
      camera.position.z = controls.target.z + Math.cos(rad) * radius
      controls.update()
    }
    controls.addEventListener("end", onEnd)
    return () => controls.removeEventListener("end", onEnd)
  }, [camera, controls, offset])

  // Start a centring movement when a new request arrives.
  useEffect(() => {
    if (!controls || !centreRequest || centreRequest.seq === lastSeq.current) return
    lastSeq.current = centreRequest.seq
    const from = stateOf(controls.target)
    const to = { ...from, center: clampCenter({ x: centreRequest.x, y: centreRequest.z }, CITY_BOUNDS) }
    if (reducedMotion) {
      moveTarget(controls, camera, to.center.x, to.center.y)
      return
    }
    anim.current = { from, to, startMs: performance.now() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [centreRequest, controls, camera, reducedMotion])

  useFrame(() => {
    if (!controls) return
    const a = anim.current
    if (a) {
      const elapsed = performance.now() - a.startMs
      const cur = animateCentre(a.from, a.to, elapsed)
      moveTarget(controls, camera, cur.center.x, cur.center.y)
      if (elapsed >= CAMERA_CONFIG.centreDurationMs) anim.current = null
      return
    }
    // Keep the camera centre inside the city bounds after any pan (Req 24.6, 24.7).
    const c = clampCenter({ x: controls.target.x, y: controls.target.z }, CITY_BOUNDS)
    if (c.x !== controls.target.x || c.y !== controls.target.z) moveTarget(controls, camera, c.x, c.y)
  })
  return null
}

function moveTarget(controls: OrbitLike, camera: { position: Vector3 }, x: number, z: number) {
  const dx = x - controls.target.x
  const dz = z - controls.target.z
  controls.target.x = x
  controls.target.z = z
  camera.position.x += dx
  camera.position.z += dz
  controls.update()
}
