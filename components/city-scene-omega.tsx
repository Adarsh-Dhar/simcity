"use client"

// Sky_Bridge spans and dispatched Emergency_Drones (buildit-mechanics-parity-rebuild Req 8.7).

import { useMemo } from "react"
import { BUILDING_BY_ID, GRID } from "@/lib/game/config"
import type { Building, CityState } from "@/lib/game/types"

const BRIDGE_HEIGHT = 2.2

function centre(b: Building): { x: number; z: number } {
  const def = BUILDING_BY_ID.get(b.type)
  const swap = b.rotation === 1 || b.rotation === 3
  const w = def ? (swap ? def.height : def.width) : 1
  const h = def ? (swap ? def.width : def.height) : 1
  return { x: b.x + (w - 1) / 2 - (GRID.width - 1) / 2, z: b.y + (h - 1) / 2 - (GRID.height - 1) / 2 }
}

/** One span per Sky_Bridge between its two anchors, and one drone per drone dispatched at `now`. Render inside <Canvas>. */
export function OmegaServicesLayer({ buildings, omega, now }: { buildings: readonly Building[]; omega: CityState["omega"]; now: number }) {
  const spans = useMemo(() => {
    const byId = new Map(buildings.map((b) => [b.id, b]))
    return (omega?.skyBridges ?? []).flatMap((s) => {
      const a = byId.get(s.fromBuildingId)
      const b = byId.get(s.toBuildingId)
      if (!a || !b) return []
      const ca = centre(a)
      const cb = centre(b)
      return [{ id: s.id, x: (ca.x + cb.x) / 2, z: (ca.z + cb.z) / 2, length: Math.hypot(cb.x - ca.x, cb.z - ca.z), angle: Math.atan2(cb.z - ca.z, cb.x - ca.x) }]
    })
  }, [buildings, omega?.skyBridges])
  const drones = (omega?.drones ?? []).filter((d) => (d.busyUntil ?? 0) > now && d.targetTile)
  return (
    <>
      {spans.map((s) => (
        <mesh key={s.id} position={[s.x, BRIDGE_HEIGHT, s.z]} rotation={[0, -s.angle, 0]} raycast={() => null} castShadow>
          <boxGeometry args={[s.length, 0.16, 0.5]} />
          <meshStandardMaterial color="#9ad7ff" emissive="#2a6f9c" emissiveIntensity={0.4} transparent opacity={0.85} />
        </mesh>
      ))}
      {drones.map((d) => (
        <mesh key={d.id} position={[d.targetTile!.x - (GRID.width - 1) / 2, 1.6, d.targetTile!.y - (GRID.height - 1) / 2]} raycast={() => null}>
          <sphereGeometry args={[0.3, 12, 12]} />
          <meshStandardMaterial color="#ffd23f" emissive="#ff9f1c" emissiveIntensity={0.6} />
        </mesh>
      ))}
    </>
  )
}
