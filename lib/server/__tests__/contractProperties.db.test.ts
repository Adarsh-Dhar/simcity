// Property tests for Trade_Contract idempotency, terminal states and conservation.
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
import fc from "fast-check"
import { createInitialCity } from "../../game/engine"
import type { CityState } from "../../game/types"
import { createCity, loadCity } from "../cities"
import { resetConfigCache } from "../config"
import { actOnContract, expireDueContracts, proposeContract, type ContractAction } from "../contracts"
import { closePool, query } from "../db"
import { createTestRegion } from "./testRegion"

const databaseUrl = inject("databaseUrl") || process.env.TEST_DATABASE_URL || ""
const T0 = 1_700_000_000_000
const HOUR = 3_600_000

const arbSide = (maxMetal: number, maxPlanks: number, maxSim: number) =>
  fc.record({ metal: fc.integer({ min: 0, max: maxMetal }), planks: fc.integer({ min: 0, max: maxPlanks }), simoleons: fc.integer({ min: 0, max: maxSim }) })
type Side = { metal: number; planks: number; simoleons: number }
const toSide = (s: Side) => {
  const items: Record<string, number> = {}
  if (s.metal > 0) items.metal = s.metal
  if (s.planks > 0) items.planks = s.planks
  return { items, simoleons: s.simoleons }
}
const nonEmpty = (s: Side) => s.metal + s.planks + s.simoleons > 0
const arbTerms = fc
  .record({ offered: arbSide(20, 0, 500), requested: arbSide(0, 10, 200) })
  .filter((t) => nonEmpty(t.offered) || nonEmpty(t.requested))

