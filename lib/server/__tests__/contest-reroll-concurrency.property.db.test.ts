// Feature: buildit-parity-audit-remediation, Property 7: Concurrent rerolls never overspend or exceed the limit
// **Validates: Requirements 8.9, 8.12**
//
// Runs against the real mutateStore / withTransaction / `SELECT ... FOR UPDATE` path on the disposable
// PostgreSQL database (testcontainers, or TEST_DATABASE_URL). Requests are issued as truly concurrent promises
// on a small connection pool, so the City-row lock and the contest_slots FOR UPDATE do the serialising.
// Each request retries on a version conflict with the version the server returned, as a real client does.
import fc from "fast-check"
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
import { CONTEST_EPOCH_MS, CONTEST_WEEK_MS, festivalActiveForWeek, rerollsPerWeek, weekIndexAt } from "../../game/contest"
import { ASSIGNMENT_SLOTS, REROLL_COST_SIMOLEONS } from "../../game/contest.catalogue"
import { createInitialCity } from "../../game/engine"
import { createCity, loadCity } from "../cities"
import { resetConfigCache } from "../config"
import { rerollContestSlot } from "../contest"
import { closePool, query } from "../db"
import { ERROR_CODES } from "../../shared/errorCodes"

const databaseUrl = inject("databaseUrl") || process.env.TEST_DATABASE_URL || ""
const NOW = CONTEST_EPOCH_MS + 40 * CONTEST_WEEK_MS + 60_000
const WEEK = weekIndexAt(NOW)
const LIMIT = rerollsPerWeek(festivalActiveForWeek(WEEK))

describe.skipIf(!databaseUrl)("Property 7: concurrent rerolls (database, real FOR UPDATE)", () => {
  let seq = 0
  beforeAll(() => {
    process.env.DATABASE_URL = databaseUrl
    process.env.SESSION_SIGNING_KEY ??= "test-signing-key-test-signing-key-0123456789"
    process.env.DB_POOL_MAX = "4"
    resetConfigCache()
  })
  afterAll(async () => {
    await closePool()
    delete process.env.DB_POOL_MAX
    resetConfigCache()
  })

  async function account(simoleons: number): Promise<string> {
    const n = `${Date.now()}-${seq++}`
    const r = await query<{ id: string }>(
      "INSERT INTO accounts (username, email, password_hash) VALUES ($1, $2, 'x') RETURNING id",
      [`rr-${n}`, `rr-${n}@example.com`],
    )
    const created = await createCity(r.rows[0].id, { ...createInitialCity(`rr-${n}`, NOW), simoleons })
    if (!created.ok) throw new Error("city not created")
    return r.rows[0].id
  }

  /** One client request: retries with the server's current version after a version conflict. */
  async function rerollWithRetry(accountId: string, slotIndex: number, key: string): Promise<{ accepted: boolean; code?: string }> {
    let version = 0
    for (let attempt = 0; attempt < 200; attempt++) {
      const out = await rerollContestSlot({
        accountId,
        cityVersion: version,
        idempotencyKey: key,
        requestHash: key,
        clock: () => NOW,
        slotIndex,
      })
      if (out.ok) return { accepted: !out.replayed }
      if (out.error === ERROR_CODES.versionConflict && out.conflict) {
        version = (out.conflict as { cityVersion: number }).cityVersion
        continue
      }
      return { accepted: false, code: out.error }
    }
    throw new Error("reroll never got past version conflicts")
  }

  it("final reroll count <= limit and balance = start - cost * accepted", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 1, max: 8 }).chain((requests) =>
          fc.record({
            slots: fc.array(fc.integer({ min: 0, max: ASSIGNMENT_SLOTS - 1 }), { minLength: requests, maxLength: requests }),
            // Funds for 0..requests+1 rerolls, plus a remainder smaller than one reroll.
            affordable: fc.integer({ min: 0, max: requests + 1 }),
            remainder: fc.integer({ min: 0, max: REROLL_COST_SIMOLEONS - 1 }),
          }),
        ),
        async ({ slots, affordable, remainder }) => {
          const start = affordable * REROLL_COST_SIMOLEONS + remainder
          const id = await account(start)
          const results = await Promise.all(slots.map((s, i) => rerollWithRetry(id, s, `rr-key-${id}-${i}-xxxxxxxx`)))
          const accepted = results.filter((r) => r.accepted).length

          const rows = await query<{ n: string }>(
            "SELECT COALESCE(sum(rerolls_used), 0)::text AS n FROM contest_slots WHERE account_id = $1 AND week_index = $2",
            [id, WEEK],
          )
          const persisted = Number(rows.rows[0].n)
          const loaded = await loadCity(id)
          if (!loaded.ok) throw new Error("city missing")

          expect(persisted).toBeLessThanOrEqual(LIMIT)
          expect(persisted).toBe(accepted)
          expect(loaded.city.state.simoleons).toBe(start - REROLL_COST_SIMOLEONS * accepted)
          // Exactly as many succeed as the limit and the funds allow.
          expect(accepted).toBe(Math.min(slots.length, LIMIT, affordable))
          for (const r of results) if (!r.accepted) expect([ERROR_CODES.limitExceeded, ERROR_CODES.insufficientFunds]).toContain(r.code)
        },
      ),
      { numRuns: 100 },
    )
  }, 600_000)
})
