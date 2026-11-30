"use client"
import { useFrame, type ThreeEvent } from "@react-three/fiber"
import { CanvasTexture, Color, Matrix4, Object3D, SRGBColorSpace, type InstancedMesh } from "three"
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { BUILDING_BY_ID, COMPLAINT_TYPES, GRID, PLOTS, PLOT_SIZE, VEHICLES } from "@/lib/game/config"
import type { NetKind } from "@/lib/game/config"
import type { Coverage } from "@/lib/game/coverage"
import { isPlotUnlocked } from "@/lib/game/plots"
import { visibleComplaints } from "@/lib/game/complaints"
import type { Building, Complaint, ComplaintType } from "@/lib/game/types"
import { vehiclePositionAt, type Vehicle } from "@/lib/game/vehicles"
import { DISASTER_BY_ID } from "@/lib/game/vu.catalogue"
import {
  FPS_CHECK_INTERVAL_MS,
  INITIAL_GOVERNOR,
  governorStep,
  scaledVehicleCap,
  type GovernorState,
} from "@/lib/game/visuals"

/** True when the OS requests reduced motion (Req 31.7). Updates live. */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false)
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)")
    setReduced(mq.matches)
    const on = (e: MediaQueryListEvent) => setReduced(e.matches)
    mq.addEventListener("change", on)
    return () => mq.removeEventListener("change", on)
  }, [])
  return reduced
}

/** Measures fps, evaluates it every 1 s and reports the quality level (Req 31.6). Render inside <Canvas>. */
export function QualityGovernor({ onLevel }: { onLevel: (level: number) => void }) {
  const frames = useRef(0)
  const last = useRef(0)
  const state = useRef<GovernorState>(INITIAL_GOVERNOR)
  useFrame(() => {
    const t = performance.now()
    if (last.current === 0) last.current = t
    frames.current++
    const dt = t - last.current
    if (dt < FPS_CHECK_INTERVAL_MS) return
    const next = governorStep(state.current, (frames.current * 1000) / dt)
    frames.current = 0
    last.current = t
    if (next.level !== state.current.level) onLevel(next.level)
    state.current = next
  })
  return null
}

export interface RoadPreview {
  tiles: { x: number; y: number }[]
  /** Parallel to `tiles`: true when that 2x2 road piece can't be placed. */
  blocked: boolean[]
}

const worldX = (tile: number) => tile - (GRID.width - 1) / 2
const worldZ = (tile: number) => tile - (GRID.height - 1) / 2

// ---------------------------------------------------------------------------
// locked plots (Req 1.3)
export function LockedPlots({ unlockedPlots, onSelect }: { unlockedPlots: readonly string[]; onSelect?: (plotId: string) => void }) {
  const locked = PLOTS.filter((p) => !isPlotUnlocked({ unlockedPlots: [...unlockedPlots] }, p.id))
  return (
    <group>
      {locked.map((p) => (
        <mesh
          key={p.id}
          position={[worldX(p.gx * PLOT_SIZE + (PLOT_SIZE - 1) / 2), 0.09, worldZ(p.gy * PLOT_SIZE + (PLOT_SIZE - 1) / 2)]}
          rotation={[-Math.PI / 2, 0, 0]}
          raycast={onSelect ? undefined : () => null}
          onClick={
            onSelect
              ? (e: ThreeEvent<MouseEvent>) => {
                  e.stopPropagation()
                  onSelect(p.id)
                }
              : undefined
          }
        >
          <planeGeometry args={[PLOT_SIZE - 0.1, PLOT_SIZE - 0.1]} />
          <meshBasicMaterial color="#3b4652" transparent opacity={0.55} depthWrite={false} />
        </mesh>
      ))}
    </group>
  )
}

