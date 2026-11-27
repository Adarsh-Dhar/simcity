"use client"
import { useRef } from "react"
import { useFrame } from "@react-three/fiber"
import type { MeshStandardMaterial } from "three"

/** Building ids drawn by this module instead of the building-models registry (Req 15.6). */
export const WATER_FEATURE_IDS: ReadonlySet<string> = new Set(["water", "canal", "bridge"])

/** Pure shimmer curve for the water surface: stays within [0.55, 0.85]. */
export function waterShimmer(t: number, phase = 0): number {
  return 0.7 + 0.15 * Math.sin(t * 1.6 + phase)
}

/** Water surface with an animated (pulsing opacity and emissive) material. Static when motion is reduced. */
export function AnimatedWater({ w, h, y = 0.06, reducedMotion = false }: { w: number; h: number; y?: number; reducedMotion?: boolean }) {
  const mat = useRef<MeshStandardMaterial>(null)
  useFrame(({ clock }) => {
    const m = mat.current
    if (!m || reducedMotion) return
    const s = waterShimmer(clock.elapsedTime, w + h)
    m.opacity = s
    m.emissiveIntensity = 0.15 + (s - 0.55) * 0.5
  })
  return (
    <mesh position={[0, y, 0]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
      <planeGeometry args={[w * 0.98, h * 0.98]} />
      <meshStandardMaterial ref={mat} color="#3f8fc4" emissive="#2a6f9c" emissiveIntensity={0.2} transparent opacity={0.7} roughness={0.15} metalness={0.2} />
    </mesh>
  )
}

function Bank({ w, h }: { w: number; h: number }) {
  return (
    <mesh position={[0, 0.05, 0]} raycast={() => null}>
      <boxGeometry args={[w * 0.99, 0.1, h * 0.99]} />
      <meshStandardMaterial color="#b9ab8c" />
    </mesh>
  )
}

function Pond({ w, h, reducedMotion }: { w: number; h: number; reducedMotion: boolean }) {
  return (
    <group>
      <Bank w={w} h={h} />
      <AnimatedWater w={w * 0.9} h={h * 0.9} y={0.11} reducedMotion={reducedMotion} />
    </group>
  )
}

function Canal({ w, h, reducedMotion }: { w: number; h: number; reducedMotion: boolean }) {
  // A channel along the longer axis, with stone banks either side.
  const alongX = w >= h
  const len = alongX ? w : h
  const width = alongX ? h : w
  const bank = Math.max(0.12, width * 0.14)
  const rot: [number, number, number] = [0, alongX ? 0 : Math.PI / 2, 0]
  return (
    <group rotation={rot}>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[0, 0.09, (s * (width - bank)) / 2]} raycast={() => null}>
          <boxGeometry args={[len * 0.99, 0.18, bank]} />
          <meshStandardMaterial color="#a89a7c" />
        </mesh>
      ))}
      <AnimatedWater w={len} h={width - bank * 2} y={0.07} reducedMotion={reducedMotion} />
    </group>
  )
}

function Bridge({ w, h, reducedMotion }: { w: number; h: number; reducedMotion: boolean }) {
  const alongX = w >= h
  const len = alongX ? w : h
  const width = alongX ? h : w
  const rot: [number, number, number] = [0, alongX ? 0 : Math.PI / 2, 0]
  return (
    <group rotation={rot}>
      <AnimatedWater w={len} h={width} y={0.05} reducedMotion={reducedMotion} />
      <mesh position={[0, 0.2, 0]} raycast={() => null}>
        <boxGeometry args={[len * 0.99, 0.1, width * 0.7]} />
        <meshStandardMaterial color="#8a8d93" />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[0, 0.32, (s * width * 0.7) / 2]} raycast={() => null}>
          <boxGeometry args={[len * 0.99, 0.14, 0.06]} />
          <meshStandardMaterial color="#6f737a" />
        </mesh>
      ))}
    </group>
  )
}

/** Model for the water, canal and bridge definitions. */
export function WaterFeature({ id, w, h, reducedMotion = false }: { id: string; w: number; h: number; reducedMotion?: boolean }) {
  if (id === "canal") return <Canal w={w} h={h} reducedMotion={reducedMotion} />
  if (id === "bridge") return <Bridge w={w} h={h} reducedMotion={reducedMotion} />
  return <Pond w={w} h={h} reducedMotion={reducedMotion} />
}
