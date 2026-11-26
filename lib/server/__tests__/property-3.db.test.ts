// Feature: mayors-network-online, Property 3: Server settlement matches direct Engine settlement
// **Validates: Requirements 9.9**
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
import fc from "fast-check"
import { settle } from "../../game/engine"
import { arbCity } from "../../game/test-utils"
import { createCity } from "../cities"
import { resetConfigCache } from "../config"
import { closePool, query } from "../db"
import { loadSettledCity, runAction } from "../pipeline"

const databaseUrl = inject("databaseUrl") || process.env.TEST_DATABASE_URL || ""

/** Persisted Cities are JSON, so the direct baseline must see the same JSON round trip. */
const viaJson = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T

describe.skipIf(!databaseUrl)("Property 3: Server settlement matches direct Engine settlement", () => {
  beforeAll(() => {
    process.env.DATABASE_URL = databaseUrl
    process.env.SESSION_SIGNING_KEY ??= "test-signing-key-test-signing-key-0123456789"
    resetConfigCache()
  })

  afterAll(async () => {
    await closePool()
  })

  it("settling through the server pipeline equals settle(city, T) directly", async () => {
    await fc.assert(
      fc.asyncProperty(arbCity(), fc.integer({ min: 0, max: 7 * 24 * 3600 * 1000 }), async (city, delta) => {
        const T = Date.now() + delta
        const acct = await query<{ id: string }>(
          `INSERT INTO accounts (username, email, password_hash)
           VALUES ($1, $2, 'x') RETURNING id`,
          [`p3_${Math.random().toString(36).slice(2)}`, `p3_${Math.random().toString(36).slice(2)}@example.com`],
        )
        const accountId = acct.rows[0].id
        try {
          const created = await createCity(accountId, city)
          expect(created.ok).toBe(true)
          const expected = settle(viaJson(city), T).state

          // Read path.
          const loaded = await loadSettledCity(accountId, () => T)
          expect(loaded.ok).toBe(true)
          if (loaded.ok) {
            expect(loaded.serverTime).toBe(T)
            expect(loaded.city).toEqual(expected)
          }

          // Action path: an Action that changes nothing beyond settlement.
          const r = await runAction({
            accountId,
            cityVersion: 0,
            idempotencyKey: "p3-key-12345678",
            requestHash: "p3-hash",
            reason: "property3",
            apply: (settled) => ({ ok: true, state: settled, events: [] }) as never,
            clock: () => T,
          })
          expect(r.kind).toBe("applied")
          if (r.kind === "applied") expect(r.body.city).toEqual(expected)
        } finally {
          await query("DELETE FROM ledger_entries WHERE account_id = $1", [accountId]).catch(() => {})
          await query("DELETE FROM accounts WHERE id = $1", [accountId]).catch(() => {})
        }
      }),
      { numRuns: 100 },
    )
  }, 300_000)
})
