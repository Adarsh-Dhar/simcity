// Integration tests for Regional_Events.
// Requirements: 23.1, 23.2, 23.3, 23.4, 23.7
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from "vitest"
import { createInitialCity } from "../../game/engine"
import { eventWindow, EVENT_TEMPLATES } from "../../game/regionEvents"
import type { CityState, GameEvent } from "../../game/types"
import { createCity, loadCity } from "../cities"
import { resetConfigCache } from "../config"
import { closePool, query } from "../db"
import { runAction } from "../pipeline"
import { listActiveEvents, scoreAction, settleDueEvents } from "../regionEvents"
import { createTestRegion } from "./testRegion"

const databaseUrl = inject("databaseUrl") || process.env.TEST_DATABASE_URL || ""
const T = EVENT_TEMPLATES[0]
const W = eventWindow(T, 1_750_000_000_000)
// One hour into an event window, so the event is active.
const NOW = W.startsAt + 3_600_000

describe.skipIf(!databaseUrl)("Regional_Events (database)", () => {
  let regionId = ""
  let seq = 0
  beforeAll(() => {
    process.env.DATABASE_URL = databaseUrl
    process.env.SESSION_SIGNING_KEY ??= "test-signing-key-test-signing-key-0123456789"
    resetConfigCache()
  })
  beforeEach(async () => {
    regionId = await createTestRegion()
  })
  afterAll(async () => {
    await closePool()
  })
  async function makeAccount(): Promise<string> {
    const n = `${Date.now()}-${seq++}`
    const acct = await query<{ id: string }>(
      "INSERT INTO accounts (username, email, password_hash) VALUES ($1, $2, 'x') RETURNING id",
      [`evt-${n}`, `evt-${n}@example.com`],
    )
    const state: CityState = { ...createInitialCity(`evt-${n}`, NOW), simoleons: 1000 }
    const created = await createCity(acct.rows[0].id, state, { regionId })
    if (!created.ok) throw new Error("city not created")
    return acct.rows[0].id
  }
  const money = async (id: string) => {
    const l = await loadCity(id)
    if (!l.ok) throw new Error("missing city")
    return l.city.state.simoleons
  }
  const rewards = async (id: string) =>
    Number((await query("SELECT count(*)::int AS n FROM ledger_entries WHERE account_id = $1 AND reason = 'region_event_reward'", [id])).rows[0].n)

  it("scores qualifying actions, ignores others and late ones, and lists top scores (23.2, 23.7)", async () => {
    const a = await makeAccount()
    const b = await makeAccount()
    await scoreAction(a, regionId, "placeBuilding", NOW)
    await scoreAction(a, regionId, "placeBuilding", NOW + 1000)
    await scoreAction(b, regionId, "placeBuilding", NOW + 2000)
    await scoreAction(b, regionId, "collectTaxes", NOW + 2000) // not qualifying
    await scoreAction(b, regionId, "placeBuilding", W.endsAt) // late
    const r = await listActiveEvents(a, NOW + 3000)
    if (!r.ok) throw new Error("list failed")
    const ev = r.events.find((e) => e.templateId === T.id)!
    expect(ev.ownScore).toBe(20)
    expect(ev.ownRank).toBe(1)
    expect(ev.top.map((t) => [t.accountId, t.score])).toEqual([[a, 20], [b, 10]])
    expect(ev.remainingSeconds).toBe(Math.ceil((W.endsAt - NOW - 3000) / 1000))
  })

  it("rewards by tier exactly once, excludes zero scores, and ignores repeated processing (23.3, 23.4)", async () => {
    const first = await makeAccount()
    const second = await makeAccount()
    const idle = await makeAccount()
    await scoreAction(first, regionId, "expandPlot", NOW) // 25
    await scoreAction(second, regionId, "placeBuilding", NOW) // 10
    // idle participant: zero score row
    await query(
      `UPDATE region_events SET scores = scores || jsonb_build_object($2::text, jsonb_build_object('points', 0, 'reachedAt', 1))
        WHERE region_id = $1 AND template_id = $3`,
      [regionId, idle, T.id],
    )
    // Shorter events of the same Region may already be due; this one is not.
    await settleDueEvents(W.endsAt - 1000, { regionId })
    expect(await money(first)).toBe(1000)
    const after = W.endsAt + 1000
    // Concurrent and repeated processing: every event is settled once in total.
    const total = await Promise.all([settleDueEvents(after, { regionId }), settleDueEvents(after, { regionId })])
    expect(total[0] + total[1]).toBeGreaterThanOrEqual(1)
    expect(await settleDueEvents(after, { regionId })).toBe(0)
    expect(await money(first)).toBe(1000 + T.tiers[0].simoleons)
    expect(await money(second)).toBe(1000 + T.tiers[1].simoleons)
    expect(await money(idle)).toBe(1000)
    expect(await rewards(first)).toBe(1)
    expect(await rewards(idle)).toBe(0)
    const row = await query("SELECT rewarded_accounts FROM region_events WHERE region_id = $1 AND template_id = $2", [regionId, T.id])
    expect(row.rows[0].rewarded_accounts.sort()).toEqual([first, second].sort())
    const audit = await query("SELECT count(*)::int AS n FROM audit_log WHERE event_type = 'region_event_reward' AND account_id = $1", [first])
    expect(audit.rows[0].n).toBe(1)
  })

  it("scores an applied pipeline Action in the same transaction, not a rejected one (23.2)", async () => {
    const a = await makeAccount()
    const apply = (ok: boolean) => (city: CityState) =>
      ok
        ? ({ ok: true, state: { ...city }, events: [] as GameEvent[] } as const)
        : ({ ok: false, error: { code: "nope", message: "no" } } as never)
    const base = { accountId: a, requestHash: "h", reason: "placeBuilding", clock: () => NOW }
    const bad = await runAction({ ...base, cityVersion: 0, idempotencyKey: "evt-key-reject-1", apply: apply(false) })
    expect(bad.kind).toBe("engine_rejected")
    const good = await runAction({ ...base, cityVersion: 0, idempotencyKey: "evt-key-apply-01", apply: apply(true) })
    expect(good.kind).toBe("applied")
    const r = await listActiveEvents(a, NOW + 1000)
    if (!r.ok) throw new Error("list failed")
    expect(r.events.find((e) => e.templateId === T.id)!.ownScore).toBe(10)
  })

  it("does not score into a settled event (23.7)", async () => {
    const a = await makeAccount()
    await scoreAction(a, regionId, "placeBuilding", NOW)
    await settleDueEvents(W.endsAt + 1000, { regionId })
    await scoreAction(a, regionId, "placeBuilding", W.endsAt + 2000)
    const row = await query("SELECT scores FROM region_events WHERE region_id = $1 AND template_id = $2", [regionId, T.id])
    expect(row.rows[0].scores[a].points).toBe(10)
  })
})
