// Feature: simcity-buildit-parity, Property 4: Material delivery is a bounded, validated transfer
// **Validates: Requirements 2.3, 2.7**
import { describe, expect, it } from "vitest"
import fc from "fast-check"
import { MATERIAL_IDS } from "../config"
import { deliverMaterial, placeBuilding, requestResidentialUpgrade, settle } from "../engine"
import type { CityState, StorableId } from "../types"
import { BASE_TIME, freshCity } from "../test-utils"

function mustPlace(city: CityState, type: string, x: number, y: number, now: number): CityState {
  const rich: CityState = {
    ...city,
    level: 99,
    simoleons: 1_000_000,
    inventory: { ...city.inventory, planks: Math.max(city.inventory.planks, 1000) },
  }
  const res = placeBuilding(rich, { type, x, y, rotation: 0 }, now)
  if (!res.ok) throw new Error(`placing ${type} at ${x},${y} failed: ${res.error.message}`)
  return res.state
}

/** City Hall, a connected road along row 14 and a Residential Zone below it with an upgrade plan. */
const BASE: CityState = (() => {
  let city = mustPlace({ ...freshCity("p4", BASE_TIME), buildings: [] }, "city_hall", 18, 10, BASE_TIME)
  for (let x = 8; x <= 30; x += 2) city = mustPlace(city, "dirt_road", x, 14, BASE_TIME)
  city = mustPlace(city, "residential_zone", 8, 16, BASE_TIME)
  const zone = city.buildings.find((b) => b.type === "residential_zone")!
  const up = requestResidentialUpgrade(city, zone.id, BASE_TIME)
  if (!up.ok) throw new Error(`upgrade request failed: ${JSON.stringify(up)}`)
  city = up.state
  return settle(city, BASE_TIME + 1000).state
})()

const ZONE_ID = BASE.buildings.find((b) => b.type === "residential_zone")!.id
const NOW = BASE_TIME + 2000

type Needed = [StorableId, number]
const needed = (city: CityState): Needed[] => {
  const zone = city.buildings.find((b) => b.id === ZONE_ID)!
  const stage = zone.plan!.stages[zone.plan!.stage - 1]
  return Object.entries(stage.materials) as Needed[]
}
const NEEDED = needed(BASE)

const arbScenario = fc.record({
  /** Index into the stage's required materials, or -1 to pick an unrelated one. */
  pick: fc.integer({ min: 0, max: NEEDED.length - 1 }),
  alreadyDelivered: fc.nat(1000),
  held: fc.integer({ min: 0, max: 40 }),
  qty: fc.integer({ min: 1, max: 40 }),
})

function withState(s: { pick: number; alreadyDelivered: number; held: number }, running: boolean) {
  const [material, required] = NEEDED[s.pick]
  const delivered = s.alreadyDelivered % required // strictly below required
  const zones = BASE.buildings.map((b) => {
    if (b.id !== ZONE_ID) return b
    const plan = b.plan!
    const stages = plan.stages.map((st, i) =>
      i === plan.stage - 1
        ? { ...st, delivered: { ...st.delivered, [material]: delivered }, startedAt: running ? NOW - 1 : null, endsAt: running ? NOW + 60_000 : null }
        : st,
    )
    return { ...b, plan: { ...plan, stages } }
  })
  const city: CityState = { ...BASE, buildings: zones, inventory: { ...BASE.inventory, [material]: s.held } }
  return { city, material, required, delivered }
}

const deliveredOf = (city: CityState, material: StorableId) => {
  const zone = city.buildings.find((b) => b.id === ZONE_ID)!
  return zone.plan!.stages[zone.plan!.stage - 1].delivered[material] ?? 0
}

describe("Property 4: material delivery is a bounded, validated transfer", () => {
  it("transfers min(qty, remaining) when the Inventory holds enough and the stage is idle", () => {
    fc.assert(
      fc.property(arbScenario, (s) => {
        const { city, material, required, delivered } = withState(s, false)
        fc.pre(s.qty <= s.held)
        const res = deliverMaterial(city, ZONE_ID, material, s.qty, NOW)
        expect(res.ok).toBe(true)
        if (!res.ok) return
        const transfer = Math.min(s.qty, required - delivered)
        expect(res.state.inventory[material]).toBe(s.held - transfer)
        expect(deliveredOf(res.state, material)).toBe(delivered + transfer)
        expect(deliveredOf(res.state, material)).toBeLessThanOrEqual(required)
      }),
      { numRuns: 200 },
    )
  })

  it("rejects with insufficient_input when qty exceeds the held quantity, changing nothing", () => {
    fc.assert(
      fc.property(arbScenario, (s) => {
        const { city, material, delivered } = withState(s, false)
        fc.pre(s.qty > s.held)
        const snapshot = structuredClone(city)
        const res = deliverMaterial(city, ZONE_ID, material, s.qty, NOW)
        expect(res.ok).toBe(false)
        if (res.ok) return
        expect(res.error.code).toBe("insufficient_input")
        expect(city).toEqual(snapshot)
        expect(city.inventory[material]).toBe(s.held)
        expect(deliveredOf(city, material)).toBe(delivered)
      }),
      { numRuns: 100 },
    )
  })

  it("rejects with invalid_state while the stage timer is running, changing nothing", () => {
    fc.assert(
      fc.property(arbScenario, (s) => {
        const { city, material } = withState(s, true)
        const snapshot = structuredClone(city)
        const res = deliverMaterial(city, ZONE_ID, material, s.qty, NOW)
        expect(res.ok).toBe(false)
        if (res.ok) return
        expect(res.error.code).toBe("invalid_state")
        expect(city).toEqual(snapshot)
      }),
      { numRuns: 100 },
    )
  })

  it("rejects with invalid_state once the zone has no active stage (complete)", () => {
    fc.assert(
      fc.property(fc.constantFrom(...MATERIAL_IDS), fc.integer({ min: 1, max: 40 }), (material, qty) => {
        const city: CityState = {
          ...BASE,
          buildings: BASE.buildings.map((b) => (b.id === ZONE_ID ? { ...b, plan: undefined } : b)),
          inventory: { ...BASE.inventory, [material]: 100 },
        }
        const res = deliverMaterial(city, ZONE_ID, material, qty, NOW)
        expect(res.ok).toBe(false)
        if (res.ok) return
        expect(res.error.code).toBe("invalid_state")
        expect(city.inventory[material]).toBe(100)
      }),
      { numRuns: 100 },
    )
  })
})
