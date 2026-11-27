"use client"

// Road, intersection and streetcar visuals (buildit-parity-completion Req 20.2, 20.4, 20.7).

import { useFrame } from "@react-three/fiber"
import { useMemo, useRef } from "react"
import type { Group } from "three"
import { GRID } from "@/lib/game/config"
import { findRailLines, type RailLine } from "@/lib/game/rail"
import { findStreetcarLines, streetcarAt } from "@/lib/game/streetcars"
import { TRAINS } from "@/lib/game/tuning"
import type { Building } from "@/lib/game/types"
import { DIR_E, DIR_N, DIR_S, DIR_W, ROAD_PIECE_BASE_MASK, intersectionShape, type IntersectionShape } from "./road-intersections"
import { roadTypeForBuilding, selectRoadModel } from "./road-models"

type Box = (color: string, sx: number, sy: number, sz: number, x?: number, y?: number, z?: number) => React.ReactNode

function roadPieceKind(modelId: string): keyof typeof ROAD_PIECE_BASE_MASK {
  const kind = modelId.slice(modelId.lastIndexOf("_") + 1)
  return kind in ROAD_PIECE_BASE_MASK ? (kind as keyof typeof ROAD_PIECE_BASE_MASK) : "straight"
}

const SHAPE_PAD: Record<IntersectionShape, string | null> = {
  none: null,
  end: "#6a7580",
  straight: null,
  corner: "#66717c",
  t: "#626d78",
  cross: "#5e6974",
}

const ROAD_STYLE: Record<string, { slab: string; height: number; line: string; lineWidth: number; edge: string | null }> = {
  dirt_road: { slab: "#9a7b52", height: 0.07, line: "#b5966a", lineWidth: 0.0, edge: null },
  street: { slab: "#59636d", height: 0.1, line: "#d9d4c4", lineWidth: 0.12, edge: null },
  avenue: { slab: "#5d6b76", height: 0.09, line: "#e8e4d4", lineWidth: 0.18, edge: "#7fae62" },
  highway: { slab: "#3f464d", height: 0.12, line: "#f1c94b", lineWidth: 0.2, edge: "#c9ced3" },
}

/**
 * A road piece drawn from its connected directions. The slab follows the road type,
 * lane markings run only toward connected sides, and a pad marks the Intersection shape.
 * Everything derives from props, so an upgrade redraws the piece and its neighbours together.
 */
export function RoadVisual({ typeId, w, h, mask, under, opacity }: { typeId: string; w: number; h: number; mask: number; under: boolean; opacity: number }) {
  const style = ROAD_STYLE[typeId] ?? ROAD_STYLE.street
  // Req 20.2: the model and its 90-degree rotation come from the 4-neighbour connection pattern.
  const level = roadTypeForBuilding(typeId)
  const selection = level ? selectRoadModel(level, mask) : undefined
  const piece = selection ? roadPieceKind(selection.modelId) : "straight"
  // Drawn in the model's own frame (rotation 0); the rotation is applied to the group below.
  const modelMask = selection ? ROAD_PIECE_BASE_MASK[piece] : mask
  const shape = intersectionShape(modelMask)
  const box: Box = (color, sx, sy, sz, x = 0, y = 0, z = 0) => (
    <mesh key={`${color}${sx}${sy}${sz}${x}${y}${z}`} position={[x, y, z]} castShadow={!under} raycast={() => null}>
      <boxGeometry args={[sx, sy, sz]} />
      <meshStandardMaterial color={color} roughness={0.9} transparent={opacity < 1} opacity={opacity} />
    </mesh>
  )
  const sh = style.height
  const lineY = sh + 0.005
  const lw = style.lineWidth
  const dirs = modelMask
  const armX = w * 0.48
  const armZ = h * 0.48
  return (
    <group name={selection?.modelId} rotation={[0, selection?.rotationY ?? 0, 0]}>
      {box(style.slab, w * 0.96, sh, h * 0.96, 0, sh / 2, 0)}
      {style.edge &&
        // Edge strips along the road's long axis (median/barrier look for avenue and highway).
        [-1, 1].map((s) => box(style.edge as string, 0.1, sh + 0.02, h * 0.9, s * (w / 2 - 0.12), (sh + 0.02) / 2, 0))}
      {lw > 0 && (
        <>
          {dirs & DIR_N ? box(style.line, lw, 0.01, armZ, 0, lineY, -armZ / 2) : null}
          {dirs & DIR_S ? box(style.line, lw, 0.01, armZ, 0, lineY, armZ / 2) : null}
          {dirs & DIR_E ? box(style.line, armX, 0.01, lw, armX / 2, lineY, 0) : null}
          {dirs & DIR_W ? box(style.line, armX, 0.01, lw, -armX / 2, lineY, 0) : null}
        </>
      )}
      {SHAPE_PAD[shape] && typeId !== "dirt_road" && box(SHAPE_PAD[shape] as string, w * 0.46, 0.012, h * 0.46, 0, sh + 0.012, 0)}
      {shape === "cross" && box(style.line, w * 0.2, 0.014, h * 0.2, 0, sh + 0.02, 0)}
      {shape === "t" && box(style.line, w * 0.14, 0.014, h * 0.14, 0, sh + 0.02, 0)}
    </group>
  )
}

