"use client"

/**
 * Night bloom (gap-closure Req 15.5). When the Lighting_Preset has `nightLights`,
 * windows and lamps glow through additive, unlit glow quads. Only these emitters
 * are drawn; building surfaces are never touched, so nothing else glows.
 * Under reduced motion the glow is static (no flicker).
 */

import { useMemo, useRef } from "react"
import { useFrame } from "@react-three/fiber"
import { AdditiveBlending, Color, DoubleSide, Object3D, type InstancedMesh } from "three"
import { BUILDING_BY_ID, GRID } from "@/lib/game/config"
import { lightingAt, type TimeOfDaySetting } from "@/lib/game/lighting"
import type { Building } from "@/lib/game/types"
import { lampsLit, litWindows } from "./night-lighting"

export interface GlowPoint {
  x: number
  y: number
  z: number
  size: number
  kind: "window" | "lamp"
}

/** Window slots per building: 3 columns by 2 rows. */
export const WINDOWS_PER_BUILDING = 6
const WINDOW_COLOR = "#ffd98a"
const LAMP_COLOR = "#fff2c0"

/** True when night lights (and therefore bloom) are on for this city. */
export function nightBloomEnabled(timeOfDay: TimeOfDaySetting | undefined, now: number): boolean {
  return lightingAt(timeOfDay, now).nightLights
}

/** Deterministic glow emitters: windows on active buildings, lamps along roads. Pure. */
export function glowPoints(buildings: readonly Building[]): GlowPoint[] {
  const out: GlowPoint[] = []
  for (const b of buildings) {
    if (b.status !== "active") continue
    const def = BUILDING_BY_ID.get(b.type)
    if (!def) continue
    const swap = b.rotation === 1 || b.rotation === 3
    const w = swap ? def.height : def.width
    const h = swap ? def.width : def.height
    const cx = b.x + (w - 1) / 2 - (GRID.width - 1) / 2
    const cz = b.y + (h - 1) / 2 - (GRID.height - 1) / 2
    if (def.category === "road") {
      // One lamp per road tile that sits on an even checkerboard cell keeps lamps sparse.
      if (lampsLit(true) && (b.x + b.y) % 2 === 0) out.push({ x: cx + 0.35, y: 0.32, z: cz + 0.35, size: 0.22, kind: "lamp" })
      continue
    }
    // Req 22.4: 30-70% of the windows are lit, chosen deterministically from the building id.
    const half = Math.min(w, h) * 0.3
    const lit = litWindows(b.id, WINDOWS_PER_BUILDING)
    for (let i = 0; i < WINDOWS_PER_BUILDING; i++) {
      if (!lit[i]) continue
      const col = i % 3
      const sx = (col - 1) * 0.8
      const sy = i < 3 ? 0.35 : 0.6
      out.push({ x: cx + sx * half, y: sy, z: cz + half + 0.02, size: 0.14, kind: "window" })
    }
  }
  return out
}

function GlowLayer({ points, color, reducedMotion }: { points: GlowPoint[]; color: string; reducedMotion: boolean }) {
  const ref = useRef<InstancedMesh>(null)
  const dummy = useMemo(() => new Object3D(), [])
  const tint = useMemo(() => new Color(color), [color])
  useFrame(({ camera, clock }) => {
    const mesh = ref.current
    if (!mesh) return
    const pulse = reducedMotion ? 1 : 0.92 + 0.08 * Math.sin(clock.elapsedTime * 2)
    points.forEach((p, i) => {
      dummy.position.set(p.x, p.y, p.z)
      dummy.quaternion.copy(camera.quaternion)
      const s = p.size * 2.4 * pulse
      dummy.scale.set(s, s, s)
      dummy.updateMatrix()
      mesh.setMatrixAt(i, dummy.matrix)
    })
    mesh.count = points.length
    mesh.instanceMatrix.needsUpdate = true
  })
  if (points.length === 0) return null
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, points.length]} frustumCulled={false} raycast={() => null}>
      <circleGeometry args={[0.5, 12]} />
      <meshBasicMaterial
        color={tint}
        transparent
        opacity={0.75}
        blending={AdditiveBlending}
        depthWrite={false}
        toneMapped={false}
        side={DoubleSide}
      />
    </instancedMesh>
  )
}

export function NightBloom({
  buildings,
  timeOfDay,
  now,
  reducedMotion,
}: {
  buildings: readonly Building[]
  timeOfDay: TimeOfDaySetting | undefined
  now: number
  reducedMotion: boolean
}) {
  const enabled = nightBloomEnabled(timeOfDay, now)
  const points = useMemo(() => (enabled ? glowPoints(buildings) : []), [enabled, buildings])
  const windows = useMemo(() => points.filter((p) => p.kind === "window"), [points])
  const lamps = useMemo(() => points.filter((p) => p.kind === "lamp"), [points])
  if (!enabled) return null
  return (
    <>
      <GlowLayer points={windows} color={WINDOW_COLOR} reducedMotion={reducedMotion} />
      <GlowLayer points={lamps} color={LAMP_COLOR} reducedMotion={reducedMotion} />
    </>
  )
}