// ---------------------------------------------------------------------------
// Opinion_Bubble billboards (Req 8.4, 8.9, 8.10)
const bubbleCache = new Map<ComplaintType, CanvasTexture>()
function bubbleTexture(type: ComplaintType): CanvasTexture {
  const hit = bubbleCache.get(type)
  if (hit) return hit
  const size = 96
  const canvas = document.createElement("canvas")
  canvas.width = canvas.height = size
  const ctx = canvas.getContext("2d")!
  ctx.beginPath()
  ctx.arc(size / 2, size / 2 - 4, size / 2 - 6, 0, Math.PI * 2)
  ctx.moveTo(size / 2 - 8, size - 12)
  ctx.lineTo(size / 2, size - 2)
  ctx.lineTo(size / 2 + 8, size - 12)
  ctx.fillStyle = "#ffffff"
  ctx.fill()
  ctx.lineWidth = 4
  ctx.strokeStyle = "#e0654f"
  ctx.stroke()
  ctx.font = "44px serif"
  ctx.textAlign = "center"
  ctx.textBaseline = "middle"
  ctx.fillText(COMPLAINT_TYPES[type].icon, size / 2, size / 2 - 4)
  const tex = new CanvasTexture(canvas)
  tex.colorSpace = SRGBColorSpace
  bubbleCache.set(type, tex)
  return tex
}

/** Bubbles for one zone: oldest first, capped, and none while abandoned. */
export const OpinionBubbles = memo(function OpinionBubbles({
  zone,
  height,
  onTap,
}: {
  zone: Building
  height: number
  onTap?: (buildingId: string, complaint: Complaint) => void
}) {
  const bubbles = visibleComplaints(zone)
  if (bubbles.length === 0) return null
  const spacing = 0.62
  return (
    <group position={[0, height, 0]}>
      {bubbles.map((c, i) => (
        <sprite
          key={c.id}
          position={[(i - (bubbles.length - 1) / 2) * spacing, 0, 0]}
          scale={[0.58, 0.58, 1]}
          raycast={onTap ? undefined : () => null}
          onClick={
            onTap
              ? (e: ThreeEvent<MouseEvent>) => {
                  e.stopPropagation()
                  onTap(zone.id, c)
                }
              : undefined
          }
        >
          <spriteMaterial map={bubbleTexture(c.type)} transparent depthWrite={false} />
        </sprite>
      ))}
    </group>
  )
})

// ---------------------------------------------------------------------------
// abandoned zone state (Req 9.5)
// ---------------------------------------------------------------------------
// Citizen_Deal bubbles (BuildIt parity): pending offers float over the
// commercial buildings they are anchored to. Tapping opens the deals panel.

let dealBubbleTex: CanvasTexture | null = null
function dealBubbleTexture(): CanvasTexture {
  if (dealBubbleTex) return dealBubbleTex
  const size = 96
  const canvas = document.createElement("canvas")
  canvas.width = canvas.height = size
  const ctx = canvas.getContext("2d")!
  ctx.beginPath()
  ctx.arc(size / 2, size / 2 - 4, size / 2 - 6, 0, Math.PI * 2)
  ctx.moveTo(size / 2 - 8, size - 12)
  ctx.lineTo(size / 2, size - 2)
  ctx.lineTo(size / 2 + 8, size - 12)
  ctx.fillStyle = "#fff6d8"
  ctx.fill()
  ctx.lineWidth = 4
  ctx.strokeStyle = "#d9a521"
  ctx.stroke()
  ctx.font = "44px serif"
  ctx.textAlign = "center"
  ctx.textBaseline = "middle"
  ctx.fillText("💬", size / 2, size / 2 - 4)
  const tex = new CanvasTexture(canvas)
  tex.colorSpace = SRGBColorSpace
  dealBubbleTex = tex
  return tex
}

/** Floating deal bubbles anchored to one building; each bubble is one pending Citizen_Deal. */
export const DealBubbles = memo(function DealBubbles({
  dealIds,
  height,
  onTap,
}: {
  dealIds: readonly string[]
  height: number
  onTap?: (dealId: string) => void
}) {
  if (dealIds.length === 0) return null
  const spacing = 0.62
  return (
    <group position={[0, height, 0]}>
      {dealIds.map((id, i) => (
        <sprite
          key={id}
          position={[(i - (dealIds.length - 1) / 2) * spacing, 0, 0]}
          scale={[0.58, 0.58, 1]}
          raycast={onTap ? undefined : () => null}
          onClick={
            onTap
              ? (e: ThreeEvent<MouseEvent>) => {
                  e.stopPropagation()
                  onTap(id)
                }
              : undefined
          }
        >
          <spriteMaterial map={dealBubbleTexture()} transparent depthWrite={false} />
        </sprite>
      ))}
    </group>
  )
})

