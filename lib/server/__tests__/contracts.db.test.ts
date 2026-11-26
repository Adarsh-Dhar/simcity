// Integration tests for the Trade_Contract lifecycle.
// Requirements: 16.1-16.13, 32.5
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from "vitest"
import { createInitialCity } from "../../game/engine"
import type { CityState } from "../../game/types"
import { createCity, loadCity } from "../cities"
import { resetConfigCache } from "../config"
import { actOnContract, expireDueContracts, listContracts, proposeContract, validateProposal } from "../contracts"
import { closePool, query } from "../db"
import { createTestRegion } from "./testRegion"

const databaseUrl = inject("databaseUrl") || process.env.TEST_DATABASE_URL || ""
const T0 = 1_700_000_000_000
const HOUR = 3_600_000

describe("validateProposal", () => {
  it("rejects bad bounds and names the field", () => {
    const ok = { offered: { items: { metal: 1 } }, expiresAt: T0 + HOUR }
    expect(validateProposal(ok, T0).ok).toBe(true)
    expect(validateProposal({ ...ok, expiresAt: T0 + 59_999 }, T0)).toMatchObject({ ok: false, fields: { expiresAt: "out_of_range" } })
    expect(validateProposal({ ...ok, expiresAt: T0 + 73 * HOUR }, T0).ok).toBe(false)
    expect(validateProposal({ ...ok, offered: { items: { metal: 1000 } } }, T0).ok).toBe(false)
    expect(validateProposal({ ...ok, offered: { items: { metal: 0 } } }, T0).ok).toBe(false)
    expect(validateProposal({ ...ok, offered: { simoleons: 1_000_000_000 } }, T0).ok).toBe(false)
    expect(validateProposal({ ...ok, offered: {} }, T0)).toMatchObject({ ok: false })
    expect(validateProposal({ ...ok, offered: { items: { nope: 1 } } }, T0).ok).toBe(false)
  })
})

