import { describe, expect, it } from "vitest"
import {
  RESIDENTIAL_DEFINITIONS,
  RESIDENTIAL_DEFINITION_IDS,
  residentialDefinition,
  residentialMaxPopulation,
  residentialStage,
  residentialStageCapacity,
} from "./residential.catalogue"
import { deliverMaterial, moveBuilding, placeBuilding, requestResidentialUpgrade, settle, startPlanStage } from "./engine"
import type { PlaceRequest } from "./engine"
import { BASE_TIME, freshCity } from "./test-utils"
import type { Building, CityState, StorableId } from "./types"

const HOUR = 3_600_000
const ZONE = "residential_zone"

function mustPlace(city: CityState, req: PlaceRequest, now: number): CityState {
  const r = placeBuilding(city, req, now)
  if (!r.ok) throw new Error(`placement of ${req.type} failed: ${JSON.stringify(r)}`)
  return r.state
}

/** City with hall, road, power and water, plus funds/materials for a zone at (14,12). */
function readyCity(simoleons = 900_000): { city: CityState; now: number } {
  let city: CityState = {
    ...freshCity("res", BASE_TIME),
    buildings: [],
    level: 20,
    simoleons,
    inventory: {
      ...freshCity("res", BASE_TIME).inventory,
      planks: 500,
      bricks: 500,
      nails: 500,
      hammer: 500,
      cement: 500,
      glass: 500,
      metal: 500,
    } as CityState["inventory"],
  }
  city = mustPlace(city, { type: "city_hall", x: 10, y: 10 }, BASE_TIME)
  for (const x of [14, 16, 18, 20, 22, 24]) city = mustPlace(city, { type: "street", x, y: 10 }, BASE_TIME)
  city = mustPlace(city, { type: "power_plant", x: 20, y: 12 }, BASE_TIME)
  city = mustPlace(city, { type: "water_tower", x: 24, y: 12 }, BASE_TIME)
  const now = BASE_TIME + HOUR
  city = settle(city, now).state
  if (simoleons !== 900_000) city = { ...city, simoleons }
  return { city, now }
}

/** Place a residential zone and request its first upgrade so a plan exists. */
function placedZoneWithPlan(city: CityState, now: number, type = ZONE): { city: CityState; zoneId: string } {
  const placed = mustPlace(city, { type, x: 14, y: 12 }, now)
  const zoneId = placed.buildings.find((b) => b.type === type)!.id
  const r = requestResidentialUpgrade(placed, zoneId, now)
  if (!r.ok) throw new Error(`upgrade request failed: ${JSON.stringify(r)}`)
  return { city: r.state, zoneId }
}

function zoneOf(city: CityState, type: string): Building {
  const z = city.buildings.find((b) => b.type === type)
  if (!z) throw new Error(`no zone ${type}`)
  return z
}

/** Replace one building's plan stage fields (test-only mutation). */
function withStage(city: CityState, buildingId: string, patch: (s: NonNullable<Building["plan"]>["stages"][number]) => void): CityState {
  return {
    ...city,
    buildings: city.buildings.map((b) =>
      b.id === buildingId && b.plan
        ? { ...b, plan: { ...b.plan, stages: b.plan.stages.map((s, i) => (i === 0 ? ((p) => (patch(p), p))({ ...s }) : s)) } }
        : b,
    ),
  }
}

