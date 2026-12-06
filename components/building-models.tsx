"use client"

import type { ReactNode } from "react"
import { useEffect, useRef } from "react"
import { useFrame } from "@react-three/fiber"
import type { Mesh } from "three"
import { BUILDINGS, type BuildingDef } from "@/lib/game/config"
import type { Building } from "@/lib/game/types"
import { variantForBuilding } from "@/lib/game/visuals"
import { ARCHETYPE_IDS, LEVELLED_IDS, archetypeParts, placeholderParts, primSignature, type Prim } from "./building-archetypes"

/** Props every hand-built building model receives. */
export interface ModelProps {
  b: Building
  def: BuildingDef
  w: number
  h: number
}

/** A hand-built building model. Returning null defers to the Procedural_Model generator. */
export type ModelComponent = (p: ModelProps) => ReactNode

function hashId(id: string): number {
  let h = 0
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0
  return h
}

const HOUSE_WALLS = ["#f6d9b8", "#f2c9a4", "#ecd2b4", "#f8e0c4"]
const HOUSE_ROOFS = ["#c96f4a", "#b85c3e", "#a9714b", "#8f5f43"]

export function houseHeight(b: Building): number {
  return 0.5 + b.level * 0.18
}

/** Shared primitives and per-building style values used by every model. */
function makeCtx({ b, w, h }: ModelProps) {
  const legacy = hashId(b.id) % 4
  // Req 31.1/31.2: housing and commercial pick a variant purely from the building id.
  const bv = variantForBuilding(b)
  const wall = bv?.color ?? HOUSE_WALLS[legacy]
  const roof = bv?.roofColor ?? HOUSE_ROOFS[legacy]
  const roofStyle = bv?.roofStyle ?? "hip"
  const heightScale = bv?.heightScale ?? 1
  const under = b.status === "under_construction"
  const opacity = under ? 0.55 : b.connected ? 1 : 0.5

  const box = (color: string, sx: number, sy: number, sz: number, x = 0, y = 0, z = 0, extra?: object) => (
    <mesh key={color + sx + sy + sz + x + y + z} position={[x, y, z]} castShadow={!under} raycast={() => null} {...extra}>
      <boxGeometry args={[sx, sy, sz]} />
      <meshStandardMaterial color={color} roughness={0.9} transparent={opacity < 1} opacity={opacity} />
    </mesh>
  )
  const cyl = (color: string, rTop: number, rBot: number, height: number, x = 0, y = 0, z = 0, seg = 10) => (
    <mesh key={`c${color}${rTop}${height}${x}${y}${z}`} position={[x, y, z]} castShadow={!under} raycast={() => null}>
      <cylinderGeometry args={[rTop, rBot, height, seg]} />
      <meshStandardMaterial color={color} roughness={0.9} transparent={opacity < 1} opacity={opacity} />
    </mesh>
  )
  const cone = (color: string, r: number, height: number, x = 0, y = 0, z = 0, seg = 4) => (
    <mesh key={`k${color}${r}${height}${x}${y}${z}`} position={[x, y, z]} rotation={[0, Math.PI / 4, 0]} castShadow={!under} raycast={() => null}>
      <coneGeometry args={[r, height, seg]} />
      <meshStandardMaterial color={color} roughness={0.9} transparent={opacity < 1} opacity={opacity} />
    </mesh>
  )
  void h
  void w
  return { b, bv, legacy, wall, roof, roofStyle, heightScale, under, opacity, box, cyl, cone }
}

// ---------------------------------------------------------------------------
// roads

const DirtRoad: ModelComponent = (p) => {
  const { box } = makeCtx(p)
  return <>{box("#9a7b52", p.w * 0.96, 0.07, p.h * 0.96, 0, 0.035, 0)}</>
}

const Avenue: ModelComponent = (p) => {
  const { box } = makeCtx(p)
  const { w, h } = p
  return (
    <>
      {box("#5d6b76", w * 0.96, 0.09, h * 0.96, 0, 0.045, 0)}
      {box("#e8e4d4", 0.18, 0.1, h * 0.96, 0, 0.05, 0)}
      {[-1, 1].map((s) => box("#7fae62", 0.3, 0.12, h * 0.9, s * (w / 2 - 0.4), 0.06, 0))}
    </>
  )
}

const Roundabout: ModelComponent = (p) => {
  const { cyl } = makeCtx(p)
  const { w } = p
  return (
    <>
      {cyl("#6d7883", w * 0.46, w * 0.5, 0.08, 0, 0.04, 0, 24)}
      {cyl("#87a96b", w * 0.3, w * 0.3, 0.09, 0, 0.045, 0, 20)}
    </>
  )
}

const Street: ModelComponent = (p) => {
  const { box } = makeCtx(p)
  const { w, h } = p
  return (
    <>
      {box("#59636d", w * 0.96, 0.1, h * 0.96, 0, 0.05, 0)}
      {box("#d9d4c4", w * 0.9, 0.11, 0.12, 0, 0.055, 0)}
    </>
  )
}

// ---------------------------------------------------------------------------
// housing

// ---------------------------------------------------------------------------
// resources

const Farm: ModelComponent = (p) => {
  const { box, cone } = makeCtx(p)
  const { w, h } = p
  return (
    <>
      {box("#8a6b45", w * 0.94, 0.1, h * 0.94, 0, 0.05, 0)}
      {[-0.25, 0, 0.25].map((o) => box("#5da24a", w * 0.8, 0.14, 0.3, 0, 0.16, o * h))}
      {box("#b04a3a", w * 0.3, 0.42, h * 0.24, -w * 0.3, 0.21, -h * 0.28)}
      {cone("#a8552f", 0.3, 0.3, -w * 0.3, 0.52, -h * 0.28, 4)}
    </>
  )
}

