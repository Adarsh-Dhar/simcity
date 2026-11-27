// Integration tests for Satellite_City creation and transfers. Requirements: 26.1-26.9
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from "vitest"
import { FIRST_REGION_CAPITAL_LEVEL, STORAGE, THEMED_REGIONS } from "../../game/config"
import { createInitialCity } from "../../game/engine"
import { createCity, loadCity } from "../cities"
import { resetConfigCache } from "../config"
import { closePool, query } from "../db"
import { createSatellite, getSatellite, transferBetweenCities } from "../satellite"

const databaseUrl = inject("databaseUrl") || process.env.TEST_DATABASE_URL || ""
const T0 = 1_700_000_000_000
const theme = THEMED_REGIONS.find((r) => r.id === "forest")!.id

describe.skipIf(!databaseUrl)("Satellite_City (database)", () => {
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

  async function setup(level: number) {
    const n = `${Date.now()}-${seq++}`
    const acct = await query<{ id: string }>(
      "INSERT INTO accounts (username, email, password_hash) VALUES ($1, $2, 'x') RETURNING id",
      [`sat-${n}`, `sat-${n}@example.com`],
    )
    accountId = acct.rows[0].id
    const base = createInitialCity(`sat-${n}`, T0)
    const created = await createCity(accountId, { ...base, level, inventory: { ...base.inventory, timber: 20, stone: 5 } })
    if (!created.ok) throw new Error("city not created")
  }
  beforeEach(() => setup(FIRST_REGION_CAPITAL_LEVEL))

  let k = 0
  const transfer = (over: Record<string, unknown> = {}) =>
    transferBetweenCities({
      accountId,
      direction: "to_satellite",
      items: { timber: 5 },
      cityVersion: 0,
      idempotencyKey: `key-${Date.now()}-${k++}`,
      requestHash: `h-${k}`,
      clock: () => T0 + 1000,
      ...over,
    } as Parameters<typeof transferBetweenCities>[0])

  it("rejects creation below the unlock level and creates nothing", async () => {
    await setup(FIRST_REGION_CAPITAL_LEVEL - 1)
    expect(await createSatellite(accountId, theme, () => T0)).toMatchObject({ ok: false, error: "forbidden" })
    expect((await getSatellite(accountId)).satellite).toBeNull()
  })

  it("creates one satellite per region; a locked second region is rejected, leaving the first unchanged", async () => {
    const first = await createSatellite(accountId, theme, () => T0)
    expect(first).toMatchObject({ ok: true })
    expect(await createSatellite(accountId, theme, () => T0 + 5)).toMatchObject({ ok: false, error: "limit_exceeded" })
    expect(await createSatellite(accountId, THEMED_REGIONS.find((r) => r.id === "desert")!.id, () => T0 + 5)).toMatchObject({ ok: false, error: "forbidden", fields: { region: "region_locked" } })
    const got = await getSatellite(accountId, () => T0)
    expect(got.satellite?.theme).toBe(theme)
    expect(await createSatellite(accountId, "bogus", () => T0)).toMatchObject({ ok: false })
  })

  it("transfers atomically, writes ledger entries for both cities and replays the key", async () => {
    await createSatellite(accountId, theme, () => T0)
    const key = "replay-key-1"
    const r = await transfer({ idempotencyKey: key, requestHash: "same" })
    if (!r.ok) throw new Error(`rejected: ${r.error}`)
    expect(r.body.city.inventory.timber).toBe(15)
    expect(r.body.satellite.inventory.timber).toBe(5)
    expect(r.body.cityVersion).toBe(1)
    const again = await transfer({ idempotencyKey: key, requestHash: "same", cityVersion: 0 })
    expect(again).toMatchObject({ ok: true, replayed: true })
    const loaded = await loadCity(accountId)
    expect(loaded.ok && loaded.city.state.inventory.timber).toBe(15)
    const ledger = await query<{ n: string }>("SELECT count(*)::text AS n FROM ledger_entries WHERE reason = 'satellite_transfer_to_satellite' AND account_id = $1", [accountId])
    expect(Number(ledger.rows[0].n)).toBe(2)
    const back = await transfer({ direction: "to_main", items: { timber: 5 }, cityVersion: 1 })
    expect(back).toMatchObject({ ok: true })
    const l2 = await loadCity(accountId)
    expect(l2.ok && l2.city.state.inventory.timber).toBe(20)
  })

  it("rejects invalid, insufficient and storage_full transfers without changing either city", async () => {
    await createSatellite(accountId, theme, () => T0)
    const snapshot = async () => {
      const m = await query("SELECT version, state FROM cities WHERE account_id = $1", [accountId])
      const s = await query("SELECT version, state FROM satellite_cities WHERE account_id = $1", [accountId])
      return JSON.stringify([m.rows[0], s.rows[0]])
    }
    const before = await snapshot()
    expect(await transfer({ items: { timber: 0 } })).toMatchObject({ ok: false, error: "invalid_request" })
    expect(await transfer({ items: { timber: 1.5 } })).toMatchObject({ ok: false, error: "invalid_request" })
    expect(await transfer({ items: { timber: 21 } })).toMatchObject({ ok: false, error: "insufficient_input" })
    expect(await transfer({ cityVersion: 9 })).toMatchObject({ ok: false, error: "version_conflict" })
    // Fill the satellite so only 2 units fit.
    const s = await query<{ state: { inventory: Record<string, number> } }>("SELECT state FROM satellite_cities WHERE account_id = $1", [accountId])
    const st = s.rows[0].state
    st.inventory.stone = STORAGE.startingCapacity - 2
    await query("UPDATE satellite_cities SET state = $1::jsonb WHERE account_id = $2", [JSON.stringify(st), accountId])
    const filled = await snapshot()
    expect(await transfer({ items: { timber: 3 } })).toMatchObject({ ok: false, error: "storage_full" })
    expect(await snapshot()).toBe(filled)
    expect(before).not.toBe(filled)
  })

  it("settles each city from its own last settlement time", async () => {
    await createSatellite(accountId, theme, () => T0 + 500)
    const r = await transfer({ clock: () => T0 + 60_000 })
    expect(r.ok).toBe(true)
    const m = await query<{ t: string }>("SELECT (extract(epoch from last_settled_at) * 1000)::bigint::text AS t FROM cities WHERE account_id = $1", [accountId])
    const s = await query<{ t: string }>("SELECT (extract(epoch from last_settled_at) * 1000)::bigint::text AS t FROM satellite_cities WHERE account_id = $1", [accountId])
    expect(Number(m.rows[0].t)).toBe(T0 + 60_000)
    expect(Number(s.rows[0].t)).toBe(T0 + 60_000)
    // A read-only satellite load settles in memory without persisting it.
    await getSatellite(accountId, () => T0 + 999_999)
    const s2 = await query<{ t: string }>("SELECT (extract(epoch from last_settled_at) * 1000)::bigint::text AS t FROM satellite_cities WHERE account_id = $1", [accountId])
    expect(Number(s2.rows[0].t)).toBe(T0 + 60_000)
  })

  it("returns not_found when there is no satellite", async () => {
    expect(await transfer()).toMatchObject({ ok: false, error: "not_found" })
  })
})