describe("residential catalogue", () => {
  it("exposes per-stage data for every definition with non-decreasing capacities", () => {
    for (const id of RESIDENTIAL_DEFINITION_IDS) {
      const def = RESIDENTIAL_DEFINITIONS[id]
      expect(def.stages.length).toBeGreaterThan(0)
      def.stages.forEach((s, i) => {
        expect(s.stage).toBe(i)
        expect(s.populationCapacity).toBeGreaterThan(0)
        if (i > 0) {
          expect(s.materials).toBeDefined()
          expect(s.constructionSeconds).toBeGreaterThan(0)
        }
      })
      for (let i = 1; i < def.stages.length; i++) {
        expect(def.stages[i].populationCapacity).toBeGreaterThanOrEqual(def.stages[i - 1].populationCapacity)
      }
      expect(def.stages[def.stages.length - 1].populationCapacity).toBe(residentialMaxPopulation(id))
    }
  })

  it("uses explicit per-stage population capacities, not a formula", () => {
    // Sourced Residential Zone schedule (community references).
    expect(residentialStage(ZONE, 0)!.populationCapacity).toBe(52)
    expect(residentialStage(ZONE, 5)!.populationCapacity).toBe(1836)
    expect(residentialStageCapacity(ZONE, 99)).toBe(1836)
    expect(residentialStageCapacity(ZONE, -3)).toBe(52)
  })
})

