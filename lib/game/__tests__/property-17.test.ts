// Feature: simcity-buildit-parity, Property 17: Service building maintenance deduction and suspension round-trip
// **Validates: Requirements 6.10, 6.11, 6.12**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { BUILDINGS, HOUR_MS, SERVICE_NETWORKS } from "../config"
import { settle } from "../engine"
import type { Building, CityState } from "../types"
import { BASE_TIME, freshCity } from "../test-utils"

const KNOWN = new Set(BUILDINGS.map((b) => b.id))
const MAINTAINED = Object.values(SERVICE_NETWORKS)
  .flatMap((n) => n.buildings)
  .filter((s) => KNOWN.has(s.id) && s.maintenancePerHour > 0)
  .map((s) => ({ id: s.id, cost: s.maintenancePerHour }))

const arbSpec = fc.constantFrom(...MAINTAINED)

function mk(id: string, type: string, x: number, y: number): Building {
  return { id, type, x, y, rotation: 0, level: 1, status: "active", endsAt: null, buffer: 0, connected: false, jobs: [] }
}

/** City Hall, a street row connected to it, and one active service building touching the road. */
function cityWith(type: string, simoleons: number): CityState {
  const base = freshCity("p17", BASE_TIME)
  const roads = Array.from({ length: 16 }, (_, i) => mk(`b-road-${i}`, "street", 20 + i * 2, 24))
  return {
    ...base,
    simoleons,
    ledger: [],
    buildings: [mk("a-hall", "city_hall", 20, 20), mk("b-svc", type, 24, 26), ...roads],
  }
}

const svc = (c: CityState) => c.buildings.find((b) => b.id === "b-svc")!
const maintEntries = (c: CityState) => c.ledger.filter((e) => e.kind === "maintenance")

describe("Property 17: Service building maintenance deduction and suspension round-trip", () => {
  it("deducts the hourly cost once per full hour with one Ledger entry each, suspending only when balance falls below cost", () => {
    fc.assert(
      fc.property(arbSpec, fc.integer({ min: 1, max: 6 }), fc.integer({ min: 0, max: 8 }), fc.integer({ min: 0, max: 5000 }), (spec, hours, k, extra) => {
        // Balance covers at least `min(k, hours)` payments, then possibly runs short.
        const balance = spec.cost * k + (extra % spec.cost)
        const city = cityWith(spec.id, balance)
        const paid = Math.min(hours, k)
        const { state } = settle(city, BASE_TIME + hours * HOUR_MS)
        const entries = maintEntries(state)
        expect(entries.length).toBe(paid)
        for (const e of entries) expect(e.delta).toBe(-spec.cost)
        expect(state.simoleons).toBe(balance - paid * spec.cost)
        expect(svc(state).suspended === true).toBe(state.simoleons < spec.cost)
      }),
      { numRuns: 100 },
    )
  })

  it("a balance dip and recovery restores the building's operational state", () => {
    fc.assert(
      fc.property(arbSpec, fc.integer({ min: 0, max: 100000 }), fc.integer({ min: 0, max: 1000 }), fc.integer({ min: 1, max: 59 }), (spec, enough, dip, minutes) => {
        const funded = spec.cost + enough
        const original = cityWith(spec.id, funded)
        const before = svc(original)

        // Dip: balance below cost at a settle step suspends and charges nothing.
        const dipped = { ...original, simoleons: dip % spec.cost }
        const t1 = BASE_TIME + HOUR_MS
        const suspended = settle(dipped, t1).state
        expect(svc(suspended).suspended).toBe(true)
        expect(suspended.simoleons).toBe(dipped.simoleons)
        expect(maintEntries(suspended)).toHaveLength(0)

        // Recovery: balance meets cost again; no full hour elapses, so only the flag changes.
        const recovered = { ...suspended, simoleons: funded }
        const resumed = settle(recovered, t1 + minutes * 60_000).state
        expect(svc(resumed).suspended === true).toBe(false)
        expect(svc(resumed).suspended === true).toBe(before.suspended === true)
        expect(svc(resumed).status).toBe(before.status)
        expect(svc(resumed).connected).toBe(true)
        expect(resumed.simoleons).toBe(funded)
      }),
      { numRuns: 100 },
    )
  })
})
