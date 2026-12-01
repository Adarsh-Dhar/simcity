"use client"

import "@/lib/client/three-warning-filter"
import { lightingAt, type TimeOfDaySetting } from "@/lib/game/lighting"
import { NightBloom } from "./night-bloom"
import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber"
import { OrbitControls } from "@react-three/drei"
import { CanvasTexture, Color, Vector3, DataTexture, MOUSE, Matrix4, Object3D, RepeatWrapping, SRGBColorSpace, TOUCH, type Group, type InstancedMesh, type Mesh, type PerspectiveCamera } from "three"
import { isTap } from "./layout-logic"
import { publishViewProjection } from "./effect-projection"
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { BUILDING_BY_ID, BUILD_MARGIN, GRID, serviceOf, type NetKind, type RegionMapLayout } from "@/lib/game/config"
import { inBuildable } from "@/lib/game/engine"
import type { Coverage } from "@/lib/game/coverage"
import type { Building, CityState, Complaint } from "@/lib/game/types"
import { OmegaServicesLayer } from "./city-scene-omega"
import type { Vehicle } from "@/lib/game/vehicles"
import { AbandonedMarker, DealBubbles, LockedPlots, OpinionBubbles, QualityGovernor, RoadPreviewOverlay, ServiceCoverageOverlay, CongestionHeatOverlay, VuDisasterEffects, useReducedMotion, type RoadPreview } from "./city-scene-overlays"
import { constructionVisual, effectsEnabled, variantForBuilding } from "@/lib/game/visuals"
import type { BuildingDef } from "@/lib/game/config"
import { RoadVisual, StreetcarLayer, StreetcarPieceVisual } from "./city-scene-transit"
import { connectedDirections, roadDirections } from "./road-intersections"
import { isStreetcarStop, isStreetcarTrack } from "@/lib/game/streetcars"
import { houseHeight, modelFor } from "./building-models"
import { festivalActive } from "@/lib/game/festival"
import { CAPITAL_REGION_ID } from "@/lib/game/lighting"
import { ConstructionScaffold, FinalStateBoundary, upgradeState } from "./construction-fx"
import { LANDSCAPE_REGION_IDS, profileForQuality, terrainForProfile, treeSpeciesForRegion, visibleTrees } from "./landscaping"
import {
  CameraRig,
  FestivalDecor,
  LandscapeTrees,
  MAX_ORBIT_DISTANCE,
  MAX_POLAR,
  MIN_ORBIT_DISTANCE,
  MIN_POLAR,
  ModelTrains,
  ModelVehicles,
  ParkDecor,
  PartInstances,
  ShoreBlend,
  RegionStyleParts,
  buildingAtTile,
  detectDoubleTap,
  treePlacementsFor,
  type CentreRequest,
} from "./city-scene-visuals"
import type { Tap } from "./camera-controller"
import { WATER_FEATURE_IDS, WaterFeature } from "./water-models"
import { RegionTerrain, type SceneRegion } from "./regional-props"
export type { SceneRegion }
import { EVOLUTION_STAGE_COUNT, evolutionParts, evolutionStage, modelForBuilding, type ModelPart } from "@/lib/game/models"
import { residentialDefinition } from "@/lib/game/residential.catalogue"

const LOT_COLORS: Record<BuildingDef["category"], string> = {
  housing: "#ecd3ac",
  resource: "#d8e7bf",
  commercial: "#efdfb9",
  industry: "#ecd7ac",
  utility: "#f0e4c2",
  service: "#dbe6f3",
  park: "#8fca67",
  storage: "#e3d4bc",
  road: "#9aa8b4",
}

export interface SceneTile {
  x: number
  y: number
}

interface Props {
  buildings: Building[]
  selectedId: string | null
  ghostTiles: SceneTile[] | null
  ghostOk: boolean
  /** Tiles that could legally hold the current placement — the buildable-zone glow. */
  placeTiles?: SceneTile[] | null
  now: number
  /** City time-of-day setting; drives ambient light, sun and sky (gap-closure Req 13.8). */
  timeOfDay?: TimeOfDaySetting
  coverage?: Coverage | null
  overlay?: NetKind | null
  ghostNet?: NetKind | null
  ghostRange?: number
  /** True while drag-painting roads — pointer drags report painted tiles. */
  painting?: boolean
  /** Unlocked plot ids; locked plots are drawn as overlays. Omit to draw none. */
  unlockedPlots?: readonly string[]
  vehicles?: Vehicle[]
  congestion?: Record<string, number>
  showTraffic?: boolean
  /** Planned road drag path (from planRoadPath) with blocked tiles. */
  roadPreview?: RoadPreview | null
  onPlotSelect?: (plotId: string) => void
  onBubbleTap?: (buildingId: string, complaint: Complaint) => void
  /** Pending Citizen_Deal ids anchored to each building (deal bubbles). */
  dealBubbles?: ReadonlyMap<string, readonly string[]>
  /** Tap on a deal bubble — opens the deals UI. */
  onDealTap?: (dealId: string) => void
  onTileClick: (tile: SceneTile) => void
  onTileHover: (tile: SceneTile | null) => void
  onTilePaint?: (tile: SceneTile) => void
  onTilePaintEnd?: () => void
  /** True in Visit_Mode: the own City's camera is saved on entry and restored on exit (Req 5.8). */
  visiting?: boolean
  /** Publishes the camera view-projection so the Visual_Effects overlay can align with buildings (Req 22). */
  publishProjection?: boolean
  /** Themed_Region terrain, palette and props for a Satellite_City (Req 10.7, 10.8). */
  region?: SceneRegion | null
  /** OMEGA state: Sky_Bridges and dispatched Emergency_Drones are drawn from it (Req 8.7). */
  omega?: CityState["omega"]
  /** Official_Region id of this city; drives tree species and terrain material (Req 21.1, 21.4). Defaults to the Capital_City. */
  regionId?: string
  /** Rail state: owned trains and their Train_Config (Req 20.5). */
  rail?: CityState["rail"]
}

