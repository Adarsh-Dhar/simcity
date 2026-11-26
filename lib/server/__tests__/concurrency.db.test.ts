// Concurrency integration tests: matching, Trade_Contract acceptance and
// Inventory-changing Actions under at least 50 simultaneous conflicting requests.
// Total item quantity and total Simoleons across the affected Accounts must be
// unchanged (or conserved per the ledger / recorded fees).
// Requirements: 14.8, 16.9, 10.4, 32.3
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from "vitest"
import { createInitialCity } from "../../game/engine"
import { priceBand } from "../../game/trade"
import type { ActionResult, Building, CityState, StorableId } from "../../game/types"
import { createCity, loadCity } from "../cities"
import { resetConfigCache } from "../config"
import { actOnContract, proposeContract } from "../contracts"
import { closePool, query } from "../db"
import { createTestRegion } from "./testRegion"
import { placeOrder } from "../market"
import { runAction } from "../pipeline"

const databaseUrl = inject("databaseUrl") || process.env.TEST_DATABASE_URL || ""
const T0 = 1_700_000_000_000
const HOUR = 3_600_000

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

/** Small deterministic PRNG so failures are reproducible. */
function rng(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s / 2 ** 32
  }
}

describe.skipIf(!databaseUrl)("Concurrency (database)", () => {
  let regionId = ""
  let seq = 0

  beforeAll(() => {
    process.env.DATABASE_URL = databaseUrl
    process.env.SESSION_SIGNING_KEY ??= "test-signing-key-test-signing-key-0123456789"
    // A small pool: any query made through the pool while a transaction holds a
    // client would exhaust it and hang under 50+ concurrent requests.
    process.env.DB_POOL_MAX = "4"
    resetConfigCache()
  })
  beforeEach(async () => {
    regionId = (await createTestRegion())
  })
  afterAll(async () => {
    await closePool()
    delete process.env.DB_POOL_MAX
    resetConfigCache()
  })

  async function makeAccount(over: Partial<CityState> = {}): Promise<string> {
    const n = `${Date.now()}-${seq++}`
    const acct = await query<{ id: string }>(
      "INSERT INTO accounts (username, email, password_hash) VALUES ($1, $2, 'x') RETURNING id",
      [`cc-${n}`, `cc-${n}@example.com`],
    )
    const id = acct.rows[0].id
    const base = createInitialCity(`cc-${n}`, T0)
    const state: CityState = {
      ...base,
      simoleons: 100_000,
      inventory: { ...base.inventory, timber: 0, stone: 20, planks: 20, metal: 100 },
      buildings: [depot],
      ...over,
    }
    const created = await createCity(id, state, { regionId })
    if (!created.ok) throw new Error("city not created")
    return id
  }
  /** Conversions move quantity between item types, so compare the combined quantity. */
  const combined = (t: { simoleons: number; items: Record<string, number> }) => ({
    simoleons: t.simoleons,
    items: Object.values(t.items).reduce((a, b) => a + b, 0),
  })
  const cityOf = async (id: string) => {
    const l = await loadCity(id)
    if (!l.ok) throw new Error("missing city")
    return l.city
  }

  /** Items (inventory + return queue) and Simoleons across `ids`, plus everything held in escrow. */
  async function totals(ids: string[], items: StorableId[]) {
    const out = { simoleons: 0, items: Object.fromEntries(items.map((i) => [i, 0])) as Record<string, number> }
    for (const id of ids) {
      const s = (await cityOf(id)).state
      out.simoleons += s.simoleons
      for (const i of items) out.items[i] += (s.inventory[i] ?? 0) + (s.tradeReturnQueue?.[i] ?? 0)
    }
    const orders = await query<{ item_id: string; side: string; rem: string; unit_price: string }>(
      `SELECT item_id, side, (quantity - filled_quantity)::text AS rem, unit_price::text AS unit_price
         FROM market_orders WHERE account_id = ANY($1::uuid[]) AND status = 'open'`,
      [ids],
    )
    for (const o of orders.rows) {
      if (o.side === "sell") out.items[o.item_id] += Number(o.rem)
      else out.simoleons += Number(o.rem) * Number(o.unit_price)
    }
    const contracts = await query<{ offered: { items: Record<string, number>; simoleons: number } }>(
      "SELECT offered FROM trade_contracts WHERE proposer_account_id = ANY($1::uuid[]) AND status = 'pending'",
      [ids],
    )
    for (const c of contracts.rows) {
      out.simoleons += c.offered.simoleons
      for (const [i, q] of Object.entries(c.offered.items)) if (i in out.items) out.items[i] += q
    }
    return out
  }

  // -------------------------------------------------------------------------
  it("matching: 120 simultaneous crossing orders across two books conserve items and Simoleons (Req 14.8)", async () => {
    const ids: string[] = []
    for (let i = 0; i < 12; i++) ids.push(await makeAccount())
    const items: StorableId[] = ["metal", "planks"]
    const before = await totals(ids, items)

    const rand = rng(42)
    const priceRange = Object.fromEntries(
      items.map((i) => {
        const b = priceBand(i)
        return [i, { lo: Math.ceil(b.min), hi: Math.floor(b.max) }]
      }),
    )
    const requests = Array.from({ length: 120 }, (_, k) => {
      const itemId = items[k % 2]
      const { lo, hi } = priceRange[itemId]
      return {
        accountId: ids[Math.floor(rand() * ids.length)],
        side: (rand() < 0.5 ? "buy" : "sell") as "buy" | "sell",
        itemId,
        quantity: 1 + Math.floor(rand() * 4),
        // Narrow price window so most orders cross.
        unitPrice: lo + Math.floor(rand() * Math.min(3, hi - lo + 1)),
      }
    })

    const results = await Promise.allSettled(requests.map((r) => placeOrder({ ...r, clock: () => T0 })))
    // No request may fail with an unexpected error (deadlock, pool timeout, etc.).
    const thrown = results.filter((r) => r.status === "rejected")
    expect(thrown.map((r) => String((r as PromiseRejectedResult).reason))).toEqual([])

    const placed = results.filter((r) => r.status === "fulfilled" && r.value.ok).length
    expect(placed).toBeGreaterThan(20)
    const exec = await query<{ fee: string; n: string }>(
      "SELECT coalesce(sum(fee), 0)::text AS fee, count(*)::text AS n FROM trade_executions WHERE region_id = $1",
      [regionId],
    )
    expect(Number(exec.rows[0].n)).toBeGreaterThan(0) // the scenario really matched orders

    const after = await totals(ids, items)
    expect(after.items).toEqual(before.items)
    // Fees are the only Simoleon sink.
    expect(after.simoleons + Number(exec.rows[0].fee)).toBe(before.simoleons)

    // No order is over-filled and none went negative.
    const bad = await query("SELECT 1 FROM market_orders WHERE filled_quantity > quantity OR filled_quantity < 0")
    expect(bad.rows).toHaveLength(0)
    for (const id of ids) {
      const s = (await cityOf(id)).state
      expect(s.simoleons).toBeGreaterThanOrEqual(0)
      for (const v of Object.values(s.inventory)) expect(v ?? 0).toBeGreaterThanOrEqual(0)
    }
  }, 120_000)

  // -------------------------------------------------------------------------
  it("contracts: 150 simultaneous accept/cancel/decline requests apply exactly one outcome per contract (Req 16.9)", async () => {
    const proposers: string[] = []
    const recipients: string[] = []
    for (let i = 0; i < 10; i++) proposers.push(await makeAccount())
    for (let i = 0; i < 5; i++) recipients.push(await makeAccount())
    const all = [...proposers, ...recipients]
    const items: StorableId[] = ["metal", "planks"]

    const contracts: { id: string; proposer: string; recipient: string }[] = []
    for (let p = 0; p < proposers.length; p++) {
      for (let k = 0; k < 5; k++) {
        const recipient = recipients[(p + k) % recipients.length]
        const r = await proposeContract({
          accountId: proposers[p],
          recipientAccountId: recipient,
          offered: { items: { metal: 2 }, simoleons: 10 },
          requested: { items: { planks: 1 }, simoleons: 5 },
          expiresAt: T0 + HOUR,
          clock: () => T0,
        })
        if (!r.ok) throw new Error(`propose failed: ${r.error}`)
        contracts.push({ id: r.contract.id, proposer: proposers[p], recipient })
      }
    }
    expect(contracts).toHaveLength(50)
    const before = await totals(all, items)

    const calls = contracts.flatMap((c) =>
      (["accept", "cancel", "decline"] as const).map((action) =>
        actOnContract({
          accountId: action === "cancel" ? c.proposer : c.recipient,
          contractId: c.id,
          action,
          clock: () => T0 + 1000,
        }).then((res) => ({ contractId: c.id, action, res })),
      ),
    )
    const settled = await Promise.allSettled(calls)
    expect(settled.filter((s) => s.status === "rejected").map((s) => String((s as PromiseRejectedResult).reason))).toEqual([])
    const outcomes = settled.map((s) => (s as PromiseFulfilledResult<(typeof calls)[number] extends Promise<infer T> ? T : never>).value)

    for (const c of contracts) {
      const mine = outcomes.filter((o) => o.contractId === c.id)
      const wins = mine.filter((o) => o.res.ok)
      expect(wins).toHaveLength(1)
      const status = (await query<{ status: string }>("SELECT status FROM trade_contracts WHERE id = $1", [c.id])).rows[0].status
      expect(status).toBe({ accept: "completed", cancel: "cancelled", decline: "declined" }[wins[0].action])
      for (const lost of mine.filter((o) => !o.res.ok)) {
        expect(lost.res).toMatchObject({ ok: false, error: "invalid_request", fields: { contract: "not_pending" } })
      }
    }

    // Nothing is pending any more, so conservation is over Account balances alone.
    const after = await totals(all, items)
    expect(after.items).toEqual(before.items)
    expect(after.simoleons).toBe(before.simoleons)
  }, 120_000)

  // -------------------------------------------------------------------------
  it("actions: 60 simultaneous Inventory-changing Actions on one City apply once per version and conserve items (Req 10.4)", async () => {
    const id = await makeAccount()
    const start = await cityOf(id)
    const items: StorableId[] = ["metal", "planks"]
    const before = await totals([id], items)

    /** Converts one metal into one plank: changes Inventory, conserves the total. */
    const convert = (city: CityState): ActionResult => ({
      ok: true,
      state: { ...city, inventory: { ...city.inventory, metal: (city.inventory.metal ?? 0) - 1, planks: (city.inventory.planks ?? 0) + 1 } },
      events: [],
    })

    // 1. 60 requests, same cityVersion, distinct keys: exactly one applies.
    const burst = await Promise.all(
      Array.from({ length: 60 }, (_, k) =>
        runAction({
          accountId: id,
          cityVersion: start.version,
          idempotencyKey: `burst-key-${String(k).padStart(4, "0")}`,
          requestHash: `h${k}`,
          reason: "concurrency",
          clock: () => T0,
          apply: convert,
        }),
      ),
    )
    expect(burst.filter((r) => r.kind === "applied")).toHaveLength(1)
    expect(burst.filter((r) => r.kind === "version_conflict")).toHaveLength(59)
    let now = await cityOf(id)
    expect(now.version).toBe(start.version + 1)
    expect(now.state.inventory.metal).toBe((start.state.inventory.metal ?? 0) - 1)
    expect(combined(await totals([id], items))).toEqual(combined(before))

    // 2. 60 requests with the same key and content: applied once, the rest replayed.
    const sameKey = await Promise.all(
      Array.from({ length: 60 }, () =>
        runAction({
          accountId: id,
          cityVersion: now.version,
          idempotencyKey: "same-key-00000001",
          requestHash: "same",
          reason: "concurrency",
          clock: () => T0,
          apply: convert,
        }),
      ),
    )
    expect(sameKey.filter((r) => r.kind === "applied")).toHaveLength(1)
    expect(sameKey.filter((r) => r.kind === "replayed")).toHaveLength(59)
    now = await cityOf(id)
    expect(now.state.inventory.metal).toBe((start.state.inventory.metal ?? 0) - 2)

    // 3. 50 workers, each retrying on version_conflict until its Action applies.
    const workers = await Promise.all(
      Array.from({ length: 50 }, async (_, k) => {
        let tries = 0
        let version = (await cityOf(id)).version
        for (;;) {
          tries++
          const r = await runAction({
            accountId: id,
            cityVersion: version,
            idempotencyKey: `worker-key-${String(k).padStart(4, "0")}`,
            requestHash: `w${k}`,
            reason: "concurrency",
            clock: () => T0,
            apply: convert,
          })
          if (r.kind === "applied" || r.kind === "replayed") return tries
          if (r.kind !== "version_conflict") throw new Error(`unexpected result ${r.kind}`)
          version = r.cityVersion
          if (tries > 500) throw new Error("starved")
        }
      }),
    )
    expect(workers).toHaveLength(50)
    const end = await cityOf(id)
    expect(end.state.inventory.metal).toBe((start.state.inventory.metal ?? 0) - 52)
    expect(end.state.inventory.planks).toBe((start.state.inventory.planks ?? 0) + 52)
    expect(combined(await totals([id], items))).toEqual(combined(before))

    // Ledger agrees: deltas net to the observed change, and sum to zero across metal + planks.
    const led = await query<{ resource: string; sum: string }>(
      "SELECT resource, sum(delta)::text AS sum FROM ledger_entries WHERE account_id = $1 AND resource IN ('metal', 'planks') GROUP BY resource",
      [id],
    )
    const net = Object.fromEntries(led.rows.map((r) => [r.resource, Number(r.sum)]))
    expect(net.metal).toBe(-52)
    expect(net.planks).toBe(52)
  }, 120_000)

  it("actions: 10 Accounts x 6 simultaneous Actions each stay independent and conserve totals (Req 10.4)", async () => {
    const ids: string[] = []
    for (let i = 0; i < 10; i++) ids.push(await makeAccount())
    const items: StorableId[] = ["metal", "planks"]
    const before = await totals(ids, items)
    const starts = await Promise.all(ids.map(cityOf))

    const results = await Promise.all(
      ids.flatMap((accountId, i) =>
        Array.from({ length: 6 }, (_, k) =>
          runAction({
            accountId,
            cityVersion: starts[i].version,
            idempotencyKey: `multi-${i}-${String(k).padStart(4, "0")}`,
            requestHash: `m${k}`,
            reason: "concurrency",
            clock: () => T0,
            apply: (city): ActionResult => ({
              ok: true,
              state: { ...city, inventory: { ...city.inventory, metal: (city.inventory.metal ?? 0) - 5, planks: (city.inventory.planks ?? 0) + 5 } },
              events: [],
            }),
          }),
        ),
      ),
    )
    expect(results.filter((r) => r.kind === "applied")).toHaveLength(10)
    expect(results.filter((r) => r.kind === "version_conflict")).toHaveLength(50)
    expect(combined(await totals(ids, items))).toEqual(combined(before))
  }, 120_000)
})
