// Feature: mayors-network-online, Property 5: Ledger conservation
// **Validates: Requirements 10.5**
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
import fc from "fast-check"
import {
  collectBuildingOutput,
  collectTaxes,
  createInitialCity,
  demolishBuilding,
  placeBuilding,
  upgradeBuilding,
} from "../../game/engine"
import { arbCityAction, BASE_TIME, type CityAction } from "../../game/test-utils"
import type { ActionResult, CityState } from "../../game/types"
import { createCity, loadCity } from "../cities"
import { resetConfigCache } from "../config"
import { closePool, query } from "../db"
import { runAction } from "../pipeline"

const databaseUrl = inject("databaseUrl") || process.env.TEST_DATABASE_URL || ""

/** Integer quantity per currency/item, matching how the ledger rounds. */
function balances(city: CityState): Map<string, number> {
  const out = new Map<string, number>()
  out.set("simoleons", Math.round(city.simoleons ?? 0))
  out.set("cityCash", Math.round(city.cityCash ?? 0))
  for (const [k, v] of Object.entries(city.inventory ?? {})) out.set(k, Math.round((v as number) ?? 0))
  for (const [k, v] of Object.entries(city.specialItems ?? {})) out.set(k, Math.round((v as number) ?? 0))
  return out
}

function engineCall(action: CityAction, city: CityState, now: number, key: string): ActionResult {
  const pickId = (pick: number) => (city.buildings.length ? city.buildings[pick % city.buildings.length].id : "")
  switch (action.kind) {
    case "place":
      return placeBuilding(city, action.req, now, key)
    case "demolish":
      return demolishBuilding(city, pickId(action.pick), now, key)
    case "upgrade":
      return upgradeBuilding(city, pickId(action.pick), now, key)
    case "collectOutput":
      return collectBuildingOutput(city, pickId(action.pick), now, key)
    case "collectTaxes":
      return collectTaxes(city, now, key)
    case "advance":
      // Time passes; the pipeline settles the City to the new Server_Time.
      return { ok: true, state: city, events: [] }
  }
}

describe.skipIf(!databaseUrl)("Property 5: Ledger conservation", () => {
  beforeAll(() => {
    process.env.DATABASE_URL = databaseUrl
    process.env.SESSION_SIGNING_KEY ??= "test-signing-key-test-signing-key-0123456789"
    resetConfigCache()
  })

  afterAll(async () => {
    await closePool()
  })

  it("per resource, the sum of ledger deltas equals final balance minus initial balance", async () => {
    let seq = 0
    await fc.assert(
      fc.asyncProperty(fc.array(arbCityAction, { maxLength: 15 }), async (actions) => {
        const n = `${Date.now()}-${seq++}`
        const acct = await query<{ id: string }>(
          "INSERT INTO accounts (username, email, password_hash) VALUES ($1, $2, 'x') RETURNING id",
          [`p5-${n}`, `p5-${n}@example.com`],
        )
        const accountId = acct.rows[0].id
        try {
          const initial = createInitialCity(`p5-${n}`, BASE_TIME)
          const created = await createCity(accountId, initial)
          if (!created.ok) throw new Error("city not created")
          const cityId = created.city.id
          let version = created.city.version
          let now = BASE_TIME

          for (let i = 0; i < actions.length; i++) {
            const action = actions[i]
            now += action.kind === "advance" ? action.ms : 1000
            const at = now
            const r = await runAction({
              accountId,
              cityVersion: version,
              idempotencyKey: `key-${n}-${i}`,
              requestHash: `hash-${i}`,
              reason: action.kind,
              clock: () => at,
              apply: (city, t, key) => engineCall(action, city, t, key),
            })
            if (r.kind === "applied") version = r.body.cityVersion
          }

          const finalLoaded = await loadCity(accountId)
          if (!finalLoaded.ok) throw new Error("city missing")
          const before = balances(initial)
          const after = balances(finalLoaded.city.state)

          const rows = await query<{ resource: string; total: string }>(
            "SELECT resource, SUM(delta)::text AS total FROM ledger_entries WHERE city_id = $1 GROUP BY resource",
            [cityId],
          )
          const sums = new Map(rows.rows.map((row) => [row.resource, Number(row.total)]))

          for (const resource of new Set([...before.keys(), ...after.keys(), ...sums.keys()])) {
            const expected = (after.get(resource) ?? 0) - (before.get(resource) ?? 0)
            expect(sums.get(resource) ?? 0, `resource ${resource}`).toBe(expected)
          }
        } finally {
          await query("DELETE FROM ledger_entries WHERE account_id = $1", [accountId])
          await query("DELETE FROM accounts WHERE id = $1", [accountId])
        }
      }),
      { numRuns: 100 },
    )
  }, 600_000)
})