/**
 * Test-only hook (Req 25): active only when a Playwright init script sets `window.__SIMCITY_E2E__`.
 * Exposes a camera setter and a rendered-frame counter; does nothing in normal play.
 */
function E2eHook() {
  const camera = useThree((s) => s.camera) as PerspectiveCamera
  const controls = useThree((s) => s.controls) as { target: Vector3; update: () => void } | null
  const frames = useRef(0)
  const enabled = typeof window !== "undefined" && !!(window as unknown as { __SIMCITY_E2E__?: boolean }).__SIMCITY_E2E__
  useFrame(() => {
    if (enabled) frames.current += 1
  })
  useEffect(() => {
    if (!enabled) return
    const api = {
      setCamera(position: [number, number, number], target: [number, number, number], fov: number) {
        camera.fov = fov
        camera.updateProjectionMatrix()
        camera.position.set(...position)
        if (controls) {
          controls.target.set(...target)
          controls.update()
        } else camera.lookAt(...target)
      },
      frames: () => frames.current,
    }
    ;(window as unknown as { __simcityE2E?: typeof api }).__simcityE2E = api
    return () => {
      delete (window as unknown as { __simcityE2E?: typeof api }).__simcityE2E
    }
  }, [enabled, camera, controls])
  return null
}
/** Saves the camera when Visit_Mode starts and restores it when Visit_Mode ends. */
function VisitCameraKeeper({ visiting }: { visiting: boolean }) {
  const camera = useThree((s) => s.camera)
  const controls = useThree((s) => s.controls) as { target: Vector3; update: () => void } | null
  const saved = useRef<{ position: Vector3; target: Vector3 } | null>(null)
  const was = useRef(false)
  useEffect(() => {
    if (visiting && !was.current) {
      saved.current = { position: camera.position.clone(), target: controls?.target.clone() ?? new Vector3() }
    } else if (!visiting && was.current && saved.current) {
      camera.position.copy(saved.current.position)
      if (controls) {
        controls.target.copy(saved.current.target)
        controls.update()
      }
      saved.current = null
    }
    was.current = visiting
  }, [visiting, camera, controls])
  return null
}

/** Publishes camera view-projection each frame for screen-space effect placement. */
function ProjectionPublisher() {
  const matrix = useMemo(() => new Matrix4(), [])
  useFrame(({ camera }) => {
    camera.updateMatrixWorld()
    matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    publishViewProjection(matrix.elements)
  })
  useEffect(() => () => publishViewProjection(null), [])
  return null
}

const HALF_W = GRID.width / 2
const HALF_H = GRID.height / 2
const SPAN = Math.max(GRID.width, GRID.height)
const BUILD_W = GRID.width - BUILD_MARGIN * 2
const BUILD_H = GRID.height - BUILD_MARGIN * 2

function worldX(tile: number) {
  return tile - (GRID.width - 1) / 2
}

function worldZ(tile: number) {
  return tile - (GRID.height - 1) / 2
}

function tileFromPoint(point: { x: number; z: number }): SceneTile | null {
  const x = Math.floor(point.x + HALF_W)
  const y = Math.floor(point.z + HALF_H)
  return x >= 0 && y >= 0 && x < GRID.width && y < GRID.height ? { x, y } : null
}

// Checkerboard ground: one texture tile covers GROUND_CELLS map cells, repeated
// across the whole grid — far cheaper than one mesh per tile.
const GROUND_CELLS = 8
const GROUND_PX = 8

function makeGroundTexture(): DataTexture {
  const size = GROUND_CELLS * GROUND_PX
  const data = new Uint8Array(size * size * 4)
  const even: [number, number, number] = [0xa6, 0xd7, 0x8d]
  const odd: [number, number, number] = [0x9f, 0xd1, 0x84]
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const c = (Math.floor(x / GROUND_PX) + Math.floor(y / GROUND_PX)) % 2 === 0 ? even : odd
      const i = (y * size + x) * 4
      data[i] = c[0]
      data[i + 1] = c[1]
      data[i + 2] = c[2]
      data[i + 3] = 255
    }
  }
  const tex = new DataTexture(data, size, size)
  tex.wrapS = tex.wrapT = RepeatWrapping
  tex.repeat.set(BUILD_W / GROUND_CELLS, BUILD_H / GROUND_CELLS)
  tex.colorSpace = SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

