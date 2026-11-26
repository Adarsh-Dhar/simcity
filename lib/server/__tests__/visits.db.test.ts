// Integration tests for Visits and daily gifts. Requirements: 20.1, 20.2, 20.4, 20.10, 20.11
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
import { GIFT_REWARD_SIMOLEONS } from "../../game/friends"
import { createInitialCity } from "../../game/engine"
import { createCity, loadCity } from "../cities"
import { resetConfigCache } from "../config"
import { closePool, query } from "../db"
import { acceptFriendRequest, sendFriendRequest } from "../friends"
import { getVisitSnapshot, giftFriend } from "../visits"
import { setSessionVerifier } from "../http"
import { GET, POST } from "../../../app/api/visits/[cityId]/route"
import { createTestRegion } from "./testRegion"
const databaseUrl = inject("databaseUrl") || process.env.TEST_DATABASE_URL || ""
const DAY = 86_400_000
const T0 = Date.UTC(2024, 0, 10, 12)
describe.skipIf(!databaseUrl)("Visits and gifts (database)", () => {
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
  async function acct(): Promise<{ id: string; cityId: string }> {
    const n = `${Date.now()}-${seq++}`
    const a = await query<{ id: string }>(
      "INSERT INTO accounts (username, email, password_hash) VALUES ($1, $2, 'x') RETURNING id",
      [`vs-${n}`, `vs-${n}@example.com`],
    )
    const c = await createCity(a.rows[0].id, createInitialCity(`vs-${n}`, T0), { regionId })
    if (!c.ok) throw new Error("no city")
    return { id: a.rows[0].id, cityId: c.city.id }
  }
  const befriend = async (a: string, b: string) => {
    await sendFriendRequest(a, b)
    await acceptFriendRequest(b, a)
  }
  const coins = async (id: string) => {
    const l = await loadCity(id)
    if (!l.ok) throw new Error("missing")
    return l.city.state.simoleons
  }

  it("returns only buildings, level and Population; unknown city is not_found", async () => {
    const a = await acct()
    const r = await getVisitSnapshot(a.cityId)
    if (!r.ok) throw new Error("expected ok")
    expect(Object.keys(r.snapshot).sort()).toEqual(["buildings", "cityId", "level", "ownerId", "ownerName", "population"])
    expect(JSON.stringify(r.snapshot)).not.toMatch(/simoleons|inventory|cityCash/)
    expect(await getVisitSnapshot("00000000-0000-4000-8000-000000000000")).toEqual({ ok: false, error: "not_found" })
    expect(await getVisitSnapshot("nope")).toEqual({ ok: false, error: "not_found" })
  })

  it("route: snapshot for GET, not_found, and read_only for Actions and non-GET without state change", async () => {
    const a = await acct()
    const viewer = await acct()
    setSessionVerifier(async () => ({ accountId: viewer.id }) as never)
    const call = (h: unknown, url: string, init?: RequestInit) =>
      (h as (r: Request, c: undefined, route: unknown) => Promise<Response>)(new Request(url, init), undefined, {
        params: Promise.resolve({ cityId: new URL(url).pathname.split("/").pop() }),
      })
    const before = JSON.stringify((await loadCity(a.id)) as unknown)
    const ok = await call(GET, `http://x/api/visits/${a.cityId}`)
    expect(ok.status).toBe(200)
    expect((await ok.json()).snapshot.cityId).toBe(a.cityId)
    const nf = await call(GET, "http://x/api/visits/00000000-0000-4000-8000-000000000000")
    expect(nf.status).toBe(404)
    expect((await nf.json())).toMatchObject({ error: "not_found" })
    const act = await call(GET, `http://x/api/visits/${a.cityId}?action=collect`)
    expect(await act.json()).toMatchObject({ error: "read_only" })
    const post = await call(POST, `http://x/api/visits/${a.cityId}`, { method: "POST", body: "{}" })
    expect(await post.json()).toMatchObject({ error: "read_only" })
    expect(JSON.stringify((await loadCity(a.id)) as unknown)).toBe(before)
    setSessionVerifier(async () => null)
  })

  it("credits both Players once per UTC day, again after midnight UTC", async () => {
    const a = await acct()
    const b = await acct()
    await befriend(a.id, b.id)
    const [ca, cb] = [await coins(a.id), await coins(b.id)]
    const r = await giftFriend(a.id, b.id, T0)
    expect(r).toMatchObject({ ok: true, reward: GIFT_REWARD_SIMOLEONS })
    expect(await coins(a.id)).toBe(ca + GIFT_REWARD_SIMOLEONS)
    expect(await coins(b.id)).toBe(cb + GIFT_REWARD_SIMOLEONS)
    expect(await giftFriend(a.id, b.id, T0 + 1000)).toMatchObject({ ok: false, error: "gift_unavailable" })
    expect(await coins(a.id)).toBe(ca + GIFT_REWARD_SIMOLEONS)
    // The other direction is a separate gift.
    expect(await giftFriend(b.id, a.id, T0)).toMatchObject({ ok: true })
    const nextDay = Math.floor(T0 / DAY) * DAY + DAY
    expect(await giftFriend(a.id, b.id, nextDay - 1)).toMatchObject({ ok: false, error: "gift_unavailable" })
    expect(await giftFriend(a.id, b.id, nextDay)).toMatchObject({ ok: true })
  })

  it("rejects gifts to non-Friends, pending requests and self, crediting nothing", async () => {
    const a = await acct()
    const b = await acct()
    const before = await coins(a.id)
    expect(await giftFriend(a.id, b.id, T0)).toMatchObject({ ok: false, error: "gift_unavailable" })
    await sendFriendRequest(a.id, b.id)
    expect(await giftFriend(a.id, b.id, T0)).toMatchObject({ ok: false, error: "gift_unavailable" })
    expect(await giftFriend(a.id, a.id, T0)).toMatchObject({ ok: false, error: "gift_unavailable" })
    expect(await coins(a.id)).toBe(before)
    expect(await coins(b.id)).toBe(before)
  })

  it("concurrent gifts credit exactly once", async () => {
    const a = await acct()
    const b = await acct()
    await befriend(a.id, b.id)
    const results = await Promise.all(Array.from({ length: 5 }, () => giftFriend(a.id, b.id, T0)))
    expect(results.filter((r) => r.ok)).toHaveLength(1)
  })
})
