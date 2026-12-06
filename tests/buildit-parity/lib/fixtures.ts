import { BUILDING_BY_ID } from "@/lib/game/config"
import { createInitialCity, simulate } from "@/lib/game/engine"
import type { Building, CityState, CityStats } from "@/lib/game/types"

export const T0 = Date.UTC(2026, 0, 1)

/** A finished, connected building with sane defaults. Ids are caller-supplied so ordering is deterministic. */
export function mk(id: string, type: string, x: number, y: number, over: Partial<Building> = {}): Building {
  return { id, type, x, y, rotation: 0, level: 1, status: "active", endsAt: null, buffer: 0, connected: true, jobs: [], ...over } as Building
}

export function def(type: string) {
  const d = BUILDING_BY_ID.get(type)
  if (!d) throw new Error(`unknown building type ${type}`)
  return d
}

/**
 * A road-connected test city for `simulate()`.
 *
 *   City Hall 4x4 at (8,8); a street spine at x=12 running south; buildings are
 *   stacked along the east side of the spine (x=14) in the order given, each
 *   `gap` tiles apart so footprints never overlap and every one touches the road.
 */
export function roadCity(placements: { id: string; type: string; y?: number; over?: Partial<Building> }[], opts: { gap?: number } = {}): { city: CityState; at: Record<string, { x: number; y: number }> } {
  const gap = opts.gap ?? 0
  const at: Record<string, { x: number; y: number }> = {}
  const buildings: Building[] = [mk("hall", "city_hall", 8, 8, { connected: false })]
  let y = 8
  for (const p of placements) {
    const d = def(p.type)
    const py = p.y ?? y
    buildings.push(mk(p.id, p.type, 14, py, { connected: false, ...p.over }))
    at[p.id] = { x: 14, y: py }
    y = Math.max(y, py + d.height + gap)
  }
  const spineEnd = Math.max(y, 12)
  for (let sy = 8; sy < spineEnd; sy += 2) buildings.push(mk(`road-${sy}`, "street", 12, sy, { connected: false }))
  const base = createInitialCity("parity-city", T0)
  return { city: { ...base, buildings }, at }
}

export function stats(placements: Parameters<typeof roadCity>[0], opts?: Parameters<typeof roadCity>[1]): CityStats {
  return simulate(roadCity(placements, opts).city)
}

/** A finished Residential_Zone (tier-driven, 1/2/5 service-demand units by definition). */
export function zone(id: string, x: number, y: number, defId = "residential_zone", over: Partial<Building> = {}): Building {
  return mk(id, defId, x, y, { tier: defId, evolutionStage: 0, residents: 52, ...over })
}