// ---------------------------------------------------------------------------
// per-type visuals

/** Roof height used to place region parts, matching the body heights used elsewhere in the scene. */
function visualHeight(b: Building, def: BuildingDef): number {
  if (def.category === "housing") return houseHeight(b)
  return def.id === "city_hall" ? 1.4 : 0.9
}

/** The distinct look for each building type, plus region style, park and festival detail. */
function BuildingVisual({ b, def, w, h, now, reducedMotion }: { b: Building; def: BuildingDef; w: number; h: number; now: number; reducedMotion: boolean }) {
  const under = b.status === "under_construction"
  const opacity = under ? 0.55 : b.connected ? 1 : 0.5
  if (WATER_FEATURE_IDS.has(def.id)) return <WaterFeature id={def.id} w={w} h={h} reducedMotion={reducedMotion} />
  const hand = modelFor(def.id)({ b, def, w, h })
  const height = visualHeight(b, def)
  const decor = (
    <>
      {!under && <RegionStyleParts buildingType={def.id} w={w} h={h} height={height} />}
      {(def.id === "park" || def.id === "plaza") && <ParkDecor kind={def.id === "plaza" ? "plaza" : "park"} buildingId={b.id} w={w} h={h} />}
      {def.seasonal && festivalActive(now) && <FestivalDecor w={w} h={h} />}
    </>
  )
  // Req 18.3: every catalogue building without a hand-tuned look gets a Procedural_Model.
  if (hand === null) {
    return (
      <>
        <ModelParts parts={modelForBuilding(def, b)} w={w} h={h} under={under} opacity={opacity} />
        {decor}
      </>
    )
  }
  if (def.category === "housing") {
    // Req 18.5: tier zones track completed Evolution_Stages directly; legacy
    // houses map their upgrade level onto the same 0..EVOLUTION_STAGE_COUNT-1 range.
    const zoneStageCount = b.tier !== undefined ? (residentialDefinition(b.tier)?.stages.length ?? 0) : 0
    const stageCap = zoneStageCount > 0 ? zoneStageCount : EVOLUTION_STAGE_COUNT
    const stage = Math.min(
      stageCap - 1,
      b.evolutionStage !== undefined ? Math.max(0, b.evolutionStage) : evolutionStage(b.level),
    )
    const extra = evolutionParts(stage, w, h, houseHeight(b), "#b5523b")
    return (
      <>
        {hand}
        <ModelParts parts={extra} w={w} h={h} under={under} opacity={opacity} />
        {decor}
      </>
    )
  }
  return (
    <>
      {hand}
      {decor}
    </>
  )
}

/** Renders Procedural_Model parts (code-generated primitives only). */
function ModelParts({ parts, w, h, under, opacity }: { parts: ModelPart[]; w: number; h: number; under: boolean; opacity: number }) {
  void w
  void h
  return (
    <>
      {parts.map((p, i) => (
        <mesh key={i} position={p.position} castShadow={!under} raycast={() => null}>
          {p.shape === "box" && <boxGeometry args={[p.size[0], p.size[1], p.size[2]]} />}
          {p.shape === "cylinder" && <cylinderGeometry args={[p.size[0], p.size[1], p.size[2], 10]} />}
          {p.shape === "cone" && <coneGeometry args={[p.size[0], p.size[1], p.size[2] ?? 4]} />}
          {p.shape === "sphere" && <sphereGeometry args={[p.size[0], 12, 8]} />}
          <meshStandardMaterial color={p.color} roughness={0.9} transparent={opacity < 1} opacity={opacity} />
        </mesh>
      ))}
    </>
  )
}

// ---------------------------------------------------------------------------
// coverage overlay helpers

const NET_COLORS: Record<NetKind, string> = {
  power: "#f4c542",
  water: "#4fa8e0",
  fire: "#e0654f",
  police: "#5b7fd6",
  clinic: "#e88bb0",
  school: "#8fd06a",
  sewage: "#8a6d3b",
  garbage: "#7d8a4a",
  transport: "#c58bd6",
  control: "#7c5cff",
}

function isConsumerOf(b: Building, def: BuildingDef, kind: NetKind): boolean {
  if (def.category === "road" || def.category === "park") return false
  if (kind === "power" || kind === "water") {
    if (def.category === "housing") return true
    return (def.needs?.[kind] ?? 0) > 0
  }
  return def.category === "housing"
}

function isProviderOf(b: Building, def: BuildingDef, kind: NetKind): boolean {
  if (kind === "power" || kind === "water") return (def.provides?.[kind] ?? 0) > 0
  return (serviceOf(def, kind)?.capacity ?? 0) > 0
}

function providerRange(def: BuildingDef, kind: NetKind): number {
  if (kind === "power" || kind === "water") return def.provides?.range ?? 0
  return serviceOf(def, kind)?.radius ?? 0
}

