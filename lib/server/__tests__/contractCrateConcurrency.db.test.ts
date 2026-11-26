// Property 78: Exactly one concurrent terminal Contract action succeeds.
// Property 79: Exactly one concurrent Crate load succeeds.
// Requirements: 25.5, 25.6
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
import { createInitialCity } from "../../game/engine"
import type { CityState } from "../../game/types"
import { createCity, loadCity } from "../cities"
import { resetConfigCache } from "../config"
import { actOnContract, proposeContract, type ContractAction } from "../contracts"
import { closePool, query } from "../db"
import { getPort, loadCargoCrate, type PortOutcome } from "../port"
import { createTestRegion } from "./testRegion"

const databaseUrl = inject("databaseUrl") || process.env.TEST_DATABASE_URL || ""
const T0 = 1_700_000_000_000
const HOUR = 3_600_000

describe.skipIf(!databaseUrl)("Contract and Crate concurrency (database)", () => {
  let regionId = ""
  let seq = 0

  beforeAll(async () => {
    process.env.DATABASE_URL = databaseUrl
    process.env.SESSION_SIGNING_KEY ??= "test-signing-key-test-signing-key-0123456789"
    process.env.DB_POOL_MAX = "4"
    resetConfigCache()
    regionId = await createTestRegion()
  })
  afterAll(async () => {
    await closePool()
    delete process.env.DB_POOL_MAX
    resetConfigCache()
  })

  async function makeAccount(): Promise<string> {
    const n = `${Date.now()}-${seq++}-${Math.random().toString(36).slice(2, 8)}`
    const acct = await query<{ id: string }>("INSERT INTO accounts (username, email, password_hash) VALUES ($1, $2, 'x') RETURNING id", [
      `cc2-${n}`,
      `cc2-${n}@example.com`,
    ])
    const id = acct.rows[0].id
    const base = createInitialCity(`cc2-${n}`, T0)
    const state: CityState = { ...base, simoleons: 10_000, inventory: { ...base.inventory, timber: 0, stone: 0, metal: 50, planks: 20 } }
    const created = await createCity(id, state, { regionId })
    if (!created.ok) throw new Error("city not created")
    return id
  }
  const cityOf = async (id: string) => {
    const l = await loadCity(id)
    if (!l.ok) throw new Error("missing city")
    return l.city
  }
  const holdings = async (id: string) => {
    const s = (await cityOf(id)).state
    return { metal: s.inventory.metal ?? 0, planks: s.inventory.planks ?? 0, simoleons: s.simoleons }
  }
  const sum = (hs: { metal: number; planks: number; simoleons: number }[]) =>
    hs.reduce((t, h) => ({ metal: t.metal + h.metal, planks: t.planks + h.planks, simoleons: t.simoleons + h.simoleons }), { metal: 0, planks: 0, simoleons: 0 })

  // Feature: buildit-parity-completion, Property 78: Exactly one concurrent terminal Contract action succeeds
  // **Validates: Requirements 25.5**
  it("Property 78: concurrent accept/cancel/decline on one Contract yields exactly one winner and conserves holdings", async () => {
    const actions: ContractAction[][] = [
      ["accept", "cancel"],
      ["accept", "accept", "accept", "cancel", "cancel", "decline"],
      ["cancel", "cancel", "decline", "decline"],
      Array.from({ length: 30 }, (_, i) => (["accept", "cancel", "decline"] as const)[i % 3]),
    ]
    for (const set of actions) {
      for (let round = 0; round < 3; round++) {
        const a = await makeAccount()
        const b = await makeAccount()
        const before = sum([await holdings(a), await holdings(b)])
        const r = await proposeContract({
          accountId: a,
          recipientAccountId: b,
          offered: { items: { metal: 5 }, simoleons: 100 },
          requested: { items: { planks: 3 }, simoleons: 20 },
          expiresAt: T0 + HOUR,
          clock: () => T0,
        })
        if (!r.ok) throw new Error(`propose failed: ${r.error}`)
        const results = await Promise.all(
          set.map((action) =>
            actOnContract({ accountId: action === "cancel" ? a : b, contractId: r.contract.id, action, clock: () => T0 + 1000 }).then((res) => ({ action, res })),
          ),
        )
        const wins = results.filter((x) => x.res.ok)
        expect(wins).toHaveLength(1)
        for (const lost of results.filter((x) => !x.res.ok)) {
          expect(lost.res).toMatchObject({ ok: false, error: "invalid_request", fields: { contract: "not_pending" } })
        }
        const status = (await query<{ status: string }>("SELECT status FROM trade_contracts WHERE id = $1", [r.contract.id])).rows[0].status
        expect(status).toBe({ accept: "completed", cancel: "cancelled", decline: "declined" }[wins[0].action])
        const after = [await holdings(a), await holdings(b)]
        expect(sum(after)).toEqual(before)
        // The winner's outcome is applied exactly once.
        const swapped = wins[0].action === "accept"
        expect(after[0].metal).toBe(50 - (swapped ? 5 : 0))
        expect(after[1].metal).toBe(50 + (swapped ? 5 : 0))
      }
    }
  }, 120_000)

  // Feature: buildit-parity-completion, Property 79: Exactly one concurrent Crate load succeeds
  // **Validates: Requirements 25.6**
  it("Property 79: concurrent loads of one Crate succeed exactly once and deduct the Inventory once", async () => {
    const strategies = ["same-version-distinct-keys", "retrying-distinct-keys", "same-key"] as const
    for (const strategy of strategies) {
      for (const n of [2, 10, 40]) {
        const accountId = await makeAccount()
        const first = await getPort(accountId, () => T0)
        if (!first.ok || !first.body.port.ship) throw new Error("no ship")
        const crate = first.body.port.ship.crates[0]
        await query("UPDATE cities SET state = jsonb_set(state, ARRAY['inventory', $2::text], to_jsonb($3::int)) WHERE account_id = $1", [
          accountId,
          crate.itemId,
          crate.quantity + 5,
        ])
        const version = (await cityOf(accountId)).version
        const load = (key: string, v: number) =>
          loadCargoCrate({ accountId, cityVersion: v, idempotencyKey: key, requestHash: "h", crateId: crate.id, clock: () => T0 + 1000 })

        let results: PortOutcome[]
        if (strategy === "same-version-distinct-keys") {
          results = await Promise.all(Array.from({ length: n }, (_, i) => load(`k-${accountId}-${i}`, version)))
        } else if (strategy === "same-key") {
          results = await Promise.all(Array.from({ length: n }, () => load(`k-${accountId}`, version)))
        } else {
          // Each client retries on version_conflict with the latest version.
          results = await Promise.all(
            Array.from({ length: n }, async (_, i) => {
              let v = version
              for (let tries = 0; ; tries++) {
                const r = await load(`k-${accountId}-${i}`, v)
                if (r.ok || r.error !== "version_conflict" || !r.conflict) return r
                if (tries > 200) throw new Error("starved")
                v = r.conflict.cityVersion
              }
            }),
          )
        }

        const fresh = results.filter((r) => r.ok && !r.replayed)
        expect(fresh).toHaveLength(1)
        if (strategy === "same-key") expect(results.filter((r) => r.ok && r.replayed)).toHaveLength(n - 1)
        else for (const r of results.filter((x) => x !== fresh[0])) expect(r.ok).toBe(false)

        const after = await cityOf(accountId)
        expect(after.state.inventory[crate.itemId as keyof CityState["inventory"]]).toBe(5)
        const rows = await query<{ loaded: boolean }>("SELECT loaded FROM cargo_crates WHERE id = $1", [crate.id])
        expect(rows.rows[0].loaded).toBe(true)
        const ledger = await query<{ n: string }>(
          "SELECT count(*)::text AS n FROM ledger_entries WHERE account_id = $1 AND reason = 'cargo_crate_loaded' AND resource = $2",
          [accountId, crate.itemId],
        )
        expect(Number(ledger.rows[0].n)).toBe(1)
      }
    }
  }, 120_000)
})
