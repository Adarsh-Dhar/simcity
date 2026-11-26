// Feature: mayors-network-online, Property 7: Migration is idempotent
// **Validates: Requirements 12.12**
import { describe, expect, it } from "vitest"
import fc from "fast-check"
import { SAVE_VERSION } from "../../accounts"
import type { CityState } from "../../game/types"
import { arbCity, BASE_TIME } from "../../game/test-utils"
import { prepareLocalSave } from "../saveMigration"

const NOW = BASE_TIME + 400 * 24 * 3_600_000

/** A valid Local_Save: a generated city, optionally carrying the dev grant and a large balance. */
const arbLocalSave = fc
  .tuple(arbCity(), fc.boolean(), fc.integer({ min: 0, max: 50_000_000 }))
  .map(([city, granted, extraCoins]): CityState => {
    const c: CityState = { ...city, inventory: { ...city.inventory }, simoleons: city.simoleons + extraCoins }
    if (granted) {
      c.simoleons += 10_000_000
      for (const k of Object.keys(c.inventory) as (keyof CityState["inventory"])[]) c.inventory[k] = (c.inventory[k] ?? 0) + 10_000
    }
    return c
  })

describe("Property 7: Migration is idempotent", () => {
  it("migrating the migrated result again equals migrating once", () => {
    fc.assert(
      fc.property(arbLocalSave, (city) => {
        const first = prepareLocalSave({ v: SAVE_VERSION, city: city as unknown as Record<string, unknown> }, NOW)
        expect(first.ok).toBe(true)
        if (!first.ok) return
        const second = prepareLocalSave({ v: SAVE_VERSION, city: first.city as unknown as Record<string, unknown> }, NOW)
        expect(second.ok).toBe(true)
        if (!second.ok) return
        expect(second.city).toEqual(first.city)
      }),
      { numRuns: 100 },
    )
  })
})
