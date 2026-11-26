// Feature: mayors-network-online, Property 12: Trade_Contract lifecycle conserves items and currency
// **Validates: Requirements 16.14**
import fc from "fast-check"
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
import { createInitialCity } from "../../game/engine"
import type { CityState } from "../../game/types"
import { createCity, loadCity } from "../cities"
import { resetConfigCache } from "../config"
import { actOnContract, expireDueContracts, proposeContract, type ContractSide } from "../contracts"
import { closePool, query } from "../db"
import { createTestRegion } from "./testRegion"

const databaseUrl = inject("databaseUrl") || process.env.TEST_DATABASE_URL || ""
const T0 = 1_700_000_000_000
const HOUR = 3_600_000
const ITEMS = ["metal", "wood", "plastic"] as const

/** Each city starts with 20 of each item (60 units); at most 60 more arrive, below the 200-unit capacity. */
const arbItems = fc.record({
  metal: fc.integer({ min: 0, max: 20 }),
  wood: fc.integer({ min: 0, max: 20 }),
  plastic: fc.integer({ min: 0, max: 20 }),
})
const arbSide = fc.record({ items: arbItems, simoleons: fc.integer({ min: 0, max: 500 }) })
const arbScenario = fc.record({
  offered: arbSide,
  requested: arbSide,
  outcome: fc.constantFrom<"accept" | "cancel" | "decline" | "expire">("accept", "cancel", "decline", "expire"),
})

const side = (s: { items: Record<string, number>; simoleons: number }): ContractSide => ({
  items: Object.fromEntries(Object.entries(s.items).filter(([, q]) => q > 0)),
  simoleons: s.simoleons,
})
const empty = (s: ContractSide) => s.simoleons === 0 && Object.keys(s.items).length === 0

describe.skipIf(!databaseUrl)("Property 12: Trade_Contract lifecycle conserves items and currency", () => {
  beforeAll(() => {
    process.env.DATABASE_URL = databaseUrl
    process.env.SESSION_SIGNING_KEY ??= "test-signing-key-test-signing-key-0123456789"
    resetConfigCache()
  })
  afterAll(async () => {
    await closePool()
  })

  it("totals of every item and Simoleons across both accounts and escrow are unchanged", async () => {
    let seq = 0
    await fc.assert(
      fc.asyncProperty(arbScenario, async (sc) => {
        const offered = side(sc.offered)
        const requested = side(sc.requested)
        fc.pre(!empty(offered) || !empty(requested))

        const n = `${Date.now()}-${seq++}`
        const regionId = (await createTestRegion())
        const ids: string[] = []
        try {
          for (const who of ["a", "b"]) {
            const acct = await query<{ id: string }>(
              "INSERT INTO accounts (username, email, password_hash) VALUES ($1, $2, 'x') RETURNING id",
              [`p12-${n}-${who}`, `p12-${n}-${who}@example.com`],
            )
            const base = createInitialCity(`p12-${n}-${who}`, T0)
            const state: CityState = {
              ...base,
              simoleons: 10_000,
              inventory: { metal: 20, wood: 20, plastic: 20 } as unknown as CityState["inventory"],
            }
            const created = await createCity(acct.rows[0].id, state, { regionId })
            if (!created.ok) throw new Error("city not created")
            ids.push(acct.rows[0].id)
          }
          const [a, b] = ids

          /** Per-item and currency totals across both inventories, return queues, and pending escrow. */
          const totals = async () => {
            const t: Record<string, number> = { simoleons: 0 }
            const add = (k: string, v: number) => (t[k] = (t[k] ?? 0) + v)
            for (const id of ids) {
              const l = await loadCity(id)
              if (!l.ok) throw new Error("missing city")
              const s = l.city.state
              add("simoleons", s.simoleons)
              for (const [k, v] of Object.entries(s.inventory)) add(k, v as number)
              for (const [k, v] of Object.entries(s.tradeReturnQueue ?? {})) add(k, v as number)
            }
            const esc = await query<{ offered: ContractSide }>(
              "SELECT offered FROM trade_contracts WHERE status = 'pending' AND proposer_account_id = ANY($1::uuid[])",
              [ids],
            )
            for (const r of esc.rows) {
              add("simoleons", r.offered.simoleons)
              for (const [k, v] of Object.entries(r.offered.items)) add(k, v)
            }
            return t
          }

          const before = await totals()
          const proposed = await proposeContract({
            accountId: a,
            recipientAccountId: b,
            offered,
            requested,
            expiresAt: T0 + HOUR,
            clock: () => T0,
          })
          if (!proposed.ok) throw new Error(`propose rejected: ${proposed.error}`)
          expect(await totals()).toEqual(before) // escrow counted in transit

          const id = proposed.contract.id
          let res
          if (sc.outcome === "expire") {
            expect(await expireDueContracts(T0 + HOUR + 1, { accountId: a })).toBe(1)
          } else {
            const actor = sc.outcome === "cancel" ? a : b
            res = await actOnContract({ accountId: actor, contractId: id, action: sc.outcome, clock: () => T0 + 1000 })
            if (!res.ok) throw new Error(`${sc.outcome} rejected: ${res.error}`)
          }

          const status = (await query<{ status: string }>("SELECT status FROM trade_contracts WHERE id = $1", [id])).rows[0].status
          expect(status).toBe(
            { accept: "completed", cancel: "cancelled", decline: "declined", expire: "expired" }[sc.outcome],
          )
          // Contracts charge no sell fee, so conservation is exact.
          expect(await totals()).toEqual(before)
          for (const k of ITEMS) expect(before[k]).toBe(40)
        } finally {
          if (ids.length) {
            await query("DELETE FROM trade_contracts WHERE proposer_account_id = ANY($1::uuid[])", [ids])
            await query("DELETE FROM audit_log WHERE account_id = ANY($1::uuid[])", [ids]).catch(() => {})
            await query("DELETE FROM ledger_entries WHERE account_id = ANY($1::uuid[])", [ids])
            await query("DELETE FROM accounts WHERE id = ANY($1::uuid[])", [ids])
          }
          await query("DELETE FROM regions WHERE id = $1", [regionId])
        }
      }),
      { numRuns: 100 },
    )
  }, 900_000)
})
