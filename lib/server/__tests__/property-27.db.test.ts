// Feature: mayors-network-online, Property 27: City_Wars rewards are granted at most once per type
// **Validates: Requirements 30.9**
import fc from "fast-check"
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
import { CITY_WARS_CONFIG } from "../../game/cityWars"
import { createInitialCity } from "../../game/engine"
import { createCity, loadCity } from "../cities"
import { createClub, joinClub } from "../clubs"
import { processDueRewards, settleDueRounds } from "../cityWars"
import { resetConfigCache } from "../config"
import { closePool, query } from "../db"
import { createTestRegion } from "./testRegion"

const databaseUrl = inject("databaseUrl") || process.env.TEST_DATABASE_URL || ""
const START = 1000
const T0 = 1_800_000_000_000
const END = T0 + CITY_WARS_CONFIG.roundDurationMs

describe.skipIf(!databaseUrl)("Property 27: City_Wars rewards are granted at most once per type", () => {
  let seq = 0
  beforeAll(() => {
    process.env.DATABASE_URL = databaseUrl
    process.env.SESSION_SIGNING_KEY ??= "test-signing-key-test-signing-key-0123456789"
    resetConfigCache()
  })
  afterAll(async () => {
    await closePool()
  })

  async function member(regionId: string): Promise<string> {
    const n = `${Date.now()}-${seq++}`
    const a = await query<{ id: string }>(
      "INSERT INTO accounts (username, email, password_hash) VALUES ($1, $2, 'x') RETURNING id",
      [`p27-${n}`, `p27-${n}@example.com`],
    )
    const id = a.rows[0].id
    const c = await createCity(id, { ...createInitialCity(`p27-${n}`, T0), simoleons: START }, { regionId })
    if (!c.ok) throw new Error("city not created")
    return id
  }

  async function club(regionId: string, size: number): Promise<{ id: string; members: string[] }> {
    const members = [await member(regionId)]
    const c = await createClub(members[0], `P${Date.now().toString(36)}${seq++}`.slice(0, 24))
    if (!c.ok) throw new Error(c.error)
    for (let i = 1; i < size; i++) {
      const m = await member(regionId)
      const j = await joinClub(m, c.club.id)
      if (!j.ok) throw new Error(j.error)
      members.push(m)
    }
    return { id: c.club.id, members }
  }

  it("repeated and concurrent processing grants each member at most one reward per type", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(fc.integer({ min: 0, max: 60 }), { minLength: 1, maxLength: 3 }),
        fc.array(fc.integer({ min: 0, max: 60 }), { minLength: 1, maxLength: 3 }),
        fc.array(fc.constantFrom("settle", "process", "both", "both2"), { minLength: 2, maxLength: 6 }),
        async (pointsA, pointsB, steps) => {
          const regionId = await createTestRegion()
          const a = await club(regionId, pointsA.length)
          const b = await club(regionId, pointsB.length)
          const round = (
            await query<{ id: string }>(
              `INSERT INTO city_war_rounds (starts_at, attack_starts_at, ends_at) VALUES (to_timestamp($1::float8 / 1000.0), to_timestamp($1::float8 / 1000.0), to_timestamp($2::float8 / 1000.0)) RETURNING id`,
              [T0, END],
            )
          ).rows[0].id
          const sides = [
            { c: a, pts: pointsA },
            { c: b, pts: pointsB },
          ]
          const totals: Record<string, number> = {}
          for (const { c, pts } of sides) {
            totals[c.id] = pts.reduce((x, y) => x + y, 0)
            await query("INSERT INTO city_war_round_clubs (round_id, club_id, club_name, score) VALUES ($1, $2, $3, $4)", [
              round,
              c.id,
              "x",
              totals[c.id],
            ])
            for (let i = 0; i < pts.length; i++) {
              if (pts[i] > 0) {
                await query("INSERT INTO city_war_scores (round_id, account_id, club_id, points) VALUES ($1, $2, $3, $4)", [
                  round,
                  c.members[i],
                  c.id,
                  pts[i],
                ])
              }
            }
          }

          const at = END + 1000
          for (const step of steps) {
            if (step === "settle") await settleDueRounds(at)
            else if (step === "process") await processDueRewards(at)
            else if (step === "both") await Promise.all([settleDueRounds(at), settleDueRounds(at), processDueRewards(at), processDueRewards(at)])
            else await Promise.all([processDueRewards(at), processDueRewards(at), processDueRewards(at)])
          }
          // Final pass so every queued reward is granted, then more repeats must change nothing.
          await settleDueRounds(at)
          await processDueRewards(at)
          await Promise.all([processDueRewards(at + 5000), settleDueRounds(at + 5000)])

          const winner = totals[a.id] > totals[b.id] ? a.id : totals[b.id] > totals[a.id] ? b.id : null
          for (const { c, pts } of sides) {
            for (let i = 0; i < c.members.length; i++) {
              const id = c.members[i]
              const wantParticipation = pts[i] > 0 ? 1 : 0
              const wantWinner = pts[i] > 0 && winner === c.id ? 1 : 0
              for (const [type, want] of [
                ["participation", wantParticipation],
                ["winner", wantWinner],
              ] as const) {
                const rows = await query("SELECT 1 FROM city_war_rewards WHERE round_id = $1 AND account_id = $2 AND reward_type = $3", [round, id, type])
                expect(rows.rows.length).toBeLessThanOrEqual(1)
                const ledger = await query("SELECT 1 FROM ledger_entries WHERE account_id = $1 AND reason = $2", [id, `city_war_${type}_reward`])
                expect(ledger.rows.length).toBeLessThanOrEqual(1)
                expect(ledger.rows.length).toBe(want)
              }
              const loaded = await loadCity(id)
              if (!loaded.ok) throw new Error("missing city")
              expect(loaded.city.state.simoleons).toBe(
                START +
                  wantParticipation * CITY_WARS_CONFIG.participationReward +
                  wantWinner * CITY_WARS_CONFIG.winnerReward,
              )
            }
          }
        },
      ),
      { numRuns: 100 },
    )
  }, 900_000)
})
