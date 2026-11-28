// Feature: buildit-parity-audit-remediation, Property 22: Region ladder migration round-trips legacy identifiers
// **Validates: Requirements 3.9**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { createInitialCity } from "./engine"
import { migrateRegion, officialRegionId, unmappedRegionIds } from "./regions"
import { RETIRED_REGION_MAP } from "./regions.catalogue"

const NOW = 1_700_000_000_000
const LEGACY = Object.keys(RETIRED_REGION_MAP)
const OFFICIAL = ["green_valley", "cactus_canyon", "limestone_cliffs", "frosty_fjords", "sunny_isles", "capital"]

const idArb = fc.constantFrom(...LEGACY, ...OFFICIAL)
const currencyArb = fc.dictionary(idArb, fc.integer({ min: 0, max: 1_000_000 }))
const timeArb = fc.dictionary(idArb, fc.double({ min: 0, max: 23.99, noNaN: true }))
const themeArb = fc.option(idArb, { nil: undefined })

const isMapped = (id: string): boolean => typeof RETIRED_REGION_MAP[id] === "string"
const isLegacyMapped = (id: string): boolean => Object.prototype.hasOwnProperty.call(RETIRED_REGION_MAP, id) && isMapped(id)

describe("legacy region round trip", () => {
  it("maps to official ids preserving balances, is idempotent, and reports unmapped ids", () => {
    fc.assert(
      fc.property(themeArb, currencyArb, timeArb, fc.integer({ min: 1, max: 100_000 }), (theme, currency, times, seed) => {
        const city = { ...createInitialCity(`r${seed}`, NOW), satelliteTheme: theme, regionalCurrency: currency, regionTimeSettings: times }
        const first = migrateRegion(city, NOW)
        const second = migrateRegion(first.city, NOW + 5)

        // Idempotent, guarded by the marker.
        expect(second.city).toBe(first.city)
        expect(second.changeLogEntry).toBeUndefined()

        const anyMapped =
          (theme !== undefined && isLegacyMapped(theme)) || Object.keys(currency).some(isLegacyMapped) || Object.keys(times).some(isLegacyMapped)
        if (!anyMapped) {
          expect(first.city).toBe(city)
          expect(first.changeLogEntry).toBeUndefined()
        } else {
          expect(first.city.regionMigratedAt).toBe(NOW)
          expect(first.changeLogEntry).toBeDefined()
        }

        // Theme maps to its official id; an unmapped theme stays.
        if (theme !== undefined) expect(first.city.satelliteTheme).toBe(isLegacyMapped(theme) ? RETIRED_REGION_MAP[theme] : theme)

        // Currency: each balance lands on its official id, summed on collision; total preserved.
        const expectedCurrency: Record<string, number> = {}
        for (const [k, v] of Object.entries(currency)) {
          const key = isLegacyMapped(k) ? (RETIRED_REGION_MAP[k] as string) : k
          expectedCurrency[key] = (expectedCurrency[key] ?? 0) + v
        }
        expect(first.city.regionalCurrency).toEqual(expectedCurrency)
        const sum = (r: Record<string, number>) => Object.values(r).reduce((a, b) => a + b, 0)
        expect(sum(first.city.regionalCurrency ?? {})).toBe(sum(currency))

        // Time settings: official keys only for mapped ids; each value comes from a source key that maps there.
        for (const [k, v] of Object.entries(times)) {
          const key = officialRegionId(k) ?? k
          const out = first.city.regionTimeSettings ?? {}
          expect(Object.prototype.hasOwnProperty.call(out, key)).toBe(true)
          if (isLegacyMapped(k)) expect(Object.prototype.hasOwnProperty.call(out, k)).toBe(false)
          const sources = Object.entries(times).filter(([s]) => (officialRegionId(s) ?? s) === key).map(([, x]) => x)
          expect(sources).toContain(out[key])
          if (sources.length === 1) expect(out[key]).toBe(v)
        }

        // Unmapped ids are reported, not dropped.
        const unmapped = new Set(
          [theme, ...Object.keys(currency), ...Object.keys(times)].filter((id): id is string => id !== undefined && RETIRED_REGION_MAP[id] === null),
        )
        expect(new Set(unmappedRegionIds(first.city))).toEqual(unmapped)
        for (const id of Object.keys(currency).filter((k) => RETIRED_REGION_MAP[k] === null)) expect(first.city.regionalCurrency).toHaveProperty(id, currency[id])
        for (const id of Object.keys(times).filter((k) => RETIRED_REGION_MAP[k] === null)) expect(first.city.regionTimeSettings).toHaveProperty(id, times[id])
      }),
      { numRuns: 100 },
    )
  })
})
