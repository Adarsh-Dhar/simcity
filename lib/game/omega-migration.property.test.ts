// **Validates: Requirements 6.9, 6.10**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { migrateFutureDistrict } from "./omegaMigration"
import type { CityState } from "./types"

const NOW = 1_700_000_000_000

const buildingArb = fc.record({
  type: fc.constantFrom("omega_pod", "omega_loft", "omega_spire", "neo_exchange", "neo_vault", "courier_drone", "house", "farm"),
  level: fc.integer({ min: 1, max: 10 }),
})

const inventoryArb = fc.record(
  {
    omega_alloy: fc.integer({ min: 0, max: 100 }),
    omega_crystal: fc.integer({ min: 0, max: 100 }),
    omega_cell: fc.integer({ min: 0, max: 100 }),
    wood: fc.integer({ min: 0, max: 100 }),
  },
  { requiredKeys: [] },
)

const cityArb = (credits: fc.Arbitrary<number | undefined>) =>
  fc
    .record({ buildings: fc.array(buildingArb, { maxLength: 8 }), inventory: inventoryArb, neoCredits: credits })
    .map(
      ({ buildings, inventory, neoCredits }) =>
        ({
          buildings: buildings.map((b, i) => ({ id: `b${i}`, ...b })),
          inventory,
          ...(neoCredits === undefined ? {} : { neoCredits }),
        }) as unknown as CityState,
    )

const validCityArb = cityArb(fc.option(fc.integer({ min: 0, max: 1_000_000 }), { nil: undefined }))
const invalidCityArb = cityArb(fc.constantFrom(Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -1, -250.5))

describe("OMEGA Future District migration", () => {
  // Feature: buildit-mechanics-parity-rebuild, Property 6: Migrations are idempotent and all-or-nothing
  it("running twice equals running once, with the second run a no-op", () => {
    fc.assert(
      fc.property(validCityArb, fc.integer({ min: 0, max: 1_000_000 }), (city, delta) => {
        const first = migrateFutureDistrict(city, NOW)
        expect(first.ok).toBe(true)
        if (!first.ok) return
        expect(first.city.omegaMigratedAt).toBe(NOW)
        expect(first.city.neoCredits).toBeUndefined()

        const second = migrateFutureDistrict(first.city, NOW + delta)
        expect(second).toEqual({ ok: true, city: first.city, conversions: [], unconvertible: [] })
        expect(second.ok && second.city).toBe(first.city)
      }),
      { numRuns: 100 },
    )
  })

  // Feature: buildit-mechanics-parity-rebuild, Property 6: Migrations are idempotent and all-or-nothing
  it("a failing migration leaves the city structurally unchanged and eligible to re-run", () => {
    fc.assert(
      fc.property(invalidCityArb, (city) => {
        const snapshot = structuredClone(city)
        const result = migrateFutureDistrict(city, NOW)
        expect(result.ok).toBe(false)
        if (!result.ok) {
          expect(result.error).toBe("omega_migration_failed")
          expect(result.reason.length).toBeGreaterThan(0)
        }
        expect(city).toEqual(snapshot)
        expect(city.omegaMigratedAt).toBeUndefined()

        // Once the bad data is corrected the step can be re-run successfully.
        const retried = migrateFutureDistrict({ ...city, neoCredits: 0 } as unknown as CityState, NOW)
        expect(retried.ok).toBe(true)
      }),
      { numRuns: 100 },
    )
  })
})
