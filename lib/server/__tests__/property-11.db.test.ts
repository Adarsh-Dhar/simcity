// Feature: mayors-network-online, Property 11: Database-backed matching matches the pure function
// **Validates: Requirements 14.15**
import fc from "fast-check"
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
import { createInitialCity } from "../../game/engine"
import { matchOrder, type OrderBook } from "../../game/matching"
import type { Building, CityState, MarketOrder } from "../../game/types"
import { createCity } from "../cities"
import { resetConfigCache } from "../config"
import { closePool, query } from "../db"
import { createTestRegion } from "./testRegion"
import { placeOrder } from "../market"

const databaseUrl = inject("databaseUrl") || process.env.TEST_DATABASE_URL || ""
const T0 = 1_700_000_000_000

const depot = {
  id: "depot-1",
  type: "trade_depot",
  x: 0,
  y: 0,
  rotation: 0,
  level: 1,
  status: "active",
  endsAt: null,
  buffer: 0,
  connected: true,
  jobs: [],
} as Building

/** One order per account, so self-trade, slot and rate-limit rules never apply. Metal band is 5..15. */
const arbOrder = fc.record({
  side: fc.constantFrom<"buy" | "sell">("buy", "sell"),
  quantity: fc.integer({ min: 1, max: 30 }),
  unitPrice: fc.integer({ min: 5, max: 15 }),
  /** Millisecond step after the previous order; 0 gives equal createdAt so id tie-breaks are exercised. */
  dt: fc.constantFrom(0, 0, 1, 1000),
})

describe.skipIf(!databaseUrl)("Property 11: Database-backed matching matches the pure function", () => {
  beforeAll(() => {
    process.env.DATABASE_URL = databaseUrl
    process.env.SESSION_SIGNING_KEY ??= "test-signing-key-test-signing-key-0123456789"
    resetConfigCache()
  })
  afterAll(async () => {
    await closePool()
  })

  it("executions and resulting book from placeOrder equal those from matchOrder", async () => {
    let seq = 0
    await fc.assert(
      fc.asyncProperty(fc.array(arbOrder, { minLength: 1, maxLength: 8 }), async (orders) => {
        const n = `${Date.now()}-${seq++}`
        const regionId = (await createTestRegion())
        const accountIds: string[] = []
        try {
          let model: OrderBook = { itemId: "metal", regionId, buys: [], sells: [] }
          let t = T0
          for (let i = 0; i < orders.length; i++) {
            const o = orders[i]
            t += o.dt
            const acct = await query<{ id: string }>(
              "INSERT INTO accounts (username, email, password_hash) VALUES ($1, $2, 'x') RETURNING id",
              [`p11-${n}-${i}`, `p11-${n}-${i}@example.com`],
            )
            const accountId = acct.rows[0].id
            accountIds.push(accountId)
            const base = createInitialCity(`p11-${n}-${i}`, T0)
            const state: CityState = {
              ...base,
              simoleons: 100_000,
              inventory: { ...base.inventory, metal: 100 },
              buildings: [depot],
            }
            const created = await createCity(accountId, state, { regionId })
            if (!created.ok) throw new Error("city not created")

            const at = t
            const res = await placeOrder({
              accountId,
              side: o.side,
              itemId: "metal",
              quantity: o.quantity,
              unitPrice: o.unitPrice,
              clock: () => at,
            })
            if (!res.ok) throw new Error(`placeOrder rejected: ${res.error}`)

            const incoming: MarketOrder = {
              id: res.order.id,
              accountId,
              cityId: res.order.cityId,
              regionId,
              itemId: "metal",
              side: o.side,
              quantity: o.quantity,
              filledQuantity: 0,
              unitPrice: o.unitPrice,
              status: "open",
              createdAt: at,
              expiresAt: res.order.expiresAt,
            }
            const expected = matchOrder(model, incoming)
            expect(expected.error).toBeUndefined()
            expect(res.executions).toEqual(expected.executions)
            model = expected.book
          }

          // Resulting book: open orders and their filled quantities.
          const rows = await query<{ id: string; side: string; filled_quantity: number }>(
            "SELECT id, side, filled_quantity FROM market_orders WHERE region_id = $1 AND status = 'open' ORDER BY id",
            [regionId],
          )
          const actual = rows.rows.map((r) => `${r.side}:${r.id}:${r.filled_quantity}`)
          const wanted = [...model.buys, ...model.sells]
            .map((o) => `${o.side}:${o.id}:${o.filledQuantity}`)
            .sort()
          expect([...actual].sort()).toEqual(wanted)
        } finally {
          await query("DELETE FROM trade_executions WHERE region_id = $1", [regionId])
          await query("DELETE FROM market_orders WHERE region_id = $1", [regionId])
          if (accountIds.length) {
            await query("DELETE FROM ledger_entries WHERE account_id = ANY($1::uuid[])", [accountIds])
            await query("DELETE FROM accounts WHERE id = ANY($1::uuid[])", [accountIds])
          }
          await query("DELETE FROM regions WHERE id = $1", [regionId])
        }
      }),
      { numRuns: 100 },
    )
  }, 900_000)
})
