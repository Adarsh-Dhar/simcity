// Integration tests for road/rail Region links and the market fee discount from links and economic focus.
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from "vitest"
import { createInitialCity } from "../../game/engine"
import { REGION_LINKS, linkCost } from "../../game/regionLinks"
import { MARKET } from "../../game/config"
import type { Building, CityState } from "../../game/types"
import { createCity, loadCity } from "../cities"
import { resetConfigCache } from "../config"
import { closePool, query } from "../db"
import { placeOrder } from "../market"
import { buildLink, listRegionLinks, removeLink } from "../regionLinks"
import { createTestRegion } from "./testRegion"

const databaseUrl = inject("databaseUrl") || process.env.TEST_DATABASE_URL || ""
const T0 = 1_700_000_000_000
const depot: Building = { id: "depot-1", type: "trade_depot", x: 0, y: 0, rotation: 0, level: 1, status: "active", endsAt: null, buffer: 0, connected: true, jobs: [] } as Building

describe.skipIf(!databaseUrl)("Region links and market fees (database)", () => {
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

  async function makeAccount(over: Partial<CityState> = {}, region = regionId): Promise<{ id: string; cityId: string }> {
    const n = `${Date.now()}-${seq++}`
    const acct = await query<{ id: string }>("INSERT INTO accounts (username, email, password_hash) VALUES ($1, $2, 'x') RETURNING id", [`lk-${n}`, `lk-${n}@example.com`])
    const base = createInitialCity(`lk-${n}`, T0)
    const state: CityState = { ...base, level: 20, simoleons: 100_000, buildings: [depot], inventory: { ...base.inventory, metal: 100 }, ...over }
    const created = await createCity(acct.rows[0].id, state, { regionId: region })
    if (!created.ok) throw new Error("city not created")
    const c = await query<{ id: string }>("SELECT id FROM cities WHERE account_id = $1", [acct.rows[0].id])
    return { id: acct.rows[0].id, cityId: c.rows[0].id }
  }
  const coins = async (id: string) => {
    const l = await loadCity(id)
    if (!l.ok) throw new Error("missing")
    return l.city.state.simoleons
  }

  it("builds a road, charges the builder only, and both sides see it", async () => {
    const a = await makeAccount()
    const b = await makeAccount()
    const r = await buildLink(a.id, b.cityId, "road", T0)
    expect(r).toEqual({ ok: true, cost: REGION_LINKS.road.cost })
    expect(await coins(a.id)).toBe(100_000 - REGION_LINKS.road.cost)
    expect(await coins(b.id)).toBe(100_000)
    const la = await listRegionLinks(a.id, T0)
    const lb = await listRegionLinks(b.id, T0)
    if (!la.ok || !lb.ok) throw new Error("list failed")
    expect(la.links).toHaveLength(1)
    expect(la.links[0]).toMatchObject({ kind: "road", builtByMe: true })
    expect(lb.links[0]).toMatchObject({ kind: "road", builtByMe: false })
    expect(la.slots).toEqual({ used: 1, max: REGION_LINKS.baseSlots })
    const led = await query("SELECT 1 FROM ledger_entries WHERE account_id = $1 AND reason = 'region_link_cost'", [a.id])
    expect(led.rows.length).toBeGreaterThan(0)
  })

  it("rejects self links, other regions, low levels, duplicates and downgrades without charging", async () => {
    const a = await makeAccount()
    const b = await makeAccount()
    const other = await makeAccount({}, await createTestRegion())
    const low = await makeAccount({ level: 3 })
    const before = await coins(a.id)
    expect(await buildLink(a.id, a.cityId, "road", T0)).toMatchObject({ ok: false })
    expect(await buildLink(a.id, other.cityId, "road", T0)).toMatchObject({ ok: false })
    expect(await buildLink(a.id, low.cityId, "road", T0)).toMatchObject({ ok: false })
    expect(await buildLink(a.id, "00000000-0000-4000-8000-000000000000", "road", T0)).toMatchObject({ ok: false })
    expect(await coins(a.id)).toBe(before)
    expect(await buildLink(a.id, b.cityId, "road", T0)).toMatchObject({ ok: true })
    expect(await buildLink(a.id, b.cityId, "road", T0)).toMatchObject({ ok: false })
    expect(await buildLink(a.id, b.cityId, "rail", T0)).toMatchObject({ ok: true })
    expect(await buildLink(a.id, b.cityId, "road", T0)).toMatchObject({ ok: false })
    const n = await query("SELECT count(*)::int AS n FROM region_links WHERE built_by = $1", [a.id])
    expect(n.rows[0].n).toBe(1) // an upgrade replaces the link, it does not add one
    expect(await coins(a.id)).toBe(before - REGION_LINKS.road.cost - REGION_LINKS.rail.cost)
  })

  it("an unaffordable link changes nothing", async () => {
    const a = await makeAccount({ simoleons: 10 })
    const b = await makeAccount()
    const r = await buildLink(a.id, b.cityId, "road", T0)
    expect(r).toMatchObject({ ok: false, error: "insufficient_funds" })
    expect(await coins(a.id)).toBe(10)
    expect((await query("SELECT 1 FROM region_links WHERE built_by = $1", [a.id])).rows).toHaveLength(0)
  })

  it("limits links per builder, with a Logistics focus adding slots and lowering the cost", async () => {
    const a = await makeAccount()
    const others = await Promise.all([1, 2, 3, 4].map(() => makeAccount()))
    for (const o of others.slice(0, REGION_LINKS.baseSlots)) expect(await buildLink(a.id, o.cityId, "road", T0)).toMatchObject({ ok: true })
    const full = await buildLink(a.id, others[3].cityId, "road", T0)
    expect(full).toMatchObject({ ok: false, error: "limit_exceeded" })
    const logi = await makeAccount({ economicFocus: "logistics" })
    const r = await buildLink(logi.id, others[0].cityId, "road", T0)
    expect(r).toEqual({ ok: true, cost: linkCost("road", 0.25) })
    const l = await listRegionLinks(logi.id, T0)
    if (!l.ok) throw new Error("list failed")
    expect(l.slots.max).toBe(REGION_LINKS.baseSlots + 2)
  })

  it("either side can remove a link, and removing twice is harmless", async () => {
    const a = await makeAccount()
    const b = await makeAccount()
    await buildLink(a.id, b.cityId, "road", T0)
    expect(await removeLink(b.id, a.cityId)).toEqual({ ok: true, removed: true })
    expect(await removeLink(b.id, a.cityId)).toEqual({ ok: true, removed: false })
    expect(await removeLink(a.id, a.cityId)).toMatchObject({ ok: false })
  })

  describe("market seller fee", () => {
    const sale = async (seller: string, buyer: string): Promise<number> => {
      await placeOrder({ accountId: seller, side: "sell", itemId: "metal", quantity: 10, unitPrice: 100, clock: () => T0 })
      const res = await placeOrder({ accountId: buyer, side: "buy", itemId: "metal", quantity: 10, unitPrice: 100, clock: () => T0 + 1 })
      if (!res.ok) throw new Error(`buy failed: ${res.error}`)
      const row = await query<{ fee: string }>("SELECT fee FROM trade_executions WHERE seller_account_id = $1 ORDER BY executed_at DESC LIMIT 1", [seller])
      return Number(row.rows[0].fee)
    }
    it("is the base fee with no link, focus or technology", async () => {
      const s = await makeAccount()
      const b = await makeAccount()
      expect(await sale(s.id, b.id)).toBe(Math.floor(1000 * MARKET.sellFeeFraction))
    })
    it("drops with a road link (15%) and more with rail (30%)", async () => {
      const base = Math.floor(1000 * MARKET.sellFeeFraction)
      const s1 = await makeAccount()
      const b1 = await makeAccount()
      await buildLink(s1.id, b1.cityId, "road", T0)
      expect(await sale(s1.id, b1.id)).toBe(Math.floor(1000 * MARKET.sellFeeFraction * 0.85))
      const s2 = await makeAccount()
      const b2 = await makeAccount()
      await buildLink(s2.id, b2.cityId, "rail", T0)
      const rail = await sale(s2.id, b2.id)
      expect(rail).toBe(Math.floor(1000 * MARKET.sellFeeFraction * 0.7))
      expect(rail).toBeLessThan(base)
    })
    it("drops for a Commerce seller and with a finished commercial technology, but not for the buyer's focus", async () => {
      const commerce = await makeAccount({ economicFocus: "commerce" })
      const buyer = await makeAccount({ economicFocus: "commerce" })
      expect(await sale(commerce.id, buyer.id)).toBe(Math.floor(1000 * (MARKET.sellFeeFraction - 0.015)))
      const plainSeller = await makeAccount()
      const commerceBuyer = await makeAccount({ economicFocus: "commerce" })
      expect(await sale(plainSeller.id, commerceBuyer.id)).toBe(Math.floor(1000 * MARKET.sellFeeFraction))
      const tech = await makeAccount({ tech: { done: ["commercial_1", "commercial_2", "commercial_3"], active: null } })
      const b3 = await makeAccount()
      expect(await sale(tech.id, b3.id)).toBe(Math.floor(1000 * (MARKET.sellFeeFraction - 0.015)))
    })
  })
})