export function AbandonedMarker({ w, h, height }: { w: number; h: number; height: number }) {
  return (
    <group>
      <mesh position={[0, height / 2, 0]} raycast={() => null}>
        <boxGeometry args={[w * 0.98, height, h * 0.98]} />
        <meshBasicMaterial color="#4a4a4a" transparent opacity={0.55} depthWrite={false} />
      </mesh>
      <mesh position={[0, height + 0.25, 0]} rotation={[0, Math.PI / 4, 0]} raycast={() => null}>
        <boxGeometry args={[0.5, 0.08, 0.08]} />
        <meshBasicMaterial color="#b03a2e" />
      </mesh>
      <mesh position={[0, height + 0.25, 0]} rotation={[0, -Math.PI / 4, 0]} raycast={() => null}>
        <boxGeometry args={[0.5, 0.08, 0.08]} />
        <meshBasicMaterial color="#b03a2e" />
      </mesh>
    </group>
  )
}

// ---------------------------------------------------------------------------
// Vehicles on Routes and congestion heat overlay (Req 19.1, 19.5, 19.7)
const FREE_COLOR = new Color("#4f8fd6")
const BUSY_COLOR = new Color("#e8b030")
const CONGESTED_COLOR = new Color("#d6453a")

/** Heat levels for Congestion (load / capacity): three colour levels (Req 19.7). */
export const HEAT_LEVELS = [
  { max: 0.5, color: "#3fae5a" },
  { max: 1, color: "#e8b030" },
  { max: Infinity, color: "#d6453a" },
] as const

/** Pure: heat colour for a Congestion value. */
export function heatColor(congestion: number): string {
  const c = Number.isFinite(congestion) ? Math.max(0, congestion) : 0
  return (HEAT_LEVELS.find((l) => c < l.max) ?? HEAT_LEVELS[HEAT_LEVELS.length - 1]).color
}

export interface RoadCentre {
  cx: number
  cz: number
  alongX: boolean
}

export function roadCentres(buildings: readonly Building[]): Map<string, RoadCentre> {
  const out = new Map<string, RoadCentre>()
  for (const b of buildings) {
    const def = BUILDING_BY_ID.get(b.type)
    if (!def || def.category !== "road") continue
    const swap = b.rotation === 1 || b.rotation === 3
    const w = swap ? def.height : def.width
    const h = swap ? def.width : def.height
    out.set(b.id, { cx: b.x + (w - 1) / 2, cz: b.y + (h - 1) / 2, alongX: w >= h })
  }
  return out
}

/** Pure: world-tile position of a Vehicle between the centres of its current and next segment. */
export function vehicleTilePosition(
  route: readonly string[],
  segmentIndex: number,
  progress: number,
  centres: ReadonlyMap<string, RoadCentre>,
): { x: number; z: number; heading: number } | null {
  const cur = centres.get(route[segmentIndex])
  if (!cur) return null
  const next = centres.get(route[segmentIndex + 1] ?? "") ?? centres.get(route[segmentIndex - 1] ?? "")
  const forward = !!centres.get(route[segmentIndex + 1] ?? "")
  const t = Math.min(1, Math.max(0, progress))
  if (!next) return { x: cur.cx, z: cur.cz, heading: cur.alongX ? 0 : Math.PI / 2 }
  const dx = forward ? next.cx - cur.cx : cur.cx - next.cx
  const dz = forward ? next.cz - cur.cz : cur.cz - next.cz
  return {
    x: cur.cx + dx * t,
    z: cur.cz + dz * t,
    heading: Math.abs(dx) >= Math.abs(dz) ? 0 : Math.PI / 2,
  }
}

