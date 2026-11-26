// Integration tests for friends. Requirements: 20.5-20.9, 20.12
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
import { resetConfigCache } from "../config"
import { closePool, query } from "../db"
import { acceptFriendRequest, listFriends, removeFriendLink, searchAccounts, sendFriendRequest } from "../friends"

const databaseUrl = inject("databaseUrl") || process.env.TEST_DATABASE_URL || ""

describe.skipIf(!databaseUrl)("Friends (database)", () => {
  let seq = 0
  beforeAll(() => {
    process.env.DATABASE_URL = databaseUrl
    process.env.SESSION_SIGNING_KEY ??= "test-signing-key-test-signing-key-0123456789"
    resetConfigCache()
  })
  afterAll(async () => {
    await closePool()
  })
  async function acct(): Promise<string> {
    const n = `${Date.now()}-${seq++}`
    const r = await query<{ id: string }>(
      "INSERT INTO accounts (username, email, password_hash) VALUES ($1, $2, 'x') RETURNING id",
      [`fr-${n}`, `fr-${n}@example.com`],
    )
    return r.rows[0].id
  }

  it("request, notify, accept links both directions, remove deletes both", async () => {
    const a = await acct()
    const b = await acct()
    expect(await sendFriendRequest(a, b)).toEqual({ ok: true })
    expect((await listFriends(b)).incoming.map((e) => e.accountId)).toEqual([a])
    expect((await listFriends(a)).outgoing.map((e) => e.accountId)).toEqual([b])
    expect(await acceptFriendRequest(b, a)).toEqual({ ok: true })
    expect((await listFriends(a)).friends.map((e) => e.accountId)).toEqual([b])
    expect((await listFriends(b)).friends.map((e) => e.accountId)).toEqual([a])
    expect((await listFriends(b)).incoming).toEqual([])
    expect(await removeFriendLink(b, a)).toEqual({ ok: true })
    expect((await listFriends(a)).friends).toEqual([])
    expect((await listFriends(b)).friends).toEqual([])
  })

  it("friend entries include cityId, level, population and lastActiveAt (Req 4.3, 4.4)", async () => {
    const a = await acct()
    const b = await acct()
    const c = await acct()
    const region = await query<{ id: string }>("INSERT INTO regions (city_count) VALUES (1) RETURNING id")
    const city = await query<{ id: string }>(
      `INSERT INTO cities (account_id, region_id, schema_version, state) VALUES ($1, $2, 1, $3::jsonb) RETURNING id`,
      [b, region.rows[0].id, JSON.stringify({ level: 7, population: 1234.9 })],
    )
    await query("INSERT INTO sessions (account_id, token_hash, expires_at) VALUES ($1, $2, now() + interval '1 day')", [b, `h-${Date.now()}-${seq++}`])
    expect(await sendFriendRequest(a, b)).toEqual({ ok: true })
    expect(await sendFriendRequest(a, c)).toEqual({ ok: true })
    expect(await acceptFriendRequest(b, a)).toEqual({ ok: true })
    expect(await acceptFriendRequest(c, a)).toEqual({ ok: true })
    const friends = (await listFriends(a)).friends
    const fb = friends.find((f) => f.accountId === b)!
    expect(fb).toMatchObject({ cityId: city.rows[0].id, level: 7, population: 1234 })
    expect(typeof fb.lastActiveAt).toBe("string")
    expect(friends.find((f) => f.accountId === c)).toMatchObject({ cityId: null, level: 1, population: 0, lastActiveAt: null })
  })

  it("rejects self, unknown and duplicate requests with invalid_request", async () => {
    const a = await acct()
    const b = await acct()
    const bad = { ok: false, error: "invalid_request" }
    expect(await sendFriendRequest(a, a)).toMatchObject(bad)
    expect(await sendFriendRequest(a, "00000000-0000-4000-8000-000000000000")).toMatchObject(bad)
    await sendFriendRequest(a, b)
    expect(await sendFriendRequest(a, b)).toMatchObject(bad)
    expect(await sendFriendRequest(b, a)).toMatchObject(bad)
    expect((await listFriends(a)).outgoing).toHaveLength(1)
  })

  it("searchAccounts returns at most 20 matches, none for under 2 characters (Req 4.1, 4.2)", async () => {
    const tag = `srch${Date.now()}`
    for (let i = 0; i < 25; i++) {
      await query("INSERT INTO accounts (username, email, password_hash) VALUES ($1, $2, 'x')", [
        `${tag}-${i}`,
        `${tag}-${i}@example.com`,
      ])
    }
    expect(await searchAccounts(tag, 20)).toHaveLength(20)
    expect(await searchAccounts(tag, 500)).toHaveLength(20)
    expect(await searchAccounts("s", 20)).toEqual([])
    expect((await searchAccounts(tag.toUpperCase() + "-1", 20)).every((r) => r.level >= 1)).toBe(true)
  })

  it("rejects the 51st pending request with limit_exceeded", async () => {
    const a = await acct()
    for (let i = 0; i < 50; i++) expect(await sendFriendRequest(a, await acct())).toEqual({ ok: true })
    expect(await sendFriendRequest(a, await acct())).toMatchObject({ ok: false, error: "limit_exceeded" })
    expect((await listFriends(a)).outgoing).toHaveLength(50)
  })

  it("rejects a request when the sender already has 100 friends", async () => {
    const a = await acct()
    const others: string[] = []
    for (let i = 0; i < 100; i++) others.push(await acct())
    await query(
      `INSERT INTO friends (account_id, friend_account_id, status)
       SELECT $1, x, 'accepted' FROM unnest($2::uuid[]) x UNION ALL
       SELECT x, $1, 'accepted' FROM unnest($2::uuid[]) x`,
      [a, others],
    )
    expect(await sendFriendRequest(a, await acct())).toMatchObject({ ok: false, error: "limit_exceeded" })
  })

  it("accept without a pending request is not_found", async () => {
    const a = await acct()
    const b = await acct()
    expect(await acceptFriendRequest(b, a)).toMatchObject({ ok: false, error: "not_found" })
  })
})
