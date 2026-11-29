// Task 6.1: save migration endpoint.
// **Validates: Requirements 12.3, 12.4, 12.5, 12.6, 12.7, 12.8, 12.10, 32.5**
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
import { SAVE_VERSION } from "../../accounts"
import { MAX_LEVEL } from "../../game/config"
import { createInitialCity } from "../../game/engine"
import { prepareLocalSave } from "../saveMigration"

const databaseUrl = inject("databaseUrl") || process.env.TEST_DATABASE_URL || ""
const ORIGIN = "http://localhost"

describe("prepareLocalSave", () => {
  const base = () => ({ ...createInitialCity("c", 1000), schemaVersion: 5 }) as unknown as Record<string, unknown>

  it("strips dev grant, unknown flags and caps values", () => {
    const city = base() as any
    city.simoleons = 10_000_000 + 500
    for (const k of Object.keys(city.inventory)) city.inventory[k] = 10_000
    city.cityCash = 5_000_000_000
    city.level = 999
    city.specialItems = { shovel: 500, plot_marker: 0, key: 0, blueprint: 0 }
    city.grantCoins = true
    const r = prepareLocalSave({ v: 5, city }, 5000)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.city.simoleons).toBe(500)
    expect(r.city.cityCash).toBe(999_999_999)
    expect(r.city.level).toBe(MAX_LEVEL)
    expect(r.city.specialItems.shovel).toBe(99)
    expect("grantCoins" in r.city).toBe(false)
  })

  it("rejects bad shape and newer versions", () => {
    expect(prepareLocalSave({ v: 5, city: { buildings: [] } }, 0)).toMatchObject({ ok: false, error: "invalid_save" })
    expect(prepareLocalSave({ v: SAVE_VERSION + 1, city: base() }, 0)).toMatchObject({ ok: false, error: "newer_version" })
    const bad = base() as any
    bad.buildings = [{ id: "b", type: "nope", x: 1, y: 1 }]
    expect(prepareLocalSave({ v: 5, city: bad }, 0)).toMatchObject({ ok: false, error: "invalid_save" })
  })

  it("accepts a v6 save, upgrades it and runs the manual-production migration once", () => {
    const city = base() as any
    city.buildings = [{ id: "b", type: "brickworks", x: 1, y: 1, autoRun: true, jobs: [] }]
    // A v6 save predates the marker createInitialCity now stamps for new cities.
    delete city.manualProductionMigratedAt
    const r = prepareLocalSave({ v: 6, city }, 0)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.city.schemaVersion).toBe(SAVE_VERSION)
    expect(r.city.buildings[0].autoRun).toBe(false)
    expect(r.city.manualProductionMigratedAt).toBe(0)
    expect(r.changeLog.some((e) => e.step === "manual_production")).toBe(true)
  })
})

describe.skipIf(!databaseUrl)("POST /api/city/migrate (DB)", () => {
  let migrate: typeof import("../../../app/api/city/migrate/route").POST
  let db: typeof import("../db")
  let n = 0

  beforeAll(async () => {
    process.env.DATABASE_URL = databaseUrl
    process.env.SESSION_SIGNING_KEY = "x".repeat(40)
    const { resetConfigCache } = await import("../config")
    resetConfigCache()
    db = await import("../db")
    migrate = (await import("../../../app/api/city/migrate/route")).POST
  })
  afterAll(async () => {
    await db?.closePool()
  })

  async function newAccount() {
    const { registerAccount } = await import("../accounts")
    const { createSession, SESSION_COOKIE } = await import("../auth")
    const id = ++n + Date.now() % 100000
    const reg = await registerAccount(`mig_${id}`, `mig_${id}@example.com`, "correct-horse-1")
    if (!reg.ok) throw new Error("register failed")
    const { token } = await createSession(reg.accountId)
    return { accountId: reg.accountId, cookie: `${SESSION_COOKIE}=${token}` }
  }
  const call = (cookie: string, body: unknown) =>
    migrate(
      new Request(`${ORIGIN}/api/city/migrate`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: ORIGIN, cookie, "x-forwarded-for": `10.9.0.${++n % 250}` },
        body: JSON.stringify(body),
      }),
    )
  const save = () => ({ save: { v: 5, city: { ...createInitialCity("local", 1000), simoleons: 4242, schemaVersion: 5 } } })
  const auditRows = async (accountId: string) =>
    (await db.query("SELECT details FROM audit_log WHERE account_id = $1 AND event_type = 'save_migration' ORDER BY id", [accountId])).rows

  it("replaces an unmodified City once, then rejects with city_exists", async () => {
    const { accountId, cookie } = await newAccount()
    const ok = await call(cookie, save())
    expect(ok.status).toBe(200)
    const body = (await ok.json()) as any
    expect(body.city.simoleons).toBe(4242)
    expect(body.cityVersion).toBe(1)
    const again = await call(cookie, save())
    expect(again.status).toBe(409)
    expect(((await again.json()) as any).error).toBe("city_exists")
    const rows = await auditRows(accountId)
    expect(rows.map((r: any) => r.details.outcome)).toEqual(["success", "failure"])
  })

  it("invalid_save leaves the City unchanged and audits the failure", async () => {
    const { accountId, cookie } = await newAccount()
    const res = await call(cookie, { save: { v: 5, city: { buildings: [] } } })
    expect(res.status).toBe(400)
    expect(((await res.json()) as any).error).toBe("invalid_save")
    const city = (await db.query("SELECT version FROM cities WHERE account_id = $1", [accountId])).rows[0]
    expect(city.version).toBe(0)
    expect((await auditRows(accountId))[0].details.outcome).toBe("failure")
    const newer = await call(cookie, { save: { v: SAVE_VERSION + 1, city: {} } })
    expect(((await newer.json()) as any).error).toBe("newer_version")
  })

  it("rejects a cross-origin request", async () => {
    const { cookie } = await newAccount()
    const res = await migrate(
      new Request(`${ORIGIN}/api/city/migrate`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: "http://evil.example", cookie },
        body: JSON.stringify(save()),
      }),
    )
    expect(res.status).toBe(403)
  })
})