export function RouteVehicles({
  buildings,
  vehicles,
  congestion,
  level = 0,
  reducedMotion = false,
}: {
  buildings: readonly Building[]
  vehicles: readonly Vehicle[]
  congestion: Record<string, number>
  level?: number
  reducedMotion?: boolean
}) {
  const ref = useRef<InstancedMesh>(null)
  const centres = useMemo(() => roadCentres(buildings), [buildings])
  const shown = useMemo(() => vehicles.slice(0, scaledVehicleCap(Math.max(1, VEHICLES.maxVehicles), level)), [vehicles, level])
  const dummy = useMemo(() => new Object3D(), [])
  const color = useMemo(() => new Color(), [])
  const frozen = useRef(false)
  useLayoutEffect(() => {
    frozen.current = false
  }, [shown, centres, congestion])
  useFrame(({ clock }) => {
    const mesh = ref.current
    if (!mesh || (reducedMotion && frozen.current)) return
    frozen.current = reducedMotion
    const elapsedMs = reducedMotion ? 0 : clock.elapsedTime * 1000
    let n = 0
    for (const v of shown) {
      const placed = vehiclePositionAt(v.route, v.phase, elapsedMs, congestion)
      const pos = vehicleTilePosition(v.route, placed.position.segmentIndex, placed.position.progress, centres)
      if (!pos) continue
      const c = congestion[placed.position.roadId] ?? 0
      const lane = n % 2 === 0 ? -0.12 : 0.12
      const alongX = pos.heading === 0
      dummy.position.set(worldX(pos.x) + (alongX ? 0 : lane), 0.14, worldZ(pos.z) + (alongX ? lane : 0))
      dummy.rotation.set(0, pos.heading, 0)
      dummy.updateMatrix()
      mesh.setMatrixAt(n, dummy.matrix)
      mesh.setColorAt(n, color.copy(c >= 1 ? CONGESTED_COLOR : c >= 0.5 ? BUSY_COLOR : FREE_COLOR))
      n++
    }
    mesh.count = n
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  })
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, Math.max(1, VEHICLES.maxVehicles)]} raycast={() => null} frustumCulled={false}>
      <boxGeometry args={[0.36, 0.16, 0.2]} />
      <meshStandardMaterial color="#ffffff" roughness={0.7} />
    </instancedMesh>
  )
}

