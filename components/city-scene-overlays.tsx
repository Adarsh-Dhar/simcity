"use client"
import { useFrame, type ThreeEvent } from "@react-three/fiber"
import { CanvasTexture, Color, Matrix4, Object3D, SRGBColorSpace, type InstancedMesh } from "three"
import { memo, useLayoutEffect, useMemo, useRef } from "react"
import { BUILDING_BY_ID, COMPLAINT_TYPES, GRID, PLOTS, PLOT_SIZE } from "@/lib/game/config"
import { isPlotUnlocked } from "@/lib/game/plots"
import { visibleComplaints } from "@/lib/game/complaints"
import type { Building, Complaint, ComplaintType, TrafficState } from "@/lib/game/types"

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
// traffic vehicles (Req 10.8)
const MAX_VEHICLES = 600
const MAX_PER_SEGMENT = 3
const FREE_COLOR = new Color("#4f8fd6")
const CONGESTED_COLOR = new Color("#d6453a")

interface Vehicle {
  cx: number
  cz: number
  alongX: boolean
  offset: number
  lane: number
  speed: number
  congested: boolean
}

/** Pure: which vehicles to draw for a traffic snapshot. Congested segments get more, slower, red ones. */
export function planVehicles(buildings: readonly Building[], traffic: TrafficState): Vehicle[] {
  const out: Vehicle[] = []
  for (const b of buildings) {
    if (out.length >= MAX_VEHICLES) break
    const load = traffic.load[b.id]
    if (!load || load <= 0) continue
    if (BUILDING_BY_ID.get(b.type)?.category !== "road") continue
    const congested = !!traffic.congested[b.id]
    const count = Math.min(MAX_PER_SEGMENT, Math.max(1, Math.ceil(load / 4)))
    const def = BUILDING_BY_ID.get(b.type)!
    const swap = b.rotation === 1 || b.rotation === 3
    const w = swap ? def.height : def.width
    const h = swap ? def.width : def.height
    for (let i = 0; i < count && out.length < MAX_VEHICLES; i++) {
      out.push({
        cx: b.x + (w - 1) / 2,
        cz: b.y + (h - 1) / 2,
        alongX: w >= h,
        offset: i / count + ((b.x * 7 + b.y * 13) % 10) / 10,
        lane: i % 2 === 0 ? -0.25 : 0.25,
        speed: congested ? 0.25 : 0.6,
        congested,
      })
    }
  }
  return out
}

export function TrafficVehicles({ buildings, traffic }: { buildings: readonly Building[]; traffic: TrafficState }) {
  const ref = useRef<InstancedMesh>(null)
  const vehicles = useMemo(() => planVehicles(buildings, traffic), [buildings, traffic])
  const dummy = useMemo(() => new Object3D(), [])
  useLayoutEffect(() => {
    const mesh = ref.current
    if (!mesh) return
    vehicles.forEach((v, i) => mesh.setColorAt(i, v.congested ? CONGESTED_COLOR : FREE_COLOR))
    mesh.count = vehicles.length
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  }, [vehicles])
  useFrame(({ clock }) => {
    const mesh = ref.current
    if (!mesh) return
    const t = clock.elapsedTime
    vehicles.forEach((v, i) => {
      const along = (((v.offset + t * v.speed * 0.5) % 1) - 0.5) * 1.6
      dummy.position.set(worldX(v.cx) + (v.alongX ? along : v.lane), 0.14, worldZ(v.cz) + (v.alongX ? v.lane : along))
      dummy.rotation.set(0, v.alongX ? 0 : Math.PI / 2, 0)
      dummy.updateMatrix()
      mesh.setMatrixAt(i, dummy.matrix)
    })
    mesh.instanceMatrix.needsUpdate = true
  })
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, MAX_VEHICLES]} raycast={() => null} frustumCulled={false}>
      <boxGeometry args={[0.36, 0.16, 0.2]} />
      <meshStandardMaterial color="#ffffff" roughness={0.7} />
    </instancedMesh>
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
