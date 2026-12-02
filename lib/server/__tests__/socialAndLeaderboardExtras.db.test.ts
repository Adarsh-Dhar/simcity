// Integration tests for: Friends leaderboard scope, the extra leaderboard metrics,
// preset contract messages, and following / reactions / showcase.
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from "vitest"
import { createInitialCity } from "../../game/engine"
import { createCity } from "../cities"
import { resetConfigCache } from "../config"
import { proposeContract } from "../contracts"
import { closePool, query } from "../db"
import { getLeaderboard, refreshLeaderboards } from "../leaderboards"
import { getCitySocial, listFollowing, listShowcases, setFollow, setReaction, setShowcase } from "../social"
import { createTestRegion } from "./testRegion"

const databaseUrl = inject("databaseUrl") || process.env.TEST_DATABASE_URL || ""

describe.skipIf(!databaseUrl)("Leaderboard extras, contract messages and social (database)", () => {
  let regionId = ""
  let seq = 0
  beforeAll(async () => {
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

  async function makeAccount(population = 10): Promise<{ id: string; cityId: string }> {
    const n = `${Date.now()}-${seq++}`
    const acct = await query<{ id: string }>(
      "INSERT INTO accounts (username, email, password_hash) VALUES ($1, $2, 'x') RETURNING id",
      [`sx-${n}`, `sx-${n}@example.com`],
    )
    const state = { ...createInitialCity(`sx-${n}`, 1_700_000_000_000), population }
    const created = await createCity(acct.rows[0].id, state, { regionId })
    if (!created.ok) throw new Error("city not created")
    const c = await query<{ id: string }>("SELECT id FROM cities WHERE account_id = $1", [acct.rows[0].id])
    return { id: acct.rows[0].id, cityId: c.rows[0].id }
  }
  const befriend = (a: string, b: string) =>
    query("INSERT INTO friends (account_id, friend_account_id, status) VALUES ($1, $2, 'accepted')", [a, b])

  it("friends scope lists only the caller and accepted Friends", async () => {
    const me = await makeAccount(10)
    const friend = await makeAccount(20)
    const stranger = await makeAccount(999)
    await befriend(me.id, friend.id)
    await refreshLeaderboards(0)
    const board = await getLeaderboard("population", regionId, me.id, true)
    expect(board.friendsOnly).toBe(true)
    expect(board.top.map((e) => e.accountId)).toEqual([friend.id, me.id])
    expect(board.top.some((e) => e.accountId === stranger.id)).toBe(false)
    expect(board.own?.rank).toBe(2)
    // An outsider's own rank is computed inside the friends set too.
    const lonely = await getLeaderboard("population", regionId, stranger.id, true)
    expect(lonely.top.map((e) => e.accountId)).toEqual([stranger.id])
  })

  it("computes the new metrics (buildings, wealth, exports, weekly volume)", async () => {
    const seller = await makeAccount()
    const buyer = await makeAccount()
    // Minimal order rows so the trade execution foreign keys are satisfied.
    const mk = async (who: { id: string; cityId: string }, side: "buy" | "sell") =>
      (await query<{ id: string }>(
        `INSERT INTO market_orders (account_id, city_id, region_id, side, item_id, quantity, filled_quantity, unit_price, status, expires_at)
         VALUES ($1, $2, $3, $4, 'planks', 5, 5, 10, 'filled', now() + interval '1 day') RETURNING id`,
        [who.id, who.cityId, regionId, side],
      )).rows[0].id
    const sellOrder = await mk(seller, "sell")
    const buyOrder = await mk(buyer, "buy")
    await query(
      `INSERT INTO trade_executions (buy_order_id, sell_order_id, buyer_account_id, seller_account_id, region_id, item_id, quantity, unit_price)
       VALUES ($1, $2, $3, $4, $5, 'planks', 5, 10)`,
      [buyOrder, sellOrder, buyer.id, seller.id, regionId],
    )
    await refreshLeaderboards(0)
    const value = async (metric: Parameters<typeof getLeaderboard>[0], who: string) =>
      (await getLeaderboard(metric, regionId, who)).own?.value
    expect(await value("exports", seller.id)).toBe(50)
    expect(await value("exports", buyer.id)).toBe(0)
    expect(await value("weekly_trade_volume", seller.id)).toBe(50)
    expect(await value("weekly_trade_volume", buyer.id)).toBe(50)
    expect(await value("wealth", seller.id)).toBeGreaterThan(0)
    expect(await value("buildings", seller.id)).toBeGreaterThanOrEqual(0)
    // Trades older than 7 days drop out of the weekly metric but stay in all-time volume.
    await query("UPDATE trade_executions SET executed_at = now() - interval '8 days'")
    await refreshLeaderboards(0)
    expect(await value("weekly_trade_volume", seller.id)).toBe(0)
    expect(await value("trade_volume", seller.id)).toBe(50)
  })

  it("stores a preset contract message and rejects unknown codes", async () => {
    const a = await makeAccount()
    const b = await makeAccount()
    const T0 = Date.now()
    const base = { accountId: a.id, recipientAccountId: b.id, offered: { simoleons: 10 }, requested: { simoleons: 5 }, expiresAt: T0 + 3_600_000, clock: () => T0 }
    const ok = await proposeContract({ ...base, messageCode: "urgent" })
    if (!ok.ok) throw new Error(ok.error)
    expect(ok.contract.messageCode).toBe("urgent")
    const none = await proposeContract(base)
    if (!none.ok) throw new Error(none.error)
    expect(none.contract.messageCode).toBeNull()
    const bad = await proposeContract({ ...base, messageCode: "free text here" })
    expect(bad.ok).toBe(false)
    const n = await query("SELECT count(*)::int AS n FROM trade_contracts WHERE proposer_account_id = $1", [a.id])
    expect(n.rows[0].n).toBe(2) // the rejected proposal wrote nothing
  })

  it("follows are idempotent, reject self and unknown accounts, and list the followed mayor", async () => {
    const a = await makeAccount(33)
    const b = await makeAccount(44)
    expect(await setFollow(a.id, a.id, true)).toMatchObject({ ok: false })
    expect(await setFollow(a.id, "00000000-0000-4000-8000-000000000000", true)).toMatchObject({ ok: false })
    expect(await setFollow(a.id, b.id, true)).toEqual({ ok: true, following: true })
    expect(await setFollow(a.id, b.id, true)).toEqual({ ok: true, following: true })
    const list = await listFollowing(a.id)
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({ accountId: b.id, cityId: b.cityId, population: 44 })
    expect((await getCitySocial(b.cityId, a.id)) as { following: boolean; followers: number }).toMatchObject({ following: true, followers: 1 })
    expect(await setFollow(a.id, b.id, false)).toEqual({ ok: true, following: false })
    expect(await listFollowing(a.id)).toHaveLength(0)
  })

  it("a player has one reaction per city, can change or remove it, and cannot react to their own city", async () => {
    const a = await makeAccount()
    const b = await makeAccount()
    expect(await setReaction(b.id, b.cityId, "like")).toMatchObject({ ok: false })
    const first = await setReaction(a.id, b.cityId, "like")
    expect(first).toMatchObject({ ok: true, reactions: { like: 1, wow: 0, love: 0 }, ownReaction: "like" })
    const changed = await setReaction(a.id, b.cityId, "love")
    expect(changed).toMatchObject({ ok: true, reactions: { like: 0, wow: 0, love: 1 }, ownReaction: "love" })
    const removed = await setReaction(a.id, b.cityId, null)
    expect(removed).toMatchObject({ ok: true, reactions: { like: 0, wow: 0, love: 0 }, ownReaction: null })
    expect(await setReaction(a.id, "00000000-0000-4000-8000-000000000000", "like")).toMatchObject({ ok: false })
  })

  it("publishes, lists (most reacted first, region-scoped) and removes a showcase, cleaning the caption", async () => {
    const a = await makeAccount(10)
    const b = await makeAccount(20)
    const viewer = await makeAccount()
    await setShowcase(a.id, true, "  Hello\u0000   world\n")
    await setShowcase(b.id, true, "x".repeat(200))
    await setReaction(viewer.id, a.cityId, "wow")
    const list = await listShowcases(viewer.id, "region")
    expect(list.map((s) => s.accountId)).toEqual([a.id, b.id])
    expect(list[0]).toMatchObject({ caption: "Hello world", reactions: 1, cityId: a.cityId })
    expect(list[1].caption).toHaveLength(80)
    expect(await setShowcase(a.id, false, "")).toEqual({ ok: true, published: false })
    expect((await listShowcases(viewer.id, "region")).map((s) => s.accountId)).toEqual([b.id])
  })
})
