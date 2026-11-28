// Feature: buildit-parity-audit-remediation, Property 8: Contest pick and reroll are idempotent
// **Validates: Requirements 8.8**
import fc from "fast-check"
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
import { assignmentChoicesForSlot, CONTEST_EPOCH_MS, CONTEST_WEEK_MS, festivalActiveForWeek, weekIndexAt } from "../../game/contest"
import { createInitialCity } from "../../game/engine"
import { CONTEST } from "../../game/tuning"
import { createCity, loadCity } from "../cities"
import { resetConfigCache } from "../config"
import { pickContestSlot, rerollContestSlot } from "../contest"
import { closePool, query } from "../db"
import { hashRequest, IDEMPOTENCY_RETENTION_MS } from "../idempotency"

const databaseUrl = inject("databaseUrl") || process.env.TEST_DATABASE_URL || ""
const NOW = CONTEST_EPOCH_MS + 40 * CONTEST_WEEK_MS + 60_000
const START_SIMOLEONS = 1_000_000

const arbOp = fc.record({
  kind: fc.constantFrom("pick", "reroll"),
  slot: fc.integer({ min: 0, max: CONTEST.assignmentsPerWeek - 1 }),
  choice: fc.integer({ min: 0, max: 5 }),
  // Replay offsets stay inside the 24 hour retention window.
  replays: fc.array(fc.integer({ min: 0, max: IDEMPOTENCY_RETENTION_MS - 1 }), { minLength: 1, maxLength: 3 }),
  staleVersion: fc.boolean(),
})

describe.skipIf(!databaseUrl)("Property 8: Contest pick and reroll are idempotent", () => {
  let seq = 0
  beforeAll(() => {
    process.env.DATABASE_URL = databaseUrl
    process.env.SESSION_SIGNING_KEY ??= "test-signing-key-test-signing-key-0123456789"
    resetConfigCache()
  })
  afterAll(async () => {
    await closePool()
  })

  async function snapshot(accountId: string) {
    const loaded = await loadCity(accountId)
    if (!loaded.ok) throw new Error("missing city")
    const slots = await query("SELECT slot_index, state, rerolls_used FROM contest_slots WHERE account_id = $1 ORDER BY slot_index", [accountId])
    const ledger = await query("SELECT count(*)::int AS n FROM ledger_entries WHERE account_id = $1", [accountId])
    const audit = await query("SELECT count(*)::int AS n FROM audit_log WHERE account_id = $1", [accountId])
    return {
      state: loaded.city.state,
      version: loaded.city.version,
      slots: slots.rows,
      ledger: ledger.rows[0].n as number,
      audit: audit.rows[0].n as number,
    }
  }

  it("repeating a pick or reroll with the same key returns the first result and changes nothing", async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(arbOp, { minLength: 1, maxLength: 5 }), async (ops) => {
        const n = `${Date.now()}-${seq++}`
        const acct = await query<{ id: string }>("INSERT INTO accounts (username, email, password_hash) VALUES ($1, $2, 'x') RETURNING id", [
          `p8-${n}`,
          `p8-${n}@example.com`,
        ])
        const accountId = acct.rows[0].id
        const created = await createCity(accountId, { ...createInitialCity(`p8-${n}`, NOW), simoleons: START_SIMOLEONS })
        if (!created.ok) throw new Error("city not created")
        const week = weekIndexAt(NOW)
        let version = 0
        for (const [i, op] of ops.entries()) {
          const key = `p8-${n}-${i}-key-xxxxxxxx`
          const before = await snapshot(accountId)
          version = before.version
          const requestBody = op.kind === "pick" ? { kind: "pick", slot: op.slot, choice: op.choice } : { kind: "reroll", slot: op.slot }
          const base = { accountId, idempotencyKey: key, requestHash: hashRequest(requestBody), slotIndex: op.slot }
          const run = (cityVersion: number, at: number) => {
            if (op.kind === "reroll") return rerollContestSlot({ ...base, cityVersion, clock: () => at })
            // Choose from the slot's current offer so valid picks are exercised.
            return query<{ state: { offered: string[] } }>("SELECT state FROM contest_slots WHERE account_id = $1 AND week_index = $2 AND slot_index = $3", [
              accountId,
              week,
              op.slot,
            ]).then((r) => {
              const offered = r.rows[0]?.state.offered ?? assignmentChoicesForSlot(week, 0, op.slot, festivalActiveForWeek(week)).map((d) => d.id)
              return pickContestSlot({ ...base, cityVersion, clock: () => at, choiceId: offered[op.choice % offered.length] })
            })
          }
          const first = await run(version, NOW)
          if (!first.ok) {
            // A rejected request does not consume the key and changes nothing.
            expect(await snapshot(accountId)).toEqual(before)
            continue
          }
          const afterFirst = await snapshot(accountId)
          for (const offset of op.replays) {
            // A replay returns the stored result even when the client's cityVersion is stale.
            const replay = await run(op.staleVersion ? version : afterFirst.version, NOW + offset)
            expect(replay.ok).toBe(true)
            if (!replay.ok) return
            expect(replay.replayed).toBe(true)
            expect(replay.body).toEqual(first.body)
            expect(await snapshot(accountId)).toEqual(afterFirst)
          }
          // Balance moved by the reroll cost exactly once, or not at all for a pick.
          const spent = before.state.simoleons - afterFirst.state.simoleons
          expect(spent).toBe(op.kind === "reroll" ? 500 : 0)
        }
      }),
      { numRuns: 100 },
    )
  }, 600_000)
})
