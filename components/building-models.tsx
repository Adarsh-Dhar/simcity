"use client"

import type { ReactNode } from "react"
import { useEffect, useRef } from "react"
import { useFrame } from "@react-three/fiber"
import type { Mesh } from "three"
import { BUILDINGS, type BuildingDef } from "@/lib/game/config"
import type { Building } from "@/lib/game/types"
import { variantForBuilding } from "@/lib/game/visuals"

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

const Highrise: ModelComponent = (p) => {
  const { b, box, heightScale } = makeCtx(p)
  const { w, h } = p
  const hh = (1.9 + b.level * 0.25) * heightScale
  return (
    <>
      {box("#9fc3e8", w * 0.8, hh, h * 0.8, 0, hh / 2, 0)}
      {box("#7aa8d4", w * 0.84, 0.12, h * 0.84, 0, hh, 0)}
      {[-1, 1].map((sx) => [-1, 1].map((sz) => box("#eaf4ff", 0.18, hh * 0.8, 0.1, sx * w * 0.28, hh / 2, sz * h * 0.28)))}
    </>
  )
}

const ApartmentBlock: ModelComponent = (p) => {
  const { b, box, cyl, wall, heightScale } = makeCtx(p)
  const { w, h } = p
  const hh = houseHeight(b) * heightScale
  return (
    <>
      {box(wall, w * 0.86, hh * 0.8, h * 0.86, 0, (hh * 0.8) / 2, 0)}
      {box("#8a6f55", w * 0.9, 0.14, h * 0.9, 0, hh * 0.8, 0)}
      {box("#5b7d99", w * 0.3, 0.5, 0.08, 0, hh * 0.4, h * 0.44)}
      {cyl("#7d8a94", 0.22, 0.22, 0.35, w * 0.3, hh * 0.8 + 0.17, -h * 0.2, 8)}
    </>
  )
}

/** cottage / small_house / townhouse: pitched roof + chimney. */
const House: ModelComponent = (p) => {
  const { b, box, cone, wall, roof, roofStyle, heightScale, under, opacity } = makeCtx(p)
  const { w, h, def } = p
  const hh = houseHeight(b) * heightScale
  const bodies = def.id === "townhouse" ? 3 : 1
  const bw = (w * 0.8) / bodies
  return (
    <>
      {Array.from({ length: bodies }, (_, i) => {
        const ox = (i - (bodies - 1) / 2) * bw
        return (
          <group key={i} position={[ox, 0, 0]}>
            {box(wall, bw * 0.92, hh * 0.62, h * 0.86, 0, (hh * 0.62) / 2, 0)}
            {roofStyle === "flat" && box(roof, bw * 0.96, 0.1, h * 0.9, 0, hh * 0.62 + 0.05, 0)}
            {roofStyle === "dome" && (
              <mesh position={[0, hh * 0.62, 0]} castShadow={!under} raycast={() => null}>
                <sphereGeometry args={[Math.min(bw, h) * 0.42, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
                <meshStandardMaterial color={roof} roughness={0.9} transparent={opacity < 1} opacity={opacity} />
              </mesh>
            )}
            {(roofStyle === "hip" || roofStyle === "gable") &&
              cone(roof, Math.max(bw, h * 0.86) * (roofStyle === "hip" ? 0.72 : 0.62), hh * (roofStyle === "hip" ? 0.5 : 0.62), 0, hh * 0.62 + hh * 0.25, 0, roofStyle === "hip" ? 4 : 3)}
            {box("#6d4c33", 0.16, 0.3, 0.16, bw * 0.28, hh * 0.75, -h * 0.2)}
          </group>
        )
      })}
    </>
  )
}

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
  const { box, under, opacity } = makeCtx(p)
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
    </>
  )
}

// ---------------------------------------------------------------------------
// industry

const Industry: ModelComponent = (p) => {
  const { b, box, cyl } = makeCtx(p)
  const { w, h, def } = p
  const hh = 0.7 + b.level * 0.05
  return (
    <>
      {box("#b98d5f", w * 0.9, hh, h * 0.85, 0, hh / 2, 0)}
      {box("#8a6a45", w * 0.94, 0.12, h * 0.89, 0, hh, 0)}
      {[-0.25, 0.25].map((x, i) => cyl(i === 0 ? "#c96f4a" : "#8d99a5", 0.16, 0.2, hh + 0.5, x * w, (hh + 0.5) / 2, -h * 0.25, 8))}
      {box("#5d4a33", w * 0.2, 0.3, 0.08, 0, 0.15, h * 0.43)}
      {def.id === "factory" && box("#7fae62", w * 0.2, 0.1, h * 0.2, w * 0.3, hh + 0.17, h * 0.2)}
    </>
  )
}

// ---------------------------------------------------------------------------
// commercial

const COMMERCIAL_PALETTES: Record<string, [string, string]> = {
  general_store: ["#e8b64c", "#8a5a2b"],
  grocery: ["#7fbf6a", "#4c7a3d"],
  cafe: ["#c98d5f", "#6d4c33"],
  market_square: ["#d9a05b", "#9c6b3d"],
  bank: ["#c9c2b4", "#6d7683"],
  mall: ["#b9c6d4", "#5d7290"],
}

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

