// Integration tests for Club membership. Requirements: 29.1-29.6, 29.11-29.15
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
import { resetConfigCache } from "../config"
import {
  createClub,
  getOwnClub,
  inviteToClub,
  joinClub,
  leaveClub,
  removeClubMember,
  transferClubOwnership,
} from "../clubs"
import { closePool, query } from "../db"

const databaseUrl = inject("databaseUrl") || process.env.TEST_DATABASE_URL || ""

describe.skipIf(!databaseUrl)("Clubs (database)", () => {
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
      [`cl-${n}`, `cl-${n}@example.com`],
    )
    return r.rows[0].id
  }
  const uniq = (p: string) => `${p}${Date.now().toString(36)}${seq++}`.slice(0, 24)
  async function make(owner: string, open = true): Promise<string> {
    const r = await createClub(owner, uniq("C"), open)
    if (!r.ok) throw new Error(r.error)
    return r.club.id
  }
  async function setJoined(clubId: string, accountId: string, iso: string) {
    await query("UPDATE club_members SET joined_at = $3 WHERE club_id = $1 AND account_id = $2", [clubId, accountId, iso])
  }
  const roles = async (id: string) => (await query<{ account_id: string; role: string }>("SELECT account_id, role FROM club_members WHERE club_id = $1", [id])).rows

  it("creates a club with the creator as owner and escapes the name", async () => {
    const a = await acct()
    const r = await createClub(a, `<b>${uniq("x")}`.slice(0, 20))
    expect(r.ok).toBe(true)
    const own = await getOwnClub(a)
    expect(own?.name.startsWith("&lt;b&gt;")).toBe(true)
    expect(own?.members).toHaveLength(1)
    expect(own?.members?.[0].role).toBe("owner")
  })

  it("rejects bad names and second club membership", async () => {
    const a = await acct()
    expect(await createClub(a, "ab")).toMatchObject({ ok: false, error: "invalid_name" })
    expect(await createClub(a, "x".repeat(25))).toMatchObject({ ok: false, error: "invalid_name" })
    expect(await getOwnClub(a)).toBeNull()
    const id = await make(a)
    expect(await createClub(a, uniq("D"))).toMatchObject({ ok: false, error: "already_in_club" })
    const b = await acct()
    const id2 = await make(b)
    expect(await joinClub(b, id)).toMatchObject({ ok: false, error: "already_in_club" })
    expect((await getOwnClub(b))?.id).toBe(id2)
  })

  it("join: closed needs invitation; full club rejects the 31st", async () => {
    const owner = await acct()
    const closed = await make(owner, false)
    const b = await acct()
    expect(await joinClub(b, closed)).toMatchObject({ ok: false, error: "forbidden" })
    expect(await inviteToClub(owner, b)).toEqual({ ok: true })
    expect(await joinClub(b, closed)).toMatchObject({ ok: true })
    expect((await roles(closed)).find((m) => m.account_id === b)?.role).toBe("member")

    const o2 = await acct()
    const full = await make(o2)
    for (let i = 1; i < 30; i++) expect(await joinClub(await acct(), full)).toMatchObject({ ok: true })
    expect(await joinClub(await acct(), full)).toMatchObject({ ok: false, error: "club_full" })
    expect(await roles(full)).toHaveLength(30)
  })

  it("removal by rank and ownership transfer", async () => {
    const o = await acct()
    const id = await make(o)
    const off = await acct()
    const m1 = await acct()
    const m2 = await acct()
    for (const x of [off, m1, m2]) await joinClub(x, id)
    await query("UPDATE club_members SET role = 'officer' WHERE account_id = $1", [off])
    expect(await removeClubMember(m1, m2)).toMatchObject({ ok: false, error: "forbidden" })
    expect(await removeClubMember(off, o)).toMatchObject({ ok: false, error: "forbidden" })
    expect(await removeClubMember(off, m1)).toEqual({ ok: true })
    expect(await getOwnClub(m1)).toBeNull()
    expect(await transferClubOwnership(off, m2)).toMatchObject({ ok: false, error: "forbidden" })
    expect(await transferClubOwnership(o, m2)).toEqual({ ok: true })
    const rs = await roles(id)
    expect(rs.find((r) => r.account_id === m2)?.role).toBe("owner")
    expect(rs.find((r) => r.account_id === o)?.role).toBe("officer")
    const owner = await query<{ owner_account_id: string }>("SELECT owner_account_id FROM clubs WHERE id = $1", [id])
    expect(owner.rows[0].owner_account_id).toBe(m2)
  })

  it("owner leaving promotes longest-serving officer, else member; last leaver deletes the club", async () => {
    const o = await acct()
    const id = await make(o)
    const m1 = await acct()
    const m2 = await acct()
    const off = await acct()
    for (const x of [m1, m2, off]) await joinClub(x, id)
    await setJoined(id, m1, "2020-01-01T00:00:00Z")
    await setJoined(id, m2, "2021-01-01T00:00:00Z")
    await setJoined(id, off, "2022-01-01T00:00:00Z")
    await query("UPDATE club_members SET role = 'officer' WHERE account_id = $1", [off])
    expect(await leaveClub(o)).toEqual({ ok: true })
    expect((await roles(id)).find((r) => r.role === "owner")?.account_id).toBe(off)
    expect(await leaveClub(off)).toEqual({ ok: true })
    expect((await roles(id)).find((r) => r.role === "owner")?.account_id).toBe(m1)
    expect(await leaveClub(m1)).toEqual({ ok: true })
    expect(await leaveClub(m2)).toEqual({ ok: true })
    expect((await query("SELECT 1 FROM clubs WHERE id = $1", [id])).rows).toHaveLength(0)
  })
})
