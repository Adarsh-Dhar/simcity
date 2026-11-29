import { describe, expect, it } from "vitest"
import {
  RESIDENTIAL_PLAN_TTL_MS,
  RESIDENTIAL_ZONE_MOVE_COOLDOWN_MS,
  RESIDENTIAL_ZONE_DEFS,
  rerollResidentialStageMaterials,
  residentialPlanMaterialPool,
  residentialStage,
  stagePopulationCapacity,
} from "./residential.catalogue"
import { RESIDENTIAL_TIERS, RESIDENTIAL_TIER_ORDER } from "./config"
import { deliverMaterial, moveBuilding, placeBuilding, settle } from "./engine"
import type { PlaceRequest } from "./engine"
import { BASE_TIME, freshCity } from "./test-utils"
import type { Building, CityState, StorableId } from "./types"

const HOUR = 3_600_000

function mustPlace(city: CityState, req: PlaceRequest, now: number): CityState {
  const r = placeBuilding(city, req, now)
  if (!r.ok) throw new Error(`placement of ${req.type} failed: ${JSON.stringify(r)}`)
  return r.state
}

/** City with hall, road, power and water, plus funds/materials for a zone at (14,12). */
function readyCity(simoleons = 900_000): { city: CityState; now: number } {
  let city: CityState = {
    ...freshCity("res", BASE_TIME),
    level: 20,
    simoleons,
    inventory: {
      ...freshCity("res", BASE_TIME).inventory,
      planks: 500,
      bricks: 500,
      tools: 500,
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
  // Applied after construction spending so tests control the exact balance.
  if (simoleons !== 900_000) city = { ...city, simoleons }
  return { city, now }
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
        ? { ...b, plan: { ...b.plan, stages: b.plan.stages.map((s, i) => (i === 0 ? ((p) => (patch(p), p))( { ...s }) : s)) } }
        : b,
    ),
  }
}

describe("residential zone catalogue", () => {
  it("derives per-stage data for every tier with capacities ramping to residentCapacity", () => {
    for (const tier of RESIDENTIAL_TIER_ORDER) {
      const def = RESIDENTIAL_ZONE_DEFS[tier]
      const src = RESIDENTIAL_TIERS[tier]
      expect(def.stages).toHaveLength(src.stages.length)
      def.stages.forEach((s, i) => {
        expect(s.stage).toBe(i + 1)
        expect(s.appearanceId.length).toBeGreaterThan(0)
        expect(s.styleId.length).toBeGreaterThan(0)
        expect(s.durationSeconds).toBe(src.stages[i].durationSeconds)
        expect(s.populationCapacity).toBeGreaterThan(0)
        expect(s.populationCapacity).toBeLessThanOrEqual(src.residentCapacity)
      })
      expect(def.stages[def.stages.length - 1].populationCapacity).toBe(src.residentCapacity)
      // Capacities are non-decreasing across stages.
      for (let i = 1; i < def.stages.length; i++) {
        expect(def.stages[i].populationCapacity).toBeGreaterThanOrEqual(def.stages[i - 1].populationCapacity)
      }
    }
  })

  it("stagePopulationCapacity is monotonic and capped", () => {
    expect(stagePopulationCapacity(8, 1, 3)).toBe(3)
    expect(stagePopulationCapacity(8, 3, 3)).toBe(8)
    expect(stagePopulationCapacity(8, 99, 3)).toBe(8)
    expect(stagePopulationCapacity(0, 1, 3)).toBe(0)
  })

  it("rerollResidentialStageMaterials is deterministic and draws from the tier pool", () => {
    const pool = new Set(residentialPlanMaterialPool("low"))
    const a = rerollResidentialStageMaterials("low", 1, "zone-1", 123)
    const b = rerollResidentialStageMaterials("low", 1, "zone-1", 123)
    expect(a).toEqual(b)
    for (const id of Object.keys(a)) expect(pool.has(id as StorableId)).toBe(true)
    const c = rerollResidentialStageMaterials("low", 1, "zone-1", 124)
    // Different refresh timestamp may reroll differently; not asserted, just exercised.
    void c
  })
})