describe.skipIf(!databaseUrl)("Trade contracts (database)", () => {
  let regionId = ""
  let seq = 0

  beforeAll(async () => {
    process.env.DATABASE_URL = databaseUrl
    process.env.SESSION_SIGNING_KEY ??= "test-signing-key-test-signing-key-0123456789"
    resetConfigCache()
  })
  beforeEach(async () => {
    regionId = (await createTestRegion())
  })
  afterAll(async () => {
    await closePool()
  })

  async function makeAccount(over: Partial<CityState> = {}, region: string | null = regionId): Promise<string> {
    const n = `${Date.now()}-${seq++}`
    const acct = await query<{ id: string }>(
      "INSERT INTO accounts (username, email, password_hash) VALUES ($1, $2, 'x') RETURNING id",
      [`ctr-${n}`, `ctr-${n}@example.com`],
    )
    const id = acct.rows[0].id
    const base = createInitialCity(`ctr-${n}`, T0)
    const state: CityState = {
      ...base,
      simoleons: 10_000,
      inventory: { ...base.inventory, timber: 0, stone: 0, planks: 0, metal: 50 },
      ...over,
    }
    const created = await createCity(id, state, region ? { regionId: region } : undefined)
    if (!created.ok) throw new Error("city not created")
    return id
  }
  const city = async (id: string) => {
    const l = await loadCity(id)
    if (!l.ok) throw new Error("missing city")
    return l.city.state
  }
  const propose = (from: string, to: string, over: Partial<Parameters<typeof proposeContract>[0]> = {}) =>
    proposeContract({
      accountId: from,
      recipientAccountId: to,
      offered: { items: { metal: 10 }, simoleons: 100 },
      requested: { items: { planks: 5 }, simoleons: 50 },
      expiresAt: T0 + HOUR,
      clock: () => T0,
      ...over,
    })
  const act = (accountId: string, contractId: string, action: "accept" | "cancel" | "decline", t = T0 + 1000) =>
    actOnContract({ accountId, contractId, action, clock: () => t })
  const statusOf = async (id: string) => (await query("SELECT status FROM trade_contracts WHERE id = $1", [id])).rows[0].status
  const auditCount = async (id: string) =>
    (await query("SELECT count(*)::int AS n FROM audit_log WHERE event_type = 'trade_contract_status_change' AND details->>'contractId' = $1", [id])).rows[0].n

  it("escrows the offer on propose and records audit and ledger entries", async () => {
    const a = await makeAccount()
    const b = await makeAccount()
    const r = await propose(a, b)
    if (!r.ok) throw new Error(r.error)
    const s = await city(a)
    expect(s.inventory.metal).toBe(40)
    expect(s.simoleons).toBe(9_900)
    expect(r.contract.status).toBe("pending")
    expect(await auditCount(r.contract.id)).toBe(1)
    const led = await query("SELECT resource, delta FROM ledger_entries WHERE account_id = $1 AND reason = 'contract_propose' ORDER BY resource", [a])
    expect(led.rows.map((x) => [x.resource, Number(x.delta)])).toEqual([["metal", -10], ["simoleons", -100]])
  })

  it("rejects invalid proposals without changing anything", async () => {
    const a = await makeAccount()
    const b = await makeAccount()
    const bad = await propose(a, b, { expiresAt: T0 + 1000 })
    expect(bad).toMatchObject({ ok: false, error: "invalid_request", fields: { expiresAt: "out_of_range" } })
    expect(await propose(a, b, { offered: { simoleons: 20_000 } })).toMatchObject({ ok: false, error: "insufficient_funds" })
    expect(await propose(a, b, { offered: { items: { metal: 51 } } })).toMatchObject({ ok: false, error: "insufficient_input" })
    expect(await propose(a, a)).toMatchObject({ ok: false, error: "self_trade" })
    expect(await propose(a, "00000000-0000-4000-8000-000000000000")).toMatchObject({ ok: false, error: "not_found" })
    const stranger = await makeAccount({}, (await createTestRegion()))
    expect(await propose(a, stranger)).toMatchObject({ ok: false, error: "forbidden" })
    const s = await city(a)
    expect(s.inventory.metal).toBe(50)
    expect(s.simoleons).toBe(10_000)
    expect((await query("SELECT 1 FROM trade_contracts WHERE proposer_account_id = $1", [a])).rows).toHaveLength(0)
  })

  it("allows a Friend in another Region", async () => {
    const a = await makeAccount()
    const other = (await createTestRegion())
    const f = await makeAccount({}, other)
    await query("INSERT INTO friends (account_id, friend_account_id, status) VALUES ($1, $2, 'accepted')", [f, a])
    expect((await propose(a, f)).ok).toBe(true)
  })

  it("limits a proposer to 10 pending contracts", async () => {
    const a = await makeAccount()
    const b = await makeAccount()
    for (let i = 0; i < 10; i++) expect((await propose(a, b, { offered: { simoleons: 1 }, requested: {} })).ok).toBe(true)
    expect(await propose(a, b, { offered: { simoleons: 1 }, requested: {} })).toMatchObject({ ok: false, error: "limit_exceeded" })
    expect((await city(a)).simoleons).toBe(9_990)
  })

  it("accept exchanges goods atomically and conserves totals", async () => {
    const a = await makeAccount()
    const b = await makeAccount({ inventory: { ...createInitialCity("x", T0).inventory, metal: 0, planks: 20 } as CityState["inventory"] })
    const r = await propose(a, b)
    if (!r.ok) throw new Error(r.error)
    const acc = await act(b, r.contract.id, "accept")
    if (!acc.ok) throw new Error(acc.error)
    const sa = await city(a)
    const sb = await city(b)
    expect(sa.inventory.metal).toBe(40)
    expect(sa.inventory.planks).toBe(5)
    expect(sa.simoleons).toBe(9_900 + 50)
    expect(sb.inventory.metal).toBe(10)
    expect(sb.inventory.planks).toBe(15)
    expect(sb.simoleons).toBe(10_000 + 100 - 50)
    expect(sa.simoleons + sb.simoleons).toBe(20_000)
    expect(await statusOf(r.contract.id)).toBe("completed")
    expect(await auditCount(r.contract.id)).toBe(2)
    // Terminal state is final (Req 16.13).
    expect(await act(b, r.contract.id, "decline")).toMatchObject({ ok: false, fields: { contract: "not_pending" } })
    expect(await act(a, r.contract.id, "cancel")).toMatchObject({ ok: false, fields: { contract: "not_pending" } })
    expect(await statusOf(r.contract.id)).toBe("completed")
  })

  it("keeps the contract pending when the recipient lacks the requested goods", async () => {
    const a = await makeAccount()
    const b = await makeAccount({ simoleons: 10 })
    const r = await propose(a, b)
    if (!r.ok) throw new Error(r.error)
    expect(await act(b, r.contract.id, "accept")).toMatchObject({ ok: false, error: "insufficient_funds" })
    expect(await statusOf(r.contract.id)).toBe("pending")
    expect((await city(a)).inventory.metal).toBe(40)
    expect((await city(b)).simoleons).toBe(10)
  })

  it("enforces actor roles", async () => {
    const a = await makeAccount()
    const b = await makeAccount()
    const c = await makeAccount()
    const r = await propose(a, b)
    if (!r.ok) throw new Error(r.error)
    expect(await act(a, r.contract.id, "accept")).toMatchObject({ ok: false, error: "forbidden" })
    expect(await act(b, r.contract.id, "cancel")).toMatchObject({ ok: false, error: "forbidden" })
    expect(await act(c, r.contract.id, "accept")).toMatchObject({ ok: false, error: "not_found" })
    expect(await statusOf(r.contract.id)).toBe("pending")
  })

  it("cancel and decline return the escrow", async () => {
    const a = await makeAccount()
    const b = await makeAccount()
    const r1 = await propose(a, b)
    const r2 = await propose(a, b)
    if (!r1.ok || !r2.ok) throw new Error("propose failed")
    expect((await act(a, r1.contract.id, "cancel")).ok).toBe(true)
    expect((await act(b, r2.contract.id, "decline")).ok).toBe(true)
    const s = await city(a)
    expect(s.inventory.metal).toBe(50)
    expect(s.simoleons).toBe(10_000)
    expect(await statusOf(r1.contract.id)).toBe("cancelled")
    expect(await statusOf(r2.contract.id)).toBe("declined")
  })

  it("expires due contracts, returns escrow, and rejects accept after expiry", async () => {
    const a = await makeAccount()
    const b = await makeAccount()
    const r1 = await propose(a, b)
    const r2 = await propose(a, b)
    if (!r1.ok || !r2.ok) throw new Error("propose failed")
    expect(await act(b, r1.contract.id, "accept", T0 + HOUR)).toMatchObject({ ok: false, fields: { contract: "expired" } })
    expect(await expireDueContracts(T0 + HOUR + 1)).toBeGreaterThanOrEqual(1)
    expect(await statusOf(r1.contract.id)).toBe("expired")
    expect(await statusOf(r2.contract.id)).toBe("expired")
    expect((await city(a)).simoleons).toBe(10_000)
    expect((await listContracts(a, { clock: () => T0 })).length).toBe(2)
  })

  it("includes proposer and recipient usernames in listed and returned contracts (Req 3.4)", async () => {
    const a = await makeAccount()
    const b = await makeAccount()
    const names = async (id: string) =>
      (await query<{ username: string }>("SELECT username FROM accounts WHERE id = $1", [id])).rows[0].username
    const r = await propose(a, b)
    if (!r.ok) throw new Error(r.error)
    const expected = { proposerUsername: await names(a), recipientUsername: await names(b) }
    expect(r.contract).toMatchObject(expected)
    const listed = await listContracts(b, { clock: () => T0 })
    expect(listed[0]).toMatchObject(expected)
  })
  it("applies exactly one of concurrent accept, cancel and decline", async () => {
    const a = await makeAccount()
    const b = await makeAccount({ inventory: { ...createInitialCity("x", T0).inventory, planks: 20 } as CityState["inventory"] })
    const r = await propose(a, b)
    if (!r.ok) throw new Error(r.error)
    const results = await Promise.all([
      act(b, r.contract.id, "accept"),
      act(a, r.contract.id, "cancel"),
      act(b, r.contract.id, "decline"),
      act(a, r.contract.id, "cancel"),
    ])
    expect(results.filter((x) => x.ok)).toHaveLength(1)
    for (const x of results.filter((y) => !y.ok)) expect(x).toMatchObject({ fields: { contract: "not_pending" } })
    const total = (await city(a)).simoleons + (await city(b)).simoleons
    expect(total).toBe(20_000)
    expect(await auditCount(r.contract.id)).toBe(2)
  })
})
