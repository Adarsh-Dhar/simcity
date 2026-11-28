// Task 13.6: migration integration tests (chain in lib/accounts.ts and lib/server/saveMigration.ts).
// **Validates: Requirements 2.4, 3.10, 3.11, 6.9, 6.10, 14.10**
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
import { ALL_MIGRATION_STEPS, MIGRATION_CHAIN_ORDER, migrateCity, runMigrationChain } from "../../accounts"
import { createInitialCity } from "../../game/engine"
import { RETIRED_REGION_MAP } from "../../game/regions.catalogue"
import type { CityState, TrainState } from "../../game/types"

const databaseUrl = inject("databaseUrl") || process.env.TEST_DATABASE_URL || ""
const retiredWithTarget = Object.entries(RETIRED_REGION_MAP).find(([, v]) => v !== null)

/** A legacy v5 city: trains, Future District Neo Credits and a retired (custom) region. */
function legacyV5(): CityState {
  const train = { id: "t1", level: 3 } as unknown as TrainState
  return {
    ...createInitialCity("c", 1000),
    schemaVersion: 5,
    satelliteTheme: retiredWithTarget?.[0],
    neoCredits: 40,
    rail: { lines: { l1: { trains: [train] } } },
  } as unknown as CityState
}

describe("migration chain from a legacy v5 save (pure)", () => {
  it("runs every step in order, converts permanent VIP points and logs each conversion", () => {
    const r = migrateCity({ city: legacyV5(), v: 5 }, { now: 5000, permanentVipPoints: 1000 })
    const city = r.saved.city
    expect(city.railMigratedAt).toBe(5000)
    expect(city.omegaMigratedAt).toBe(5000)
    expect(city.vipMigratedAt).toBe(5000)
    expect(city.omega?.neoSimoleons).toBe(40)
    expect(city.massTransit?.railTokens).toBeGreaterThan(0)
    const order = (r.changeLog ?? []).map((e) => ALL_MIGRATION_STEPS.indexOf(e.step))
    expect(order.every((i) => i >= 0)).toBe(true)
    expect(order).toEqual([...order].sort((a, b) => a - b))
    const steps = new Set((r.changeLog ?? []).map((e) => e.step))
    for (const s of ["train", "future_district", "vip"] as const) expect(steps.has(s)).toBe(true)
  })

  it("re-running on the migrated city changes nothing and logs nothing", () => {
    const first = migrateCity({ city: legacyV5(), v: 5 }, { now: 5000, permanentVipPoints: 1000 })
    const again = runMigrationChain(first.saved.city, { now: 9000, permanentVipPoints: 1000 })
    expect(again.ok && again.city).toBe(first.saved.city)
    expect(again.ok && again.log).toEqual([])
  })

  it("a failing step produces no partial result", () => {
    const bad = legacyV5()
    ;(bad.rail!.lines.l1.trains[0] as { level: number }).level = -1
    const snapshot = JSON.stringify(bad)
    expect(() => migrateCity({ city: bad, v: 5 }, { now: 5000, permanentVipPoints: 1000 })).toThrow(/train migration failed/)
    expect(JSON.stringify(bad)).toBe(snapshot)
  })
})

