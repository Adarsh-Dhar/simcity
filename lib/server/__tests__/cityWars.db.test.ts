// Integration tests for City_Wars. Requirements: 30.1-30.9
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from "vitest"
import { CITY_WARS_CONFIG } from "../../game/cityWars"
import { createInitialCity } from "../../game/engine"
import { createCity, loadCity } from "../cities"
import { createClub, joinClub } from "../clubs"
import { getCityWar, processDueRewards, recordCityWarAction, runMatchmaking, settleDueRounds } from "../cityWars"
import { resetConfigCache } from "../config"
import { closePool, query, withTransaction } from "../db"
import { createTestRegion } from "./testRegion"

const databaseUrl = inject("databaseUrl") || process.env.TEST_DATABASE_URL || ""
const HOUR = 3_600_000
const NOW = 1_800_000_000_000 - (1_800_000_000_000 % HOUR)

describe.skipIf(!databaseUrl)("City_Wars (database)", () => {
  let regionId = ""
  let seq = 0
  beforeAll(() => {
    process.env.DATABASE_URL = databaseUrl
    process.env.SESSION_SIGNING_KEY ??= "test-signing-key-test-signing-key-0123456789"
    resetConfigCache()
  })
  beforeEach(async () => {
    regionId = await createTestRegion()
    await query("DELETE FROM city_war_runs")
    await query("DELETE FROM city_war_rounds")
    await query("DELETE FROM clubs")
  })
  afterAll(async () => {
    await closePool()
  })

  async function acct(withCity = true): Promise<string> {
    const n = `${Date.now()}-${seq++}`
    const a = await query<{ id: string }>(
      "INSERT INTO accounts (username, email, password_hash) VALUES ($1, $2, 'x') RETURNING id",
      [`cw-${n}`, `cw-${n}@example.com`],
    )
    if (withCity) {
      const c = await createCity(a.rows[0].id, { ...createInitialCity(`cw-${n}`, NOW), simoleons: 1000 }, { regionId })
      if (!c.ok) throw new Error("city not created")
    }
    return a.rows[0].id
  }
  /** A Club with `size` members; the first is the owner. */
  async function makeClub(size: number, withCity = true): Promise<{ id: string; members: string[] }> {
    const members = [await acct(withCity)]
    const c = await createClub(members[0], `W${Date.now().toString(36)}${seq++}`.slice(0, 24))
    if (!c.ok) throw new Error(c.error)
    for (let i = 1; i < size; i++) {
      const m = await acct(withCity)
      const j = await joinClub(m, c.club.id)
      if (!j.ok) throw new Error(j.error)
      members.push(m)
    }
    await query("INSERT INTO city_war_pool (club_id) VALUES ($1)", [c.club.id]) // searching
    return { id: c.club.id, members }
  }
  const score = (accountId: string, kind: string, now: number) =>
    withTransaction((client) => recordCityWarAction(client, accountId, kind, now))
  const money = async (id: string) => {
    const l = await loadCity(id)
    if (!l.ok) throw new Error("missing city")
    return l.city.state.simoleons
  }
  const rewardRows = async (id: string) =>
    (await query<{ reward_type: string; status: string; attempts: number }>(
      "SELECT reward_type, status, attempts FROM city_war_rewards WHERE account_id = $1 ORDER BY reward_type",
      [id],
    )).rows

  it("matches Clubs within 5 members once per window, keeps others waiting (30.1, 30.2)", async () => {
    const a = await makeClub(2)
    const b = await makeClub(7)
    const lone = await makeClub(30)
    const rounds = await runMatchmaking(NOW)
    expect(rounds).toHaveLength(1)
    expect(await runMatchmaking(NOW + 1000)).toEqual([]) // same window
    const inRound = await query<{ club_id: string }>("SELECT club_id FROM city_war_round_clubs WHERE round_id = $1", [rounds[0]])
    expect(inRound.rows.map((r) => r.club_id).sort()).toEqual([a.id, b.id].sort())
    const loneRows = await query("SELECT 1 FROM city_war_round_clubs WHERE club_id = $1", [lone.id])
    expect(loneRows.rows).toHaveLength(0)
    // The waiting Club is matched at the next run once a partner exists; busy Clubs are not re-matched.
    const partner = await makeClub(28)
    const next = await runMatchmaking(NOW + HOUR)
    expect(next).toHaveLength(1)
    const pair = await query<{ club_id: string }>("SELECT club_id FROM city_war_round_clubs WHERE round_id = $1", [next[0]])
    expect(pair.rows.map((r) => r.club_id).sort()).toEqual([lone.id, partner.id].sort())
  })

  it("scores only while the attack phase runs and keeps Club score equal to the member sum (30.3, 30.4, 30.10)", async () => {
    const a = await makeClub(2)
    const b = await makeClub(2)
    const [round] = await runMatchmaking(NOW)
    const attack = NOW + CITY_WARS_CONFIG.preparationMs
    await score(a.members[0], "graffiti", attack + 1000)
    await score(a.members[1], "wrecking_crew", attack + 2000)
    await score(a.members[0], "collectTaxes", attack + 2000) // not qualifying
    await score(b.members[0], "wrecking_crew", attack + 3000)
    await score(a.members[0], "graffiti", NOW + 1000) // preparation phase: no scoring
    await score(b.members[1], "graffiti", NOW + CITY_WARS_CONFIG.roundDurationMs) // at end
    const clubs = await query<{ club_id: string; score: number; sum: number }>(
      `SELECT rc.club_id, rc.score, coalesce((SELECT sum(points) FROM city_war_scores s WHERE s.round_id = rc.round_id AND s.club_id = rc.club_id), 0)::int AS sum
         FROM city_war_round_clubs rc WHERE rc.round_id = $1`,
      [round],
    )
    const byClub = Object.fromEntries(clubs.rows.map((r) => [r.club_id, r]))
    expect(byClub[a.id]).toMatchObject({ score: 50, sum: 50 })
    expect(byClub[b.id]).toMatchObject({ score: 40, sum: 40 })
  })

  it("names a winner, grants each reward type once, and ignores repeated processing (30.5, 30.6, 30.9)", async () => {
    const a = await makeClub(2)
    const b = await makeClub(2)
    const [round] = await runMatchmaking(NOW)
    const attack = NOW + CITY_WARS_CONFIG.preparationMs
    await score(a.members[0], "wrecking_crew", attack + 1000)
    await score(b.members[0], "graffiti", attack + 1000)
    const end = NOW + CITY_WARS_CONFIG.roundDurationMs
    expect(await getCityWar(a.members[0], attack + 5000)).toMatchObject({
      ok: true,
      war: { active: true, phase: "attack", settled: false, ownScore: 40, result: null },
    })
    expect(await getCityWar(a.members[0], NOW + 5000)).toMatchObject({
      ok: true,
      war: { active: false, phase: "preparing" },
    })
    const liveView = await getCityWar(a.members[0], attack + 5000)
    expect(liveView.ok && liveView.war?.rivals.map((r) => r.accountId).sort()).toEqual([...b.members].sort())
    expect(liveView.ok && liveView.war?.members.every((m) => m.clubId === a.id)).toBe(true)
    expect(await settleDueRounds(end - 1)).toBe(0)
    const results = await Promise.all([settleDueRounds(end), settleDueRounds(end)])
    expect(results.reduce((x, y) => x + y, 0)).toBe(1)
    await Promise.all([processDueRewards(end), processDueRewards(end)])
    await processDueRewards(end + 60_000)
    await settleDueRounds(end + 60_000)
    const row = await query<{ winner_club_id: string; is_tie: boolean }>("SELECT winner_club_id, is_tie FROM city_war_rounds WHERE id = $1", [round])
    expect(row.rows[0]).toEqual({ winner_club_id: a.id, is_tie: false })
    expect(await money(a.members[0])).toBe(1000 + CITY_WARS_CONFIG.participationReward + CITY_WARS_CONFIG.winnerReward)
    expect(await money(b.members[0])).toBe(1000 + CITY_WARS_CONFIG.participationReward)
    expect(await money(a.members[1])).toBe(1000) // score of zero earns nothing
    expect((await rewardRows(a.members[0])).map((r) => r.reward_type)).toEqual(["participation", "winner"])
    const ledger = await query("SELECT 1 FROM ledger_entries WHERE account_id = $1 AND reason LIKE 'city_war_%'", [a.members[0]])
    expect(ledger.rows).toHaveLength(2)
    const audit = await query("SELECT 1 FROM audit_log WHERE account_id = $1 AND event_type LIKE 'city_war_%_reward'", [a.members[0]])
    expect(audit.rows).toHaveLength(2)
    // After the end the Clubs are free again but leave the pool when matched, so they are not
    // re-matched until they search again; the view keeps the settled round.
    const view = await getCityWar(a.members[0], end + 61_000)
    expect(view).toMatchObject({ ok: true, war: { settled: true, ownScore: 40 } })
    await query("INSERT INTO city_war_pool (club_id) VALUES ($1), ($2)", [a.id, b.id])
    // The 46 h cool-down after a war must pass before the Clubs can match again.
    expect(await runMatchmaking(end + CITY_WARS_CONFIG.cooldownMs - 60_000)).toEqual([])
    const next = await runMatchmaking(end + CITY_WARS_CONFIG.cooldownMs + 60_000)
    expect(next).toHaveLength(1)
  })

  it("grants only participation on a tie (30.7)", async () => {
    const a = await makeClub(2)
    const b = await makeClub(2)
    await runMatchmaking(NOW)
    const attack = NOW + CITY_WARS_CONFIG.preparationMs
    await score(a.members[0], "graffiti", attack + 1)
    await score(b.members[0], "graffiti", attack + 1)
    const end = NOW + CITY_WARS_CONFIG.roundDurationMs
    await settleDueRounds(end)
    await processDueRewards(end)
    expect(await money(a.members[0])).toBe(1000 + CITY_WARS_CONFIG.participationReward)
    expect((await rewardRows(b.members[0])).map((r) => r.reward_type)).toEqual(["participation"])
  })

  it("retries a failed grant 3 times at 10 s intervals, then records the failure (30.8)", async () => {
    const a = await makeClub(2, false) // members without a City: grants fail
    const b = await makeClub(2, false)
    await runMatchmaking(NOW)
    // Scoring needs no City.
    await score(a.members[0], "graffiti", NOW + CITY_WARS_CONFIG.preparationMs + 1)
    const end = NOW + CITY_WARS_CONFIG.roundDurationMs
    await settleDueRounds(end)
    const step = CITY_WARS_CONFIG.retryIntervalMs
    await processDueRewards(end)
    expect((await rewardRows(a.members[0]))[0]).toMatchObject({ status: "pending", attempts: 1 })
    await processDueRewards(end + step - 1) // not yet due
    expect((await rewardRows(a.members[0]))[0].attempts).toBe(1)
    await processDueRewards(end + step)
    await processDueRewards(end + 2 * step)
    expect((await rewardRows(a.members[0])).map((r) => [r.reward_type, r.status, r.attempts])).toEqual([
      ["participation", "pending", 3],
      ["winner", "pending", 3],
    ])
    await processDueRewards(end + 3 * step)
    expect((await rewardRows(a.members[0])).every((r) => r.status === "failed" && r.attempts === 4)).toBe(true)
    await processDueRewards(end + 10 * step)
    expect((await rewardRows(a.members[0]))[0].attempts).toBe(4)
    const failed = await query("SELECT 1 FROM audit_log WHERE account_id = $1 AND event_type = 'city_war_reward_failed'", [a.members[0]])
    expect(failed.rows).toHaveLength(2)
    expect(await rewardRows(b.members[0])).toEqual([])
  })
})
