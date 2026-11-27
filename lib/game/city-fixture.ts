import { BUILDINGS, GRID, type BuildingCategory } from "./config"
import { OFFICIAL_REGIONS } from "./regions.catalogue"
import { findRailLines } from "./rail"
import { TRAINS } from "./tuning"
import type { Building, RailState } from "./types"

// City_Fixture and Reference_Angles for the full-city visual and performance tests
// (buildit-mechanics-parity-rebuild Req 25.1-25.4, 25.6). Pure data: the Playwright spec
// e2e/visual-fullcity.spec.ts seeds the fixture into a disposable database and drives the camera.

export type FixtureLighting = "day" | "night"
export const FIXTURE_LIGHTING: readonly FixtureLighting[] = ["day", "night"]

export interface ReferenceAngle {
  /** Unique name; used in baseline file names and failure messages. */
  name: string
  /** Camera position in world units (x, y, z). */
  position: readonly [number, number, number]
  /** Orbit target in world units (x, y, z). */
  target: readonly [number, number, number]
  /** Vertical field of view in degrees (the scene camera uses 40). */
  fov: number
  /** Maximum percentage (0 to 5) of differing pixels before the comparison fails (Req 25.4). */
  thresholdPercent: number
}

/**
 * World-space centre of the fixture's built area (tile 16, 22), using the scene's mapping
 * `tile - (size - 1) / 2` on each axis.
 */
const TARGET: readonly [number, number, number] = [16 - (GRID.width - 1) / 2, 0, 22 - (GRID.height - 1) / 2]

const DEG = Math.PI / 180
const round2 = (n: number) => Math.round(n * 100) / 100

/**
 * Camera on an orbit around TARGET. `polarDeg` is measured from vertical; the scene limits it to
 * 30 to 60 degrees and the orbit distance to about 23.8 to 95.3 (camera-controller limits), so
 * every angle below lies inside those limits and the scene never clamps it.
 */
function orbit(polarDeg: number, azimuthDeg: number, distance: number): ReferenceAngle["position"] {
  const polar = polarDeg * DEG
  const az = azimuthDeg * DEG
  return [
    round2(TARGET[0] + distance * Math.sin(polar) * Math.sin(az)),
    round2(TARGET[1] + distance * Math.cos(polar)),
    round2(TARGET[2] + distance * Math.sin(polar) * Math.cos(az)),
  ]
}

export const REFERENCE_ANGLES: readonly ReferenceAngle[] = [
  { name: "top-down", position: orbit(30, 0, 60), target: TARGET, fov: 40, thresholdPercent: 1 },
  { name: "isometric", position: orbit(45, 45, 55), target: TARGET, fov: 40, thresholdPercent: 2 },
  { name: "street-level", position: orbit(60, 30, 24), target: TARGET, fov: 40, thresholdPercent: 3 },
  { name: "skyline", position: orbit(60, 225, 90), target: TARGET, fov: 40, thresholdPercent: 3 },
]

/** Baseline file stem for one comparison, e.g. `fullcity-isometric-night`. */
export function baselineName(angle: ReferenceAngle, lighting: FixtureLighting): string {
  return `fullcity-${angle.name}-${lighting}`
}

export interface CityFixture {
  buildings: Building[]
  rail: RailState
  /** Official_Region ids whose style the fixture covers (rendered through the region switcher). */
  regionIds: string[]
  /** Categories with at least one building. */
  categories: BuildingCategory[]
}

const make = (id: string, type: string, x: number, y: number): Building => ({
  id,
  type,
  x,
  y,
  rotation: 0,
  level: 1,
  status: "active",
  endsAt: null,
  buffer: 0,
  connected: true,
  jobs: [],
})

/**
 * Builds the seeded City_Fixture: a street cross (one intersection), one building of every
 * non-road category, a two-station rail line with one train. Vehicles, trees, parks and water
 * tiles come from the scene (traffic over the roads, landscaping, the park building and terrain).
 */
export function buildCityFixture(): CityFixture {
  const buildings: Building[] = []
  const road = BUILDINGS.find((b) => b.category === "road" && b.id === "street") ?? BUILDINGS.find((b) => b.category === "road")
  if (!road) throw new Error("no road building in the catalogue")
  // Horizontal street at y = 8 (x 8..24) and vertical street at x = 16 (y 2..14); they cross at (16, 8).
  for (let x = 8; x <= 24; x += 2) buildings.push(make(`fx-road-h-${x}`, road.id, x, 8))
  for (let y = 2; y <= 14; y += 2) if (y !== 8) buildings.push(make(`fx-road-v-${y}`, road.id, 16, y))

  const categories: BuildingCategory[] = ["housing", "resource", "commercial", "industry", "utility", "service", "park", "storage"]
  categories.forEach((category, i) => {
    const def = BUILDINGS.find((b) => b.category === category && b.id !== TRAINS.stationBuildingId && b.id !== TRAINS.trackBuildingId)
    if (!def) throw new Error(`no ${category} building in the catalogue`)
    buildings.push(make(`fx-${category}`, def.id, 4 + (i % 4) * 10, 18 + Math.floor(i / 4) * 8))
  })

  // Rail: station, two track pieces, station (touching), 2 rows tall.
  buildings.push(make("fx-rail-a", TRAINS.stationBuildingId, 8, 38))
  buildings.push(make("fx-rail-t1", TRAINS.trackBuildingId, 12, 38))
  buildings.push(make("fx-rail-t2", TRAINS.trackBuildingId, 14, 38))
  buildings.push(make("fx-rail-b", TRAINS.stationBuildingId, 16, 38))

  const line = findRailLines(buildings)[0]
  const rail: RailState = { lines: line ? { [line.id]: { trains: [{ id: "fx-train", lineId: line.id, level: 1 }], pendingRailCurrency: 0 } } : {} }
  return {
    buildings,
    rail,
    regionIds: OFFICIAL_REGIONS.map((r) => r.id),
    categories: [...new Set(buildings.map((b) => BUILDINGS.find((d) => d.id === b.type)?.category as BuildingCategory))],
  }
}

/** Frame-time budget of Req 25.10 and 25.11. */
export const PERFORMANCE_BUDGET = { warmupFrames: 60, measuredFrames: 300, maxAverageMs: 33 } as const
