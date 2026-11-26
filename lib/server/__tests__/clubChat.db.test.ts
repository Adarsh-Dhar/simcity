// Integration tests for Club_Chat. Requirements: 29.7-29.10, 29.16, 29.17
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
import { listClubMessages, sendClubMessage } from "../clubChat"
import { createClub, joinClub } from "../clubs"
import { resetConfigCache } from "../config"
import { closePool, query } from "../db"

const databaseUrl = inject("databaseUrl") || process.env.TEST_DATABASE_URL || ""

describe.skipIf(!databaseUrl)("Club_Chat (database)", () => {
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
      [`ch-${n}`, `ch-${n}@example.com`],
    )
    return r.rows[0].id
  }
  async function club(owner: string): Promise<string> {
    const r = await createClub(owner, `K${Date.now().toString(36)}${seq++}`.slice(0, 24))
    if (!r.ok) throw new Error(r.error)
    return r.club.id
  }
  const count = async (clubId: string) =>
    Number((await query<{ n: string }>("SELECT count(*) AS n FROM club_messages WHERE club_id = $1", [clubId])).rows[0].n)

  it("stores an escaped message and delivers it to another member via the cursor", async () => {
    const a = await acct()
    const b = await acct()
    const id = await club(a)
    expect((await joinClub(b, id)).ok).toBe(true)
    const first = await sendClubMessage(a, "hello")
    expect(first.ok).toBe(true)
    const sent = await sendClubMessage(a, "<script>x</script>")
    if (!sent.ok) throw new Error(sent.error)
    expect(sent.message.text).toBe("&lt;script&gt;x&lt;/script&gt;")
    const all = await listClubMessages(b)
    if (!all.ok) throw new Error(all.error)
    expect(all.messages.map((m) => m.text)).toEqual(["hello", "&lt;script&gt;x&lt;/script&gt;"])
    const cursor = all.messages[0].id
    const next = await listClubMessages(b, cursor)
    if (!next.ok) throw new Error(next.error)
    expect(next.messages).toHaveLength(1)
    expect(next.messages[0].username).toMatch(/^ch-/)
    const none = await listClubMessages(b, all.messages[1].id)
    expect(none).toMatchObject({ ok: true, messages: [] })
  })

  it("accepts 1 and 280 characters and rejects 0 and 281 without storing", async () => {
    const a = await acct()
    const id = await club(a)
    expect((await sendClubMessage(a, "x")).ok).toBe(true)
    expect((await sendClubMessage(a, "y".repeat(280))).ok).toBe(true)
    expect(await sendClubMessage(a, "")).toMatchObject({ ok: false, error: "invalid_message" })
    expect(await sendClubMessage(a, "z".repeat(281))).toMatchObject({ ok: false, error: "invalid_message" })
    expect(await count(id)).toBe(2)
  })

  it("rejects non-members and Players without a Club with forbidden", async () => {
    const a = await acct()
    const outsider = await acct()
    const id = await club(a)
    expect(await sendClubMessage(outsider, "hi")).toMatchObject({ ok: false, error: "forbidden" })
    expect(await listClubMessages(outsider)).toMatchObject({ ok: false, error: "forbidden" })
    expect(await count(id)).toBe(0)
  })

  it("returns only the own Club's latest 100 messages, oldest first", async () => {
    const a = await acct()
    const other = await acct()
    const id = await club(a)
    const otherId = await club(other)
    await query(
      "INSERT INTO club_messages (club_id, account_id, body) SELECT $1, $2, 'm' || g FROM generate_series(1, 105) g",
      [id, a],
    )
    await query("INSERT INTO club_messages (club_id, account_id, body) VALUES ($1, $2, 'secret')", [otherId, other])
    const r = await listClubMessages(a)
    if (!r.ok) throw new Error(r.error)
    expect(r.messages).toHaveLength(100)
    expect(r.messages[0].text).toBe("m6")
    expect(r.messages[99].text).toBe("m105")
    expect(r.messages.some((m) => m.text === "secret")).toBe(false)
  })

  it("rate limits above 10 messages per 10 seconds and does not store the rejected ones", async () => {
    const a = await acct()
    const id = await club(a)
    let ok = 0
    let limited = 0
    for (let i = 0; i < 25; i++) {
      const r = await sendClubMessage(a, `m${i}`)
      if (r.ok) ok++
      else if (r.error === "rate_limited") limited++
    }
    // Fixed windows: at most 10 pass per window, and 25 sends span at most 2 windows.
    expect(ok).toBeGreaterThanOrEqual(10)
    expect(ok).toBeLessThanOrEqual(20)
    expect(ok + limited).toBe(25)
    expect(await count(id)).toBe(ok)
  })
})