describe("residential plan lifecycle", () => {
  it("places a zone active at stage 0 with base population and no plan", () => {
    const { city, now } = readyCity()
    const placed = mustPlace(city, { type: ZONE, x: 14, y: 12 }, now)
    const zone = zoneOf(placed, ZONE)
    expect(zone.status).toBe("active")
    expect(zone.plan).toBeUndefined()
    expect(zone.residents).toBe(residentialStage(ZONE, 0)!.populationCapacity)
    expect(zone.evolutionStage).toBe(0)
    expect(zone.tier).toBe(ZONE)
  })

  it("attaches per-stage data and expiry to upgrade plans", () => {
    const { city, now } = readyCity()
    const { city: planned, zoneId } = placedZoneWithPlan(city, now)
    const plan = planned.buildings.find((b) => b.id === zoneId)!.plan!
    expect(plan.tier).toBe(ZONE)
    expect(plan.refreshedAt).toBe(now)
    expect(plan.expiresAt).toBeNull()
    // residential_zone has 6 stages; the first upgrade plan covers stages 1-5.
    expect(plan.stages).toHaveLength(residentialDefinition(ZONE)!.stages.length - 1)
    for (const s of plan.stages) {
      expect(s.populationCapacity).toBeGreaterThan(0)
      expect(s.appearanceId).toBeTruthy()
      expect(s.styleId).toBeTruthy()
      expect(s.stageIndex).toBeDefined()
    }
  })

  it("rejects delivery to a stage above the city level", () => {
    const { city, now } = readyCity()
    const { city: planned, zoneId } = placedZoneWithPlan(city, now)
    const patched = withStage(planned, zoneId, (s) => {
      s.unlockLevel = 999
    })
    const [mat] = Object.keys(patched.buildings.find((b) => b.id === zoneId)!.plan!.stages[0].materials) as StorableId[]
    const r = deliverMaterial(patched, zoneId, mat, 1, now + 1000)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error.code).toBe("locked")
  })

  it("rejects starting the stage when the coins are unaffordable", () => {
    const { city, now } = readyCity()
    const { city: planned, zoneId } = placedZoneWithPlan(city, now)
    let placed = { ...planned, simoleons: 10 }
    placed = withStage(placed, zoneId, (s) => {
      s.coinsCost = 500
    })
    const entries = Object.entries(placed.buildings.find((b) => b.id === zoneId)!.plan!.stages[0].materials) as [
      StorableId,
      number,
    ][]

    for (const [mat, qty] of entries) {
      const r = deliverMaterial(placed, zoneId, mat, qty, now + 1000)
      if (!r.ok) throw new Error(`unexpected failure: ${JSON.stringify(r)}`)
      placed = r.state
    }
    expect(placed.simoleons).toBe(10)

    const fail = startPlanStage(placed, zoneId, now + 2000)
    expect(fail.ok).toBe(false)
    if (!fail.ok) expect(fail.error.code).toBe("unaffordable")
    expect(placed.simoleons).toBe(10)
    expect(placed.buildings.find((b) => b.id === zoneId)!.plan!.stages[0].startedAt).toBeNull()
  })

  it("charges coinsCost and starts the timer when affordable", () => {
    const { city, now } = readyCity(20_000)
    const { city: planned, zoneId } = placedZoneWithPlan(city, now)
    let placed = withStage(planned, zoneId, (s) => {
      s.coinsCost = 500
    })
    const stage = placed.buildings.find((b) => b.id === zoneId)!.plan!.stages[0]
    const simoleonsBefore = placed.simoleons
    for (const [mat, qty] of Object.entries(stage.materials) as [StorableId, number][]) {
      const r = deliverMaterial(placed, zoneId, mat, qty, now + 1000)
      if (!r.ok) throw new Error(`deliver failed: ${JSON.stringify(r)}`)
      placed = r.state
    }
    const started = startPlanStage(placed, zoneId, now + 2000)
    if (!started.ok) throw new Error(`start failed: ${JSON.stringify(started)}`)
    placed = started.state
    const st = placed.buildings.find((b) => b.id === zoneId)!.plan!.stages[0]
    expect(st.startedAt).not.toBeNull()
    expect(placed.simoleons).toBe(simoleonsBefore - 500)
  })

  it("grows residents and evolutionStage per completed stage", () => {
    const { city, now } = readyCity()
    const { city: planned, zoneId } = placedZoneWithPlan(city, now)
    let placed = planned
    let t = now
    const plan = placed.buildings.find((b) => b.id === zoneId)!.plan!
    for (let s = 0; s < plan.stages.length; s++) {
      const stage = placed.buildings.find((b) => b.id === zoneId)!.plan!.stages[s]
      for (const [mat, qty] of Object.entries(stage.materials) as [StorableId, number][]) {
        t += 1000
        const r = deliverMaterial(placed, zoneId, mat, qty, t)
        if (!r.ok) throw new Error(`deliver failed: ${JSON.stringify(r)}`)
        placed = r.state
      }
      t += 1000
      const started = startPlanStage(placed, zoneId, t)
      if (!started.ok) throw new Error(`start failed: ${JSON.stringify(started)}`)
      placed = started.state
      const endsAt = placed.buildings.find((b) => b.id === zoneId)!.plan!.stages[s].endsAt!
      placed = settle(placed, endsAt).state
      t = endsAt
      const zone = placed.buildings.find((b) => b.id === zoneId)!
      const expected = stage.populationCapacity ?? 0
      expect(zone.residents).toBe(Math.max(zone.residents ?? 0, expected))
      expect(zone.evolutionStage).toBe(stage.stageIndex)
    }
    const done = placed.buildings.find((b) => b.id === zoneId)!
    expect(done.plan).toBeUndefined()
    expect(done.residents).toBe(residentialMaxPopulation(ZONE))
    expect(done.evolutionStage).toBe(residentialDefinition(ZONE)!.stages.length - 1)
  })

  it("does not enforce a move cooldown while it is unverified", () => {
    const { city, now } = readyCity()
    const placed = mustPlace(city, { type: ZONE, x: 14, y: 12 }, now)
    const zid = zoneOf(placed, ZONE).id

    const first = moveBuilding(placed, zid, 16, 12, undefined, now + 1000)
    expect(first.ok).toBe(true)
    if (!first.ok) return
    expect(first.state.buildings.find((b) => b.id === zid)!.lastMovedAt).toBe(now + 1000)

    const second = moveBuilding(first.state, zid, 18, 12, undefined, now + 2000)
    expect(second.ok).toBe(true)
  })

  it("never refreshes or re-rolls plan materials while the TTL is unverified", () => {
    const { city, now } = readyCity()
    const { city: planned, zoneId } = placedZoneWithPlan(city, now)
    const before = planned.buildings.find((b) => b.id === zoneId)!.plan!.stages[0].materials

    const farFuture = now + 365 * 24 * HOUR
    const settled = settle(planned, farFuture).state
    const plan = settled.buildings.find((b) => b.id === zoneId)!.plan!
    expect(plan.refreshedAt).toBe(now)
    expect(plan.expiresAt).toBeNull()
    expect(plan.stages[0].materials).toEqual(before)
  })
})
