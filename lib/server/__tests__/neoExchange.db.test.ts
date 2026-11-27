// Neo Exchange persistence through the Action pipeline. Requirements: 8.7, 8.8, 8.15
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from "vitest"
import { createInitialCity } from "../../game/engine"
import { FUTURE_DISTRICT_ID, NEO_EXCHANGE, NEO_EXCHANGE_BUILDING_ID } from "../../game/future"
import type { Building, CityState } from "../../game/types"
import { createCity, loadCity } from "../cities"
import { resetConfigCache } from "../config"
import { closePool, query } from "../db"
import { CityActionSchema, engineCallFor } from "../cityActions"
import { runAction } from "../pipeline"

const databaseUrl = inject("databaseUrl") || process.env.TEST_DATABASE_URL || ""
const T0 = 1_700_000_000_000

describe.skipIf(!databaseUrl)("Neo Exchange persistence (database)", () => {
  let accountId = ""
  let seq = 0
  beforeAll(() => {
    process.env.DATABASE_URL = databaseUrl
    process.env.SESSION_SIGNING_KEY ??= "test-signing-key-test-signing-key-0123456789"
    resetConfigCache()
  })
  afterAll(async () => {
    await closePool()
  })
  beforeEach(async () => {
    const n = `${Date.now()}-${seq++}`
    const acct = await query<{ id: string }>(
      "INSERT INTO accounts (username, email, password_hash) VALUES ($1, $2, 'x') RETURNING id",
      [`neo-${n}`, `neo-${n}@example.com`],
    )
    accountId = acct.rows[0].id
    const base = createInitialCity(`neo-${n}`, T0)
    const exchange: Building = {
      id: "neo-ex", type: NEO_EXCHANGE_BUILDING_ID, x: 10, y: 10, rotation: 0, level: 1, status: "active", endsAt: null, buffer: 0, connected: true, jobs: [],
    }
    const city: CityState = {
      ...base,
      simoleons: 100_000,
      neoCredits: 0,
      satelliteTheme: FUTURE_DISTRICT_ID as CityState["satelliteTheme"],
      buildings: [...base.buildings, exchange],
    }
    const created = await createCity(accountId, city)
    if (!created.ok) throw new Error("city not created")
  })

  const act = (kind: "buyNeoCredits" | "sellNeoCredits", amount: number, key: string, cityVersion: number) => {
    const req = CityActionSchema.parse({ kind, cityVersion, idempotencyKey: key, payload: { amount } })
    return runAction({
      accountId,
      cityVersion,
      idempotencyKey: key,
      requestHash: `${kind}-${amount}`,
      reason: kind,
      clock: () => T0,
      apply: engineCallFor(req),
    })
  }

  it("persists a purchase and replays the same key without applying twice", async () => {
    const first = await act("buyNeoCredits", 10, "key-neo-buy-0001", 0)
    expect(first.kind).toBe("applied")
    const replay = await act("buyNeoCredits", 10, "key-neo-buy-0001", 0)
    expect(replay.kind).toBe("replayed")
    const loaded = await loadCity(accountId)
    expect(loaded.ok && loaded.city.state.neoCredits).toBe(10)
    expect(loaded.ok && loaded.city.state.simoleons).toBe(100_000 - 10 * NEO_EXCHANGE.simoleonsPerCreditBuy)
  })

  it("persists a sale and rejects selling more than the balance without writing", async () => {
    expect((await act("buyNeoCredits", 10, "key-neo-buy-0002", 0)).kind).toBe("applied")
    const rejected = await act("sellNeoCredits", 11, "key-neo-sell-001", 1)
    expect(rejected.kind).toBe("engine_rejected")
    const sold = await act("sellNeoCredits", 4, "key-neo-sell-002", 1)
    expect(sold.kind).toBe("applied")
    const loaded = await loadCity(accountId)
    expect(loaded.ok && loaded.city.state.neoCredits).toBe(6)
  })

  it("rejects a Neo Exchange transaction outside a Future_District", async () => {
    await query("UPDATE cities SET state = jsonb_set(state, '{satelliteTheme}', 'null'::jsonb) WHERE account_id = $1", [accountId])
    const r = await act("buyNeoCredits", 1, "key-neo-buy-0003", 0)
    expect(r.kind).toBe("engine_rejected")
    const loaded = await loadCity(accountId)
    expect(loaded.ok && (loaded.city.state.neoCredits ?? 0)).toBe(0)
  })
})
