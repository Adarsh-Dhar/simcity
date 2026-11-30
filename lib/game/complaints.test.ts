import { describe, expect, it } from "vitest"
import { ABANDONMENT, COMPLAINT_SETTINGS, HOUR_MS } from "./config"
import { residentialMaxPopulation } from "./residential.catalogue"
import { settle } from "./engine"
import { BASE_TIME, freshCity } from "./test-utils"
import type { Building, CityState } from "./types"

function cityWithZone(): { city: CityState; zoneId: string } {
  const base = freshCity("cmp", BASE_TIME)
  const hall: Building = { id: "cmp-hall", type: "city_hall", x: 8, y: 8, rotation: 0, level: 1, status: "active", endsAt: null, buffer: 0, connected: true, jobs: [] }
  const zone: Building = {
    id: "cmp-zone",
    type: "residential_zone",
    x: 12,
    y: 8,
    rotation: 0,
    level: 1,
    status: "active",
    endsAt: null,
    buffer: 0,
    connected: true,
    jobs: [],
    residents: residentialMaxPopulation("residential_zone"),
    tier: "residential_zone",
  }
  const road: Building = { id: "cmp-road", type: "street", x: 12, y: 10, rotation: 0, level: 1, status: "active", endsAt: null, buffer: 0, connected: true, jobs: [] }
  return { city: { ...base, buildings: [...base.buildings, hall, road, zone] }, zoneId: zone.id }
}

const zoneOf = (c: CityState, id: string) => c.buildings.find((b) => b.id === id)!

describe("complaints and abandonment", () => {
  it("creates one complaint per unmet need and keeps them all", () => {
    const { city, zoneId } = cityWithZone()
    const { state } = settle(city, BASE_TIME + HOUR_MS)
    const z = zoneOf(state, zoneId)
    const types = (z.complaints ?? []).map((c) => c.type)
    expect(types).toContain("no_sewage")
    expect(new Set(types).size).toBe(types.length)
    expect(types.length).toBeGreaterThan(COMPLAINT_SETTINGS.displayCap)
  })

  it("abandons after the grace period and excludes residents from population", () => {
    const { city, zoneId } = cityWithZone()
    const early = settle(city, BASE_TIME + HOUR_MS).state
    expect(zoneOf(early, zoneId).abandoned).toBeFalsy()
    const later = settle(early, BASE_TIME + HOUR_MS + ABANDONMENT.gracePeriodSeconds * 1000 + 1000).state
    const z = zoneOf(later, zoneId)
    expect(z.abandoned).toBe(true)
    expect(z.residents).toBe(0)
    expect(later.population).toBe(0)
  })
})