// Badge sprites (⚡/💧/🔥/👮/✚/🏫) drawn once to canvas textures.
const badgeCache = new Map<string, CanvasTexture>()
const BADGE_SYMBOL: Record<NetKind, string> = { power: "⚡", water: "💧", fire: "🔥", police: "👮", clinic: "✚", school: "🏫", sewage: "🚽", garbage: "🗑️", transport: "🚌", control: "🛰" }

function badgeTexture(kind: NetKind): CanvasTexture {
  const hit = badgeCache.get(kind)
  if (hit) return hit
  const size = 64
  const canvas = document.createElement("canvas")
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext("2d")!
  ctx.beginPath()
  ctx.arc(size / 2, size / 2, size / 2 - 4, 0, Math.PI * 2)
  ctx.fillStyle = "#ffffff"
  ctx.fill()
  ctx.lineWidth = 4
  ctx.strokeStyle = NET_COLORS[kind]
  ctx.stroke()
  ctx.font = "34px serif"
  ctx.textAlign = "center"
  ctx.textBaseline = "middle"
  ctx.fillText(BADGE_SYMBOL[kind], size / 2, size / 2 + 2)
  const tex = new CanvasTexture(canvas)
  tex.colorSpace = SRGBColorSpace
  badgeCache.set(kind, tex)
  return tex
}

// ---------------------------------------------------------------------------
// building mesh

