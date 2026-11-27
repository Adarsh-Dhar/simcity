import { describe, expect, it } from "vitest"
import fc from "fast-check"
import { migrateTrains, legacyUpgradeSpend } from "./trainMigration"
import { createInitialCity } from "./engine"
import type { CityState, TrainState } from "./types"

// Feature: buildit-mechanics-parity-rebuild, Property 6: Migrations are idempotent and all-or-nothing
// **Validates: Requirements 3.10, 3.11**

const validTrain = (i: number) =>
  fc.record({ level: fc.integer({ min: 1, max: 8 }), hasConfig: fc.boolean() }).map(
    ({ level, hasConfig }): TrainState => ({
      id: `t${i}`,
      lineId: "l1",
      level,
      ...(hasConfig ? { config: { trainId: `t${i}`, carIds: ["c1"] } } : {}),
    }),
  )

const validCity = fc
  .tuple(fc.integer({ min: 0, max: 5 }), fc.integer({ min: 0, max: 10000 }))
  .chain(([n, tokens]) =>
    fc.tuple(...Array.from({ length: n }, (_, i) => validTrain(i))).map((trains) => {
      const base = createInitialCity("c1", 1000)
      const city: CityState = {
        ...base,
        railMigratedAt: undefined,
        rail: { lines: { l1: { trains, pendingRailCurrency: 0 } } },
        massTransit: { rankProgress: 0, rank: 1, railTokens: tokens, passProgress: 0, passClaims: [] },
      } as CityState
      return city
    }),
  )

describe("Property 6: train migration idempotent and all-or-nothing", () => {
  it("is idempotent and refunds exactly the legacy upgrade spend", () => {
    fc.assert(
      fc.property(validCity, fc.integer({ min: 1, max: 1e12 }), (city, now) => {
        const r1 = migrateTrains(city, now)
        expect(r1.ok).toBe(true)
        if (!r1.ok) return
        const spend = city.rail!.lines.l1.trains.reduce((s, t) => s + legacyUpgradeSpend(t.level), 0)
        expect(r1.city.massTransit!.railTokens).toBe(city.massTransit!.railTokens + spend)
        expect(r1.refunds.reduce((s, e) => s + e.refundedRailTokens, 0)).toBe(spend)
        for (const t of r1.city.rail!.lines.l1.trains) expect(t.config).toBeDefined()

        const r2 = migrateTrains(r1.city, now + 5)
        expect(r2.ok).toBe(true)
        if (!r2.ok) return
        expect(r2.city).toEqual(r1.city)
        expect(r2.refunds).toEqual([])
      }),
      { numRuns: 100 },
    )
  })

  it("returns a typed failure and leaves the input unchanged on invalid data", () => {
    const badLevel = fc.constantFrom(Number.NaN, Number.POSITIVE_INFINITY, 0, -3)
    fc.assert(
      fc.property(validCity, badLevel, fc.boolean(), (city, bad, badBalance) => {
        const snapshot = structuredClone(city)
        const trains = [...city.rail!.lines.l1.trains, { id: "bad", lineId: "l1", level: bad }]
        const broken: CityState = {
          ...city,
          rail: { lines: { l1: { trains, pendingRailCurrency: 0 } } },
        } as CityState
        const brokenSnapshot = structuredClone(broken)
        const r = migrateTrains(broken, 42)
        expect(r.ok).toBe(false)
        if (!r.ok) expect(r.error).toBe("train_migration_failed")
        expect(broken).toEqual(brokenSnapshot)
        expect(broken.railMigratedAt).toBeUndefined()

        if (badBalance) {
          const badBal: CityState = {
            ...city,
            massTransit: { ...city.massTransit!, railTokens: Number.NaN },
          }
          const r2 = migrateTrains(badBal, 42)
          expect(r2.ok).toBe(false)
        }
        expect(city).toEqual(snapshot)
      }),
      { numRuns: 100 },
    )
  })
})