/** Streetcar_Track (two rails along its connected axis) or Streetcar_Stop (platform and shelter). */
export function StreetcarPieceVisual({ kind, w, h, mask, under, opacity }: { kind: "stop" | "track"; w: number; h: number; mask: number; under: boolean; opacity: number }) {
  const mesh = (color: string, sx: number, sy: number, sz: number, x: number, y: number, z: number) => (
    <mesh key={`${color}${sx}${sy}${sz}${x}${y}${z}`} position={[x, y, z]} castShadow={!under} raycast={() => null}>
      <boxGeometry args={[sx, sy, sz]} />
      <meshStandardMaterial color={color} roughness={0.8} transparent={opacity < 1} opacity={opacity} />
    </mesh>
  )
  const alongZ = (mask & (DIR_N | DIR_S)) !== 0 && (mask & (DIR_E | DIR_W)) === 0
  const len = alongZ ? h : w
  const rail = (s: number) => (alongZ ? mesh("#9aa3ab", 0.06, 0.06, len * 0.96, s * 0.28, 0.1, 0) : mesh("#9aa3ab", len * 0.96, 0.06, 0.06, 0, 0.1, s * 0.28))
  return (
    <>
      {mesh("#7b7468", w * 0.96, 0.06, h * 0.96, 0, 0.03, 0)}
      {[-1, 1].map(rail)}
      {kind === "stop" && (
        <>
          {mesh("#d9c9a0", w * 0.4, 0.1, h * 0.3, 0, 0.11, alongZ ? 0 : h * 0.3)}
          {mesh("#c0392b", w * 0.4, 0.06, h * 0.3, 0, 0.62, alongZ ? 0 : h * 0.3)}
          {[-1, 1].map((s) => mesh("#555b61", 0.05, 0.5, 0.05, s * w * 0.17, 0.36, (alongZ ? 0 : h * 0.3) + 0.1))}
        </>
      )}
    </>
  )
}

function StreetcarCar({ line, reducedMotion }: { line: ReturnType<typeof findStreetcarLines>[number]; reducedMotion: boolean }) {
  const ref = useRef<Group>(null)
  const start = useRef<number | null>(null)
  useFrame(() => {
    const g = ref.current
    if (!g) return
    const t = performance.now()
    if (start.current === null) start.current = t
    // Reduced motion: keep the Streetcar parked at its first stop instead of animating.
    const state = streetcarAt(line, reducedMotion ? 0 : t - start.current)
    g.position.set(state.position.x - GRID.width / 2, 0.14, state.position.y - GRID.height / 2)
    const a = line.path[state.legIndex]
    const b = line.path[state.legIndex + 1]
    if (a && b) {
      const dx = (b.x - a.x) * state.direction
      const dz = (b.y - a.y) * state.direction
      if (dx !== 0 || dz !== 0) g.rotation.y = Math.atan2(-dz, dx)
    }
  })
  return (
    <group ref={ref} name={`streetcar-${line.id}`} raycast={() => null}>
      <mesh position={[0, 0.2, 0]} castShadow raycast={() => null}>
        <boxGeometry args={[0.95, 0.38, 0.45]} />
        <meshStandardMaterial color="#d9473a" roughness={0.6} />
      </mesh>
      <mesh position={[0, 0.2, 0]} raycast={() => null}>
        <boxGeometry args={[0.97, 0.12, 0.47]} />
        <meshStandardMaterial color="#f4ecd8" roughness={0.6} />
      </mesh>
      <mesh position={[0, 0.43, 0]} raycast={() => null}>
        <boxGeometry args={[0.9, 0.06, 0.4]} />
        <meshStandardMaterial color="#8d2a22" roughness={0.7} />
      </mesh>
    </group>
  )
}

