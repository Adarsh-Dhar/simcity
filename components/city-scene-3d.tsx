"use client"

import { lightingAt, type TimeOfDaySetting } from "@/lib/game/lighting"
import { NightBloom } from "./night-bloom"
import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber"
import { OrbitControls } from "@react-three/drei"
import { CanvasTexture, Color, Vector3, DataTexture, MOUSE, Matrix4, Object3D, RepeatWrapping, SRGBColorSpace, TOUCH, type Group, type InstancedMesh, type Mesh } from "three"
import { isTap } from "./layout-logic"
import { publishViewProjection } from "./effect-projection"
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { BUILDING_BY_ID, BUILD_MARGIN, GRID, type NetKind, type RegionMapLayout } from "@/lib/game/config"
import { inBuildable } from "@/lib/game/engine"
import type { Coverage } from "@/lib/game/coverage"
import type { Building, Complaint } from "@/lib/game/types"
import type { Vehicle } from "@/lib/game/vehicles"
import { AbandonedMarker, LockedPlots, OpinionBubbles, QualityGovernor, RoadPreviewOverlay, ServiceCoverageOverlay, RouteVehicles, CongestionHeatOverlay, VuDisasterEffects, useReducedMotion, type RoadPreview } from "./city-scene-overlays"
import { COMPLETION_ANIMATION_MS, constructionVisual, effectsEnabled, variantForBuilding } from "@/lib/game/visuals"
import type { BuildingDef } from "@/lib/game/config"
import { RoadVisual, StreetcarLayer, StreetcarPieceVisual, TrainLayer } from "./city-scene-transit"
import { connectedDirections, roadDirections } from "./road-intersections"
import { isStreetcarStop, isStreetcarTrack } from "@/lib/game/streetcars"
import { houseHeight, modelFor } from "./building-models"
import { WATER_FEATURE_IDS, WaterFeature } from "./water-models"
import { RegionTerrain, type SceneRegion } from "./regional-props"
export type { SceneRegion }
import { evolutionParts, evolutionStage, modelForBuilding, type ModelPart } from "@/lib/game/models"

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

/** The distinct look for each building type. */
function BuildingVisual({ b, def, w, h }: { b: Building; def: BuildingDef; w: number; h: number }) {
  const under = b.status === "under_construction"
  const opacity = under ? 0.55 : b.connected ? 1 : 0.5
  if (WATER_FEATURE_IDS.has(def.id)) return <WaterFeature id={def.id} w={w} h={h} />
  const hand = modelFor(def.id)({ b, def, w, h })
  // Req 18.3: every catalogue building without a hand-tuned look gets a Procedural_Model.
  if (hand === null) return <ModelParts parts={modelForBuilding(def, b)} w={w} h={h} under={under} opacity={opacity} />
  if (def.category === "housing") {
    // Req 18.5: the Evolution_Stage follows the upgrade level.
    const extra = evolutionParts(evolutionStage(b.level), w, h, houseHeight(b), "#b5523b")
    return (
      <>
        {hand}
        <ModelParts parts={extra} w={w} h={h} under={under} opacity={opacity} />
      </>
    )
  }
  return <>{hand}</>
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
  return def.service?.kind === kind && (def.service.capacity ?? 0) > 0
}

