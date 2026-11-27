// Unit tests for gap-closure M8. **Validates: Requirements 13.5, 13.7, 14.8, 14.9**
import { describe, it, expect } from "vitest"
import { createInitialCity } from "../engine"
import { setTimeOfDay, lightingAt, METEOROLOGY_CENTER_ID } from "../lighting"
import { FESTIVAL_OF_LIGHTS_ASSIGNMENTS, ASSIGNMENT_TEMPLATES } from "../contest"
import { FESTIVAL_SHORE_BUILDING, FESTIVAL_CANAL_ITEM, FESTIVAL_LIGHT_BUILDINGS } from "../festival"
import type { Building, CityState } from "../types"

const center = (): Building => ({
  id: "m1",
  type: METEOROLOGY_CENTER_ID,
  x: 0,
  y: 0,
  rotation: 0,
  level: 1,
  status: "active",
  endsAt: null,
  buffer: 0,
  connected: true,
  jobs: [],
})

const withCenter = (id: string): CityState => ({ ...createInitialCity(id, 0), buildings: [center()] })

describe("per-city timeOfDay (Req 13.5, 13.7)", () => {
  it("a Satellite city's timeOfDay is independent of the capital's", () => {
    const capital = withCenter("capital")
    const satellite: CityState = { ...withCenter("sat"), satelliteOf: "acct-1", satelliteTheme: "region-a" }
    const r = setTimeOfDay(capital, "midnight", false, 1000)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.state.timeOfDay?.mode).toBe("midnight")
    expect(satellite.timeOfDay).toBeUndefined()
    const s = setTimeOfDay(satellite, "noon", true, 2000)
    expect(s.ok).toBe(true)
    if (!s.ok) return
    expect(s.state.timeOfDay).toEqual({ mode: "noon", paused: true, pausedAt: 2000 })
    expect(r.state.timeOfDay?.mode).toBe("midnight")
    expect(lightingAt(s.state.timeOfDay, 5000).id).not.toBe(lightingAt(r.state.timeOfDay, 5000).id)
  })
})

describe("Festival of Lights data (Req 14.8)", () => {
  it("assignments have required fields, unique ids, and do not collide with base templates", () => {
    expect(FESTIVAL_OF_LIGHTS_ASSIGNMENTS.length).toBeGreaterThan(0)
    const baseIds = new Set(ASSIGNMENT_TEMPLATES.map((t) => t.id))
    const ids = new Set<string>()
    for (const t of FESTIVAL_OF_LIGHTS_ASSIGNMENTS) {
      expect(t.id).toBeTruthy()
      expect(t.name).toBeTruthy()
      expect(t.baseTarget).toBeGreaterThan(0)
      expect(t.contestPoints).toBeGreaterThan(0)
      expect(t.passPoints).toBeGreaterThan(0)
      expect(baseIds.has(t.id)).toBe(false)
      expect(ids.has(t.id)).toBe(false)
      ids.add(t.id)
    }
  })

  it("buildings have required fields and unique ids", () => {
    const defs = [FESTIVAL_SHORE_BUILDING, FESTIVAL_CANAL_ITEM, ...FESTIVAL_LIGHT_BUILDINGS]
    expect(new Set(defs.map((d) => d.id)).size).toBe(defs.length)
    for (const d of defs) {
      expect(d.name).toBeTruthy()
      expect(d.width).toBeGreaterThan(0)
      expect(d.height).toBeGreaterThan(0)
      expect(d.buildSeconds).toBeGreaterThan(0)
      expect(d.cost.coins).toBeGreaterThan(0)
    }
    expect(FESTIVAL_SHORE_BUILDING.maxLevel).toBeGreaterThan(1)
  })
})