/** One moving Streetcar per active Streetcar_Line (Req 20.2). Pure positions come from lib/game/streetcars. */
export function StreetcarLayer({ buildings, reducedMotion }: { buildings: Building[]; reducedMotion: boolean }) {
  const lines = useMemo(() => findStreetcarLines(buildings), [buildings])
  return (
    <>
      {lines.map((line) => (
        <StreetcarCar key={line.id} line={line} reducedMotion={reducedMotion} />
      ))}
    </>
  )
}

/** Position and heading of a train shuttling back and forth along a rail line polyline. */
export function trainPose(line: RailLine, elapsedMs: number) {
  const path = line.path
  const legs = path.length - 1
  const lens = Array.from({ length: legs }, (_, i) => Math.hypot(path[i + 1].x - path[i].x, path[i + 1].y - path[i].y))
  const total = lens.reduce((a, b) => a + b, 0)
  if (!(total > 0)) return { x: path[0].x, y: path[0].y, dx: 1, dy: 0 }
  const s = ((Math.max(0, elapsedMs) / 1000) * TRAINS.speedTilesPerSecond) % (2 * total)
  const forward = s <= total
  let rem = forward ? s : 2 * total - s
  let i = 0
  while (i < legs - 1 && rem > lens[i]) {
    rem -= lens[i]
    i++
  }
  const t = lens[i] > 0 ? Math.min(1, Math.max(0, rem / lens[i])) : 0
  const a = path[i]
  const b = path[i + 1]
  const sign = forward ? 1 : -1
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, dx: (b.x - a.x) * sign, dy: (b.y - a.y) * sign }
}

function TrainCar({ line, reducedMotion }: { line: RailLine; reducedMotion: boolean }) {
  const ref = useRef<Group>(null)
  const start = useRef<number | null>(null)
  useFrame(() => {
    const g = ref.current
    if (!g) return
    const t = performance.now()
    if (start.current === null) start.current = t
    // Reduced motion: park the train at the first station.
    const p = trainPose(line, reducedMotion ? 0 : t - start.current)
    g.position.set(p.x - GRID.width / 2, 0.14, p.y - GRID.height / 2)
    if (p.dx !== 0 || p.dy !== 0) g.rotation.y = Math.atan2(-p.dy, p.dx)
  })
  return (
    <group ref={ref} name={`train-${line.id}`} raycast={() => null}>
      <mesh position={[0.45, 0.22, 0]} castShadow raycast={() => null}>
        <boxGeometry args={[0.6, 0.4, 0.42]} />
        <meshStandardMaterial color="#2f4f8f" roughness={0.5} />
      </mesh>
      {[-0.1, -0.7].map((x) => (
        <mesh key={x} position={[x, 0.22, 0]} castShadow raycast={() => null}>
          <boxGeometry args={[0.55, 0.36, 0.4]} />
          <meshStandardMaterial color="#e6e9ee" roughness={0.6} />
        </mesh>
      ))}
    </group>
  )
}

/** One moving Train per active Rail_Line, travelling the line polyline at TRAINS.speedTilesPerSecond (Req 6.12). */
export function TrainLayer({ buildings, reducedMotion }: { buildings: Building[]; reducedMotion: boolean }) {
  const lines = useMemo(() => findRailLines(buildings), [buildings])
  return (
    <>
      {lines.map((line) => (
        <TrainCar key={line.id} line={line} reducedMotion={reducedMotion} />
      ))}
    </>
  )
}
