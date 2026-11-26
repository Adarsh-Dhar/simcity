// Integration tests for Leaderboards.
// Requirements: 21.1, 21.2, 21.3, 21.4, 21.5, 21.6
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from "vitest"
import { createInitialCity } from "../../game/engine"
import { createCity } from "../cities"
import { resetConfigCache } from "../config"
import { closePool, query } from "../db"
import { getLeaderboard, refreshLeaderboards } from "../leaderboards"
import { createTestRegion } from "./testRegion"

const databaseUrl = inject("databaseUrl") || process.env.TEST_DATABASE_URL || ""
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

describe.skipIf(!databaseUrl)("Leaderboards (database)", () => {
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

  async function makeAccount(population: number, level = 1): Promise<string> {
    const n = `${Date.now()}-${seq++}`
    const acct = await query<{ id: string }>(
      "INSERT INTO accounts (username, email, password_hash) VALUES ($1, $2, 'x') RETURNING id",
      [`lb-${n}`, `lb-${n}@example.com`],
    )
    const state = { ...createInitialCity(`lb-${n}`, 1_700_000_000_000), population, level }
    const created = await createCity(acct.rows[0].id, state, { regionId })
    if (!created.ok) throw new Error("city not created")
    return acct.rows[0].id
  }
  const setPopulation = (id: string, p: number) =>
    query("UPDATE cities SET state = jsonb_set(state, '{population}', to_jsonb($2::int)) WHERE account_id = $1", [id, p])

  it("ranks by value desc, earliest time reached, then lowest Account id (21.5)", async () => {
    const a = await makeAccount(50)
    await refreshLeaderboards(0)
    await sleep(20)
    const b = await makeAccount(50)
    const c = await makeAccount(80)
    await refreshLeaderboards(0)
    const board = await getLeaderboard("population", regionId, a)
    expect(board.top.map((e) => e.accountId)).toEqual([c, a, b])
    expect(board.top.map((e) => e.rank)).toEqual([1, 2, 3])
    expect(board.own?.rank).toBe(2)
  })

  it("shows all players when fewer than 100 and reflects changes after refresh (21.4, 21.6)", async () => {
    const a = await makeAccount(10)
    const b = await makeAccount(20)
    await refreshLeaderboards(0)
    expect((await getLeaderboard("population", regionId, a)).own?.rank).toBe(2)
    await setPopulation(a, 30)
    await refreshLeaderboards(0)
    const board = await getLeaderboard("population", regionId, a)
    expect(board.top.map((e) => e.accountId)).toEqual([a, b])
    expect(board.own?.value).toBe(30)
  })

  it("returns top 100 plus a separate own entry when outside it (21.2, 21.3)", async () => {
    const ids: string[] = []
    for (let i = 0; i < 102; i++) ids.push(await makeAccount(1000 + i))
    await refreshLeaderboards(0)
    const board = await getLeaderboard("population", regionId, ids[0])
    expect(board.top).toHaveLength(100)
    expect(board.top.some((e) => e.accountId === ids[0])).toBe(false)
    expect(board.own).toMatchObject({ accountId: ids[0], rank: 102, value: 1000 })
  })

  it("covers level and all-Regions scope (21.1)", async () => {
    const a = await makeAccount(1, 7)
    await refreshLeaderboards(0)
    const regional = await getLeaderboard("level", regionId, a)
    expect(regional.top[0]).toMatchObject({ accountId: a, value: 7, rank: 1 })
    const global = await getLeaderboard("level", null, a)
    expect(global.own?.value).toBe(7)
  })

  it("counts trade volume from executions (21.1)", async () => {
    const seller = await makeAccount(1)
    const buyer = await makeAccount(1)
    const mk = async (acct: string) =>
      (await query<{ id: string }>(
        `INSERT INTO market_orders (account_id, city_id, region_id, item_id, side, quantity, unit_price, expires_at)
         SELECT $1, id, $2, 'metal', 'sell', 5, 10, now() + interval '1 day' FROM cities WHERE account_id = $1 RETURNING id`,
        [acct, regionId],
      )).rows[0].id
    const so = await mk(seller)
    const bo = await mk(buyer)
    await query(
      `INSERT INTO trade_executions (buy_order_id, sell_order_id, buyer_account_id, seller_account_id, region_id, item_id, quantity, unit_price)
       VALUES ($1, $2, $3, $4, $5, 'metal', 5, 10)`,
      [bo, so, buyer, seller, regionId],
    )
    await refreshLeaderboards(0)
    const board = await getLeaderboard("trade_volume", regionId, seller)
    expect(board.top.map((e) => e.value)).toEqual([50, 50])
  })

  it("does not refresh again within the refresh interval", async () => {
    await refreshLeaderboards(0)
    expect(await refreshLeaderboards(60_000)).toBe(false)
  })
})
