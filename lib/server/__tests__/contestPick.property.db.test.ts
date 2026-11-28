// Feature: buildit-parity-audit-remediation, Property 5: A Contest pick accepts only offered options
// **Validates: Requirements 8.3, 8.10**
import fc from "fast-check"
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
import { ASSIGNMENT_CATALOGUE, ASSIGNMENT_SLOTS } from "../../game/contest.catalogue"
import { CONTEST_EPOCH_MS, CONTEST_WEEK_MS, festivalActiveForWeek, initialSlotState, MAX_LEAGUE, pickAssignmentChoice, weekIndexAt } from "../../game/contest"
import { createInitialCity } from "../../game/engine"
import { createCity } from "../cities"
import { resetConfigCache } from "../config"
import { pickContestSlot } from "../contest"
import { closePool, query } from "../db"

const databaseUrl = inject("databaseUrl") || process.env.TEST_DATABASE_URL || ""

const slotArb = fc.record({
  week: fc.integer({ min: 0, max: 1000 }),
  league: fc.integer({ min: 0, max: MAX_LEAGUE }),
  slot: fc.integer({ min: 0, max: ASSIGNMENT_SLOTS - 1 }),
  festival: fc.boolean(),
  now: fc.integer({ min: 0, max: 1_000_000 }),
})
/** Any option id: a catalogue id (offered or not) or arbitrary text. */
const idArb = fc.oneof(fc.constantFrom(...ASSIGNMENT_CATALOGUE.map((a) => a.id)), fc.string())

describe("Property 5: pure pickAssignmentChoice accepts only offered options", () => {
  it("succeeds iff the id is offered; a rejection does not mutate the slot", () => {
    fc.assert(
      fc.property(slotArb, idArb, fc.nat({ max: 20 }), fc.boolean(), (p, rawId, k, useOffered) => {
        const s = initialSlotState(p.week, p.league, p.slot, p.festival)
        const id = useOffered ? s.offered[k % s.offered.length] : rawId
        const before = structuredClone(s)
        const r = pickAssignmentChoice(s, id, p.now)
        if (s.offered.includes(id)) {
          expect("error" in r).toBe(false)
          expect(r).toMatchObject({ status: "active", pickedId: id, startedAt: p.now, progress: 0 })
        } else {
          expect(r).toEqual({ error: "choice_not_offered" })
        }
        expect(s).toEqual(before)
      }),
      { numRuns: 200 },
    )
  })
})

const NOW = CONTEST_EPOCH_MS + 40 * CONTEST_WEEK_MS + 60_000

describe.skipIf(!databaseUrl)("Property 5: pickContestSlot (database)", () => {
  let seq = 0
  beforeAll(() => {
    process.env.DATABASE_URL = databaseUrl
    process.env.SESSION_SIGNING_KEY ??= "test-signing-key-test-signing-key-0123456789"
    resetConfigCache()
  })
  afterAll(async () => {
    await closePool()
  })
  async function account(): Promise<string> {
    const n = `${Date.now()}-${seq++}`
    const r = await query<{ id: string }>("INSERT INTO accounts (username, email, password_hash) VALUES ($1, $2, 'x') RETURNING id", [`cp-${n}`, `cp-${n}@example.com`])
    const created = await createCity(r.rows[0].id, createInitialCity(`cp-${n}`, NOW))
    if (!created.ok) throw new Error("city not created")
    return r.rows[0].id
  }
  const slotRows = async (id: string) => (await query("SELECT slot_index, state, rerolls_used FROM contest_slots WHERE account_id = $1 ORDER BY slot_index", [id])).rows
  const cityVersion = async (id: string) => (await query<{ version: number }>("SELECT version FROM cities WHERE account_id = $1", [id])).rows[0].version

  it("persists offered picks; rejects others naming option_not_offered with no state change", async () => {
    const week = weekIndexAt(NOW)
    await fc.assert(
      fc.asyncProperty(fc.integer({ min: 0, max: ASSIGNMENT_SLOTS - 1 }), idArb, fc.nat({ max: 20 }), fc.boolean(), async (slot, rawId, k, useOffered) => {
        const id = await account()
        const offered = initialSlotState(week, 0, slot, festivalActiveForWeek(week)).offered
        const choiceId = useOffered ? offered[k % offered.length] : rawId
        const rowsBefore = await slotRows(id)
        const versionBefore = await cityVersion(id)
        const r = await pickContestSlot({ accountId: id, cityVersion: versionBefore, idempotencyKey: `cp-key-${id}`, requestHash: `h-${choiceId}`, clock: () => NOW, slotIndex: slot, choiceId })
        if (offered.includes(choiceId)) {
          expect(r.ok).toBe(true)
          const rows = (await slotRows(id)).filter((x) => x.slot_index === slot)
          expect(rows).toHaveLength(1)
          expect(rows[0].state).toMatchObject({ status: "active", pickedId: choiceId })
        } else {
          expect(r.ok).toBe(false)
          if (!r.ok) expect(r.fields).toEqual({ reason: "option_not_offered" })
          expect(await slotRows(id)).toEqual(rowsBefore)
          expect(await cityVersion(id)).toBe(versionBefore)
        }
      }),
      { numRuns: 100 },
    )
  }, 120_000)
})
