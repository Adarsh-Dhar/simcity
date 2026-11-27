// **Validates: Requirements 2.4, 2.5**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { createInitialCity } from "./engine"
import { migrateRegion } from "./regions"
import { RETIRED_REGION_MAP } from "./regions.catalogue"

const NOW = 1_700_000_000_000
const KEYS = Object.keys(RETIRED_REGION_MAP)

const regionArb = fc.oneof(
  fc.constantFrom(...KEYS),
  fc.constantFrom("green_valley", "cactus_canyon"),
  fc.string({ maxLength: 8 }),
  fc.constant(undefined),
)

describe("region migration", () => {
  // Feature: buildit-mechanics-parity-rebuild, Property 6: Migrations are idempotent and all-or-nothing
  it("is idempotent, changes only the region and marker, and leaves unmapped cities untouched", () => {
    fc.assert(
      fc.property(regionArb, fc.integer({ min: 1, max: 1_000_000 }), fc.integer({ min: 0, max: 1_000_000 }), (region, seed, delta) => {
        const base = createInitialCity(`m${seed}`, NOW)
        const city = { ...base, satelliteTheme: region }
        const first = migrateRegion(city, NOW)
        const second = migrateRegion(first.city, NOW + delta)

        // Idempotent: second run is a no-op with no entry.
        expect(second.city).toBe(first.city)
        expect(second.changeLogEntry).toBeUndefined()

        const mapped = region !== undefined && Object.prototype.hasOwnProperty.call(RETIRED_REGION_MAP, region) ? RETIRED_REGION_MAP[region] : null
        if (typeof mapped === "string") {
          expect(first.city.satelliteTheme).toBe(mapped)
          expect(first.city.regionMigratedAt).toBe(NOW)
          expect(first.changeLogEntry).toEqual({ previousRegionId: region, mappedRegionId: mapped })
          // All other data is preserved.
          expect({ ...first.city, satelliteTheme: region, regionMigratedAt: undefined }).toEqual({ ...city, regionMigratedAt: undefined })
        } else {
          expect(first.city).toBe(city)
          expect(first.changeLogEntry).toBeUndefined()
        }
      }),
      { numRuns: 100 },
    )
  })
})
