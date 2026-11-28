// Task 11.3: region ladder properties (Requirements 10.2, 10.3, 10.4, 10.6, 10.10, 10.11, 10.12, 10.13)
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { FIRST_REGION_CAPITAL_LEVEL } from "../config"
import { OFFICIAL_REGIONS } from "../regions.catalogue"
import { settle, storageCapacity, storageUsed } from "../engine"
import { checkSatelliteCreation, createSatelliteCity, regionUnlockStatus, transferItems } from "../satellite"
import { BASE_TIME, arbCityAt, arbStorableId, arbStorableStock, freshCity } from "../test-utils"
import type { InventoryKey } from "../types"

const themeIds = OFFICIAL_REGIONS.map((t) => t.id)
const regionById = (id: string) => OFFICIAL_REGIONS.find((r) => r.id === id)!
const milestone = (id: string) => {
  const gate = regionById(id).gate
  return gate.kind === "population" ? gate.threshold : gate.level
}
const arbTheme = fc.constantFrom(...themeIds)
const arbLevel = fc.integer({ min: 0, max: 100 })
const arbPop = fc.integer({ min: 0, max: 5_000_000 })

describe("Region ladder properties", () => {
  // Feature: buildit-parity-completion, Property 27: Satellite_City count is capped at one per Themed_Region
  it("Property 27: repeated creation attempts never yield more than one satellite per region", () => {
    // **Validates: Requirements 10.2**
    fc.assert(
      fc.property(fc.array(arbTheme, { maxLength: 40 }), arbLevel, (attempts, capitalLevel) => {
        const owned: string[] = []
        for (const themeId of attempts) {
          // Population is unbounded so only the one-per-region cap can reject.
          const res = checkSatelliteCreation({ capitalLevel: Math.max(capitalLevel, FIRST_REGION_CAPITAL_LEVEL), totalPopulation: Number.MAX_SAFE_INTEGER, existingThemes: owned, themeId })
          if (res.ok) owned.push(themeId)
          else expect(owned).toContain(themeId)
        }
        for (const id of themeIds) expect(owned.filter((t) => t === id).length).toBeLessThanOrEqual(1)
      }),
      { numRuns: 100 },
    )
  })

  // Feature: buildit-parity-completion, Property 28: Region unlock is a monotonic threshold function
  it("Property 28: first region needs Capital level 25, later regions need the Population milestone", () => {
    // **Validates: Requirements 10.3, 10.4, 10.6**
    fc.assert(
      fc.property(arbTheme, arbLevel, arbPop, (themeId, capitalLevel, totalPopulation) => {
        const isFirst = themeId === "green_valley"
        const res = checkSatelliteCreation({ capitalLevel, totalPopulation, existingThemes: [], themeId })
        const expected = isFirst ? capitalLevel >= FIRST_REGION_CAPITAL_LEVEL : totalPopulation >= milestone(themeId)
        expect(res.ok).toBe(expected)
        if (!res.ok) {
          expect(res).toMatchObject({ error: "region_locked" })
          if (res.error === "region_locked") {
            expect(res.unlock.condition).toBe(isFirst ? "capital_level" : "total_population")
            expect(res.unlock.required).toBe(isFirst ? FIRST_REGION_CAPITAL_LEVEL : milestone(themeId))
            expect(res.unlock.progress).toBe(isFirst ? capitalLevel : totalPopulation)
          }
        }
      }),
      { numRuns: 200 },
    )
  })

  it("Property 28: unlock is monotonic in level and population", () => {
    // **Validates: Requirements 10.3, 10.4**
    fc.assert(
      fc.property(arbTheme, arbLevel, arbLevel, arbPop, arbPop, (themeId, l1, l2, p1, p2) => {
        const lo = regionUnlockStatus(themeId, Math.min(l1, l2), Math.min(p1, p2))!
        const hi = regionUnlockStatus(themeId, Math.max(l1, l2), Math.max(p1, p2))!
        if (lo.unlocked) expect(hi.unlocked).toBe(true)
      }),
      { numRuns: 200 },
    )
  })

  // Feature: buildit-parity-completion, Property 29: Capital and Satellite settlement are isolated
  it("Property 29: settling one City never changes another and uses only its own lastSettledAt", () => {
    // **Validates: Requirements 10.8, 10.10, 10.11**
    fc.assert(
      fc.property(arbCityAt(10), arbTheme, fc.integer({ min: 0, max: 48 * 3_600_000 }), (capital, themeId, dt) => {
        const sat = createSatelliteCity("sat-1", "acct-1", themeId, 25, BASE_TIME)
        const capitalBefore = structuredClone(capital.city)
        const satBefore = structuredClone(sat)
        const now = capital.now + dt

        const settledCapital = settle(capital.city, now).state
        // The other City is untouched by settling the capital.
        expect(sat).toEqual(satBefore)
        // Settling the satellite does not alter the capital and depends only on its own state.
        const settledSat = settle(sat, now).state
        expect(capital.city).toEqual(capitalBefore)
        expect(settle(sat, now).state).toEqual(settledSat)
        expect(settle(capital.city, now).state).toEqual(settledCapital)
        // Each City advances from its own lastSettledAt.
        expect(settledSat.lastSettledAt).toBeGreaterThanOrEqual(sat.lastSettledAt)
        expect(settledCapital.lastSettledAt).toBeGreaterThanOrEqual(capital.city.lastSettledAt)
      }),
      { numRuns: 50 },
    )
  })

  // Feature: buildit-parity-completion, Property 30: Inter-city transfer conserves item quantity
  it("Property 30: valid transfers conserve each item's total across both Inventories", () => {
    // **Validates: Requirements 10.12**
    fc.assert(
      fc.property(arbStorableStock(30), arbStorableStock(30), fc.array(fc.tuple(arbStorableId, fc.integer({ min: 1, max: 30 })), { maxLength: 6 }), (srcStock, dstStock, picks) => {
        const source = { ...freshCity("src"), inventory: { ...freshCity("src").inventory, ...srcStock } }
        const destination = { ...freshCity("dst"), inventory: { ...freshCity("dst").inventory, ...dstStock } }
        const request: Record<string, number> = {}
        for (const [id, qty] of picks) request[id] = Math.min(qty, source.inventory[id as InventoryKey] ?? 0)
        for (const id of Object.keys(request)) if (request[id] <= 0) delete request[id]
        fc.pre(Object.keys(request).length > 0)

        const res = transferItems(source, destination, request)
        if (!res.ok) {
          // All-or-nothing: only storage can reject a well-formed request here.
          expect(res.code).toBe("storage_full")
          expect(storageUsed(destination.inventory) + Object.values(request).reduce((a, b) => a + b, 0)).toBeGreaterThan(storageCapacity(destination))
          return
        }
        for (const id of new Set([...Object.keys(source.inventory), ...Object.keys(destination.inventory)])) {
          const k = id as InventoryKey
          expect((res.source.inventory[k] ?? 0) + (res.destination.inventory[k] ?? 0)).toBe((source.inventory[k] ?? 0) + (destination.inventory[k] ?? 0))
        }
      }),
      { numRuns: 100 },
    )
  })

  // Feature: buildit-parity-completion, Property 31: Pre-existing Satellite_Cities remain valid under the new rule
  it("Property 31: existing satellites never block or invalidate other regions; only new creation is gated", () => {
    // **Validates: Requirements 10.13**
    fc.assert(
      fc.property(fc.uniqueArray(arbTheme, { maxLength: themeIds.length }), arbTheme, arbLevel, arbPop, (legacy, themeId, capitalLevel, totalPopulation) => {
        fc.pre(!legacy.includes(themeId))
        const withLegacy = checkSatelliteCreation({ capitalLevel, totalPopulation, existingThemes: legacy, themeId })
        const without = checkSatelliteCreation({ capitalLevel, totalPopulation, existingThemes: [], themeId })
        // A legacy satellite (even one created at level 10) does not change the outcome for other regions.
        expect(withLegacy).toEqual(without)
        // A legacy satellite in a region is reported as already present, never as unknown or locked.
        for (const owned of legacy) {
          const res = checkSatelliteCreation({ capitalLevel: 10, totalPopulation: 0, existingThemes: legacy, themeId: owned })
          expect(res).toEqual({ ok: false, error: "limit_reached" })
        }
      }),
      { numRuns: 100 },
    )
  })

  it("Property 31: a satellite created under the old level-10 rule keeps its region identity", () => {
    // **Validates: Requirements 10.13**
    const sat = createSatelliteCity("legacy", "acct", themeIds[0], 10, BASE_TIME)
    expect(sat.satelliteTheme).toBe(themeIds[0])
    expect(sat.satelliteOf).toBe("acct")
  })
})
