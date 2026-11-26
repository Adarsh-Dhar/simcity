// Integration tests for Region assignment and change.
// Requirements: 19.1, 19.2, 19.6, 19.7
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
import { MARKET } from "../../game/config"
import { REGION_CHANGE_COOLDOWN_MS } from "../../game/regions"
import { registerAccount } from "../accounts"
import { loadCity } from "../cities"
import { resetConfigCache } from "../config"
import { closePool, query } from "../db"
import { changeRegion, getRegionMap } from "../regions"

const databaseUrl = inject("databaseUrl") || process.env.TEST_DATABASE_URL || ""
const DAY = 24 * 60 * 60 * 1000

let seq = 0
async function register(): Promise<string> {
  const n = `${Date.now().toString(36)}${seq++}`
  const r = await registerAccount(`rg${n}`.slice(0, 16), `rg${n}@example.com`, "correct-horse-battery")
  if (!r.ok) throw new Error(`register failed: ${r.error}`)
  return r.accountId
}
const newRegion = async (cityCount: number) =>
  (await query<{ id: string }>("INSERT INTO regions (city_count) VALUES ($1) RETURNING id", [cityCount])).rows[0].id
const countOf = async (id: string) => (await query<{ city_count: number }>("SELECT city_count FROM regions WHERE id = $1", [id])).rows[0].city_count
const regionOf = async (accountId: string) => {
  const l = await loadCity(accountId)
  if (!l.ok) throw new Error("no city")
  return l.city
}

describe.skipIf(!databaseUrl)("Regions (database)", () => {
  beforeAll(() => {
    process.env.DATABASE_URL = databaseUrl
    process.env.SESSION_SIGNING_KEY ??= "test-signing-key-test-signing-key-0123456789"
    resetConfigCache()
  })
  afterAll(async () => {
    await closePool()
  })

  it("assigns a new City to a Region and counts it before registration returns (19.1)", async () => {
    const accountId = await register()
    const city = await regionOf(accountId)
    expect(city.regionId).not.toBeNull()
    const count = await countOf(city.regionId!)
    expect(count).toBeGreaterThanOrEqual(1)
    expect(count).toBeLessThanOrEqual(MARKET.regionMaxCities)
  })

  it("creates a new Region when every Region is full (19.2)", async () => {
    await query("UPDATE regions SET city_count = $1", [MARKET.regionMaxCities])
    // Other test files may register concurrently, so only the Regions filled here are excluded.
    const filled = (await query<{ id: string }>("SELECT id FROM regions WHERE city_count >= $1", [MARKET.regionMaxCities])).rows.map((r) => r.id)
    const accountId = await register()
    const city = await regionOf(accountId)
    expect(filled).not.toContain(city.regionId)
    const count = await countOf(city.regionId!)
    expect(count).toBeGreaterThanOrEqual(1)
    expect(count).toBeLessThanOrEqual(MARKET.regionMaxCities)
  })

  it("moves a City, then rejects a second change inside the cooldown and leaves it unchanged (19.6, 19.7)", async () => {
    const accountId = await register()
    const from = (await regionOf(accountId)).regionId!
    const target = await newRegion(0)
    const t0 = Date.now()

    const moved = await changeRegion(accountId, target, t0)
    expect(moved).toMatchObject({ ok: true, regionId: target })
    expect(await countOf(target)).toBe(1)
    const other = await newRegion(0)
    const rejected = await changeRegion(accountId, other, t0 + REGION_CHANGE_COOLDOWN_MS - DAY)
    expect(rejected).toMatchObject({ ok: false, error: "region_cooldown" })
    const city = await regionOf(accountId)
    expect(city.regionId).toBe(target)
    expect(Math.abs(city.regionChangedAt!.getTime() - t0)).toBeLessThan(2)
    expect(await countOf(other)).toBe(0)
    expect(from).not.toBe(target)

    const later = await changeRegion(accountId, other, t0 + REGION_CHANGE_COOLDOWN_MS)
    expect(later).toMatchObject({ ok: true, regionId: other })
    expect(await countOf(target)).toBe(0)
    expect(await countOf(other)).toBe(1)
  })

  it("rejects a change to a full Region and leaves the City unchanged (19.7)", async () => {
    const accountId = await register()
    const before = await regionOf(accountId)
    const full = await newRegion(MARKET.regionMaxCities)
    const r = await changeRegion(accountId, full, Date.now())
    expect(r).toMatchObject({ ok: false, error: "region_full" })
    const after = await regionOf(accountId)
    expect(after.regionId).toBe(before.regionId)
    expect(after.regionChangedAt).toBeNull()
    expect(await countOf(full)).toBe(MARKET.regionMaxCities)
  })

  it("lists the Cities of the Player's Region with integer Population", async () => {
    const accountId = await register()
    const target = await newRegion(0)
    await changeRegion(accountId, target, Date.now())
    const map = await getRegionMap(accountId)
    expect(map.ok).toBe(true)
    if (!map.ok) return
    expect(map.region.cities).toHaveLength(1)
    expect(Number.isInteger(map.region.cities[0].population)).toBe(true)
    expect(map.region.nextChangeAt).not.toBeNull()
  })

  it("assigns a Region to a City that has none (pre-Regions City)", async () => {
    const accountId = await register()
    await query("UPDATE cities SET region_id = NULL WHERE account_id = $1", [accountId])
    const map = await getRegionMap(accountId)
    expect(map.ok).toBe(true)
    expect((await regionOf(accountId)).regionId).not.toBeNull()
  })
})