const BuildingMesh = memo(function BuildingMesh({
  building,
  selected,
  coverage,
  overlay,
  now,
  reducedMotion,
  onBubbleTap,
  dealIds,
  onDealTap,
  dirMask,
}: {
  building: Building
  /** Connected-direction bitmask for road and streetcar pieces (Intersection shape input). */
  dirMask: number
  selected: boolean
  coverage: Coverage | null
  overlay: NetKind | null
  now: number
  reducedMotion: boolean
  onBubbleTap?: (buildingId: string, complaint: Complaint) => void
  dealIds?: readonly string[]
  onDealTap?: (dealId: string) => void
}) {
  const completedAt = useRef<number | null>(null)
  const wasUnder = useRef(building.status === "under_construction")
  const popRef = useRef<Group>(null)
  const nowUnder = building.status === "under_construction"
  if (wasUnder.current && !nowUnder) completedAt.current = performance.now()
  wasUnder.current = nowUnder
  // Upgrade animation (Req 22.3): the new level's model shows at once; the pulse lasts UPGRADE_ANIM_MS.
  const levelRef = useRef(building.level)
  const upgradedAt = useRef<number | null>(null)
  if (building.level > levelRef.current) upgradedAt.current = performance.now()
  levelRef.current = building.level
  // Req 31.4: completion animation, 1.5 s, skipped under reduced motion.
  useFrame(() => {
    const g = popRef.current
    if (!g) return
    const vis = constructionVisual(false, completedAt.current, performance.now(), reducedMotion)
    let k = vis.completion === null ? 1 : 1 + 0.12 * Math.sin(vis.completion * Math.PI)
    if (upgradedAt.current !== null) {
      const u = upgradeState(performance.now() - upgradedAt.current, building.level - 1, building.level, reducedMotion)
      if (u.done) upgradedAt.current = null
      else k *= u.scale
    }
    if (k === 1) {
      if (g.scale.y !== 1) g.scale.set(1, 1, 1)
      return
    }
    g.scale.set(k, k, k)
  })
  const def = BUILDING_BY_ID.get(building.type)
  if (!def) return null
  const swap = building.rotation === 1 || building.rotation === 3
  const w = swap ? def.height : def.width
  const h = swap ? def.width : def.height
  const cx = building.x + (w - 1) / 2
  const cy = building.y + (h - 1) / 2
  const under = building.status === "under_construction"

  // Construction progress drives the staged scaffold (Req 22.2); the final stage shows when the build time elapses.
  const durationMs = def.buildSeconds * 1000
  const elapsedMs = under && durationMs > 0 && building.endsAt !== null ? Math.max(0, durationMs - (building.endsAt - now)) : 0
  const scaffold = constructionVisual(under, null, 0, reducedMotion).scaffold

  const isRoad = def.category === "road"
  const bodyHeight = isRoad ? 0.1 : building.type === "city_hall" ? 1.4 : 0.9

  // coverage state for this building under the active overlay
  let coverageRing: "served" | "unserved" | null = null
  let badgeKind: NetKind | null = null
  let showRange = false
  let range = 0
  if (overlay && coverage && def.category !== "road") {
    if (isConsumerOf(building, def, overlay)) {
      if (coverage.served[overlay].has(building.id)) coverageRing = "served"
      else {
        coverageRing = "unserved"
        badgeKind = overlay
      }
    }
    if (isProviderOf(building, def, overlay)) {
      showRange = true
      range = providerRange(def, overlay)
    }
  }

  return (
    <group position={[worldX(cx), 0, worldZ(cy)]}>
      {/* Exact footprint pad — building art stays inset, but lot edges meet. */}
      <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
        <planeGeometry args={[w, h]} />
        <meshBasicMaterial color={LOT_COLORS[def.category]} transparent opacity={under ? 0.35 : 0.55} depthWrite={false} />
      </mesh>
      {/* construction: crane over the staged scaffold */}
      {scaffold && !isRoad && (
        <group>
          <mesh position={[w * 0.35, bodyHeight * 0.9, -h * 0.35]} raycast={() => null}>
            <boxGeometry args={[0.07, bodyHeight * 1.8, 0.07]} />
            <meshBasicMaterial color="#e0a526" />
          </mesh>
          <mesh position={[w * 0.1, bodyHeight * 1.75, -h * 0.35]} raycast={() => null}>
            <boxGeometry args={[w * 0.6, 0.06, 0.06]} />
            <meshBasicMaterial color="#e0a526" />
          </mesh>
        </group>
      )}
      <group ref={popRef}>
        {def.category === "road" && def.id !== "roundabout" ? (
          <RoadVisual typeId={def.id} w={w} h={h} mask={dirMask} under={under} opacity={under ? 0.55 : building.connected ? 1 : 0.5} />
        ) : isStreetcarStop(building) || isStreetcarTrack(building) ? (
          <StreetcarPieceVisual kind={isStreetcarStop(building) ? "stop" : "track"} w={w} h={h} mask={dirMask} under={under} opacity={under ? 0.55 : building.connected ? 1 : 0.5} />
        ) : under ? (
          // Req 22.9: if the construction visual cannot render, show the final state; game state is untouched.
          <FinalStateBoundary fallback={<BuildingVisual b={building} def={def} w={w} h={h} now={now} reducedMotion={reducedMotion} />}>
            <ConstructionScaffold width={w} depth={h} height={bodyHeight} elapsedMs={elapsedMs} durationMs={durationMs} reducedMotion={reducedMotion} />
          </FinalStateBoundary>
        ) : (
          <FinalStateBoundary fallback={null}>
            <BuildingVisual b={building} def={def} w={w} h={h} now={now} reducedMotion={reducedMotion} />
          </FinalStateBoundary>
        )}
      </group>
      {building.abandoned && <AbandonedMarker w={w} h={h} height={bodyHeight} />}
      {def.category === "housing" && <OpinionBubbles zone={building} height={bodyHeight + 0.9} onTap={onBubbleTap} />}
      {dealIds && dealIds.length > 0 && <DealBubbles dealIds={dealIds} height={bodyHeight + 1.5} onTap={onDealTap} />}
      {selected && (
        <mesh position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
          <ringGeometry args={[Math.max(w, h) * 0.55, Math.max(w, h) * 0.65, 28]} />
          <meshBasicMaterial color="#ffe37e" transparent opacity={0.95} />
        </mesh>
      )}
      {coverageRing && (
        <mesh position={[0, 0.045, 0]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
          <ringGeometry args={[Math.max(w, h) * 0.6, Math.max(w, h) * 0.72, 28]} />
          <meshBasicMaterial color={coverageRing === "served" ? "#37d67a" : "#e0654f"} transparent opacity={0.9} />
        </mesh>
      )}
      {showRange && range > 0 && (
        <mesh position={[0, 0.06, 0]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
          <ringGeometry args={[range - 0.22, range, 48]} />
          <meshBasicMaterial color={NET_COLORS[overlay!]} transparent opacity={0.3} side={2} depthWrite={false} />
        </mesh>
      )}
      {badgeKind && (
        <sprite position={[0, bodyHeight + 0.55, 0]} scale={[0.7, 0.7, 1]} raycast={() => null}>
          <spriteMaterial map={badgeTexture(badgeKind)} transparent depthWrite={false} />
        </sprite>
      )}
    </group>
  )
})

// ---------------------------------------------------------------------------
// wild border: scattered trees on the unbuildable margin cells

function hash2(x: number, y: number): number {
  let h = (x * 374761393 + y * 668265263) >>> 0
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0
  return (h ^ (h >>> 16)) >>> 0
}

interface TreeSpot {
  x: number
  z: number
  scale: number
  rot: number
  tone: number
  /** Deterministic hash, used to pick a species and size variant. */
  h: number
}

function borderTrees(): TreeSpot[] {
  const spots: TreeSpot[] = []
  for (let x = 0; x < GRID.width; x++) {
    for (let y = 0; y < GRID.height; y++) {
      if (inBuildable(x, y)) continue
      const h = hash2(x, y)
      if (h % 3 !== 0) continue
      spots.push({
        x: worldX(x) + (((h >>> 8) % 100) / 100 - 0.5) * 0.7,
        z: worldZ(y) + (((h >>> 18) % 100) / 100 - 0.5) * 0.7,
        scale: 0.65 + ((h >>> 4) % 60) / 100,
        rot: ((h >>> 24) % 628) / 100,
        tone: (h >>> 12) % 3,
        h,
      })
    }
  }
  return spots
}

const TREE_GREENS = ["#3e7d3c", "#4c8a45", "#35703a"]
const treeColor = new Color()

function BorderTrees({ spots }: { spots: TreeSpot[] }) {
  const trunkRef = useRef<InstancedMesh>(null)
  const canopyRef = useRef<InstancedMesh>(null)

  useLayoutEffect(() => {
    const m = new Matrix4()
    const o = new Object3D()
    const trunkScale = new Matrix4()
    spots.forEach((t, i) => {
      o.position.set(t.x, 0.3 * t.scale, t.z)
      o.rotation.set(0, t.rot, 0)
      o.scale.setScalar(t.scale)
      o.updateMatrix()
      trunkRef.current?.setMatrixAt(i, m.copy(o.matrix).multiply(trunkScale.makeScale(1, 0.55, 1)))
      canopyRef.current?.setMatrixAt(i, o.matrix)
      canopyRef.current?.setColorAt(i, treeColor.set(TREE_GREENS[t.tone]))
    })
    if (trunkRef.current) trunkRef.current.instanceMatrix.needsUpdate = true
    if (canopyRef.current) {
      canopyRef.current.instanceMatrix.needsUpdate = true
      if (canopyRef.current.instanceColor) canopyRef.current.instanceColor.needsUpdate = true
    }
  }, [spots])

  return (
    <group>
      <instancedMesh ref={trunkRef} args={[undefined, undefined, spots.length]} castShadow raycast={() => null}>
        <cylinderGeometry args={[0.07, 0.1, 0.55, 6]} />
        <meshStandardMaterial color="#6d4c2f" roughness={1} />
      </instancedMesh>
      <instancedMesh ref={canopyRef} args={[undefined, undefined, spots.length]} castShadow raycast={() => null}>
        <coneGeometry args={[0.34, 0.95, 7]} />
        <meshStandardMaterial color="#ffffff" roughness={1} />
      </instancedMesh>
    </group>
  )
}

// Translucent quads marking every tile a placement could legally cover.
function PlacementZone({ tiles }: { tiles: SceneTile[] }) {
  const ref = useRef<InstancedMesh>(null)
  useLayoutEffect(() => {
    const m = new Matrix4()
    const o = new Object3D()
    o.rotation.x = -Math.PI / 2
    tiles.forEach((t, i) => {
      o.position.set(worldX(t.x), 0.05, worldZ(t.y))
      o.scale.setScalar(1.02)
      o.updateMatrix()
      ref.current?.setMatrixAt(i, m.copy(o.matrix))
    })
    if (ref.current) {
      ref.current.instanceMatrix.needsUpdate = true
      ref.current.computeBoundingSphere()
    }
  }, [tiles])
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, tiles.length]} raycast={() => null} frustumCulled={false}>
      <planeGeometry args={[1, 1]} />
      <meshBasicMaterial color="#5fd08a" transparent opacity={0.22} depthWrite={false} />
    </instancedMesh>
  )
}