const ForestryCamp: ModelComponent = (p) => {
  const { box, cyl, cone } = makeCtx(p)
  const { w, h } = p
  return (
    <>
      {box("#7a5b3a", w * 0.9, 0.12, h * 0.9, 0, 0.06, 0)}
      {[[-0.3, -0.3], [0.28, -0.25], [-0.28, 0.3], [0.3, 0.28]].map(([x, z], i) => (
        <group key={i} position={[x * w, 0, z * h]}>
          {cyl("#6d4c2f", 0.07, 0.09, 0.5, 0, 0.25, 0, 6)}
          {cone("#3f7d3a", 0.34, 0.7, 0, 0.85, 0, 6)}
        </group>
      ))}
      {box("#c9a06a", 0.5, 0.3, 0.5, w * 0.28, 0.15, h * 0.28)}
    </>
  )
}

/** quarry / iron_mine. */
const RockPit: ModelComponent = (p) => {
  const { box, cyl, under, opacity } = makeCtx(p)
  const { w, h, def } = p
  const rock = def.id === "quarry" ? "#9a9a92" : "#5d5a66"
  return (
    <>
      {box("#8d8578", w * 0.94, 0.1, h * 0.94, 0, 0.05, 0)}
      {[[-0.28, -0.2, 0.5], [0.05, -0.3, 0.7], [0.3, 0.05, 0.45], [-0.1, 0.28, 0.6]].map(([x, z, s], i) => (
        <mesh key={i} position={[x * w, 0.1 + s * 0.28, z * h]} castShadow={!under} raycast={() => null}>
          <dodecahedronGeometry args={[s * 0.5, 0]} />
          <meshStandardMaterial color={rock} roughness={1} transparent={opacity < 1} opacity={opacity} />
        </mesh>
      ))}
      {box("#c9a06a", 0.4, 0.5, 0.4, w * 0.32, 0.25, -h * 0.3)}
      {def.id === "quarry"
        ? [0, 1, 2].map((i) => box("#b3ae9f", w * (0.5 - i * 0.12), 0.1, h * (0.3 - i * 0.07), -w * 0.1, 0.16 + i * 0.1, h * 0.3))
        : (
          <>
            {box("#4a4a52", 0.14, 1.1, 0.14, -w * 0.3, 0.6, h * 0.3)}
            {box("#4a4a52", 0.14, 1.1, 0.14, -w * 0.18, 0.6, h * 0.3)}
            {cyl("#8d99a5", 0.2, 0.2, 0.06, -w * 0.24, 1.2, h * 0.3, 12)}
            {box("#6d4c33", w * 0.3, 0.05, 0.2, 0, 0.14, h * 0.05)}
          </>
        )}
    </>
  )
}

// ---------------------------------------------------------------------------
// industry

// ---------------------------------------------------------------------------
// commercial

const MarketSquare: ModelComponent = (p) => {
  const { box, cyl, cone } = makeCtx(p)
  const { w, h } = p
  return (
    <>
      {box("#b8ad96", w * 0.94, 0.08, h * 0.94, 0, 0.04, 0)}
      {[[-0.25, -0.25], [0.25, -0.25], [-0.25, 0.25], [0.25, 0.25]].map(([x, z], i) => (
        <group key={i} position={[x * w, 0, z * h]}>
          {cyl("#8a6f4d", 0.05, 0.05, 0.5, 0, 0.25, 0, 6)}
          {cone("#d95f4b", 0.4, 0.35, 0, 0.65, 0, 4)}
        </group>
      ))}
      {cyl("#7fb3d9", 0.3, 0.34, 0.25, 0, 0.2, 0, 10)}
    </>
  )
}

// ---------------------------------------------------------------------------
// utilities

function WindTurbineMesh({ under, opacity }: { under: boolean; opacity: number }) {
  const blades = useRef<Mesh>(null)
  const reduced = useRef(false)
  useEffect(() => {
    reduced.current = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches
  }, [])
  useFrame((_, delta) => {
    if (blades.current && !reduced.current) blades.current.rotation.z += delta * 1.4
  })
  return (
    <group>
      <mesh position={[0, 0.7, 0]} castShadow={!under} raycast={() => null}>
        <cylinderGeometry args={[0.06, 0.1, 1.4, 8]} />
        <meshStandardMaterial color="#e8e4d4" roughness={0.8} transparent={opacity < 1} opacity={opacity} />
      </mesh>
      <mesh ref={blades} position={[0, 1.45, 0]} raycast={() => null}>
        <group>
          {[0, 1, 2].map((i) => (
            <mesh key={i} rotation={[0, 0, (i * Math.PI * 2) / 3]} position={[0, 0.28, 0]}>
              <boxGeometry args={[0.08, 0.62, 0.03]} />
              <meshStandardMaterial color="#f5f5f0" roughness={0.7} side={2} transparent={opacity < 1} opacity={opacity} />
            </mesh>
          ))}
          <mesh>
            <sphereGeometry args={[0.09, 8, 8]} />
            <meshStandardMaterial color="#c94f42" />
          </mesh>
        </group>
      </mesh>
    </group>
  )
}

const WindTurbine: ModelComponent = (p) => {
  const { under, opacity } = makeCtx(p)
  return <WindTurbineMesh under={under} opacity={opacity} />
}

