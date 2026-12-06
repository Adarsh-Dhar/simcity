// Feature: simcity-buildit-parity, Property 23: Complaint lifecycle tracks unmet needs
// **Validates: Requirements 8.2, 8.7**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import type { ComplaintType } from "../config"
import { residentialMaxPopulation } from "../residential.catalogue"
import { settle } from "../engine"
import { BASE_TIME, freshCity } from "../test-utils"
import type { Building, CityState } from "../types"

const MIN_MS = 60 * 1000

/** Each need paired with a building that fixes it, at a fixed spot on the road row. City Hall provides no utilities (EA Services 2.0); area services cover a rectangle, so emergency providers sit close to the zone. */
const FIXES: readonly { need: ComplaintType; provider: string; pos: [number, number] }[] = [
  { need: "no_power", provider: "wind_turbine", pos: [2, 14] },
  { need: "no_water", provider: "water_tower", pos: [4, 14] },
  { need: "no_sewage", provider: "sewage_plant", pos: [6, 14] },
  { need: "no_garbage", provider: "recycling_center", pos: [23, 14] },
  { need: "no_fire", provider: "fire_station", pos: [12, 14] },
  { need: "no_police", provider: "police_station", pos: [14, 14] },
  { need: "no_health", provider: "clinic", pos: [16, 14] },
  { need: "no_education", provider: "school", pos: [18, 14] },
]

const ZONE_ID = "p23-zone"

function baseCity(): CityState {
  const base = freshCity("p23", BASE_TIME)
  const common = { rotation: 0 as const, level: 1, status: "active" as const, endsAt: null, buffer: 0, connected: true, jobs: [] }
  const hall: Building = { id: "p23-hall", type: "city_hall", x: 8, y: 8, ...common }
  const zone: Building = {
    id: ZONE_ID,
    type: "residential_zone",
    x: 12,
    y: 8,
    ...common,
    residents: residentialMaxPopulation("residential_zone"),
    tier: "residential_zone",
  }
  // A road row under the hall so providers placed along it are connected, plus a
  // street linking the zone (which sits beside the hall) to that network.
  const roads: Building[] = [
    ...Array.from({ length: 12 }, (_, i) => ({ id: `p23-road-${i}`, type: "street", x: i * 2, y: 12, ...common })),
    { id: "p23-link", type: "street", x: 12, y: 10, ...common },
  ]
  return { ...base, buildings: [hall, zone, ...roads] }
}

/** The city with exactly the providers of the `present` needs. */
function withProviders(city: CityState, present: ReadonlySet<ComplaintType>): CityState {
  const kept = city.buildings.filter((b) => !b.id.startsWith("p23-prov-"))
  const providers: Building[] = FIXES.flatMap((f, i) =>
    present.has(f.need)
      ? [{ id: `p23-prov-${f.need}`, type: f.provider, x: f.pos[0], y: f.pos[1], rotation: 0 as const, level: 1, status: "active" as const, endsAt: null, buffer: 0, connected: true, jobs: [] }]
      : [],
  )
  return { ...city, buildings: [...kept, ...providers] }
}

const arbStep = fc.subarray(FIXES.map((f) => f.need))

describe("Property 23: Complaint lifecycle tracks unmet needs", () => {
  it("active complaint types equal the unmet needs, with no duplicates and stable timestamps", () => {
    fc.assert(
      fc.property(fc.array(arbStep, { minLength: 1, maxLength: 5 }), (steps) => {
        let city = baseCity()
        let now = BASE_TIME
        let prev = new Map<ComplaintType, { id: string; createdAt: number }>()
        for (const present of steps) {
          const presentSet = new Set(present)
          const expected = FIXES.map((f) => f.need).filter((n) => !presentSet.has(n))
          city = withProviders(city, presentSet)
          now += 10 * MIN_MS
          city = settle(city, now).state
          const zone = city.buildings.find((b) => b.id === ZONE_ID)!
          const complaints = zone.complaints ?? []
          const types = complaints.map((c) => c.type)

          // Exactly one complaint per unmet need, none for resolved needs.
          expect(new Set(types).size).toBe(types.length)
          expect([...types].sort()).toEqual([...expected].sort())

          // A complaint that persists across steps keeps its identity and creation time.
          for (const c of complaints) {
            const before = prev.get(c.type)
            if (before) {
              expect(c.id).toBe(before.id)
              expect(c.createdAt).toBe(before.createdAt)
            }
          }
          prev = new Map(complaints.map((c) => [c.type, { id: c.id, createdAt: c.createdAt }]))
        }
      }),
      { numRuns: 100 },
    )
  })
})
