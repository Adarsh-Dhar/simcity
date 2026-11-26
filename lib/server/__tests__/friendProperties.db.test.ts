// Feature: buildit-parity-completion, Properties 8-10: friend search bound, request validation, symmetric acceptance
// **Validates: Requirements 4.2, 4.7, 4.8**
import fc from "fast-check"
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
import { resetConfigCache } from "../config"
import { closePool, query } from "../db"
import { acceptFriendRequest, listFriends, searchAccounts, sendFriendRequest } from "../friends"

const databaseUrl = inject("databaseUrl") || process.env.TEST_DATABASE_URL || ""
const RUN = `fp${Date.now().toString(36)}`
let seq = 0

async function acct(prefix = "u"): Promise<string> {
  const n = `${RUN}${prefix}${seq++}`
  const r = await query<{ id: string }>(
    "INSERT INTO accounts (username, email, password_hash) VALUES ($1, $2, 'x') RETURNING id",
    [n, `${n}@example.com`],
  )
  return r.rows[0].id
}

describe.skipIf(!databaseUrl)("Friend properties (database)", () => {
  beforeAll(() => {
    process.env.DATABASE_URL = databaseUrl
    process.env.SESSION_SIGNING_KEY ??= "test-signing-key-test-signing-key-0123456789"
    resetConfigCache()
  })
  afterAll(async () => {
    await closePool()
  })

  it("Property 8: Friend search result count is bounded", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 0, max: 30 }),
        fc.integer({ min: 0, max: 100 }),
        fc.boolean(),
        async (population, requestedLimit, upper) => {
          const tag = `s${RUN}${seq++}x`
          for (let i = 0; i < population; i++) {
            await query("INSERT INTO accounts (username, email, password_hash) VALUES ($1, $2, 'x')", [
              `${tag}${i}`,
              `${tag}${i}@example.com`,
            ])
          }
          const q = upper ? tag.toUpperCase() : tag
          const results = await searchAccounts(q, requestedLimit)
          expect(results.length).toBeLessThanOrEqual(20)
          expect(results.length).toBe(Math.min(population, requestedLimit, 20))
          // Default limit also respects the bound.
          expect((await searchAccounts(q)).length).toBe(Math.min(population, 20))
        },
      ),
      { numRuns: 15 },
    )
  })

  it("Property 9: Friend request target validation", async () => {
    const relation = fc.constantFrom("self", "unknown", "none", "outgoing", "incoming", "friends")
    await fc.assert(
      fc.asyncProperty(relation, async (rel) => {
        const a = await acct()
        const b = await acct()
        let target = b
        if (rel === "self") target = a
        else if (rel === "unknown") target = "00000000-0000-4000-8000-000000000000"
        else if (rel === "outgoing") expect(await sendFriendRequest(a, b)).toEqual({ ok: true })
        else if (rel === "incoming") expect(await sendFriendRequest(b, a)).toEqual({ ok: true })
        else if (rel === "friends") {
          expect(await sendFriendRequest(b, a)).toEqual({ ok: true })
          expect(await acceptFriendRequest(a, b)).toEqual({ ok: true })
        }
        const before = await listFriends(a)
        const res = await sendFriendRequest(a, target)
        if (rel === "none") {
          expect(res).toEqual({ ok: true })
          expect((await listFriends(a)).outgoing.map((e) => e.accountId)).toContain(b)
        } else {
          expect(res).toMatchObject({ ok: false, error: "invalid_request" })
          expect(await listFriends(a)).toEqual(before)
        }
      }),
      { numRuns: 20 },
    )
  })

  it("Property 10: Friend acceptance is symmetric", async () => {
    await fc.assert(
      fc.asyncProperty(fc.boolean(), async (swap) => {
        const x = await acct()
        const y = await acct()
        const [sender, recipient] = swap ? [y, x] : [x, y]
        expect(await sendFriendRequest(sender, recipient)).toEqual({ ok: true })
        expect(await acceptFriendRequest(recipient, sender)).toEqual({ ok: true })
        const s = await listFriends(sender)
        const r = await listFriends(recipient)
        expect(s.friends.map((e) => e.accountId)).toContain(recipient)
        expect(r.friends.map((e) => e.accountId)).toContain(sender)
        expect(s.outgoing).toEqual([])
        expect(r.incoming).toEqual([])
      }),
      { numRuns: 15 },
    )
  })
})
