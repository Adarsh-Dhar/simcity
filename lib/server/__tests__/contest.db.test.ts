// Database tests for lib/server/contest.ts. Requirements: 9.10-9.12, 9.17, 9.18
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
import { assignmentChoicesForSlot, festivalActiveForWeek, toAssignment, CONTEST_EPOCH_MS, CONTEST_WEEK_MS, weekIndexAt } from "../../game/contest"
import { createInitialCity } from "../../game/engine"
import { CONTEST } from "../../game/tuning"
import { createCity } from "../cities"
import { resetConfigCache } from "../config"
import { claimContestAssignment, getContest, recordAssignmentProgress } from "../contest"
import { closePool, query, withTransaction } from "../db"

const databaseUrl = inject("databaseUrl") || process.env.TEST_DATABASE_URL || ""
const NOW = CONTEST_EPOCH_MS + 40 * CONTEST_WEEK_MS + 60_000
/** First choice of each slot, skipping ids already used by an earlier slot. */
function firstChoices(week: number, league: number) {
  const fest = festivalActiveForWeek(week)
  const used = new Set<string>()
  const out = []
  for (let slot = 0; slot < CONTEST.assignmentsPerWeek; slot++) {
    const def = assignmentChoicesForSlot(week, league, slot, fest).find((d) => !used.has(d.id))
    if (!def) continue
    used.add(def.id)
    out.push(toAssignment(def))
  }
  return out
}

describe.skipIf(!databaseUrl)("Contest (database)", () => {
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
    const r = await query<{ id: string }>(
      "INSERT INTO accounts (username, email, password_hash) VALUES ($1, $2, 'x') RETURNING id",
      [`ct-${n}`, `ct-${n}@example.com`],
    )
    const created = await createCity(r.rows[0].id, createInitialCity(`ct-${n}`, NOW))
    if (!created.ok) throw new Error("city not created")
    return r.rows[0].id
  }
  const claim = (accountId: string, templateId: string, key: string, cityVersion = 0) =>
    claimContestAssignment({ accountId, cityVersion, idempotencyKey: key, requestHash: key, clock: () => NOW, templateId })

  it("creates a standing on first read and lists this week's Assignments", async () => {
    const id = await account()
    const r = await getContest(id, () => NOW)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    const c = (r.body as unknown as { contest: { league: number; assignments: { templateId: string; claimed: boolean }[] } }).contest
    expect(c.league).toBe(0)
    const week = weekIndexAt(NOW)
    const expected = Array.from({ length: CONTEST.assignmentsPerWeek }, (_, s) => assignmentChoicesForSlot(week, 0, s, festivalActiveForWeek(week)).map((d) => d.id)).flat()
    expect(c.assignments.map((a) => a.templateId)).toEqual(expected)
    expect(c.assignments.every((a) => !a.claimed)).toBe(true)
  })

  it("rejects an incomplete claim, then grants a completed claim once", async () => {
    const id = await account()
    const [a] = firstChoices(weekIndexAt(NOW), 0)
    await getContest(id, () => NOW)
    const early = await claim(id, a.templateId, "ct-key-early-xxxx")
    expect(early.ok).toBe(false)
    await withTransaction((db) => recordAssignmentProgress(db, id, a.templateId, a.target, NOW))
    const ok = await claim(id, a.templateId, "ct-key-ok-xxxxxx")
    expect(ok.ok).toBe(true)
    const again = await claim(id, a.templateId, "ct-key-again-xxxxx", ok.ok ? ok.body.cityVersion : 0)
    expect(again.ok).toBe(false)
    const rows = await query<{ n: string }>("SELECT count(*)::text AS n FROM contest_claims WHERE account_id = $1", [id])
    expect(Number(rows.rows[0].n)).toBe(1)
    const st = await query<{ points: number }>("SELECT points FROM contest_standings WHERE account_id = $1", [id])
    expect(st.rows[0].points).toBe(a.contestPoints)
  })

  it("keeps weekly Assignment pass points at or below the cap across all claims", async () => {
    const id = await account()
    const week = weekIndexAt(NOW)
    await getContest(id, () => NOW)
    let version = 0
    for (const [i, a] of firstChoices(week, 0).entries()) {
      await withTransaction((db) => recordAssignmentProgress(db, id, a.templateId, a.target, NOW))
      const r = await claim(id, a.templateId, `ct-key-cap-${i}-xxxxxx`, version)
      if (r.ok) version = r.body.cityVersion
    }
    const g = await query<{ points_granted: number }>("SELECT points_granted FROM contest_weekly_pass_points WHERE account_id = $1 AND week_index = $2", [id, week])
    expect(g.rows[0].points_granted).toBeLessThanOrEqual(CONTEST.weeklyPassPointCap)
  })
})