const Shop: ModelComponent = (p) => {
  const { bv, box, heightScale } = makeCtx(p)
  const { w, h, def } = p
  const id = def.id
  const [wallC, trimC] = bv ? [bv.color, bv.roofColor] : (COMMERCIAL_PALETTES[id] ?? ["#d9c9a8", "#8a7a5f"])
  const hh = (id === "mall" ? 1.1 : 0.55) * heightScale
  return (
    <>
      {box(wallC, w * 0.88, hh, h * 0.88, 0, hh / 2, 0)}
      {box(trimC, w * 0.92, 0.14, h * 0.92, 0, hh, 0)}
      {box("#f5e9c9", w * 0.5, hh * 0.4, 0.06, 0, hh * 0.25, h * 0.45)}
      {id === "bank" && box("#e8c85a", 0.3, 0.3, 0.3, 0, hh + 0.15, 0)}
      {id === "mall" && [-0.2, 0, 0.2].map((x, i) => box("#8fb7df", 0.1, 0.7, 0.1, x * w, hh + 0.4, 0))}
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
  const { w, h } = p
  return (
    <>
      {box("#8a7a5f", w * 0.9, 0.3, h * 0.85, 0, 0.15, 0)}
      {cyl("#6d8a5a", w * 0.22, w * 0.22, 0.12, -w * 0.2, 0.34, 0, 12)}
      {cyl("#6d8a5a", w * 0.22, w * 0.22, 0.12, w * 0.2, 0.34, 0, 12)}
    </>
  )
}

/** garbage_dump / recycling_center. */
const Dump: ModelComponent = (p) => {
  const { box, cone } = makeCtx(p)
  const { w, h } = p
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

const Storage: ModelComponent = (p) => {
  const { box } = makeCtx(p)
  const { w, h } = p
  return (
    <>
      {box("#c9a97e", w * 0.92, 0.7, h * 0.9, 0, 0.35, 0)}
      {box("#8a6f4d", w * 0.96, 0.12, h * 0.94, 0, 0.76, 0)}
      {[-0.25, 0, 0.25].map((x, i) => box("#a8875f", 0.14, 0.5, 0.06, x * w, 0.35, h * 0.46))}
    </>
  )
}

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
  return (
    <>
      {box(def.id === "train_track" ? "#7a6f5f" : "#59636d", w * 0.96, 0.08, h * 0.96, 0, 0.04, 0)}
      {[-0.3, -0.1, 0.1, 0.3].map((z) => box("#6d4c33", w * 0.5, 0.05, 0.1, 0, 0.1, z * h))}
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

/** neo_exchange / neo_bank: stepped glass finance buildings. */
const NeoFinance: ModelComponent = (p) => {
  const { box } = makeCtx(p)
  const { w, h, def } = p
  const accent = def.id === "neo_bank" ? "#e8c85a" : "#4ad9c5"
  return (
    <>
      {box("#3a4a66", w * 0.9, 0.7, h * 0.85, 0, 0.35, 0)}
      {box("#4a6b9e", w * 0.6, 0.5, h * 0.55, 0, 0.95, 0)}
      {box(accent, w * 0.3, 0.2, h * 0.3, 0, 1.3, 0)}
      {box(accent, w * 0.5, 0.1, 0.06, 0, 0.5, h * 0.44)}
    </>
  )
}

const CourierDrone: ModelComponent = (p) => {
  const { box, cyl } = makeCtx(p)
  const { w, h } = p
  return (
    <>
      {box("#5d6068", w * 0.8, 0.1, h * 0.8, 0, 0.05, 0)}
      {cyl("#f5f0e0", w * 0.3, w * 0.3, 0.04, 0, 0.12, 0, 16)}
      {box("#d98c3a", 0.3, 0.14, 0.3, 0, 0.5, 0)}
      {[-1, 1].map((sx) => [-1, 1].map((sz) => cyl("#2e3440", 0.14, 0.14, 0.03, sx * 0.25, 0.62, sz * 0.25, 10)))}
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

// ---------------------------------------------------------------------------
// registry

/** Fallback model: renders nothing by hand so the caller draws the Procedural_Model instead. */
export const GenericBox: ModelComponent = () => null

/** Models for ids with a dedicated look. */
const DEDICATED: Record<string, ModelComponent> = {
  dirt_road: DirtRoad,
  avenue: Avenue,
  roundabout: Roundabout,
  highrise: Highrise,
  apartment_block: ApartmentBlock,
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
  neo_exchange: NeoFinance,
  neo_bank: NeoFinance,
  courier_drone: CourierDrone,
  control_hub: ControlHub,
}

/** Look used by every id of a category that has no dedicated model. */
const CATEGORY_DEFAULT: Partial<Record<BuildingDef["category"], ModelComponent>> = {
  road: Street,
  housing: House,
  industry: Industry,
  commercial: Shop,
  park: PocketPark,
  storage: Storage,
}

/** Building id -> model, one entry for every id that renders with a hand-built model. */
export const BUILDING_MODEL_REGISTRY: Record<string, ModelComponent> = (() => {
  const reg: Record<string, ModelComponent> = {}
  for (const def of BUILDINGS) {
    const m = DEDICATED[def.id] ?? CATEGORY_DEFAULT[def.category]
    if (m) reg[def.id] = m
  }
  return reg
})()

/** Building ids without a dedicated model; they render the Procedural_Model through GenericBox. */
export const KNOWN_FALLBACKS: ReadonlySet<string> = new Set(BUILDINGS.filter((d) => !(d.id in BUILDING_MODEL_REGISTRY)).map((d) => d.id))

/** The model for a building id, or GenericBox when the id has none. */
export function modelFor(id: string): ModelComponent {
  return BUILDING_MODEL_REGISTRY[id] ?? GenericBox
}