const PowerPlant: ModelComponent = (p) => {
  const { box, cyl } = makeCtx(p)
  const { w, h } = p
  return (
    <>
      {box("#7d8a94", w * 0.9, 0.7, h * 0.85, 0, 0.35, 0)}
      {[-0.25, 0.25].map((x, i) => (
        <group key={i} position={[x * w, 0, -h * 0.15]}>
          {cyl("#cfd6da", 0.3 - i * 0.06, 0.38 - i * 0.06, 1.1, 0, 0.55, 0, 12)}
          {cyl("#9aa5ad", 0.34 - i * 0.06, 0.34 - i * 0.06, 0.12, 0, 1.12, 0, 12)}
        </group>
      ))}
      {box("#5d4a33", w * 0.2, 0.5, 0.2, w * 0.3, 0.25, h * 0.3)}
    </>
  )
}

const SolarFarm: ModelComponent = (p) => {
  const { box } = makeCtx(p)
  const { w, h } = p
  return (
    <>
      {box("#7a8a94", w * 0.94, 0.08, h * 0.94, 0, 0.04, 0)}
      {[[-0.22, -0.22], [0.22, -0.22], [-0.22, 0.22], [0.22, 0.22]].map(([x, z], i) => (
        <group key={i} position={[x * w, 0.15, z * h]} rotation={[-0.5, 0, 0]}>
          {box("#2e4a6b", 0.7, 0.06, 0.9, 0, 0, 0)}
          {box("#b9c6d4", 0.74, 0.03, 0.94, 0, 0.04, 0)}
        </group>
      ))}
    </>
  )
}

const WaterTower: ModelComponent = (p) => {
  const { box, cyl, cone } = makeCtx(p)
  const { w, h } = p
  void box
  return (
    <>
      {[-0.2, 0.2].map((x) => [-0.2, 0.2].map((z) => cyl("#8a7a5f", 0.05, 0.05, 0.7, x * w, 0.35, z * h, 6)))}
      {cyl("#5b8fc4", 0.42, 0.42, 0.6, 0, 0.95, 0, 12)}
      {cyl("#3f6f9e", 0.46, 0.46, 0.1, 0, 1.28, 0, 12)}
      {cone("#3f6f9e", 0.3, 0.25, 0, 1.42, 0, 12)}
    </>
  )
}

const WaterPump: ModelComponent = (p) => {
  const { box, cyl } = makeCtx(p)
  const { w, h } = p
  return (
    <>
      {box("#7d94a8", w * 0.9, 0.5, h * 0.8, 0, 0.25, 0)}
      {cyl("#5b8fc4", 0.14, 0.14, 0.9, w * 0.28, 0.45, -h * 0.2, 8)}
      {box("#4a6b80", 0.5, 0.1, 0.5, -w * 0.3, 0.05, h * 0.3)}
    </>
  )
}

/** sewage_outlet / sewage_plant. */
const Sewage: ModelComponent = (p) => {
  const { box, cyl } = makeCtx(p)
  const { w, h, def } = p
  if (def.id === "sewage_outlet") {
    return (
      <>
        {box("#8a7a5f", w * 0.9, 0.2, h * 0.85, 0, 0.1, 0)}
        {cyl("#7d8a94", 0.14, 0.14, w * 0.7, 0, 0.3, -h * 0.1, 10)}
        {cyl("#6d8a5a", w * 0.22, w * 0.22, 0.1, w * 0.2, 0.25, h * 0.25, 12)}
      </>
    )
  }
  return (
    <>
      {cyl("#cfd6da", 0.3, 0.3, 0.5, 0, 0.55, -h * 0.28, 12)}
      {box("#7d8a94", w * 0.3, 0.4, h * 0.2, w * 0.3, 0.5, h * 0.3)}
      {box("#8a7a5f", w * 0.9, 0.3, h * 0.85, 0, 0.15, 0)}
      {cyl("#6d8a5a", w * 0.22, w * 0.22, 0.12, -w * 0.2, 0.34, 0, 12)}
      {cyl("#6d8a5a", w * 0.22, w * 0.22, 0.12, w * 0.2, 0.34, 0, 12)}
    </>
  )
}

/** garbage_dump / recycling_center. */
const Dump: ModelComponent = (p) => {
  const { box, cone } = makeCtx(p)
  const { w, h, def } = p
  if (def.id === "recycling_center") {
    return (
      <>
        {box("#7d8a94", w * 0.9, 0.2, h * 0.85, 0, 0.1, 0)}
        {box("#6fae58", w * 0.5, 0.6, h * 0.4, -w * 0.15, 0.5, -h * 0.2)}
        {box("#4c7a3d", w * 0.54, 0.08, h * 0.44, -w * 0.15, 0.84, -h * 0.2)}
        {[0, 1, 2].map((i) => box(["#4c9de9", "#f0c24c", "#d95f4b"][i], 0.4, 0.4, 0.4, w * 0.28, 0.4, (i - 1) * h * 0.26))}
      </>
    )
  }
  return (
    <>
      {box("#7d8a94", w * 0.9, 0.3, h * 0.85, 0, 0.15, 0)}
      {cone("#6b6256", w * 0.3, 0.5, -w * 0.2, 0.55, 0, 6)}
      {cone("#7d7566", w * 0.25, 0.4, w * 0.2, 0.5, h * 0.1, 6)}
    </>
  )
}

// ---------------------------------------------------------------------------
// services

const CityHall: ModelComponent = (p) => {
  const { box, cyl, cone } = makeCtx(p)
  const { w, h } = p
  return (
    <>
      {box("#e8dfc8", w * 0.9, 0.8, h * 0.9, 0, 0.4, 0)}
      {box("#d4c8a8", w * 0.94, 0.14, h * 0.94, 0, 0.87, 0)}
      {cone("#8a5a2b", 0.3, 0.5, 0, 1.1, 0, 4)}
      {[-0.28, 0.28].map((x) => cyl("#f5f0e0", 0.12, 0.14, 0.7, x * w, 0.35, h * 0.42, 8))}
      {box("#4c9de9", 0.5, 0.34, 0.06, 0, 0.5, h * 0.46)}
    </>
  )
}

