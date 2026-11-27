"use client"

/**
 * Construction, upgrade and night-lamp effects (buildit-mechanics-parity-rebuild Req 22.2-22.9).
 * Original primitive geometry only. Pure timing helpers are exported for tests; the React
 * pieces are wired into the scene in task 15.9. Rendering failures fall back to the final
 * state and never touch game state.
 */

import { Component, type ReactNode } from "react"

/** Scaffolding stages, each the fraction of final height shown (Req 22.2: 3 or more). */
export const CONSTRUCTION_STAGE_HEIGHTS = [0.25, 0.5, 0.8, 1] as const
export const CONSTRUCTION_STAGE_COUNT = CONSTRUCTION_STAGE_HEIGHTS.length

/** Upgrade animation length, within 1-3 s (Req 22.3). */
export const UPGRADE_ANIM_MS = 1500
/** Effects are removed within 2 s after their disaster/season ends (Req 22.6, 22.7). */
export const EFFECT_REMOVAL_MS = 1500

export interface ConstructionState {
  /** Index into CONSTRUCTION_STAGE_HEIGHTS. */
  stage: number
  /** Fraction of the final height to draw. */
  heightFraction: number
  scaffolding: boolean
  done: boolean
}

/** Stage for a build: advances start to completion; final stage once the duration elapses. */
export function constructionState(elapsedMs: number, durationMs: number, reducedMotion = false): ConstructionState {
  const last = CONSTRUCTION_STAGE_COUNT - 1
  const finished = durationMs <= 0 || elapsedMs >= durationMs
  if (finished) return { stage: last, heightFraction: 1, scaffolding: false, done: true }
  const progress = Math.max(0, elapsedMs) / durationMs
  const stage = Math.min(last - 1, Math.floor(progress * last))
  // Reduced motion: discrete stage heights only, no interpolation between them.
  const stageH = CONSTRUCTION_STAGE_HEIGHTS[stage]
  const nextH = CONSTRUCTION_STAGE_HEIGHTS[stage + 1]
  const within = progress * last - stage
  const heightFraction = reducedMotion ? stageH : stageH + (nextH - stageH) * within
  return { stage, heightFraction, scaffolding: true, done: false }
}

export interface UpgradeState {
  /** 0..1 animation progress. */
  progress: number
  /** Level to display: new level once the animation ends (or immediately when static). */
  displayLevel: number
  done: boolean
  /** Scale pulse multiplier, 1 when idle. */
  scale: number
}

/** Upgrade animation. Reduced motion completes in 0 s with no interpolation (Req 22.8). */
export function upgradeState(elapsedMs: number, oldLevel: number, newLevel: number, reducedMotion = false, durationMs = UPGRADE_ANIM_MS): UpgradeState {
  const d = Math.min(3000, Math.max(1000, durationMs))
  if (reducedMotion || elapsedMs >= d) return { progress: 1, displayLevel: newLevel, done: true, scale: 1 }
  const progress = Math.max(0, elapsedMs) / d
  return { progress, displayLevel: oldLevel, done: false, scale: 1 + 0.08 * Math.sin(progress * Math.PI) }
}

/** Opacity of a Vu/festival effect: 1 while active, fades out, 0 once removed (Req 22.6, 22.7). */
export function effectOpacity(nowMs: number, endedAtMs: number | null, reducedMotion = false): number {
  if (endedAtMs === null) return 1
  const since = nowMs - endedAtMs
  if (since < 0) return 1
  if (reducedMotion) return 0
  return since >= EFFECT_REMOVAL_MS ? 0 : 1 - since / EFFECT_REMOVAL_MS
}

/** Radius clamp so an effect stays inside the disaster radius (Req 22.6). */
export function confineToRadius(x: number, z: number, cx: number, cz: number, radius: number): { x: number; z: number } {
  const dx = x - cx
  const dz = z - cz
  const d = Math.hypot(dx, dz)
  if (d <= radius || d === 0) return { x, z }
  return { x: cx + (dx / d) * radius, z: cz + (dz / d) * radius }
}

/** Renders `fallback` (the building's final state) if the effect throws. */
export class FinalStateBoundary extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

export interface ScaffoldProps {
  width: number
  depth: number
  height: number
  elapsedMs: number
  durationMs: number
  reducedMotion?: boolean
}

/** Staged building body plus a scaffold frame, drawn from boxes only. */
export function ConstructionScaffold({ width, depth, height, elapsedMs, durationMs, reducedMotion }: ScaffoldProps) {
  const s = constructionState(elapsedMs, durationMs, reducedMotion)
  const h = Math.max(0.01, height * s.heightFraction)
  return (
    <group>
      <mesh position={[0, h / 2, 0]}>
        <boxGeometry args={[width * 0.9, h, depth * 0.9]} />
        <meshStandardMaterial color="#b9b3a6" />
      </mesh>
      {s.scaffolding &&
        [-1, 1].flatMap((sx) =>
          [-1, 1].map((sz) => (
            <mesh key={`${sx}${sz}`} position={[(sx * width) / 2, (h + 0.15) / 2, (sz * depth) / 2]}>
              <boxGeometry args={[0.06, h + 0.15, 0.06]} />
              <meshStandardMaterial color="#c9a227" />
            </mesh>
          )),
        )}
    </group>
  )
}

/** A street lamp; the bulb glows only when `lit`. */
export function StreetLamp({ lit, position }: { lit: boolean; position: [number, number, number] }) {
  return (
    <group position={position}>
      <mesh position={[0, 0.3, 0]}>
        <cylinderGeometry args={[0.02, 0.02, 0.6, 6]} />
        <meshStandardMaterial color="#333" />
      </mesh>
      <mesh position={[0, 0.62, 0]}>
        <sphereGeometry args={[0.05, 8, 8]} />
        <meshBasicMaterial color={lit ? "#fff2c0" : "#555"} />
      </mesh>
    </group>
  )
}

/** Vehicle headlight pair; visible emitters only when `lit`. */
export function Headlights({ lit, spread = 0.08 }: { lit: boolean; spread?: number }) {
  return (
    <group>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * spread, 0.05, 0.15]}>
          <sphereGeometry args={[0.02, 6, 6]} />
          <meshBasicMaterial color={lit ? "#fffbe0" : "#444"} />
        </mesh>
      ))}
    </group>
  )
}
