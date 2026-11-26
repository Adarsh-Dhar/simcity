// Integration tests for friends. Requirements: 20.5-20.9, 20.12
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
import { resetConfigCache } from "../config"
import { closePool, query } from "../db"
import { acceptFriendRequest, listFriends, removeFriendLink, sendFriendRequest } from "../friends"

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
