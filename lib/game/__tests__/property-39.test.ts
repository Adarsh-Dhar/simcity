// Feature: simcity-buildit-parity, Property 39: Special_Item awards are capped at the configured maximum held quantity
// **Validates: Requirements 12.8**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { SPECIAL_ITEMS, SPECIAL_ITEM_IDS } from "../config"
import { addSpecialItem } from "../engine"
import { BASE_TIME, freshCity } from "../test-utils"

describe("Property 39: Special_Item awards are capped at the configured maximum held quantity", () => {
  it("held quantity never exceeds maxHeld and the ledger records the amount actually credited", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...SPECIAL_ITEM_IDS),
        fc.nat(200),
        fc.nat(500),
        (id, heldSeed, award) => {
          const max = SPECIAL_ITEMS[id].maxHeld
          const held = Math.min(heldSeed, max)
          const base = freshCity("p39", BASE_TIME)
          const city = { ...base, specialItems: { ...base.specialItems, [id]: held } }
          const { state, entry } = addSpecialItem(city, id, award, "test", BASE_TIME)
          const expectedCredit = Math.min(award, max - held)
          expect(state.specialItems[id]).toBe(held + expectedCredit)
          expect(state.specialItems[id]).toBeLessThanOrEqual(max)
          expect(entry.delta).toBe(expectedCredit)
          expect(entry.balance).toBe(state.specialItems[id])
          expect(state.ledger.at(-1)).toEqual(entry)
        },
      ),
      { numRuns: 100 },
    )
  })
})
