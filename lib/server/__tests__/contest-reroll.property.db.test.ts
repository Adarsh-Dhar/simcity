// Feature: buildit-parity-audit-remediation, Property 6: Reroll respects the limit and the cost
// **Validates: Requirements 8.6, 8.7, 8.11, 8.12**
import fc from "fast-check"
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
import { CONTEST_EPOCH_MS, CONTEST_WEEK_MS, festivalActiveForWeek, rerollsPerWeek, weekIndexAt } from "../../game/contest"
import { REROLL_COST_SIMOLEONS } from "../../game/contest.catalogue"
import { createInitialCity } from "../../game/engine"
import { CONTEST } from "../../game/tuning"
import { createCity, loadCity } from "../cities"
import { resetConfigCache } from "../config"
import { rerollContestSlot } from "../contest"
import { closePool, query } from "../db"

const databaseUrl = inject("databaseUrl") || process.env.TEST_DATABASE_URL || ""
const NOW = CONTEST_EPOCH_MS + 41 * CONTEST_WEEK_MS + 60_000
const WEEK = weekIndexAt(NOW)
const LIMIT = rerollsPerWeek(festivalActiveForWeek(WEEK))

async function slotRows(accountId: string): Promise<string> {
  const r = await query<{ slot_index: number; state: unknown; rerolls_used: number }>(
    "SELECT slot_index, state, rerolls_used FROM contest_slots WHERE account_id = $1 AND week_index = $2 ORDER BY slot_index",
    [accountId, WEEK],
  )
  return JSON.stringify(r.rows)
}
async function totalUsed(accountId: string): Promise<number> {
  const r = await query<{ n: string }>(
    "SELECT COALESCE(SUM(rerolls_used), 0)::text AS n FROM contest_slots WHERE account_id = $1 AND week_index = $2",
    [accountId, WEEK],
  )
  return Number(r.rows[0].n)
}

describe.skipIf(!databaseUrl)("Property 6: Reroll respects the limit and the cost (database)", () => {
  let seq = 0
  beforeAll(() => {
    process.env.DATABASE_URL = databaseUrl
    process.env.SESSION_SIGNING_KEY ??= "test-signing-key-test-signing-key-0123456789"
    resetConfigCache()
  })
  afterAll(async () => {
    await closePool()
  })

  it("accepted rerolls never exceed the weekly limit, each costs exactly the reroll cost, rejections change nothing", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 0, max: 6 }).map((n) => n * 250), // start balance 0..1500: sometimes below the cost
        fc.array(fc.integer({ min: 0, max: CONTEST.assignmentsPerWeek - 1 }), { minLength: 1, maxLength: LIMIT + 4 }),
        async (startBalance, slots) => {
          const n = `${Date.now()}-${seq++}`
          const acct = await query<{ id: string }>(
            "INSERT INTO accounts (username, email, password_hash) VALUES ($1, $2, 'x') RETURNING id",
            [`rr-${n}`, `rr-${n}@example.com`],
          )
          const accountId = acct.rows[0].id
          const city = createInitialCity(`rr-${n}`, NOW)
          const created = await createCity(accountId, { ...city, simoleons: startBalance })
          if (!created.ok) throw new Error("city not created")

          let version = 0
          let balance = startBalance
          let accepted = 0
          for (const [i, slotIndex] of slots.entries()) {
            const rowsBefore = await slotRows(accountId)
            const usedBefore = await totalUsed(accountId)
            const key = `rr-${n}-${i}-xxxxxxxxxxxx`
            const res = await rerollContestSlot({
              accountId,
              cityVersion: version,
              idempotencyKey: key,
              requestHash: key,
              clock: () => NOW,
              slotIndex,
            })
            const loaded = await loadCity(accountId)
            if (!loaded.ok) throw new Error("city missing")
            const shouldAccept = usedBefore < LIMIT && balance >= REROLL_COST_SIMOLEONS
            expect(res.ok).toBe(shouldAccept)
            if (res.ok) {
              accepted++
              balance -= REROLL_COST_SIMOLEONS
              version = (res.body as unknown as { cityVersion: number }).cityVersion
              expect(await totalUsed(accountId)).toBe(usedBefore + 1)
            } else {
              expect(await slotRows(accountId)).toBe(rowsBefore)
              expect(await totalUsed(accountId)).toBe(usedBefore)
              expect(loaded.city.version).toBe(version)
            }
            expect(loaded.city.state.simoleons).toBe(balance)
            expect(accepted).toBeLessThanOrEqual(LIMIT)
          }
          expect(startBalance - balance).toBe(accepted * REROLL_COST_SIMOLEONS)
          expect(await totalUsed(accountId)).toBe(accepted)
        },
      ),
      { numRuns: 100 },
    )
  })
})