describe.skipIf(!databaseUrl)("Contract properties (database)", () => {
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

  async function makeAccount(): Promise<string> {
    const n = `${Date.now()}-${seq++}-${Math.random().toString(36).slice(2, 8)}`
    const acct = await query<{ id: string }>(
      "INSERT INTO accounts (username, email, password_hash) VALUES ($1, $2, 'x') RETURNING id",
      [`cp-${n}`, `cp-${n}@example.com`],
    )
    const id = acct.rows[0].id
    const base = createInitialCity(`cp-${n}`, T0)
    const state: CityState = {
      ...base,
      simoleons: 10_000,
      inventory: { ...base.inventory, timber: 0, stone: 0, metal: 50, planks: 20 },
    }
    const created = await createCity(id, state, { regionId })
    if (!created.ok) throw new Error("city not created")
    return id
  }
  const city = async (id: string) => {
    const l = await loadCity(id)
    if (!l.ok) throw new Error("missing city")
    return l.city.state
  }
  const holdings = async (id: string) => {
    const s = await city(id)
    return { metal: s.inventory.metal, planks: s.inventory.planks, simoleons: s.simoleons }
  }
  const statusOf = async (id: string) => (await query("SELECT status FROM trade_contracts WHERE id = $1", [id])).rows[0].status as string
  const propose = (from: string, to: string, t: { offered: Side; requested: Side }, extra: { idempotencyKey?: string } = {}) =>
    proposeContract({
      accountId: from,
      recipientAccountId: to,
      offered: toSide(t.offered),
      requested: toSide(t.requested),
      expiresAt: T0 + HOUR,
      clock: () => T0,
      ...extra,
    })
  const act = (accountId: string, contractId: string, action: ContractAction, t = T0 + 1000) =>
    actOnContract({ accountId, contractId, action, clock: () => t })

  // Feature: buildit-parity-completion, Property 3: Contract creation is idempotent under retry
  // **Validates: Requirements 2.6, 2.7**
  it("Property 3: retrying a create with the same key creates one Contract and escrows once", async () => {
    await fc.assert(
      fc.asyncProperty(arbTerms, fc.integer({ min: 2, max: 4 }), fc.boolean(), async (terms, retries, concurrent) => {
        const a = await makeAccount()
        const b = await makeAccount()
        const before = await holdings(a)
        const key = `p3-key-${Math.random().toString(36).slice(2)}`
        const attempts = concurrent
          ? await Promise.all(Array.from({ length: retries }, () => propose(a, b, terms, { idempotencyKey: key })))
          : await (async () => {
              const out = []
              for (let i = 0; i < retries; i++) out.push(await propose(a, b, terms, { idempotencyKey: key }))
              return out
            })()
        for (const r of attempts) expect(r.ok).toBe(true)
        const ids = new Set(attempts.map((r) => (r.ok ? r.contract.id : "")))
        expect(ids.size).toBe(1)
        const rows = await query("SELECT 1 FROM trade_contracts WHERE proposer_account_id = $1", [a])
        expect(rows.rows).toHaveLength(1)
        const after = await holdings(a)
        expect(after).toEqual({
          metal: before.metal - terms.offered.metal,
          planks: before.planks,
          simoleons: before.simoleons - terms.offered.simoleons,
        })
      }),
      { numRuns: 20 },
    )
  }, 300_000)

  const arbOutcome = fc.constantFrom<"accept" | "cancel" | "decline" | "expire">("accept", "cancel", "decline", "expire")
  async function settle(outcome: "accept" | "cancel" | "decline" | "expire", a: string, b: string, id: string) {
    if (outcome === "expire") await expireDueContracts(T0 + HOUR + 1, { accountId: a })
    else await act(outcome === "cancel" ? a : b, id, outcome)
  }

  // Feature: buildit-parity-completion, Property 6: A settled Contract accepts no further action
  // **Validates: Requirements 3.10**
  it("Property 6: a settled Contract rejects every later action and keeps its status", async () => {
    await fc.assert(
      fc.asyncProperty(arbTerms, arbOutcome, async (terms, outcome) => {
        const a = await makeAccount()
        const b = await makeAccount()
        const r = await propose(a, b, terms)
        if (!r.ok) throw new Error(r.error)
        await settle(outcome, a, b, r.contract.id)
        const settledStatus = await statusOf(r.contract.id)
        expect(settledStatus).not.toBe("pending")
        const snapshot = [await holdings(a), await holdings(b)]
        const attempts: [string, ContractAction][] = [
          [b, "accept"],
          [b, "decline"],
          [a, "cancel"],
          [a, "accept"],
          [b, "cancel"],
        ]
        for (const [who, action] of attempts) {
          expect((await act(who, r.contract.id, action, T0 + 2000)).ok).toBe(false)
        }
        expect(await statusOf(r.contract.id)).toBe(settledStatus)
        expect([await holdings(a), await holdings(b)]).toEqual(snapshot)
      }),
      { numRuns: 20 },
    )
  }, 300_000)

  // Feature: buildit-parity-completion, Property 7: Contract conservation
  // **Validates: Requirements 3.11**
  it("Property 7: proposer + recipient + Escrow totals are equal before create and after any terminal outcome", async () => {
    const total = (hs: Side[]) => hs.reduce((t, h) => ({ metal: t.metal + h.metal, planks: t.planks + h.planks, simoleons: t.simoleons + h.simoleons }), { metal: 0, planks: 0, simoleons: 0 })
    await fc.assert(
      fc.asyncProperty(arbTerms, arbOutcome, async (terms, outcome) => {
        const a = await makeAccount()
        const b = await makeAccount()
        const before = total([await holdings(a), await holdings(b)])
        const r = await propose(a, b, terms)
        if (!r.ok) throw new Error(r.error)
        // While pending, the offered side sits in Escrow.
        const pendingTotal = total([await holdings(a), await holdings(b), { ...{ metal: 0, planks: 0, simoleons: 0 }, ...terms.offered, planks: 0 }])
        expect(pendingTotal).toEqual(before)
        await settle(outcome, a, b, r.contract.id)
        const status = await statusOf(r.contract.id)
        expect(status).not.toBe("pending")
        // Escrow is empty once terminal, so the two Cities hold the whole total.
        expect(total([await holdings(a), await holdings(b)])).toEqual(before)
      }),
      { numRuns: 20 },
    )
  }, 300_000)
})