describe.skipIf(!databaseUrl)("migrateStoredCity (DB)", { timeout: 30_000 }, () => {
  let db: typeof import("../db")
  let n = 0

  beforeAll(async () => {
    process.env.DATABASE_URL = databaseUrl
    process.env.SESSION_SIGNING_KEY = "x".repeat(40)
    const { resetConfigCache } = await import("../config")
    resetConfigCache()
    db = await import("../db")
  })
  afterAll(async () => {
    await db?.closePool()
  })

  /** Registers an account, stores `state` as its City, and optionally grants permanent VIP points. */
  async function accountWith(state: CityState, vipPoints = 0) {
    const { registerAccount } = await import("../accounts")
    const { loadCity, updateCity } = await import("../cities")
    const id = ++n + (Date.now() % 100000)
    const reg = await registerAccount(`mc_${id}`, `mc_${id}@example.com`, "correct-horse-1")
    if (!reg.ok) throw new Error("register failed")
    const loaded = await loadCity(reg.accountId)
    if (!loaded.ok) throw new Error("no city")
    const updated = await updateCity(reg.accountId, state, loaded.city.version)
    if (!updated.ok) throw new Error("seed failed")
    if (vipPoints > 0) await db.query("INSERT INTO vip_points (account_id, points) VALUES ($1, $2)", [reg.accountId, vipPoints])
    return { accountId: reg.accountId, version: updated.city.version }
  }
  const conversionAudits = async (accountId: string) =>
    (await db.query("SELECT details FROM audit_log WHERE account_id = $1 AND event_type = 'save_migration_conversion' ORDER BY id", [accountId])).rows
  const storedCity = async (accountId: string) => {
    const { loadCity } = await import("../cities")
    const r = await loadCity(accountId)
    if (!r.ok) throw new Error("no city")
    return r.city
  }

  it("migrates the stored City, writes one audit row per conversion, and is idempotent", async () => {
    const { migrateStoredCity } = await import("../saveMigration")
    const { accountId, version } = await accountWith(legacyV5(), 1000)

    const first = await migrateStoredCity(accountId, () => 5000)
    expect(first.kind).toBe("migrated")
    if (first.kind !== "migrated") return
    expect(first.cityVersion).toBe(version + 1)
    expect(first.city.railMigratedAt).toBe(5000)
    expect(first.city.omegaMigratedAt).toBe(5000)
    expect(first.city.vipMigratedAt).toBe(5000)
    expect(first.city.omega?.neoSimoleons).toBe(40)

    const audits = await conversionAudits(accountId)
    expect(audits).toHaveLength(first.conversions)
    expect(first.conversions).toBeGreaterThan(0)
    const steps = audits.map((a: any) => MIGRATION_CHAIN_ORDER.indexOf(a.details.step))
    expect(steps.every((i: number) => i >= 0)).toBe(true)
    expect(steps).toEqual([...steps].sort((a: number, b: number) => a - b))

    const second = await migrateStoredCity(accountId, () => 9000)
    expect(second.kind).toBe("already_migrated")
    expect((await storedCity(accountId)).version).toBe(version + 1)
    expect(await conversionAudits(accountId)).toHaveLength(audits.length)
  })

  it("leaves the City and audit trail unchanged when a step fails", async () => {
    const { migrateStoredCity } = await import("../saveMigration")
    const bad = legacyV5()
    ;(bad.rail!.lines.l1.trains[0] as { level: number }).level = -1
    const { accountId, version } = await accountWith(bad, 500)
    const before = JSON.stringify((await storedCity(accountId)).state)

    const r = await migrateStoredCity(accountId, () => 5000)
    expect(r).toMatchObject({ kind: "failed", step: "train" })

    const after = await storedCity(accountId)
    expect(after.version).toBe(version)
    expect(JSON.stringify(after.state)).toBe(before)
    expect(await conversionAudits(accountId)).toHaveLength(0)
  })

  it("migrateLocalSave audits one conversion row per Change_Log entry", async () => {
    const { migrateLocalSave, prepareLocalSave } = await import("../saveMigration")
    const { registerAccount } = await import("../accounts")
    const id = ++n + (Date.now() % 100000)
    const reg = await registerAccount(`ml_${id}`, `ml_${id}@example.com`, "correct-horse-1")
    if (!reg.ok) throw new Error("register failed")
    const save = { v: 5, city: legacyV5() as unknown as Record<string, unknown> }
    const prepared = prepareLocalSave(save, 5000)
    expect(prepared.ok).toBe(true)
    if (!prepared.ok) return

    const r = await migrateLocalSave(reg.accountId, save, () => 5000)
    expect(r.kind).toBe("migrated")
    const audits = await conversionAudits(reg.accountId)
    expect(audits).toHaveLength(prepared.changeLog.length)
    expect(audits.length).toBeGreaterThan(0)

    const again = await migrateLocalSave(reg.accountId, save, () => 6000)
    expect(again.kind).toBe("city_exists")
    expect(await conversionAudits(reg.accountId)).toHaveLength(audits.length)
  })
})
