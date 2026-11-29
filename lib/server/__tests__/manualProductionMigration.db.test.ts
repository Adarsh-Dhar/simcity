// DB test for migrations/0129_manual_production_default.sql: runs the migration's UPDATE
// statements against cities and satellite_cities rows and checks the one-time autoRun
// switch, the persistent marker and idempotency. Needs the test database.
import fs from "node:fs"
import path from "node:path"
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
import { resetConfigCache } from "../config"
import { closePool, query } from "../db"

const databaseUrl = inject("databaseUrl") || process.env.TEST_DATABASE_URL || ""
const sql = fs.readFileSync(path.join(process.cwd(), "migrations", "0129_manual_production_default.sql"), "utf8")
const updates = (sql.split("-- Down Migration")[0].match(/^UPDATE[\s\S]*?;$/gm) ?? []) as string[]

const b = (id: string, type: string, extra: Record<string, unknown> = {}) => ({ id, type, x: 1, y: 1, ...extra })

// One recipe building on, one off, one non-recipe building carrying a stale flag,
// and one recipe building without the flag at all.
const BUILDINGS = [
  b("b1", "brickworks", { autoRun: true }),
  b("b2", "factory", { autoRun: true }),
  b("b3", "factory", { autoRun: false }),
  b("b4", "lumber_mill"),
  b("b5", "city_hall", { autoRun: true }),
]

async function account(tag: string): Promise<string> {
  const n = `${Date.now()}-${tag}`
  return (await query<{ id: string }>("INSERT INTO accounts (username, email, password_hash) VALUES ($1, $2, 'x') RETURNING id", [`mp-${n}`, `mp-${n}@example.com`])).rows[0].id
}

interface StoredState {
  buildings: { id: string; autoRun?: boolean }[]
  manualProductionMigratedAt?: number
}

async function cityState(accountId: string): Promise<StoredState> {
  const r = await query<{ state: StoredState }>("SELECT state FROM cities WHERE account_id = $1", [accountId])
  return r.rows[0].state
}

async function satelliteState(accountId: string, theme: string): Promise<StoredState> {
  const r = await query<{ state: StoredState }>("SELECT state FROM satellite_cities WHERE account_id = $1 AND theme = $2", [accountId, theme])
  return r.rows[0].state
}

function expectMigrated(state: StoredState) {
  const byId = Object.fromEntries(state.buildings.map((x) => [x.id, x.autoRun]))
  expect(byId).toEqual({ b1: false, b2: false, b3: false, b4: undefined, b5: true })
  expect(typeof state.manualProductionMigratedAt).toBe("number")
}

describe.skipIf(!databaseUrl)("Manual production default migration (database)", () => {
  const accountIds: string[] = []
  beforeAll(() => {
    process.env.DATABASE_URL = databaseUrl
    process.env.SESSION_SIGNING_KEY ??= "test-signing-key-test-signing-key-0123456789"
    resetConfigCache()
  })
  afterAll(async () => {
    await query("DELETE FROM satellite_cities WHERE account_id = ANY($1::uuid[])", [accountIds])
    await query("DELETE FROM cities WHERE account_id = ANY($1::uuid[])", [accountIds])
    await query("DELETE FROM accounts WHERE id = ANY($1::uuid[])", [accountIds])
    await closePool()
  })

  it("switches stored autoRun off in cities and satellite_cities, sets the marker and is idempotent", async () => {
    expect(updates).toHaveLength(2)
    const cityAcct = await account("city")
    const satAcct = await account("sat")
    const markedAcct = await account("marked")
    const markedSatAcct = await account("marked-sat")
    accountIds.push(cityAcct, satAcct, markedAcct, markedSatAcct)

    const unmarked = JSON.stringify({ buildings: BUILDINGS })
    const marked = JSON.stringify({ buildings: BUILDINGS, manualProductionMigratedAt: 42 })
    await query("INSERT INTO cities (account_id, schema_version, state) VALUES ($1, 5, $2::jsonb)", [cityAcct, unmarked])
    await query("INSERT INTO cities (account_id, schema_version, state) VALUES ($1, 5, $2::jsonb)", [markedAcct, marked])
    await query("INSERT INTO satellite_cities (account_id, theme, schema_version, state) VALUES ($1, 'europe', 5, $2::jsonb)", [satAcct, unmarked])
    await query("INSERT INTO satellite_cities (account_id, theme, schema_version, state) VALUES ($1, 'asia', 5, $2::jsonb)", [markedSatAcct, marked])

    for (let run = 0; run < 2; run++) {
      for (const stmt of updates) await query(stmt)
      expectMigrated(await cityState(cityAcct))
      expectMigrated(await satelliteState(satAcct, "europe"))
    }

    // Rows that already carry the marker keep their stored autoRun flags untouched.
    const markedCity = await cityState(markedAcct)
    expect(Object.fromEntries(markedCity.buildings.map((x) => [x.id, x.autoRun]))).toEqual({
      b1: true,
      b2: true,
      b3: false,
      b4: undefined,
      b5: true,
    })
    expect(markedCity.manualProductionMigratedAt).toBe(42)
    const markedSat = await satelliteState(markedSatAcct, "asia")
    expect(markedSat.manualProductionMigratedAt).toBe(42)
    expect(markedSat.buildings[0].autoRun).toBe(true)
  })
})