const FireStation: ModelComponent = (p) => {
  const { box, cyl } = makeCtx(p)
  const { w, h } = p
  return (
    <>
      {box("#c94f42", w * 0.9, 0.6, h * 0.85, 0, 0.3, 0)}
      {box("#f5f0e0", w * 0.5, 0.42, 0.08, 0, 0.3, h * 0.43)}
      {box("#f5f0e0", w * 0.94, 0.12, h * 0.89, 0, 0.66, 0)}
      {cyl("#8a8f96", 0.06, 0.06, 0.5, w * 0.36, 0.9, -h * 0.3, 6)}
    </>
  )
}

const PoliceStation: ModelComponent = (p) => {
  const { box } = makeCtx(p)
  const { w, h } = p
  return (
    <>
      {box("#4a6b9e", w * 0.9, 0.6, h * 0.85, 0, 0.3, 0)}
      {box("#f5f0e0", w * 0.5, 0.42, 0.08, 0, 0.3, h * 0.43)}
      {box("#f5d94c", 0.24, 0.24, 0.08, 0, 0.72, h * 0.44)}
    </>
  )
}

const Clinic: ModelComponent = (p) => {
  const { box } = makeCtx(p)
  const { w, h } = p
  return (
    <>
      {box("#eef2f5", w * 0.9, 0.65, h * 0.85, 0, 0.33, 0)}
      {box("#e0654f", w * 0.3, 0.3, 0.08, 0, 0.62, h * 0.43)}
      {box("#e0654f", 0.1, 0.5, 0.08, 0, 0.62, h * 0.43)}
    </>
  )
}

const School: ModelComponent = (p) => {
  const { box, cone } = makeCtx(p)
  const { w, h } = p
  return (
    <>
      {box("#d9b878", w * 0.88, 0.55, h * 0.82, 0, 0.28, 0)}
      {box("#b8925a", w * 0.94, 0.12, h * 0.88, 0, 0.6, 0)}
      {box("#8a5a2b", 0.3, 0.6, 0.3, 0, 0.85, -h * 0.25)}
      {cone("#8a5a2b", 0.3, 0.3, 0, 1.3, -h * 0.25, 4)}
    </>
  )
}

const TrainStation: ModelComponent = (p) => {
  const { box } = makeCtx(p)
  const { w, h } = p
  return (
    <>
      {box("#5d6068", w * 0.95, 0.16, h * 0.9, 0, 0.08, 0)}
      {box("#c9b79a", w * 0.8, 0.5, h * 0.45, 0, 0.41, -h * 0.15)}
      {box("#8a3b32", w * 0.88, 0.1, h * 0.52, 0, 0.71, -h * 0.15)}
      {box("#2f4f8f", w * 0.8, 0.06, h * 0.12, 0, 0.22, h * 0.25)}
      {box("#f5f0e0", 0.16, 0.16, 0.06, w * 0.3, 0.9, -h * 0.15)}
    </>
  )
}

const BusStop: ModelComponent = (p) => {
  const { box } = makeCtx(p)
  const { w, h } = p
  return (
    <>
      {box("#6f6f78", w * 0.9, 0.2, h * 0.85, 0, 0.1, 0)}
      {box("#c58bd6", w * 0.7, 0.4, h * 0.5, 0, 0.4, 0)}
      {box("#f5f0e0", w * 0.76, 0.08, h * 0.56, 0, 0.64, 0)}
    </>
  )
}

// ---------------------------------------------------------------------------
// parks

const LakePark: ModelComponent = (p) => {
  const { box, cyl, cone, legacy } = makeCtx(p)
  const { w, h } = p
  const g = PARK_GREENS[legacy]
  return (
    <>
      {box("#6fae58", w * 0.96, 0.1, h * 0.96, 0, 0.05, 0)}
      {cyl("#5b9fd4", w * 0.3, w * 0.3, 0.12, -w * 0.15, 0.08, -h * 0.15, 16)}
      {[[-0.3, 0.3], [0.3, 0.25], [0.25, -0.3]].map(([x, z], i) => (
        <group key={i} position={[x * w, 0, z * h]}>
          {cyl("#6d4c2f", 0.05, 0.07, 0.4, 0, 0.2, 0, 6)}
          {cone(g, 0.32, 0.65, 0, 0.7, 0, 6)}
        </group>
      ))}
    </>
  )
}

const PARK_GREENS = ["#7fbf6a", "#74b460", "#86c475", "#6fae58"]

const SportsField: ModelComponent = (p) => {
  const { box, cyl } = makeCtx(p)
  const { w, h } = p
  return (
    <>
      {box("#5da24a", w * 0.94, 0.08, h * 0.94, 0, 0.04, 0)}
      {box("#4c8a3d", w * 0.7, 0.09, h * 0.5, 0, 0.045, 0)}
      {box("#f0ead0", 0.08, 0.1, h * 0.5, 0, 0.05, 0)}
      {[-0.3, 0.3].map((x) => cyl("#d8d2c0", 0.05, 0.05, 0.5, x * w, 0.25, -h * 0.3, 6))}
    </>
  )
}

