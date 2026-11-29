// Database property tests for City_Wars matchmaking.
// Property 13: Matchmaking eligibility gate
// Property 14: Cancelling matchmaking removes a Club from the pool
// Property 15: Each Club is in at most one active War_Round
import fc from "fast-check"
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from "vitest"
import { CITY_WARS_CONFIG } from "../../game/cityWars"
import { cancelMatchmaking, isSearching, joinMatchmaking, runMatchmaking } from "../cityWars"
import { createClub, joinClub } from "../clubs"
import { resetConfigCache } from "../config"
import { closePool, query } from "../db"

const databaseUrl = inject("databaseUrl") || process.env.TEST_DATABASE_URL || ""
const WINDOW = CITY_WARS_CONFIG.matchmakingPeriodMs
const BASE = 1_800_000_000_000 - (1_800_000_000_000 % WINDOW)
const RUNS = { numRuns: 25 }

describe.skipIf(!databaseUrl)("City_Wars matchmaking properties (database)", () => {
  let seq = 0
  beforeAll(() => {
    process.env.DATABASE_URL = databaseUrl
    process.env.SESSION_SIGNING_KEY ??= "test-signing-key-test-signing-key-0123456789"
    resetConfigCache()
  })
  beforeEach(async () => {
    await query("DELETE FROM city_war_runs")
    await query("DELETE FROM city_war_rounds")
    await query("DELETE FROM clubs")
  })
  afterAll(async () => {
    await closePool()
  })

  async function acct(): Promise<string> {
    const n = `${Date.now()}-${seq++}`
    const a = await query<{ id: string }>(
      "INSERT INTO accounts (username, email, password_hash) VALUES ($1, $2, 'x') RETURNING id",
      [`mm-${n}`, `mm-${n}@example.com`],
    )
    return a.rows[0].id
  }
  /** A Club with `size` members (not in the pool); `owner` is the first member. */
  async function makeClub(size: number): Promise<{ id: string; owner: string }> {
    const owner = await acct()
    const c = await createClub(owner, `M${Date.now().toString(36)}${seq++}`.slice(0, 24))
    if (!c.ok) throw new Error(c.error)
    for (let i = 1; i < size; i++) {
      const j = await joinClub(await acct(), c.club.id)
      if (!j.ok) throw new Error(j.error)
    }
    return { id: c.club.id, owner }
  }
  const inPool = async (clubId: string) =>
    (await query("SELECT 1 FROM city_war_pool WHERE club_id = $1", [clubId])).rows.length > 0
  const reset = async () => {
    await query("DELETE FROM city_war_runs")
    await query("DELETE FROM city_war_rounds")
    await query("DELETE FROM clubs")
  }

  it("Property 13: eligibility gate rejects small or busy Clubs and accepts the rest", async () => {
    /** **Validates: Requirements 6.5, 6.6** */
    await fc.assert(
      fc.asyncProperty(fc.integer({ min: 1, max: 5 }), fc.boolean(), async (size, busy) => {
        await reset()
        const club = await makeClub(size)
        if (busy) {
          const r = await query<{ id: string }>(
            "INSERT INTO city_war_rounds (starts_at, attack_starts_at, ends_at) VALUES (now(), now(), now() + interval '1 day') RETURNING id",
          )
          await query("INSERT INTO city_war_round_clubs (round_id, club_id, club_name) VALUES ($1, $2, 'x')", [
            r.rows[0].id,
            club.id,
          ])
        }
        const res = await joinMatchmaking(club.owner)
        const eligible = size >= CITY_WARS_CONFIG.minMembers && !busy
        expect(res.ok).toBe(eligible)
        expect(await inPool(club.id)).toBe(eligible)
        expect(await isSearching(club.owner)).toBe(eligible)
      }),
      RUNS,
    )
  })

  it("Property 14: a cancelled Club is never matched until it rejoins", async () => {
    /** **Validates: Requirements 6.7** */
    await fc.assert(
      fc.asyncProperty(fc.integer({ min: 2, max: 5 }), fc.integer({ min: 2, max: 5 }), async (sizeA, sizeB) => {
        await reset()
        const a = await makeClub(sizeA)
        const b = await makeClub(sizeB)
        expect((await joinMatchmaking(a.owner)).ok).toBe(true)
        expect((await joinMatchmaking(b.owner)).ok).toBe(true)
        expect((await cancelMatchmaking(a.owner)).ok).toBe(true)
        expect(await inPool(a.id)).toBe(false)

        // Another run with a lone pooled Club pairs nobody, and the cancelled Club stays out.
        expect(await runMatchmaking(BASE)).toEqual([])
        expect(await runMatchmaking(BASE + WINDOW)).toEqual([])
        const none = await query("SELECT 1 FROM city_war_round_clubs WHERE club_id = $1", [a.id])
        expect(none.rows).toHaveLength(0)
        expect(await inPool(a.id)).toBe(false)

        // After rejoining, the Club is matched again.
        expect((await joinMatchmaking(a.owner)).ok).toBe(true)
        const rounds = await runMatchmaking(BASE + 2 * WINDOW)
        expect(rounds).toHaveLength(1)
        const pair = await query<{ club_id: string }>("SELECT club_id FROM city_war_round_clubs WHERE round_id = $1", [rounds[0]])
        expect(pair.rows.map((r) => r.club_id).sort()).toEqual([a.id, b.id].sort())
      }),
      RUNS,
    )
  })

  it("Property 15: no Club is in two active rounds across matchmaking runs", async () => {
    /** **Validates: Requirements 6.8** */
    const step = fc.record({ club: fc.nat(), op: fc.constantFrom("join", "cancel", "run") })
    await fc.assert(
      fc.asyncProperty(
        fc.array(fc.integer({ min: 2, max: 6 }), { minLength: 2, maxLength: 5 }),
        fc.array(step, { minLength: 3, maxLength: 12 }),
        async (sizes, steps) => {
          await reset()
          const clubs: { id: string; owner: string }[] = []
          for (const s of sizes) clubs.push(await makeClub(s))
          let window = 0
          for (const s of steps) {
            const c = clubs[s.club % clubs.length]
            if (s.op === "join") await joinMatchmaking(c.owner)
            else if (s.op === "cancel") await cancelMatchmaking(c.owner)
            else await runMatchmaking(BASE + window++ * WINDOW) // stays inside one round duration
            const dup = await query(
              `SELECT club_id FROM city_war_round_clubs rc JOIN city_war_rounds r ON r.id = rc.round_id
                WHERE rc.active GROUP BY club_id HAVING count(DISTINCT round_id) > 1`,
            )
            expect(dup.rows).toHaveLength(0)
            const members = await query<{ n: number }>(
              "SELECT count(*)::int AS n FROM city_war_round_clubs WHERE active GROUP BY round_id",
            )
            for (const m of members.rows) expect(m.n).toBe(2)
          }
          // A Club already in an active round is rejected from rejoining, so it cannot be double-booked.
          for (const c of clubs) {
            const active = await query("SELECT 1 FROM city_war_round_clubs WHERE club_id = $1 AND active", [c.id])
            if (active.rows.length > 0) expect((await joinMatchmaking(c.owner)).ok).toBe(false)
          }
        },
      ),
      RUNS,
    )
  })
})
