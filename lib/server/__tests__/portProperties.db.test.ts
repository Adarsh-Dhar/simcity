// Property 42: Crate loading is idempotent under retry (database).
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
import fc from "fast-check"
import { createInitialCity } from "../../game/engine"
import type { CityState } from "../../game/types"
import { createCity, loadCity } from "../cities"
import { resetConfigCache } from "../config"
import { closePool, query } from "../db"
import { getPort, loadCargoCrate } from "../port"
import { createTestRegion } from "./testRegion"

const databaseUrl = inject("databaseUrl") || process.env.TEST_DATABASE_URL || ""
const T0 = 1_700_000_000_000

describe.skipIf(!databaseUrl)("Port properties (database)", () => {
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
    const acct = await query<{ id: string }>("INSERT INTO accounts (username, email, password_hash) VALUES ($1, $2, 'x') RETURNING id", [
      `pp-${n}`,
      `pp-${n}@example.com`,
    ])
    const id = acct.rows[0].id
    const base = createInitialCity(`pp-${n}`, T0)
    const state: CityState = { ...base, simoleons: 10_000 }
    const created = await createCity(id, state, { regionId })
    if (!created.ok) throw new Error("city not created")
    return id
  }

  // Feature: buildit-parity-completion, Property 42: Crate loading is idempotent under retry
  // **Validates: Requirements 13.9**
  it("Property 42: repeated loads with the same key deduct the Inventory exactly once", async () => {
    await fc.assert(
      fc.asyncProperty(fc.integer({ min: 2, max: 4 }), fc.boolean(), async (retries, concurrent) => {
        const accountId = await makeAccount()
        const first = await getPort(accountId, () => T0)
        if (!first.ok || !first.body.port.ship) throw new Error("no ship")
        const crate = first.body.port.ship.crates[0]
        // Give the City exactly enough for the Crate plus a known surplus.
        const loaded = await loadCity(accountId)
        if (!loaded.ok) throw new Error("missing city")
        const held = crate.quantity + 5
        await query("UPDATE cities SET state = jsonb_set(state, ARRAY['inventory', $2::text], to_jsonb($3::int)) WHERE account_id = $1", [
          accountId,
          crate.itemId,
          held,
        ])
        const version = first.body.cityVersion
        const input = { accountId, cityVersion: version, idempotencyKey: `k-${accountId}`, requestHash: "h", crateId: crate.id, clock: () => T0 + 1000 }
        const results = concurrent
          ? await Promise.all(Array.from({ length: retries }, () => loadCargoCrate(input)))
          : await (async () => {
              const out = []
              for (let i = 0; i < retries; i++) out.push(await loadCargoCrate(input))
              return out
            })()
        expect(results.some((r) => r.ok && !r.replayed)).toBe(true)
        expect(results.filter((r) => r.ok && !r.replayed).length).toBe(1)
        const after = await loadCity(accountId)
        if (!after.ok) throw new Error("missing city")
        expect(after.city.state.inventory[crate.itemId as keyof CityState["inventory"]]).toBe(5)
        const rows = await query("SELECT loaded FROM cargo_crates WHERE id = $1", [crate.id])
        expect(rows.rows[0].loaded).toBe(true)
      }),
      { numRuns: 10 },
    )
  })
})
