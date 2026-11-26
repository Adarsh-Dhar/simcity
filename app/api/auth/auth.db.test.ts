import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"

const databaseUrl = inject("databaseUrl") || process.env.TEST_DATABASE_URL || ""

describe.skipIf(!databaseUrl)("auth routes (DB)", () => {
  let register: typeof import("./register/route").POST
  let login: typeof import("./login/route").POST
  let logout: typeof import("./logout/route").POST
  let password: typeof import("./password/route").POST
  let db: typeof import("@/lib/server/db")
  let accounts: typeof import("@/lib/server/accounts")
  let n = 0

  beforeAll(async () => {
    process.env.DATABASE_URL = databaseUrl
    process.env.SESSION_SIGNING_KEY = "x".repeat(40)
    db = await import("@/lib/server/db")
    accounts = await import("@/lib/server/accounts")
    register = (await import("./register/route")).POST
    login = (await import("./login/route")).POST
    logout = (await import("./logout/route")).POST
    password = (await import("./password/route")).POST
  })
  afterAll(async () => {
    await db?.closePool()
  })

  const post = (body: unknown, cookie?: string) =>
    new Request("http://localhost/api", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "http://localhost", "x-forwarded-for": `10.0.0.${++n}`, ...(cookie ? { cookie } : {}) },
      body: JSON.stringify(body),
    })
  const json = async (r: Response) => (await r.json()) as Record<string, unknown>
  const cookieOf = (r: Response) => (r.headers.get("set-cookie") ?? "").split(";")[0]

  it("reports invalid inputs in the order username, email, password, already_exists", async () => {
    expect((await json(await register(post({ username: "a", email: "bad", password: "x" })))).error).toBe("invalid_username")
    expect((await json(await register(post({ username: "okname", email: "bad", password: "x" })))).error).toBe("invalid_email")
    expect((await json(await register(post({ username: "okname", email: "a@b.co", password: "short" })))).error).toBe(
      "invalid_password",
    )
  })

  it("registers with one City and no grants, then logs in, changes password and logs out", async () => {
    const reg = await register(post({ username: "Alice_1", email: "alice@example.com", password: "correct-horse-1" }))
    expect(reg.status).toBe(201)
    const { accountId } = await json(reg)
    const city = await db.query("SELECT version, state FROM cities WHERE account_id = $1", [accountId])
    expect(city.rows).toHaveLength(1)
    const { createInitialCity } = await import("@/lib/game/engine")
    const expected = createInitialCity("x", 0)
    expect(city.rows[0].state.simoleons).toBe(expected.simoleons)
    expect(city.rows[0].state.inventory).toEqual(expected.inventory)

    const dup = await register(post({ username: "ALICE_1", email: "other@example.com", password: "correct-horse-1" }))
    expect((await json(dup)).error).toBe("already_exists")

    const bad = await login(post({ identifier: "alice_1", password: "wrong-password-1" }))
    expect(bad.status).toBe(401)
    const l1 = await login(post({ identifier: "alice_1", password: "correct-horse-1" }))
    const l2 = await login(post({ identifier: "alice@example.com", password: "correct-horse-1" }))
    expect(l1.headers.get("set-cookie")).toMatch(/HttpOnly; Secure; SameSite=Lax/)
    const c1 = cookieOf(l1)
    const c2 = cookieOf(l2)

    const pw = await password(post({ currentPassword: "correct-horse-1", newPassword: "new-password-22" }, c1))
    expect(pw.status).toBe(200)
    expect((await password(post({ currentPassword: "x", newPassword: "new-password-33" }, c2))).status).toBe(401) // c2 was deleted

    const out = await logout(post({}, c1))
    expect(out.headers.get("set-cookie")).toMatch(/Max-Age=0/)
    expect((await logout(post({}, c1))).status).toBe(401)
    expect((await login(post({ identifier: "alice_1", password: "new-password-22" }))).status).toBe(200)
  })

  it("rolls back the Account when City creation fails", async () => {
    await db.query("CREATE OR REPLACE FUNCTION fail_city() RETURNS trigger AS $$ BEGIN RAISE EXCEPTION 'boom'; END $$ LANGUAGE plpgsql")
    await db.query("CREATE TRIGGER fail_city_t BEFORE INSERT ON cities FOR EACH ROW EXECUTE FUNCTION fail_city()")
    try {
      await expect(accounts.registerAccount("Rollback1", "rb@example.com", "correct-horse-1")).rejects.toThrow()
    } finally {
      await db.query("DROP TRIGGER fail_city_t ON cities")
    }
    const rows = await db.query("SELECT 1 FROM accounts WHERE username_lower = 'rollback1'")
    expect(rows.rows).toHaveLength(0)
  })

  it("creates a single Account for concurrent duplicate registrations", async () => {
    const results = await Promise.all(
      [1, 2].map((i) => accounts.registerAccount("Twin_1", `twin${i}@example.com`, "correct-horse-1")),
    )
    expect(results.filter((r) => r.ok)).toHaveLength(1)
    expect(results.find((r) => !r.ok)).toMatchObject({ error: "already_exists" })
  })

  it("seeds demo_account in development and removes and rejects it in production", async () => {
    const env = process.env as Record<string, string | undefined>
    const prev = env.NODE_ENV
    try {
      env.NODE_ENV = "development"
      await accounts.applyDemoAccountPolicy()
      const seeded = await db.query("SELECT 1 FROM accounts WHERE username_lower = 'demo_account'")
      expect(seeded.rows).toHaveLength(1)

      env.NODE_ENV = "production"
      const res = await login(post({ identifier: "demo_account", password: "demo-account-dev-only" }))
      expect(res.status).toBe(401)
      expect(res.headers.get("set-cookie")).toBeNull()
      await accounts.applyDemoAccountPolicy()
      const gone = await db.query("SELECT 1 FROM accounts WHERE username_lower = 'demo_account'")
      expect(gone.rows).toHaveLength(0)
    } finally {
      env.NODE_ENV = prev
    }
  })
})