const Plaza: ModelComponent = (p) => {
  const { box, cyl, cone, legacy } = makeCtx(p)
  const { w, h } = p
  const g = PARK_GREENS[legacy]
  return (
    <>
      {box("#c9c2b4", w * 0.94, 0.08, h * 0.94, 0, 0.04, 0)}
      {cyl("#7fb3d9", 0.3, 0.34, 0.2, 0, 0.12, 0, 12)}
      {cyl("#e8e4d4", 0.08, 0.12, 0.5, 0, 0.3, 0, 8)}
      {[[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]].map(([x, z], i) => (
        <group key={i} position={[x * w, 0, z * h]}>
          {cyl("#8a6f4d", 0.04, 0.04, 0.35, 0, 0.18, 0, 6)}
          {cone(g, 0.26, 0.5, 0, 0.55, 0, 6)}
        </group>
      ))}
    </>
  )
}

/** pocket park / playground (the default park look). */
const PocketPark: ModelComponent = (p) => {
  const { box, cyl, cone, legacy } = makeCtx(p)
  const { w, h, def } = p
  const g = PARK_GREENS[legacy]
  return (
    <>
      {box(g, w * 0.94, 0.1, h * 0.94, 0, 0.05, 0)}
      {def.id === "playground" ? (
        <>
          {box("#d95f4b", 0.5, 0.5, 0.5, -w * 0.2, 0.3, 0)}
          {cone("#f0d94c", 0.3, 0.4, w * 0.25, 0.35, 0, 4)}
        </>
      ) : (
        <>
          {cyl("#8a6f4d", 0.04, 0.04, 0.4, 0, 0.2, 0, 6)}
          {cone(g, 0.4, 0.8, 0, 0.6, 0, 6)}
          {box("#e8e4d4", 0.3, 0.1, 0.3, w * 0.25, 0.15, h * 0.2)}
        </>
      )}
    </>
  )
}

// ---------------------------------------------------------------------------
// storage

// ---------------------------------------------------------------------------
// fallback closure: dedicated models for the remaining utility and service ids

const SepticTank: ModelComponent = (p) => {
  const { box, cyl } = makeCtx(p)
  const { w, h } = p
  return (
    <>
      {box("#8a7a5f", w * 0.9, 0.12, h * 0.9, 0, 0.06, 0)}
      {cyl("#9aa58f", w * 0.3, w * 0.3, 0.3, 0, 0.27, 0, 14)}
      {cyl("#5d6b58", 0.1, 0.1, 0.1, 0, 0.47, 0, 8)}
    </>
  )
}

const CompostSite: ModelComponent = (p) => {
  const { box, cone } = makeCtx(p)
  const { w, h } = p
  return (
    <>
      {box("#6d5a3f", w * 0.92, 0.1, h * 0.92, 0, 0.05, 0)}
      {[-0.25, 0, 0.25].map((x, i) => cone(i === 1 ? "#4a3a28" : "#5d4a33", w * 0.2, 0.4, x * w, 0.3, (i - 1) * h * 0.2, 6))}
      {box("#7fae62", 0.3, 0.2, 0.3, w * 0.3, 0.2, h * 0.3)}
    </>
  )
}

const WaterWorks: ModelComponent = (p) => {
  const { box, cyl } = makeCtx(p)
  const { w, h } = p
  return (
    <>
      {box("#7d94a8", w * 0.92, 0.5, h * 0.8, 0, 0.25, 0)}
      {box("#4a6b80", w * 0.96, 0.1, h * 0.84, 0, 0.55, 0)}
      {[-0.25, 0.25].map((x) => cyl("#5b8fc4", 0.26, 0.26, 0.7, x * w, 0.35, h * 0.3, 12))}
      {cyl("#cfd6da", 0.08, 0.08, 0.9, w * 0.3, 0.6, -h * 0.25, 8)}
    </>
  )
}

const StreetcarStop: ModelComponent = (p) => {
  const { box } = makeCtx(p)
  const { w, h } = p
  return (
    <>
      {box("#6f6f78", w * 0.9, 0.12, h * 0.85, 0, 0.06, 0)}
      {box("#d98c3a", w * 0.6, 0.4, h * 0.4, 0, 0.32, -h * 0.15)}
      {box("#f5f0e0", w * 0.66, 0.07, h * 0.46, 0, 0.55, -h * 0.15)}
      {[-1, 1].map((s) => box("#3a3a40", 0.04, 0.08, h * 0.8, s * w * 0.3, 0.14, 0))}
    </>
  )
}

/** streetcar_track / train_track: bed, rails and sleepers. */
const Track: ModelComponent = (p) => {
  const { box } = makeCtx(p)
  const { w, h, def } = p
  const rail = def.id === "train_track" ? "#8d96a0" : "#b0b4ba"
  const train = def.id === "train_track"
  return (
    <>
      {box(train ? "#7a6f5f" : "#59636d", w * 0.96, 0.08, h * 0.96, 0, 0.04, 0)}
      {(train ? [-0.4, -0.2, 0, 0.2, 0.4] : [-0.3, -0.1, 0.1, 0.3]).map((z) => box("#6d4c33", w * (train ? 0.62 : 0.5), 0.05, 0.1, 0, 0.1, z * h))}
      {!train && box("#8a8f96", 0.03, 0.5, 0.03, w * 0.4, 0.3, 0)}
      {!train && box("#3a3a40", w * 0.8, 0.02, 0.02, 0, 0.55, 0)}
      {[-1, 1].map((s) => box(rail, 0.05, 0.07, h * 0.96, s * w * 0.18, 0.12, 0))}
    </>
  )
}

