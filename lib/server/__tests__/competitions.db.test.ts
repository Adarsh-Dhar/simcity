// Integration tests for Design_Competitions and Seasons.
// Requirements: 27.1-27.12
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
import { competitionWindow } from "../../game/competitions"
import { createInitialCity } from "../../game/engine"
import { SEASON_CONFIG, SEASON_EPOCH_MS } from "../../game/seasons"
import { createCity, loadCity } from "../cities"
import { getCurrentCompetition, settleDueCompetitions, submitDesign, voteOnSubmission } from "../competitions"
import { resetConfigCache } from "../config"
import { closePool, query, withTransaction } from "../db"
import { claimSeasonTier, forfeitEndedSeasons, getSeason, recordSeasonAction } from "../seasons"
import { createTestRegion } from "./testRegion"

const databaseUrl = inject("databaseUrl") || process.env.TEST_DATABASE_URL || ""
// Far-future windows keep these rows apart from any other test's data.
const W = competitionWindow(1_900_000_000_000)
const OPEN = W.startsAt + 1000
const VOTING = W.submissionEndsAt + 1000
const ENDED = W.votingEndsAt + 1000
const S0 = SEASON_EPOCH_MS + 400 * SEASON_CONFIG.lengthMs + 1000

describe.skipIf(!databaseUrl)("Design_Competitions and Seasons (database)", () => {
  let regionId = ""
  let seq = 0
  beforeAll(async () => {
    process.env.DATABASE_URL = databaseUrl
    process.env.SESSION_SIGNING_KEY ??= "test-signing-key-test-signing-key-0123456789"
    resetConfigCache()
    regionId = await createTestRegion()
  })
  afterAll(async () => {
    await closePool()
  })
  async function makeAccount(): Promise<string> {
    const n = `${Date.now()}-${seq++}`
    const acct = await query<{ id: string }>(
      "INSERT INTO accounts (username, email, password_hash) VALUES ($1, $2, 'x') RETURNING id",
      [`cmp-${n}`, `cmp-${n}@example.com`],
    )
    const created = await createCity(acct.rows[0].id, { ...createInitialCity(`cmp-${n}`, OPEN), simoleons: 1000 }, { regionId })
    if (!created.ok) throw new Error("city not created")
    return acct.rows[0].id
  }
  const money = async (id: string) => {
    const l = await loadCity(id)
    if (!l.ok) throw new Error("missing city")
    return l.city.state.simoleons
  }
  const count = async (id: string, reason: string) =>
    Number((await query("SELECT count(*)::int AS n FROM ledger_entries WHERE account_id = $1 AND reason = $2", [id, reason])).rows[0].n)

  it("stores one snapshot, rejects duplicates and closed submissions (27.1-27.3)", async () => {
    const a = await makeAccount()
    expect((await submitDesign(a, W.votingEndsAt + 5)).ok).toBe(false) // after voting ended: closed
    const first = await submitDesign(a, OPEN)
    expect(first.ok).toBe(true)
    const dup = await submitDesign(a, OPEN + 10)
    expect(dup).toMatchObject({ ok: false, error: "already_exists", fields: { reason: "duplicate_submission" } })
    const b = await makeAccount()
    expect(await submitDesign(b, VOTING)).toMatchObject({ ok: false, fields: { reason: "competition_closed" } })
    const rows = await query("SELECT count(*)::int AS n FROM competition_submissions WHERE account_id = ANY($1)", [[a, b]])
    expect(rows.rows[0].n).toBe(1)
  })

  it("votes once per submission, rejects self and wrong phase, ranks, rewards once, and ignores empty (27.4-27.8)", async () => {
    const [a, b, c] = [await makeAccount(), await makeAccount(), await makeAccount()]
    // Use a later window so the previous test's rows do not interfere.
    const w2 = competitionWindow(W.startsAt + 8 * 86_400_000)
    const open = w2.startsAt + 1000
    const voting = w2.submissionEndsAt + 1000
    const ended = w2.votingEndsAt + 1000
    for (const [i, p] of [a, b, c].entries()) expect((await submitDesign(p, open + i)).ok).toBe(true)
    expect(await voteOnSubmission(b, a, open)).toMatchObject({ ok: false, fields: { reason: "voting_closed" } })
    expect(await voteOnSubmission(a, a, voting)).toMatchObject({ ok: false, fields: { reason: "self_vote" } })
    expect(await voteOnSubmission(b, a, voting)).toEqual({ ok: true, votes: 1 })
    expect(await voteOnSubmission(b, a, voting)).toMatchObject({ ok: false, fields: { reason: "duplicate_vote" } })
    expect(await voteOnSubmission(c, a, voting)).toEqual({ ok: true, votes: 2 })
    expect(await voteOnSubmission(a, b, voting)).toEqual({ ok: true, votes: 1 })
    const view = await getCurrentCompetition(a, voting)
    expect(view.phase).toBe("voting")
    expect(view.entries.map((e) => [e.accountId, e.votes])).toEqual([[a, 2], [b, 1], [c, 0]])

    const before = [await money(a), await money(b), await money(c)]
    await settleDueCompetitions(ended)
    await settleDueCompetitions(ended + 1000)
    const after = [await money(a), await money(b), await money(c)]
    expect(after.map((v, i) => v - before[i])).toEqual([5000, 3000, 1500])
    expect(await count(a, "competition_reward")).toBe(1)
    const audit = await query("SELECT count(*)::int AS n FROM audit_log WHERE account_id = $1 AND event_type = 'competition_reward'", [a])
    expect(audit.rows[0].n).toBe(1)
  })

  it("closes an empty competition without rewards (27.8)", async () => {
    const w3 = competitionWindow(W.startsAt + 40 * 86_400_000)
    await getCurrentCompetition("00000000-0000-0000-0000-000000000000", w3.startsAt + 1000)
    await settleDueCompetitions(w3.votingEndsAt + 1000)
    const r = await query("SELECT settled_at, rewarded_accounts FROM design_competitions WHERE starts_at = to_timestamp($1::float8 / 1000.0)", [w3.startsAt])
    expect(r.rows[0].settled_at).not.toBeNull()
    expect(r.rows[0].rewarded_accounts).toEqual([])
  })

  it("tracks Season progress, claims each tier once, and forfeits at Season end (27.9-27.12)", async () => {
    const a = await makeAccount()
    await withTransaction(async (client) => {
      for (let i = 0; i < 10; i++) await recordSeasonAction(client, a, "placeBuilding", S0) // 50 points
      await recordSeasonAction(client, a, "notQualifying", S0)
    })
    const view = await getSeason(a, S0)
    expect(view.progress).toBe(50)
    expect(view.tiers.map((t) => t.claimable)).toEqual([true, false, false])

    expect(await claimSeasonTier(a, 1, S0)).toMatchObject({ ok: false, fields: { reason: "tier_not_reached" } })
    const before = await money(a)
    expect(await claimSeasonTier(a, 0, S0)).toEqual({ ok: true, simoleons: 500 })
    expect(await claimSeasonTier(a, 0, S0)).toMatchObject({ ok: false, fields: { reason: "tier_already_claimed" } })
    expect((await money(a)) - before).toBe(500)
    expect(await count(a, "season_reward")).toBe(1)

    // Reach tier 1 but leave it unclaimed, then roll into the next Season.
    await withTransaction(async (client) => {
      for (let i = 0; i < 20; i++) await recordSeasonAction(client, a, "placeBuilding", S0)
    })
    const next = S0 + SEASON_CONFIG.lengthMs
    const fresh = await getSeason(a, next)
    expect(fresh.progress).toBe(0)
    expect(fresh.season).toBe(view.season + 1)
    expect(await claimSeasonTier(a, 1, next)).toMatchObject({ ok: false, fields: { reason: "tier_not_reached" } })
    const old = await query("SELECT forfeited_tiers FROM season_progress WHERE season = $1 AND account_id = $2", [view.season, a])
    expect(old.rows[0].forfeited_tiers).toEqual([1])
    expect(await forfeitEndedSeasons(next)).toBe(0)
  })
})
