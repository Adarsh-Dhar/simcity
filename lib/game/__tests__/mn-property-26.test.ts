// Feature: mayors-network-online, Property 26: Club membership invariants hold after any sequence of operations
// **Validates: Requirements 29.18**
import { describe, it } from "vitest"
import fc from "fast-check"
import { EMPTY_CLUB_WORLD, applyClubOperation, clubInvariantsHold, type ClubOperation, type ClubWorld } from "../clubs"

const account = fc.constantFrom("a", "b", "c", "d", "e", "f")
const clubId = fc.constantFrom("c1", "c2", "c3")
const now = fc.integer({ min: 0, max: 1000 })

const operation: fc.Arbitrary<ClubOperation> = fc.oneof(
  fc.record({
    type: fc.constant("create" as const),
    accountId: account,
    clubId,
    name: fc.string({ minLength: 0, maxLength: 30 }),
    now,
    open: fc.boolean(),
  }),
  fc.record({ type: fc.constant("join" as const), accountId: account, clubId, now }),
  fc.record({ type: fc.constant("invite" as const), accountId: account, clubId, target: account }),
  fc.record({ type: fc.constant("leave" as const), accountId: account }),
  fc.record({ type: fc.constant("remove" as const), accountId: account, target: account }),
  fc.record({ type: fc.constant("transfer" as const), accountId: account, target: account }),
  fc.record({ type: fc.constant("promote" as const), accountId: account, target: account }),
  fc.record({ type: fc.constant("demote" as const), accountId: account, target: account }),
)

describe("Property 26: Club membership invariants", () => {
  it("hold after any sequence of operations", () => {
    fc.assert(
      fc.property(fc.array(operation, { maxLength: 60 }), (ops) => {
        let world: ClubWorld = EMPTY_CLUB_WORLD
        for (const op of ops) {
          // Club ids are caller-assigned and must be unique; skip creates that reuse a live id.
          if (op.type === "create" && world.clubs.some((c) => c.id === op.clubId)) continue
          const result = applyClubOperation(world, op)
          if (result.ok) world = result.world
          if (!clubInvariantsHold(world)) return false
        }
        return true
      }),
      { numRuns: 200 },
    )
  })
})