describe("residential plan lifecycle", () => {
  it("attaches per-stage data and expiry to new plans", () => {
    const { city, now } = readyCity()
    const placed = mustPlace(city, { type: "cottage", x: 14, y: 12 }, now)
    const plan = zoneOf(placed, "cottage").plan!
    expect(plan.refreshedAt).toBe(now)
    expect(plan.expiresAt).toBe(now + RESIDENTIAL_PLAN_TTL_MS)
    for (const s of plan.stages) {
      expect(s.populationCapacity).toBeGreaterThan(0)
      expect(s.appearanceId).toBeTruthy()
      expect(s.styleId).toBeTruthy()
    }
  })

  it("rejects delivery to a stage above the city level", () => {
    const { city, now } = readyCity()
    let placed = mustPlace(city, { type: "cottage", x: 14, y: 12 }, now)
    const zid = zoneOf(placed, "cottage").id
    placed = withStage(placed, zid, (s) => {
      s.unlockLevel = 999
    })
    const [mat] = Object.keys(placed.buildings.find((b) => b.id === zid)!.plan!.stages[0].materials) as StorableId[]
    const r = deliverMaterial(placed, zid, mat, 1, now + 1000)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error.code).toBe("locked")
  })

  it("rejects the completing delivery when the stage coins are unaffordable", () => {
    const { city, now } = readyCity()
    let placed = mustPlace(city, { type: "cottage", x: 14, y: 12 }, now)
    const zid = zoneOf(placed, "cottage").id
    placed = { ...placed, simoleons: 10 }
    placed = withStage(placed, zid, (s) => {
      s.coinsCost = 500
    })
    const entries = Object.entries(placed.buildings.find((b) => b.id === zid)!.plan!.stages[0].materials) as [
      StorableId,
      number,
    ][]

    // Deliver every material except the last requirement: no charge yet.
    for (const [mat, qty] of entries.slice(0, -1)) {
      const r = deliverMaterial(placed, zid, mat, qty, now + 1000)
      if (!r.ok) throw new Error(`unexpected failure: ${JSON.stringify(r)}`)
      placed = r.state
    }
    expect(placed.simoleons).toBe(10)

    // The completing delivery would start construction, which costs 500.
    const [lastMat, lastQty] = entries[entries.length - 1]
    const invBefore = placed.inventory[lastMat as keyof CityState["inventory"]]
    const fail = deliverMaterial(placed, zid, lastMat, lastQty, now + 2000)
    expect(fail.ok).toBe(false)
    if (!fail.ok) expect(fail.error.code).toBe("unaffordable")
    // Nothing was transferred and no coins were taken.
    expect(placed.simoleons).toBe(10)
    expect(placed.inventory[lastMat as keyof CityState["inventory"]]).toBe(invBefore)
    expect(placed.buildings.find((b) => b.id === zid)!.plan!.stages[0].startedAt).toBeNull()
  })

  it("charges coinsCost and starts the timer when affordable", () => {
    const { city, now } = readyCity(10_000)
    let placed = mustPlace(city, { type: "cottage", x: 14, y: 12 }, now)
    const zid = zoneOf(placed, "cottage").id
    placed = withStage(placed, zid, (s) => {
      s.coinsCost = 500
    })
    const stage = placed.buildings.find((b) => b.id === zid)!.plan!.stages[0]
    const simoleonsBefore = placed.simoleons
    for (const [mat, qty] of Object.entries(stage.materials) as [StorableId, number][]) {
      const r = deliverMaterial(placed, zid, mat, qty, now + 1000)
      if (!r.ok) throw new Error(`deliver failed: ${JSON.stringify(r)}`)
      placed = r.state
    }
    const st = placed.buildings.find((b) => b.id === zid)!.plan!.stages[0]
    expect(st.startedAt).not.toBeNull()
    expect(placed.simoleons).toBe(simoleonsBefore - 500)
  })

  it("grows residents and evolutionStage per completed stage", () => {
    const { city, now } = readyCity()
    let placed = mustPlace(city, { type: "cottage", x: 14, y: 12 }, now)
    const zid = zoneOf(placed, "cottage").id
    const plan = placed.buildings.find((b) => b.id === zid)!.plan!
    let t = now
    for (let s = 0; s < plan.stages.length; s++) {
      const stage = placed.buildings.find((b) => b.id === zid)!.plan!.stages[s]
      for (const [mat, qty] of Object.entries(stage.materials) as [StorableId, number][]) {
        t += 1000
        const r = deliverMaterial(placed, zid, mat, qty, t)
        if (!r.ok) throw new Error(`deliver failed: ${JSON.stringify(r)}`)
        placed = r.state
      }
      const endsAt = placed.buildings.find((b) => b.id === zid)!.plan!.stages[s].endsAt!
      placed = settle(placed, endsAt).state
      t = endsAt
      const zone = zoneOf(placed, "cottage")
      const expected = residentialStage("low", s + 1)!.populationCapacity
      expect(zone.residents).toBe(Math.max(s === plan.stages.length - 1 ? RESIDENTIAL_TIERS.low.residentCapacity : 0, expected))
      expect(zone.evolutionStage).toBe(s + 1)
    }
    const done = zoneOf(placed, "cottage")
    expect(done.plan).toBeUndefined()
    expect(done.residents).toBe(RESIDENTIAL_TIERS.low.residentCapacity)
    expect(done.evolutionStage).toBe(plan.stages.length)
  })

  it("enforces the residential move cooldown", () => {
    const { city, now } = readyCity()
    const placed = mustPlace(city, { type: "cottage", x: 14, y: 12 }, now)
    const zid = zoneOf(placed, "cottage").id

    const first = moveBuilding(placed, zid, 16, 12, undefined, now + 1000)
    expect(first.ok).toBe(true)
    if (!first.ok) return
    expect(first.state.buildings.find((b) => b.id === zid)!.lastMovedAt).toBe(now + 1000)

    const second = moveBuilding(first.state, zid, 18, 12, undefined, now + 2000)
    expect(second.ok).toBe(false)
    if (!second.ok) expect(second.error.code).toBe("invalid_state")

    const later = moveBuilding(first.state, zid, 18, 12, undefined, now + 1000 + RESIDENTIAL_ZONE_MOVE_COOLDOWN_MS + 1)
    expect(later.ok).toBe(true)
  })

  it("refreshes expired unstarted plan stages deterministically", () => {
    const { city, now } = readyCity()
    const placed = mustPlace(city, { type: "cottage", x: 14, y: 12 }, now)
    const zid = zoneOf(placed, "cottage").id
    const before = zoneOf(placed, "cottage").plan!.stages[0].materials

    const expiry = now + RESIDENTIAL_PLAN_TTL_MS + 1000
    const settled = settle(placed, expiry).state
    const plan = zoneOf(settled, "cottage").plan!
    expect(plan.refreshedAt).toBe(expiry)
    expect(plan.expiresAt).toBe(expiry + RESIDENTIAL_PLAN_TTL_MS)
    const after = plan.stages[0].materials
    expect(after).not.toEqual(before)
    for (const id of Object.keys(after)) {
      expect(residentialPlanMaterialPool("low")).toContain(id)
    }

    // A started stage is never re-rolled.
    let delivered = placed
    const stage = delivered.buildings.find((b) => b.id === zid)!.plan!.stages[0]
    for (const [mat, qty] of Object.entries(stage.materials) as [StorableId, number][]) {
      const r = deliverMaterial(delivered, zid, mat, qty, now + 500)
      if (!r.ok) throw new Error(`deliver failed: ${JSON.stringify(r)}`)
      delivered = r.state
    }
    expect(delivered.buildings.find((b) => b.id === zid)!.plan!.stages[0].startedAt).not.toBeNull()
    const kept = settle(delivered, expiry).state
    expect(zoneOf(kept, "cottage").plan!.stages[0].materials).toEqual(stage.materials)
  })
})