/** fire_post / fire_hq: small post vs full headquarters. */
const FirePost: ModelComponent = (p) => {
  const { box, cyl } = makeCtx(p)
  const { w, h, def } = p
  const big = def.id === "fire_hq"
  const hh = big ? 0.9 : 0.45
  return (
    <>
      {box("#c94f42", w * 0.88, hh, h * 0.82, 0, hh / 2, 0)}
      {box("#f5f0e0", w * 0.5, hh * 0.6, 0.08, 0, hh * 0.35, h * 0.42)}
      {box("#f5f0e0", w * 0.92, 0.1, h * 0.86, 0, hh, 0)}
      {cyl("#8a8f96", 0.06, 0.06, big ? 0.9 : 0.5, w * 0.34, hh + (big ? 0.45 : 0.25), -h * 0.3, 6)}
    </>
  )
}

/** police_kiosk / police_hq. */
const PoliceHq: ModelComponent = (p) => {
  const { box } = makeCtx(p)
  const { w, h, def } = p
  const big = def.id === "police_hq"
  const hh = big ? 0.95 : 0.4
  return (
    <>
      {box("#4a6b9e", w * 0.86, hh, h * 0.8, 0, hh / 2, 0)}
      {box("#f5f0e0", w * 0.4, hh * 0.5, 0.08, 0, hh * 0.3, h * 0.41)}
      {box("#f5d94c", 0.22, 0.22, 0.08, 0, hh + 0.12, h * 0.38)}
      {big && box("#2f4f8f", w * 0.5, 0.2, h * 0.5, 0, hh + 0.1, -h * 0.1)}
    </>
  )
}

/** first_aid_post / hospital. */
const Hospital: ModelComponent = (p) => {
  const { box } = makeCtx(p)
  const { w, h, def } = p
  const big = def.id === "hospital"
  const hh = big ? 1.0 : 0.4
  return (
    <>
      {box("#eef2f5", w * 0.9, hh, h * 0.85, 0, hh / 2, 0)}
      {big && box("#dfe6ec", w * 0.5, 0.35, h * 0.5, 0, hh + 0.17, 0)}
      {box("#e0654f", w * 0.28, 0.26, 0.08, 0, hh * 0.7, h * 0.43)}
      {box("#e0654f", 0.09, 0.42, 0.08, 0, hh * 0.7, h * 0.43)}
    </>
  )
}

const Kindergarten: ModelComponent = (p) => {
  const { box, cone } = makeCtx(p)
  const { w, h } = p
  return (
    <>
      {box("#f2c94c", w * 0.86, 0.45, h * 0.8, 0, 0.23, 0)}
      {cone("#d95f4b", Math.max(w, h) * 0.55, 0.4, 0, 0.65, 0, 4)}
      {box("#5da2d9", 0.3, 0.3, 0.08, 0, 0.3, h * 0.41)}
      {box("#7fbf6a", 0.4, 0.4, 0.4, w * 0.3, 0.2, h * 0.3)}
    </>
  )
}

const College: ModelComponent = (p) => {
  const { box, cyl, cone } = makeCtx(p)
  const { w, h } = p
  return (
    <>
      {box("#b9774f", w * 0.9, 0.7, h * 0.8, 0, 0.35, 0)}
      {box("#8a5a2b", w * 0.94, 0.12, h * 0.84, 0, 0.76, 0)}
      {[-0.3, 0, 0.3].map((x) => cyl("#f0e6d0", 0.08, 0.1, 0.6, x * w, 0.3, h * 0.43, 8))}
      {box("#9a4b32", 0.4, 1.0, 0.4, 0, 0.5, -h * 0.25)}
      {cone("#5d3a22", 0.35, 0.4, 0, 1.2, -h * 0.25, 4)}
    </>
  )
}

const VuTower: ModelComponent = (p) => {
  const { box, cyl, cone } = makeCtx(p)
  const { w, h } = p
  return (
    <>
      {box("#5d6b82", w * 0.7, 0.2, h * 0.7, 0, 0.1, 0)}
      {cyl("#8fa3c4", 0.28, 0.4, 1.8, 0, 1.1, 0, 8)}
      {cyl("#b9c6d4", 0.5, 0.35, 0.25, 0, 2.1, 0, 12)}
      {cone("#4c9de9", 0.12, 0.5, 0, 2.45, 0, 8)}
    </>
  )
}

