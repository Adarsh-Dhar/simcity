"use client"
import { useMemo, useRef } from "react"
import { useFrame } from "@react-three/fiber"
import type { MeshStandardMaterial } from "three"
import { BUILD_MARGIN, GRID, type RegionMapLayout } from "@/lib/game/config"
import { themedRegionById } from "@/lib/game/themes"
import { waterShimmer } from "./water-models"

/** Terrain, palette and props of a Themed_Region; omit for the Capital_City. */
export type SceneRegion = Pick<RegionMapLayout, "terrain" | "palette" | "props">

/** Scene region for a `CityState.satelliteTheme` id (ladder, retired tech or future); null for the Capital_City or an unknown id. */
export function sceneRegionForTheme(themeId: string | undefined | null): SceneRegion | null {
  const def = themedRegionById(themeId)
  return def ? { terrain: def.mapLayout.terrain, palette: def.mapLayout.palette, props: def.mapLayout.props } : null
}

type PropShape = "cone" | "box" | "cylinder" | "sphere"
export const PROP_SHAPES: Record<string, { shape: PropShape; size: [number, number, number]; accent: boolean }> = {
  crane: { shape: "box", size: [0.3, 2.4, 0.3], accent: true },
  container_stack: { shape: "box", size: [1.2, 0.8, 0.6], accent: true },
  smokestack: { shape: "cylinder", size: [0.3, 2.2, 0.3], accent: false },
  pine_tree: { shape: "cone", size: [0.6, 1.8, 0.6], accent: false },
  log_pile: { shape: "cylinder", size: [0.5, 0.9, 0.5], accent: true },
  cabin: { shape: "box", size: [1, 0.8, 1], accent: true },
  antenna: { shape: "cylinder", size: [0.08, 2.4, 0.08], accent: true },
  solar_panel: { shape: "box", size: [1.2, 0.1, 0.8], accent: true },
  glass_tower: { shape: "box", size: [0.7, 2.2, 0.7], accent: true },
  cactus: { shape: "cylinder", size: [0.2, 1.1, 0.2], accent: false },
  mesa_rock: { shape: "box", size: [1.4, 1.2, 1.1], accent: true },
  adobe_wall: { shape: "box", size: [1.6, 0.6, 0.3], accent: true },
  palm_tree: { shape: "cylinder", size: [0.12, 1.8, 0.12], accent: true },
  pier: { shape: "box", size: [0.5, 0.1, 2], accent: true },
  beach_hut: { shape: "cone", size: [0.8, 0.9, 0.8], accent: true },
  snow_pine: { shape: "cone", size: [0.6, 1.6, 0.6], accent: false },
  ice_block: { shape: "box", size: [0.9, 0.7, 0.9], accent: false },
  steam_vent: { shape: "sphere", size: [0.35, 0.35, 0.35], accent: false },
}
const PROP_FALLBACK = { shape: "box" as PropShape, size: [0.8, 0.8, 0.8] as [number, number, number], accent: true }
const PROPS_PER_KIND = 10
const BUILD_W = GRID.width - BUILD_MARGIN * 2
const BUILD_H = GRID.height - BUILD_MARGIN * 2

/** Deterministic spots on the apron ring outside the buildable area. */
export function regionPropSpots(count: number): { x: number; z: number; rot: number }[] {
  const out: { x: number; z: number; rot: number }[] = []
  const hx = BUILD_W / 2 + 1
  const hz = BUILD_H / 2 + 1
  const outX = GRID.width / 2 + BUILD_MARGIN - 1
  const outZ = GRID.height / 2 + BUILD_MARGIN - 1
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + 0.37
    const k = 0.35 + ((i * 7) % 5) / 8
    out.push({ x: Math.cos(a) * (hx + (outX - hx) * k), z: Math.sin(a) * (hz + (outZ - hz) * k), rot: a * 3 })
  }
  return out
}

/** Water strip along the south apron, tinted by the region palette. Static when motion is reduced. */
function RegionWater({ region, reducedMotion }: { region: SceneRegion; reducedMotion: boolean }) {
  const mat = useRef<MeshStandardMaterial>(null)
  useFrame(({ clock }) => {
    const m = mat.current
    if (!m || reducedMotion) return
    m.opacity = 0.35 + waterShimmer(clock.elapsedTime) * 0.65
  })
  const wide = region.terrain === "coast" || region.terrain === "island"
  const depth = wide ? 1.8 : 0.9
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.015, (GRID.height + 2 * BUILD_MARGIN) / 2 - depth / 2]} raycast={() => null}>
      <planeGeometry args={[GRID.width + 2 * BUILD_MARGIN, depth]} />
      <meshStandardMaterial ref={mat} color={region.palette.water} roughness={0.4} transparent opacity={reducedMotion ? 1 : 0.9} />
    </mesh>
  )
}

/** Palette-tinted water and the region's props on the apron ring. */
export function RegionTerrain({ region, reducedMotion = false }: { region: SceneRegion; reducedMotion?: boolean }) {
  const spots = useMemo(() => regionPropSpots(Math.max(1, region.props.length) * PROPS_PER_KIND), [region.props.length])
  return (
    <group>
      <RegionWater region={region} reducedMotion={reducedMotion} />
      {region.props.length > 0 &&
        spots.map((s, i) => {
          const def = PROP_SHAPES[region.props[i % region.props.length]] ?? PROP_FALLBACK
          const [w, h, d] = def.size
          return (
            <mesh key={i} position={[s.x, h / 2, s.z]} rotation={[0, s.rot, 0]} raycast={() => null} castShadow>
              {def.shape === "cone" ? <coneGeometry args={[w, h, 6]} /> : def.shape === "cylinder" ? <cylinderGeometry args={[w, w, h, 8]} /> : def.shape === "sphere" ? <sphereGeometry args={[w, 10, 8]} /> : <boxGeometry args={[w, h, d]} />}
              <meshStandardMaterial color={def.accent ? region.palette.accent : region.palette.ground} roughness={0.9} />
            </mesh>
          )
        })}
    </group>
  )
}