// ---------------------------------------------------------------------------
// scene

export default function CityScene3D({
  buildings,
  selectedId,
  ghostTiles,
  ghostOk,
  placeTiles = null,
  now,
  timeOfDay,
  coverage = null,
  overlay = null,
  ghostNet = null,
  ghostRange = 0,
  painting = false,
  unlockedPlots,
  vehicles = [],
  congestion = {},
  showTraffic = false,
  roadPreview = null,
  onPlotSelect,
  onBubbleTap,
  dealBubbles,
  onDealTap,
  onTileClick,
  onTileHover,
  onTilePaint,
  onTilePaintEnd,
  visiting = false,
  publishProjection = false,
  region = null,
  omega,
  regionId,
  rail,
}: Props) {
  const groundTexture = useMemo(makeGroundTexture, [])
  const light = lightingAt(timeOfDay, now)
  const sunLen = Math.hypot(...light.sunDirection) || 1
  const sunPosition = light.sunDirection.map((c) => (c / sunLen) * SPAN * 0.8) as [number, number, number]
  const reducedMotion = useReducedMotion()
  const [quality, setQuality] = useState(0)
  useEffect(() => () => groundTexture.dispose(), [groundTexture])
  const trees = useMemo(borderTrees, [])
  const effectiveRegionId = regionId ?? CAPITAL_REGION_ID
  const profile = profileForQuality(quality)
  const officialRegion = LANDSCAPE_REGION_IDS.includes(effectiveRegionId)
  // Req 21.1: region species and 3 size variants; the Capital_City and themed regions keep the generic border trees.
  const speciesIds = useMemo(() => (region || !officialRegion ? [] : treeSpeciesForRegion(effectiveRegionId).map((sp) => sp.id)), [region, officialRegion, effectiveRegionId])
  const treePlacements = useMemo(() => treePlacementsFor(trees, speciesIds), [trees, speciesIds])
  const drawnTrees = useMemo(() => visibleTrees(treePlacements, profile), [treePlacements, profile])
  const treeRot = useCallback((id: string) => trees[Number(id.slice(5))]?.rot ?? 0, [trees])
  // Req 21.4: regional terrain material; an unavailable one falls back to the placeholder material (Req 21.7).
  const terrain = terrainForProfile(effectiveRegionId, profile)
  const wantsRegionTerrain = officialRegion || (effectiveRegionId !== CAPITAL_REGION_ID && !region)
  const apronColor = region?.palette.ground ?? (wantsRegionTerrain ? terrain.material.ground : "#6b9a60")
  const patches = useMemo(() => (wantsRegionTerrain && terrain.material.detailLayer ? trees.map((t) => ({ x: t.x + 0.4, y: -0.005, z: t.z - 0.3, rot: t.rot, scale: 0.8 + t.scale })) : []), [wantsRegionTerrain, terrain.material.detailLayer, trees])
  const patchParts = useMemo(() => [{ shape: "box" as const, size: [1.6, 0.01, 1.1] as [number, number, number], position: [0, 0, 0] as [number, number, number], color: terrain.material.patch }], [terrain.material.patch])
  const [centreRequest, setCentreRequest] = useState<CentreRequest | null>(null)
  const lastTap = useRef<Tap | null>(null)
  const centreSeq = useRef(0)
  const pointerDown = useRef<{ x: number; y: number } | null>(null)
  const paintEndRef = useRef(onTilePaintEnd)
  paintEndRef.current = onTilePaintEnd

  // A paint stroke ends on any pointer release, even off the canvas.
  useEffect(() => {
    if (!painting) return
    const up = () => paintEndRef.current?.()
    window.addEventListener("pointerup", up)
    return () => window.removeEventListener("pointerup", up)
  }, [painting])

  const handleMove = (event: ThreeEvent<PointerEvent>) => {
    const tile = tileFromPoint(event.point)
    onTileHover(tile)
    if (painting && tile && (event.nativeEvent.buttons & 1) !== 0) onTilePaint?.(tile)
  }

  const handleDown = (event: ThreeEvent<PointerEvent>) => {
    pointerDown.current = { x: event.nativeEvent.clientX, y: event.nativeEvent.clientY }
    if (painting && event.button === 0) {
      const tile = tileFromPoint(event.point)
      if (tile) onTilePaint?.(tile)
    }
  }

  const handleClick = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation()
    // Ignore the click that ends a camera pan/rotate drag.
    const down = pointerDown.current
    pointerDown.current = null
    if (down) {
      const dx = event.nativeEvent.clientX - down.x
      const dy = event.nativeEvent.clientY - down.y
      if (!isTap(dx, dy)) return
    }
    const tile = tileFromPoint(event.point)
    if (tile) {
      onTileClick(tile)
      // Req 24.5: two taps on the same building within 300 ms and 24 px centre the camera on it.
      const tap: Tap = { point: { x: event.nativeEvent.clientX, y: event.nativeEvent.clientY }, timeMs: performance.now(), buildingId: buildingAtTile(buildings, tile)?.id ?? null }
      const centre = detectDoubleTap(lastTap.current, tap, buildings)
      lastTap.current = centre ? null : tap
      if (centre) setCentreRequest({ x: centre.x, z: centre.z, seq: ++centreSeq.current })
    }
  }

  // ghost provider range preview
  const ghostCenter = useMemo(() => {
    if (!ghostTiles?.length || !ghostNet || ghostRange <= 0) return null
    const xs = ghostTiles.map((t) => t.x)
    const ys = ghostTiles.map((t) => t.y)
    return {
      x: worldX((Math.min(...xs) + Math.max(...xs)) / 2 + 0.5 - 0.5),
      z: worldZ((Math.min(...ys) + Math.max(...ys)) / 2 + 0.5 - 0.5),
    }
  }, [ghostTiles, ghostNet, ghostRange])

  // Recomputed from the full building list, so an upgraded road and its neighbours redraw in the same render (Req 20.7).
  const dirMasks = useMemo(() => {
    const masks = roadDirections(buildings)
    for (const [id, m] of connectedDirections(buildings, (b) => isStreetcarStop(b) || isStreetcarTrack(b))) masks.set(id, m)
    return masks
  }, [buildings])

  return (
    <Canvas
      shadows={effectsEnabled(quality) ? "percentage" : false}
      dpr={[1, 1.75]}
      camera={{ position: [SPAN * 0.58, SPAN * 0.56, SPAN * 0.58], fov: 40, near: 0.5, far: SPAN * 8 }}
      gl={{ antialias: true }}
      style={{ background: light.skyColor }}
    >
      <QualityGovernor onLevel={setQuality} />
      <VisitCameraKeeper visiting={visiting} />
      <E2eHook />
      {publishProjection && <ProjectionPublisher />}
      <ambientLight intensity={light.ambientIntensity} color={light.ambientColor} />
      <directionalLight
        position={sunPosition}
        intensity={light.sunIntensity}
        color={light.sunColor}
        castShadow
        shadow-camera-left={-SPAN}
        shadow-camera-right={SPAN}
        shadow-camera-top={SPAN}
        shadow-camera-bottom={-SPAN}
        shadow-camera-near={1}
        shadow-camera-far={SPAN * 2}
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
      />
      <directionalLight position={[-SPAN * 0.3, SPAN * 0.4, -SPAN * 0.3]} intensity={0.25} />
      {/* wild terrain apron around the grid — the margin ring shows through */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]} raycast={() => null}>
        <planeGeometry args={[GRID.width + 2 * BUILD_MARGIN, GRID.height + 2 * BUILD_MARGIN]} />
        <meshStandardMaterial color={apronColor} roughness={terrain.material.roughness} />
      </mesh>
      {region && <RegionTerrain region={region} reducedMotion={reducedMotion} />}
      {/* darker treeline strip marking the edge of the buildable area */}
      {[
        [0, -(BUILD_H / 2) - 0.3, BUILD_W + 0.7, 0.6],
        [0, BUILD_H / 2 + 0.3, BUILD_W + 0.7, 0.6],
        [-(BUILD_W / 2) - 0.3, 0, 0.6, BUILD_H + 0.7],
        [BUILD_W / 2 + 0.3, 0, 0.6, BUILD_H + 0.7],
      ].map(([x, z, w, d], i) => (
        <mesh key={i} position={[x, 0.008, z]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
          <planeGeometry args={[w, d]} />
          <meshBasicMaterial color="#59854c" transparent opacity={0.9} depthWrite={false} />
        </mesh>
      ))}
      {patches.length > 0 && <PartInstances parts={patchParts} placements={patches} />}
      {speciesIds.length > 0 ? <LandscapeTrees placements={drawnTrees} rotOf={treeRot} /> : <BorderTrees spots={trees} />}
      <ShoreBlend buildings={buildings} />
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.012, 0]}
        onClick={handleClick}
        onPointerDown={handleDown}
        onPointerMove={handleMove}
        onPointerLeave={() => onTileHover(null)}
      >
        <planeGeometry args={[BUILD_W, BUILD_H]} />
        <meshStandardMaterial map={groundTexture} roughness={1} />
      </mesh>
      {ghostCenter && ghostNet && (
        <mesh position={[ghostCenter.x, 0.07, ghostCenter.z]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
          <ringGeometry args={[ghostRange - 0.22, ghostRange, 48]} />
          <meshBasicMaterial color={NET_COLORS[ghostNet]} transparent opacity={0.3} side={2} depthWrite={false} />
        </mesh>
      )}
      {placeTiles && placeTiles.length > 0 && <PlacementZone tiles={placeTiles} />}
      {ghostTiles?.map((tile) => (
        <mesh key={`footprint-${tile.x}-${tile.y}`} position={[worldX(tile.x), 0.04, worldZ(tile.y)]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
          <planeGeometry args={[1.04, 1.04]} />
          <meshBasicMaterial color={ghostOk ? "#55bd72" : "#e07856"} transparent opacity={0.3} depthWrite={false} />
        </mesh>
      ))}
      {buildings.map((building) => (
        <BuildingMesh key={building.id} building={building} selected={building.id === selectedId} dirMask={dirMasks.get(building.id) ?? 0} coverage={coverage} overlay={overlay} now={now} reducedMotion={reducedMotion} onBubbleTap={onBubbleTap} dealIds={dealBubbles?.get(building.id)} onDealTap={onDealTap} />
      ))}
      <NightBloom buildings={buildings} timeOfDay={timeOfDay} now={now} reducedMotion={reducedMotion} />
      <StreetcarLayer buildings={buildings} reducedMotion={reducedMotion} />
      <ModelTrains buildings={buildings} rail={rail} now={now} reducedMotion={reducedMotion} isNight={light.nightLights} />
      {omega && <OmegaServicesLayer buildings={buildings} omega={omega} now={now} />}
      {overlay && coverage && <ServiceCoverageOverlay buildings={buildings} coverage={coverage} net={overlay} />}
      <VuDisasterEffects buildings={buildings} />
      {unlockedPlots && <LockedPlots unlockedPlots={unlockedPlots} onSelect={onPlotSelect} />}
      {showTraffic && <CongestionHeatOverlay buildings={buildings} congestion={congestion} />}
      {showTraffic && <ModelVehicles buildings={buildings} vehicles={vehicles} congestion={congestion} level={quality} reducedMotion={reducedMotion} isNight={light.nightLights} />}
      {roadPreview && roadPreview.tiles.length > 0 && <RoadPreviewOverlay preview={roadPreview} />}
      <OrbitControls
        makeDefault
        enablePan={!painting}
        mouseButtons={{ LEFT: MOUSE.PAN, MIDDLE: MOUSE.DOLLY, RIGHT: MOUSE.ROTATE }}
        touches={{ ONE: TOUCH.PAN, TWO: TOUCH.DOLLY_ROTATE }}
        minDistance={MIN_ORBIT_DISTANCE}
        maxDistance={MAX_ORBIT_DISTANCE}
        minPolarAngle={MIN_POLAR}
        maxPolarAngle={MAX_POLAR}
      />
      <CameraRig centreRequest={centreRequest} reducedMotion={reducedMotion} />
    </Canvas>
  )
}