const MeteorologyCenter: ModelComponent = (p) => {
  const { box, cyl } = makeCtx(p)
  const { w, h } = p
  return (
    <>
      {box("#e8e4d4", w * 0.86, 0.55, h * 0.8, 0, 0.28, 0)}
      {cyl("#cfd6da", 0.05, 0.05, 0.9, w * 0.25, 1.0, -h * 0.2, 6)}
      <mesh position={[w * 0.25, 1.5, -h * 0.2]} raycast={() => null}>
        <sphereGeometry args={[0.2, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshStandardMaterial color="#f5f5f0" roughness={0.6} />
      </mesh>
      {box("#4c9de9", w * 0.3, 0.2, 0.08, -w * 0.2, 0.4, h * 0.41)}
    </>
  )
}

/** maxis_manor: original manor house — pediment, columns and a hipped roof. */
const MaxisManor: ModelComponent = (p) => {
  const { box, cyl, cone } = makeCtx(p)
  const { w, h } = p
  return (
    <>
      {box("#8a8f96", w * 0.94, 0.12, h * 0.9, 0, 0.06, 0)}
      {box("#f2e4cc", w * 0.8, 0.6, h * 0.66, 0, 0.42, -h * 0.08)}
      {box("#e8d9bd", w * 0.86, 0.12, h * 0.72, 0, 0.78, -h * 0.08)}
      {[-0.3, -0.1, 0.1, 0.3].map((x) => cyl("#f5f0e0", 0.05, 0.05, 0.5, x * w, 0.5, h * 0.26, 8))}
      {box("#5d4a6d", w * 0.5, 0.08, h * 0.4, 0, 0.9, -h * 0.08)}
      {cone("#7a5cff", 0.16, 0.35, 0, 1.05, -h * 0.08, 4)}
      {box("#3d4458", w * 0.7, 0.06, h * 0.08, 0, 0.62, h * 0.26)}
    </>
  )
}

const ControlHub: ModelComponent = (p) => {
  const { box, cyl } = makeCtx(p)
  const { w, h } = p
  return (
    <>
      {box("#4a5568", w * 0.9, 0.6, h * 0.85, 0, 0.3, 0)}
      {box("#2e3a4a", w * 0.94, 0.1, h * 0.89, 0, 0.65, 0)}
      {cyl("#9ad0f5", 0.3, 0.3, 0.2, 0, 0.8, 0, 12)}
      {cyl("#cfd6da", 0.03, 0.03, 0.6, w * 0.3, 0.95, -h * 0.25, 6)}
      {box("#4ad9c5", w * 0.5, 0.12, 0.06, 0, 0.35, h * 0.44)}
    </>
  )
}

/** omega_lab / omega_research_center: original stepped lab with a glowing dome and tanks. */
const OmegaLab: ModelComponent = (p) => {
  const { box, cyl } = makeCtx(p)
  const { w, h, def } = p
  const accent = def.id === "omega_lab" ? "#7a5cff" : def.id === "neomall" ? "#ffb347" : def.id === "neobank" ? "#59d96a" : "#4ad9c5"
  if (def.id === "neobank") {
    return (
      <>
        {box("#3d4458", w * 0.9, 0.2, h * 0.9, 0, 0.1, 0)}
        {box("#d9d2c2", w * 0.7, 0.5, h * 0.5, 0, 0.45, -h * 0.1)}
        {[-0.3, -0.1, 0.1, 0.3].map((x) => cyl("#f5f0e0", 0.07, 0.08, 0.5, x * w, 0.45, h * 0.22, 8))}
        {box("#8a8f96", w * 0.8, 0.1, h * 0.6, 0, 0.75, -h * 0.05)}
        {cyl(accent, 0.22, 0.22, 0.06, 0, 0.88, -h * 0.1, 16)}
      </>
    )
  }
  if (def.id === "omega_research_center") {
    return (
      <>
        {box("#3d4458", w * 0.9, 0.4, h * 0.85, 0, 0.2, 0)}
        {box("#566079", w * 0.4, 0.8, h * 0.4, -w * 0.2, 0.7, -h * 0.15)}
        {cyl("#cfd6da", 0.04, 0.04, 0.6, -w * 0.2, 1.4, -h * 0.15, 6)}
        {box(accent, 0.5, 0.05, 0.5, w * 0.22, 0.75, h * 0.1, { rotation: [-0.7, 0, 0] })}
        {cyl("#cfd6da", 0.04, 0.05, 0.4, w * 0.22, 0.6, h * 0.1, 6)}
        {box(accent, w * 0.5, 0.1, 0.06, 0, 0.3, h * 0.44)}
      </>
    )
  }
  return (
    <>
      {box("#3d4458", w * 0.9, 0.5, h * 0.85, 0, 0.25, 0)}
      {box("#566079", w * 0.6, 0.4, h * 0.55, 0, 0.7, 0)}
      {cyl(accent, 0.28, 0.28, 0.25, 0, 1.0, 0, 14)}
      {cyl("#cfd6da", 0.12, 0.12, 0.45, w * 0.32, 0.72, h * 0.28, 10)}
      {cyl("#cfd6da", 0.12, 0.12, 0.45, -w * 0.32, 0.72, h * 0.28, 10)}
      {box(accent, w * 0.5, 0.1, 0.06, 0, 0.35, h * 0.44)}
    </>
  )
}
// ---------------------------------------------------------------------------
// archetype-backed models (components/building-archetypes.ts)

/** Renders a primitive list. Keyed by level so a level-up never shows the previous level's meshes. */
function Prims({ parts, level, under, opacity }: { parts: readonly Prim[]; level: number; under: boolean; opacity: number }) {
  return (
    <group key={`level-${level}`}>
      {parts.map((q, i) => (
        <mesh key={i} position={q.p} rotation={q.r} castShadow={!under} raycast={() => null}>
          {q.s === "box" && <boxGeometry args={[q.a[0], q.a[1], q.a[2]]} />}
          {q.s === "cyl" && <cylinderGeometry args={[q.a[0], q.a[1], q.a[2], q.seg ?? 10]} />}
          {q.s === "cone" && <coneGeometry args={[q.a[0], q.a[1], q.seg ?? 4]} />}
          {q.s === "sphere" && <sphereGeometry args={[q.a[0], 12, 8]} />}
          {q.s === "dome" && <sphereGeometry args={[q.a[0], 14, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />}
          {q.s === "torus" && <torusGeometry args={[q.a[0], q.a[1], 8, 24]} />}
          <meshStandardMaterial
            color={q.c}
            roughness={0.9}
            emissive={q.glow ? q.c : "#000000"}
            emissiveIntensity={q.glow ? 0.6 : 0}
            transparent={opacity < 1}
            opacity={opacity}
          />
        </mesh>
      ))}
    </group>
  )
}

function archetypeModel(id: string): ModelComponent {
  return (p) => {
    const bv = variantForBuilding(p.b)
    const level = LEVELLED_IDS[id] ? Math.max(1, Math.min(LEVELLED_IDS[id], Math.floor(p.b.level || 1))) : 1
    const parts = archetypeParts(id, p.w, p.h, level, { wall: bv?.color, roof: bv?.roofColor, heightScale: bv?.heightScale })
    if (!parts) return null
    const under = p.b.status === "under_construction"
    return <Prims parts={parts} level={level} under={under} opacity={under ? 0.55 : p.b.connected ? 1 : 0.5} />
  }
}

/** Visible stand-in for an id with no registered model (Req 19.7). Never the Procedural_Model. */
export const GenericBox: ModelComponent = (p) => {
  const parts = placeholderParts(p.w, p.h)
  return <Prims parts={parts} level={1} under={false} opacity={1} />
}

/** Hand-written JSX models, one per id. */
const DEDICATED: Record<string, ModelComponent> = {
  dirt_road: DirtRoad,
  street: Street,
  avenue: Avenue,
  roundabout: Roundabout,
  farm: Farm,
  forestry_camp: ForestryCamp,
  quarry: RockPit,
  iron_mine: RockPit,
  market_square: MarketSquare,
  wind_turbine: WindTurbine,
  power_plant: PowerPlant,
  solar_farm: SolarFarm,
  water_tower: WaterTower,
  water_pump: WaterPump,
  sewage_outlet: Sewage,
  sewage_plant: Sewage,
  garbage_dump: Dump,
  recycling_center: Dump,
  city_hall: CityHall,
  fire_station: FireStation,
  police_station: PoliceStation,
  clinic: Clinic,
  school: School,
  train_station: TrainStation,
  bus_stop: BusStop,
  park: PocketPark,
  playground: PocketPark,
  lake_park: LakePark,
  sports_field: SportsField,
  plaza: Plaza,
  septic_tank: SepticTank,
  compost_site: CompostSite,
  water_works: WaterWorks,
  streetcar_stop: StreetcarStop,
  streetcar_track: Track,
  train_track: Track,
  fire_post: FirePost,
  fire_hq: FirePost,
  police_kiosk: PoliceHq,
  police_hq: PoliceHq,
  first_aid_post: Hospital,
  hospital: Hospital,
  kindergarten: Kindergarten,
  college: College,
  vu_tower: VuTower,
  meteorology_center: MeteorologyCenter,
  epic_department: College,
  maxis_manor: MaxisManor,
  control_hub: ControlHub,
  omega_lab: OmegaLab,
  omega_research_center: OmegaLab,
  neomall: OmegaLab,
  neobank: OmegaLab,
  // Announced 2026 area-service buildings (retired placeholders pending captures);
  // they reuse the base tier models until dedicated appearances are sourced.
  compact_fire_station: FireStation,
  compact_police_station: PoliceStation,
  compact_health_clinic: Clinic,
  central_fire_station: FireStation,
  central_police_station: PoliceStation,
  central_health_clinic: Clinic,
}

/** Building id -> model. Every id of BUILDINGS has an entry; there is no category default. */
export const BUILDING_MODEL_REGISTRY: Record<string, ModelComponent> = (() => {
  const reg: Record<string, ModelComponent> = {}
  for (const def of BUILDINGS) {
    const m = DEDICATED[def.id] ?? (ARCHETYPE_IDS.includes(def.id) ? archetypeModel(def.id) : undefined)
    if (m) reg[def.id] = m
  }
  return reg
})()

/** Building ids without a model; they render the visible placeholder. Must be empty (Req 19.1). */
export const KNOWN_FALLBACKS: ReadonlySet<string> = new Set(BUILDINGS.filter((d) => !(d.id in BUILDING_MODEL_REGISTRY)).map((d) => d.id))

/** The model for a building id, or the visible placeholder (GenericBox) when the id has none. */
export function modelFor(id: string): ModelComponent {
  return BUILDING_MODEL_REGISTRY[id] ?? GenericBox
}

// ---------------------------------------------------------------------------
// structural signature, used by the model-variety test (Req 19.2, 19.5, 19.6)

type El = { type?: unknown; props?: Record<string, unknown> } | null | undefined | boolean | string | number

function collect(node: unknown, out: string[]): void {
  if (node === null || node === undefined || typeof node === "boolean") return
  if (Array.isArray(node)) {
    for (const n of node) collect(n, out)
    return
  }
  if (typeof node !== "object") return
  const el = node as Exclude<El, string | number | boolean | null | undefined>
  const props = el.props ?? {}
  if (el.type === Prims) {
    out.push(primSignature(props.parts as Prim[]))
    return
  }
  const type = typeof el.type === "string" ? el.type : typeof el.type === "function" ? (el.type as { name?: string }).name ?? "component" : "frag"
  const own = Object.entries(props)
    .filter(([k]) => k !== "children" && k !== "castShadow" && k !== "raycast" && k !== "key")
    .map(([k, v]) => `${k}=${JSON.stringify(v)}`)
    .join(",")
  out.push(`${type}(${own})`)
  collect(props.children, out)
}

/**
 * Structural signature of the model for `id` at `level`: shapes, sizes, positions, rotations and colours of every primitive.
 * Two ids with the same signature draw the same geometry. The footprint comes from the catalogue.
 */
export function geometrySignature(id: string, level = 1): string | null {
  const def = BUILDINGS.find((d) => d.id === id)
  if (!def) return null
  const b = { id: `sig-${id}`, type: id, x: 0, y: 0, rotation: 0, level, status: "active", endsAt: null, buffer: 0, connected: true, jobs: [] } as unknown as Building
  const out: string[] = []
  collect(modelFor(id)({ b, def, w: def.width, h: def.height }), out)
  let h = 2166136261
  const src = out.join(";")
  for (let i = 0; i < src.length; i++) h = Math.imul(h ^ src.charCodeAt(i), 16777619) >>> 0
  return `${h.toString(16).padStart(8, "0")}:${out.length}`
}