/** Heat overlay: every road segment tinted by its Congestion level. */
export function CongestionHeatOverlay({ buildings, congestion }: { buildings: readonly Building[]; congestion: Record<string, number> }) {
  const roads = useMemo(() => [...roadCentres(buildings)].map(([id, c]) => ({ id, ...c })), [buildings])
  return (
    <group>
      {roads.map((r) => (
        <mesh key={r.id} position={[worldX(r.cx), 0.12, worldZ(r.cz)]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
          <planeGeometry args={[0.95, 0.95]} />
          <meshBasicMaterial color={heatColor(congestion[r.id] ?? 0)} transparent opacity={0.6} depthWrite={false} />
        </mesh>
      ))}
    </group>
  )
}

// ---------------------------------------------------------------------------
// per-service coverage overlay (Req 12.3)
/** Pure: Residential_Zones with their covered/uncovered state for one service net. */
export function planServiceZones(
  buildings: readonly Building[],
  coverage: Coverage,
  net: NetKind,
): { id: string; cx: number; cz: number; w: number; h: number; covered: boolean }[] {
  const out: { id: string; cx: number; cz: number; w: number; h: number; covered: boolean }[] = []
  for (const b of buildings) {
    const def = BUILDING_BY_ID.get(b.type)
    if (!def || def.category !== "housing" || b.status !== "active") continue
    const swap = b.rotation === 1 || b.rotation === 3
    const w = swap ? def.height : def.width
    const h = swap ? def.width : def.height
    out.push({ id: b.id, cx: b.x + (w - 1) / 2, cz: b.y + (h - 1) / 2, w, h, covered: coverage.served[net].has(b.id) })
  }
  return out
}

/** Green tiles under covered zones, red under uncovered ones. Render inside <Canvas>. */
export function ServiceCoverageOverlay({ buildings, coverage, net }: { buildings: readonly Building[]; coverage: Coverage; net: NetKind }) {
  const zones = useMemo(() => planServiceZones(buildings, coverage, net), [buildings, coverage, net])
  return (
    <group>
      {zones.map((z) => (
        <mesh key={z.id} position={[worldX(z.cx), 0.07, worldZ(z.cz)]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
          <planeGeometry args={[z.w * 0.96, z.h * 0.96]} />
          <meshBasicMaterial color={z.covered ? "#37d67a" : "#e0503a"} transparent opacity={0.45} depthWrite={false} />
        </mesh>
      ))}
    </group>
  )
}

// ---------------------------------------------------------------------------
// road drag preview (Req 11.1, 11.6)
export function RoadPreviewOverlay({ preview }: { preview: RoadPreview }) {
  const ref = useRef<InstancedMesh>(null)
  const n = preview.tiles.length
  useLayoutEffect(() => {
    const mesh = ref.current
    if (!mesh) return
    const m = new Matrix4()
    const o = new Object3D()
    o.rotation.x = -Math.PI / 2
    const ok = new Color("#55bd72")
    const bad = new Color("#e0503a")
    preview.tiles.forEach((t, i) => {
      o.position.set(worldX(t.x + 0.5), 0.08, worldZ(t.y + 0.5))
      o.scale.setScalar(1)
      o.updateMatrix()
      mesh.setMatrixAt(i, m.copy(o.matrix))
      mesh.setColorAt(i, preview.blocked[i] ? bad : ok)
    })
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  }, [preview, n])
  if (n === 0) return null
  return (
    <instancedMesh key={n} ref={ref} args={[undefined, undefined, n]} raycast={() => null} frustumCulled={false}>
      <planeGeometry args={[1.92, 1.92]} />
      <meshBasicMaterial color="#ffffff" transparent opacity={0.6} depthWrite={false} />
    </instancedMesh>
  )
}

// ---------------------------------------------------------------------------
// Vu Tower launched-disaster effects (gap-closure Req 7.19)
const VU_EFFECT_COLORS: Record<string, string> = {
  meteor_strike: "#e0503a",
  earthquake: "#c98a3b",
  alien_invasion: "#6c5ce7",
  tornado: "#8aa0b0",
  lightning_storm: "#f2d13b",
  robot: "#4a5a6a",
}

/** Pure: damaged buildings hit by a Vu disaster, with the disaster type for colouring. */
export function planVuEffects(buildings: readonly Building[]): { id: string; cx: number; cz: number; w: number; h: number; color: string }[] {
  const out: { id: string; cx: number; cz: number; w: number; h: number; color: string }[] = []
  for (const b of buildings) {
    const disasterId = b.damage?.disasterId
    if (!disasterId) continue
    const type = disasterId.slice(0, disasterId.lastIndexOf("-"))
    const spec = DISASTER_BY_ID.get(type)
    if (!spec) continue
    const def = BUILDING_BY_ID.get(b.type)
    if (!def) continue
    const swap = b.rotation === 1 || b.rotation === 3
    const w = swap ? def.height : def.width
    const h = swap ? def.width : def.height
    out.push({ id: b.id, cx: b.x + (w - 1) / 2, cz: b.y + (h - 1) / 2, w, h, color: VU_EFFECT_COLORS[spec.family] ?? "#e0503a" })
  }
  return out
}

/** Static tint and beacon over buildings damaged by a Vu disaster (no motion, so reduced-motion safe). */
export function VuDisasterEffects({ buildings }: { buildings: readonly Building[] }) {
  const effects = useMemo(() => planVuEffects(buildings), [buildings])
  if (effects.length === 0) return null
  return (
    <group>
      {effects.map((e) => (
        <group key={e.id} position={[worldX(e.cx), 0, worldZ(e.cz)]}>
          <mesh position={[0, 0.1, 0]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
            <planeGeometry args={[e.w * 1.1, e.h * 1.1]} />
            <meshBasicMaterial color={e.color} transparent opacity={0.4} depthWrite={false} />
          </mesh>
          <mesh position={[0, 1.2, 0]} raycast={() => null}>
            <cylinderGeometry args={[0.06, 0.06, 2.4, 8]} />
            <meshBasicMaterial color={e.color} transparent opacity={0.5} depthWrite={false} />
          </mesh>
        </group>
      ))}
    </group>
  )
}
