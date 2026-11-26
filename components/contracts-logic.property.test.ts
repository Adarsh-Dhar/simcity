import { describe, it, expect } from "vitest"
import * as fc from "fast-check"
import { CONTRACT_EXPIRY_MS, validateProposal, type Holdings, type ProposalInput } from "./contracts-logic"

const ITEMS = ["wood", "metal", "plastic", "seeds"]

const sideArb = fc.record({
  simoleons: fc.integer({ min: 0, max: 1000 }),
  items: fc.dictionary(fc.constantFrom(...ITEMS), fc.integer({ min: 0, max: 50 })),
})
const expiryArb = fc.oneof(
  fc.constantFrom(...CONTRACT_EXPIRY_MS),
  fc.constant(null),
  fc.integer({ min: -10, max: 400_000_000 }),
)
const recipientArb = fc.oneof(fc.constant(""), fc.constant("   "), fc.string({ minLength: 1, maxLength: 8 }))
const inputArb: fc.Arbitrary<ProposalInput> = fc.record({
  recipientAccountId: recipientArb,
  offered: sideArb,
  requested: sideArb,
  expiryMs: expiryArb,
})
const holdingsArb: fc.Arbitrary<Holdings> = fc.record({
  simoleons: fc.integer({ min: 0, max: 1000 }),
  inventory: fc.dictionary(fc.constantFrom(...ITEMS), fc.integer({ min: 0, max: 50 })),
})

const hasContent = (s: ProposalInput["offered"]) => s.simoleons > 0 || Object.values(s.items).some((q) => q > 0)

describe("contracts-logic properties", () => {
  // Feature: buildit-parity-completion, Property 4: Contract proposals require both sides and a bounded expiry
  // **Validates: Requirements 3.2, 3.3**
  it("blocks submission exactly when a field is missing, expiry is unlisted, or the offer is uncovered", () => {
    fc.assert(
      fc.property(inputArb, holdingsArb, (input, holdings) => {
        const r = validateProposal(input, holdings)
        const noRecipient = input.recipientAccountId.trim() === ""
        const badExpiry = input.expiryMs === null || !CONTRACT_EXPIRY_MS.includes(input.expiryMs)
        const uncovered =
          input.offered.simoleons > holdings.simoleons ||
          Object.entries(input.offered.items).some(([id, q]) => q > (holdings.inventory[id] ?? 0))

        expect(r.ok).toBe(!noRecipient && hasContent(input.offered) && hasContent(input.requested) && !badExpiry && !uncovered)
        // The UI is told which condition failed.
        expect(!!r.errors.recipient).toBe(noRecipient)
        expect(!!r.errors.offered).toBe(!hasContent(input.offered))
        expect(!!r.errors.requested).toBe(!hasContent(input.requested))
        expect(!!r.errors.expiry).toBe(badExpiry)
        expect(r.shortfalls.length > 0).toBe(uncovered)
        for (const s of r.shortfalls) expect(s.missing).toBe(s.need - s.have)
      }),
      { numRuns: 200 },
    )
  })
})
