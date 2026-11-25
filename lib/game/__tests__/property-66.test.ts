// Feature: simcity-buildit-parity, Property 66: Engine calls are deterministic
// **Validates: Requirements 18.8**
import { describe, expect, it } from "vitest"
import fc from "fast-check"
import { collectBuildingOutput, collectTaxes, demolishBuilding, placeBuilding, settle, upgradeBuilding } from "../engine"
import { arbCityAt, arbDurationMs, arbPlaceRequest } from "../test-utils"

// Generated ids (uid()) are opaque and explicitly outside the determinism surface (design §18).
// Normalise them to a stable token so only observable behaviour is compared.
const GENERATED_ID = /\b(b|job|led|lst)-[0-9a-z]+-[0-9a-z]+\b/g
const normalise = (v: unknown): unknown => JSON.parse(JSON.stringify(v ?? null).replace(GENERATED_ID, "$1-ID"))

describe("Property 66: Engine calls are deterministic", () => {
  it("same (city, action, now, key) yields deep-equal results across calls", () => {
    fc.assert(
      fc.property(
        arbCityAt(),
        arbDurationMs,
        arbPlaceRequest,
        fc.nat(1000),
        fc.option(fc.string({ minLength: 1, maxLength: 8 }), { nil: undefined }),
        ({ city, now }, advance, req, pick, key) => {
          const t = now + advance
          const id = city.buildings.length ? city.buildings[pick % city.buildings.length].id : "missing"
          const calls: Array<() => unknown> = [
            () => settle(city, t),
            () => placeBuilding(city, req, t, key),
            () => demolishBuilding(city, id, t, key),
            () => upgradeBuilding(city, id, t, key),
            () => collectBuildingOutput(city, id, t, key),
            () => collectTaxes(city, t, key),
          ]
          for (const call of calls) {
            expect(normalise(call())).toEqual(normalise(call()))
          }
        },
      ),
      { numRuns: 100 },
    )
  })
})
