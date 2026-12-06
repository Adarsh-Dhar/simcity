// Feature: simcity-buildit-parity, Property 26: Abandonment and restoration are inverse transitions driven by Complaint duration
// **Validates: Requirements 9.1, 9.2, 9.3**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { ABANDONMENT, type ComplaintType } from "../config"
import { residentialMaxPopulation } from "../residential.catalogue"
import { settle, zoneTaxPerHour } from "../engine"
import { BASE_TIME, freshCity } from "../test-utils"
import type { Building, CityState } from "../types"

const GRACE_MS = ABANDONMENT.gracePeriodSeconds * 1000
const T0 = BASE_TIME + 60 * 1000

/** Needs a provider can fix. City Hall provides no utilities (EA Services 2.0); area services cover a rectangle, so emergency providers sit close to the zone. */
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

const ZONE_ID = "p26-zone"
const CAPACITY = residentialMaxPopulation("residential_zone")

function baseCity(): CityState {
  const base = freshCity("p26", BASE_TIME)
  const common = { rotation: 0 as const, level: 1, status: "active" as const, endsAt: null, buffer: 0, connected: true, jobs: [] }
  const hall: Building = { id: "p26-hall", type: "city_hall", x: 8, y: 8, ...common }
  const zone: Building = { id: ZONE_ID, type: "residential_zone", x: 12, y: 8, ...common, residents: CAPACITY, tier: "residential_zone" }
  const roads: Building[] = [
    ...Array.from({ length: 12 }, (_, i) => ({ id: `p26-road-${i}`, type: "street", x: i * 2, y: 12, ...common })),
    { id: "p26-link", type: "street", x: 12, y: 10, ...common },
  ]
  return { ...base, buildings: [hall, zone, ...roads] }
}

function withProviders(city: CityState, present: ReadonlySet<ComplaintType>): CityState {
  const kept = city.buildings.filter((b) => !b.id.startsWith("p26-prov-"))
  const providers: Building[] = FIXES.flatMap((f, i) =>
    present.has(f.need)
      ? [{ id: `p26-prov-${f.need}`, type: f.provider, x: f.pos[0], y: f.pos[1], rotation: 0 as const, level: 1, status: "active" as const, endsAt: null, buffer: 0, connected: true, jobs: [] }]
      : [],
  )
  return { ...city, buildings: [...kept, ...providers] }
}

const zoneOf = (c: CityState) => c.buildings.find((b) => b.id === ZONE_ID)!

/** A zone with complaints opened at T0 and then abandoned once the grace period has passed. */
function abandonedCity(): CityState {
  const opened = settle(baseCity(), T0).state
  const z = zoneOf(opened)
  expect(z.abandoned).toBeFalsy()
  expect((z.complaints ?? []).length).toBeGreaterThan(0)
  const abandoned = settle(opened, Math.max(...(z.complaints ?? []).map((c) => c.createdAt)) + GRACE_MS + 1000).state
  expect(zoneOf(abandoned).abandoned).toBe(true)
  return abandoned
}

describe("Property 26: abandonment and restoration", () => {
  it("abandons only once a Complaint has been open longer than the grace period, holding residents and tax at 0", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 3 * GRACE_MS }), (extra) => {
        const opened = settle(baseCity(), T0).state
        // Within the grace period: still active.
        const createdAt = Math.min(...(zoneOf(opened).complaints ?? []).map((c) => c.createdAt))
        const within = settle(opened, createdAt + GRACE_MS - 1000).state
        expect(zoneOf(within).abandoned).toBeFalsy()
        expect(zoneOf(within).residents).toBe(CAPACITY)
        // Beyond the grace period: abandoned.
        const after = settle(opened, createdAt + GRACE_MS + extra).state
        const z = zoneOf(after)
        expect(z.abandoned).toBe(true)
        expect(z.residents).toBe(0)
        expect(zoneTaxPerHour(z)).toBe(0)
      }),
      { numRuns: 100 },
    )
  })

  it("restores to tier capacity once every Complaint is resolved, and stays abandoned while any remains", () => {
    const abandoned = abandonedCity()
    const allNeeds = FIXES.map((f) => f.need)
    fc.assert(
      fc.property(fc.subarray(allNeeds), fc.integer({ min: 1000, max: 2 * GRACE_MS }), (present, dt) => {
        const city = withProviders(abandoned, new Set(present))
        const z = zoneOf(settle(city, abandoned.lastSettledAt + dt).state)
        if (present.length === allNeeds.length) {
          expect(z.abandoned).toBeFalsy()
          expect(z.residents).toBe(CAPACITY)
          expect(z.complaints ?? []).toHaveLength(0)
        } else {
          expect(z.abandoned).toBe(true)
          expect(z.residents).toBe(0)
          expect(zoneTaxPerHour(z)).toBe(0)
        }
      }),
      { numRuns: 100 },
    )
  })
})
