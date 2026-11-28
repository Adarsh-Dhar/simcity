// Request New Ship: successful replacement, retry safety and rejection after loading has started.
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
import { PORT } from "../../game/tuning"
import { createInitialCity } from "../../game/engine"
import type { CityState } from "../../game/types"
import { createCity, loadCity } from "../cities"
import { resetConfigCache } from "../config"
import { closePool, query } from "../db"
import { getPort, loadCargoCrate, requestCargoShip } from "../port"
import { createTestRegion } from "./testRegion"

const databaseUrl = inject("databaseUrl") || process.env.TEST_DATABASE_URL || ""
const T0 = 1_700_000_000_000

describe.skipIf(!databaseUrl)("Port request-new-ship (database)", () => {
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
      `pr-${n}`,
      `pr-${n}@example.com`,
    ])
    const id = acct.rows[0].id
    const base = createInitialCity(`pr-${n}`, T0)
    const state: CityState = { ...base, simoleons: 10_000 }
    const created = await createCity(id, state, { regionId })
    if (!created.ok) throw new Error("city not created")
    return id
  }

  const input = (accountId: string, cityVersion: number, key: string, now: number) => ({
    accountId,
    cityVersion,
    idempotencyKey: key,
    requestHash: "h",
    clock: () => now,
  })

  it("departs the waiting ship and schedules the replacement one arrival wait later", async () => {
    const accountId = await makeAccount()
    const first = await getPort(accountId, () => T0)
    if (!first.ok || !first.body.port.ship) throw new Error("no ship")
    const shipId = first.body.port.ship.id

    const r = await requestCargoShip(input(accountId, first.body.cityVersion, `req-${accountId}`, T0 + 1000))
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.body.port.ship).toBeNull()
    expect(r.body.port.nextArrivalAt).toBe(T0 + 1000 + PORT.arrivalWaitMs)

    const departed = await query("SELECT status, departs_at FROM cargo_ships WHERE id = $1", [shipId])
    expect(departed.rows[0].status).toBe("departed")
    expect(departed.rows[0].departs_at.getTime()).toBe(T0 + 1000)

    // Just before the wait elapses nothing arrives; after it a fresh ship does.
    const early = await getPort(accountId, () => T0 + 1000 + PORT.arrivalWaitMs - 1)
    expect(early.ok && early.body.port.ship).toBeNull()
    const later = await getPort(accountId, () => T0 + 1000 + PORT.arrivalWaitMs + 1)
    expect(later.ok && later.body.port.ship).not.toBeNull()
    if (later.ok && later.body.port.ship) expect(later.body.port.ship.id).not.toBe(shipId)
  })

  it("replays safely under the same idempotency key", async () => {
    const accountId = await makeAccount()
    const first = await getPort(accountId, () => T0)
    if (!first.ok || !first.body.port.ship) throw new Error("no ship")
    const args = input(accountId, first.body.cityVersion, `retry-${accountId}`, T0 + 1000)
    const a = await requestCargoShip(args)
    const b = await requestCargoShip(args)
    expect(a.ok).toBe(true)
    expect(b.ok && b.replayed).toBe(true)
    const ships = await query("SELECT count(*)::int AS n FROM cargo_ships WHERE account_id = $1", [accountId])
    expect(ships.rows[0].n).toBe(1)
    const port = await getPort(accountId, () => T0 + 2000)
    expect(port.ok && port.body.port.nextArrivalAt).toBe(T0 + 1000 + PORT.arrivalWaitMs)
  })

  it("rejects the request once a Crate has been loaded", async () => {
    const accountId = await makeAccount()
    const first = await getPort(accountId, () => T0)
    if (!first.ok || !first.body.port.ship) throw new Error("no ship")
    const crate = first.body.port.ship.crates[0]
    await query("UPDATE cities SET state = jsonb_set(state, ARRAY['inventory', $2::text], to_jsonb($3::int)) WHERE account_id = $1", [
      accountId,
      crate.itemId,
      crate.quantity,
    ])
    const loaded = await loadCargoCrate({
      accountId,
      crateId: crate.id,
      cityVersion: first.body.cityVersion,
      idempotencyKey: `load-${accountId}`,
      requestHash: "h",
      clock: () => T0 + 500,
    })
    expect(loaded.ok).toBe(true)

    const city = await loadCity(accountId)
    if (!city.ok) throw new Error("missing city")
    const r = await requestCargoShip(input(accountId, city.city.version, `late-${accountId}`, T0 + 1000))
    expect(r.ok).toBe(false)
    if (r.ok) return
    expect(r.error).toBe("invalid_request")
    const ship = await query("SELECT status FROM cargo_ships WHERE account_id = $1", [accountId])
    expect(ship.rows[0].status).toBe("loading")
  })
})