function providerRange(def: BuildingDef, kind: NetKind): number {
  if (kind === "power" || kind === "water") return def.provides?.range ?? 0
  return def.service?.kind === kind ? def.service.radius : 0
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
}) {
  const completedAt = useRef<number | null>(null)
  const wasUnder = useRef(building.status === "under_construction")
  const popRef = useRef<Group>(null)
  const nowUnder = building.status === "under_construction"
  if (wasUnder.current && !nowUnder) completedAt.current = performance.now()
  wasUnder.current = nowUnder
  // Req 31.4: completion animation, 1.5 s, skipped under reduced motion.
  useFrame(() => {
    const g = popRef.current
    if (!g) return
    const vis = constructionVisual(false, completedAt.current, performance.now(), reducedMotion)
    if (vis.completion === null) {
      if (g.scale.y !== 1) g.scale.set(1, 1, 1)
      return
    }
    const k = 1 + 0.12 * Math.sin(vis.completion * Math.PI)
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

  // Construction progress drives the rise animation (0 -> fully built).
  const progress =
    under && def.buildSeconds > 0 && building.endsAt !== null
      ? reducedMotion
        ? 0.5 // static construction image (Req 31.7)
        : Math.max(0.06, Math.min(1, 1 - (building.endsAt - now) / (def.buildSeconds * 1000)))
      : 1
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
      {/* construction: scaffold + rising body */}
      {scaffold && (
        <group>
          <mesh position={[0, bodyHeight * 0.6, 0]} raycast={() => null}>
            <boxGeometry args={[Math.max(0.9, w * 0.98), bodyHeight * 1.15, Math.max(0.9, h * 0.98)]} />
            <meshBasicMaterial color="#c9a97e" wireframe transparent opacity={0.5} />
          </mesh>
          {/* crane mast + jib */}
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
        <group scale={[1, under ? progress : 1, 1]}>
          {def.category === "road" && def.id !== "roundabout" ? (
            <RoadVisual typeId={def.id} w={w} h={h} mask={dirMask} under={under} opacity={under ? 0.55 : building.connected ? 1 : 0.5} />
          ) : isStreetcarStop(building) || isStreetcarTrack(building) ? (
            <StreetcarPieceVisual kind={isStreetcarStop(building) ? "stop" : "track"} w={w} h={h} mask={dirMask} under={under} opacity={under ? 0.55 : building.connected ? 1 : 0.5} />
          ) : (
            <BuildingVisual b={building} def={def} w={w} h={h} />
          )}
        </group>
      </group>
      {building.abandoned && <AbandonedMarker w={w} h={h} height={bodyHeight} />}
      {def.category === "housing" && <OpinionBubbles zone={building} height={bodyHeight + 0.9} onTap={onBubbleTap} />}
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
  onTileClick,
  onTileHover,
  onTilePaint,
  onTilePaintEnd,
  visiting = false,
  publishProjection = false,
  region = null,
}: Props) {
  const groundTexture = useMemo(makeGroundTexture, [])
  const light = lightingAt(timeOfDay, now)
  const sunLen = Math.hypot(...light.sunDirection) || 1
  const sunPosition = light.sunDirection.map((c) => (c / sunLen) * SPAN * 0.8) as [number, number, number]
  const reducedMotion = useReducedMotion()
  const [quality, setQuality] = useState(0)
  useEffect(() => () => groundTexture.dispose(), [groundTexture])
  const trees = useMemo(borderTrees, [])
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
    if (tile) onTileClick(tile)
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
        <meshStandardMaterial color={region?.palette.ground ?? "#6b9a60"} roughness={1} />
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
      <BorderTrees spots={trees} />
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
        <BuildingMesh key={building.id} building={building} selected={building.id === selectedId} dirMask={dirMasks.get(building.id) ?? 0} coverage={coverage} overlay={overlay} now={now} reducedMotion={reducedMotion} onBubbleTap={onBubbleTap} />
      ))}
      <NightBloom buildings={buildings} timeOfDay={timeOfDay} now={now} reducedMotion={reducedMotion} />
      <StreetcarLayer buildings={buildings} reducedMotion={reducedMotion} />
      <TrainLayer buildings={buildings} reducedMotion={reducedMotion} />
      {overlay && coverage && <ServiceCoverageOverlay buildings={buildings} coverage={coverage} net={overlay} />}
      <VuDisasterEffects buildings={buildings} />
      {unlockedPlots && <LockedPlots unlockedPlots={unlockedPlots} onSelect={onPlotSelect} />}
      {showTraffic && <CongestionHeatOverlay buildings={buildings} congestion={congestion} />}
      {showTraffic && <RouteVehicles buildings={buildings} vehicles={vehicles} congestion={congestion} level={quality} reducedMotion={reducedMotion} />}
      {roadPreview && roadPreview.tiles.length > 0 && <RoadPreviewOverlay preview={roadPreview} />}
      <OrbitControls
        makeDefault
        enablePan={!painting}
        mouseButtons={{ LEFT: MOUSE.PAN, MIDDLE: MOUSE.DOLLY, RIGHT: MOUSE.ROTATE }}
        touches={{ ONE: TOUCH.PAN, TWO: TOUCH.DOLLY_ROTATE }}
        minDistance={SPAN * 0.12}
        maxDistance={SPAN * 2.4}
        maxPolarAngle={Math.PI / 2.8}
      />
    </Canvas>
  )
}
