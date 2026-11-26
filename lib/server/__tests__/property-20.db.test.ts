// Feature: mayors-network-online, Property 20: Event rewards are granted at most once
// **Validates: Requirements 23.6**
import fc from "fast-check"
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
import { createInitialCity } from "../../game/engine"
import { eventWindow, EVENT_TEMPLATES } from "../../game/regionEvents"
import type { CityState } from "../../game/types"
import { createCity, loadCity } from "../cities"
import { resetConfigCache } from "../config"
import { closePool, query } from "../db"
import { settleDueEvents } from "../regionEvents"
import { createTestRegion } from "./testRegion"

const databaseUrl = inject("databaseUrl") || process.env.TEST_DATABASE_URL || ""
const T = EVENT_TEMPLATES[0]
const W = eventWindow(T, 1_750_000_000_000)
const START = 1000

describe.skipIf(!databaseUrl)("Property 20: Event rewards are granted at most once", () => {
  let seq = 0
  beforeAll(() => {
    process.env.DATABASE_URL = databaseUrl
    process.env.SESSION_SIGNING_KEY ??= "test-signing-key-test-signing-key-0123456789"
    resetConfigCache()
  })
  afterAll(async () => {
    await closePool()
  })

  it("repeated and concurrent settlement grants each account's reward at most once", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(fc.integer({ min: 0, max: 500 }), { minLength: 1, maxLength: 4 }),
        fc.array(fc.boolean(), { minLength: 2, maxLength: 5 }),
        async (points, concurrentFlags) => {
          const regionId = await createTestRegion()
          const ids: string[] = []
          const scores: Record<string, { points: number; reachedAt: number }> = {}
          for (const p of points) {
            const n = `${Date.now()}-${seq++}`
            const acct = await query<{ id: string }>(
              "INSERT INTO accounts (username, email, password_hash) VALUES ($1, $2, 'x') RETURNING id",
              [`p20-${n}`, `p20-${n}@example.com`],
            )
            const id = acct.rows[0].id
            const state: CityState = { ...createInitialCity(`p20-${n}`, W.startsAt), simoleons: START }
            const created = await createCity(id, state, { regionId })
            if (!created.ok) throw new Error("city not created")
            ids.push(id)
            scores[id] = { points: p, reachedAt: W.startsAt + 1000 + ids.length }
          }
          await query(
            `INSERT INTO region_events (region_id, template_id, starts_at, ends_at, scores)
             VALUES ($1, $2, to_timestamp($3::float8 / 1000.0), to_timestamp($4::float8 / 1000.0), $5::jsonb)`,
            [regionId, T.id, W.startsAt, W.endsAt, JSON.stringify(scores)],
          )
          const after = W.endsAt + 1000
          // Rounds of settlement: concurrent batches or sequential calls.
          for (const concurrent of concurrentFlags) {
            if (concurrent) await Promise.all([settleDueEvents(after, { regionId }), settleDueEvents(after, { regionId })])
            else await settleDueEvents(after, { regionId })
          }
          for (const id of ids) {
            const ledger = Number(
              (await query("SELECT count(*)::int AS n FROM ledger_entries WHERE account_id = $1 AND reason = 'region_event_reward'", [id])).rows[0].n,
            )
            expect(ledger).toBeLessThanOrEqual(1)
            const loaded = await loadCity(id)
            if (!loaded.ok) throw new Error("missing city")
            const gained = loaded.city.state.simoleons - START
            if (ledger === 0) expect(gained).toBe(0)
            else expect(gained).toBeGreaterThan(0)
            // Balance reflects at most one tier reward.
            expect(gained).toBeLessThanOrEqual(Math.max(...T.tiers.map((t) => t.simoleons)))
            if (points[ids.indexOf(id)] === 0) expect(ledger).toBe(0)
          }
        },
      ),
      { numRuns: 100 },
    )
  }, 600_000)
})
