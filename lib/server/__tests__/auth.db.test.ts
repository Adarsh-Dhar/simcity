// Task 4.4: auth rejection codes, lockout, sessions, token rotation, CSRF/Origin, demo account.
// **Validates: Requirements 4.3, 4.6, 5.2, 5.3, 5.4, 5.5, 5.9, 6.2, 6.5, 6.6, 6.8, 6.10, 6.11**
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"

const databaseUrl = inject("databaseUrl") || process.env.TEST_DATABASE_URL || ""
const ORIGIN = "http://localhost"
const PASSWORD = "correct-horse-1"

describe.skipIf(!databaseUrl)("auth (DB)", () => {
  let register: typeof import("../../../app/api/auth/register/route").POST
  let login: typeof import("../../../app/api/auth/login/route").POST
  let logout: typeof import("../../../app/api/auth/logout/route").POST
  let changePassword: typeof import("../../../app/api/auth/password/route").POST
  let db: typeof import("../db")
  let auth: typeof import("../auth")
  let accounts: typeof import("../accounts")
  let n = 0

  beforeAll(async () => {
    process.env.DATABASE_URL = databaseUrl
    process.env.SESSION_SIGNING_KEY = "x".repeat(40)
    const { resetConfigCache } = await import("../config")
    resetConfigCache()
    db = await import("../db")
    auth = await import("../auth")
    accounts = await import("../accounts")
    register = (await import("../../../app/api/auth/register/route")).POST
    login = (await import("../../../app/api/auth/login/route")).POST
    logout = (await import("../../../app/api/auth/logout/route")).POST
    changePassword = (await import("../../../app/api/auth/password/route")).POST
  })
  afterAll(async () => {
    await db?.closePool()
  })

  const post = (body: unknown, opts: { cookie?: string; origin?: string | null; headers?: Record<string, string> } = {}) => {
    const headers: Record<string, string> = {
      "content-type": "application/json",
      "x-forwarded-for": `10.1.${Math.floor(++n / 250)}.${n % 250}`,
      ...opts.headers,
    }
    if (opts.origin !== null) headers.origin = opts.origin ?? ORIGIN
    if (opts.cookie) headers.cookie = opts.cookie
    return new Request(`${ORIGIN}/api`, { method: "POST", headers, body: JSON.stringify(body) })
  }
  const json = async (r: Response) => (await r.json()) as Record<string, unknown>
  const cookieOf = (r: Response) => (r.headers.get("set-cookie") ?? "").split(";")[0]
  const reg = (username: string, email: string, password = PASSWORD) => register(post({ username, email, password }))
  const sessionCount = async (accountId: string) =>
    Number((await db.query("SELECT count(*) AS c FROM sessions WHERE account_id = $1", [accountId])).rows[0].c)

  describe("registration rejection codes", () => {
    it.each([
      ["too short", "ab"],
      ["too long", "a".repeat(17)],
      ["bad character", "bad-name"],
      ["space", "bad name"],
      ["empty", ""],
    ])("rejects username (%s) with invalid_username", async (_label, username) => {
      const res = await reg(username, "u@example.com")
      expect(res.status).toBe(400)
      expect((await json(res)).error).toBe("invalid_username")
    })

    it.each([["no-at"], ["a@"], ["@b.com"], [`${"a".repeat(250)}@b.co`]])("rejects email %s with invalid_email", async (email) => {
      const res = await reg("valid_name", email)
      expect(res.status).toBe(400)
      expect((await json(res)).error).toBe("invalid_email")
    })

    it.each([["x".repeat(9)], ["x".repeat(129)], [""]])("rejects password of length %#  with invalid_password", async (pw) => {
      const res = await reg("valid_name", "v@example.com", pw)
      expect(res.status).toBe(400)
      expect((await json(res)).error).toBe("invalid_password")
    })

    it("accepts boundary values (3/16 char usernames, 10/128 char passwords)", async () => {
      expect((await reg("abc", "b3@example.com", "x".repeat(10))).status).toBe(201)
      expect((await reg("a".repeat(16), "b16@example.com", "y".repeat(128))).status).toBe(201)
    })

    it("rejects a duplicate username regardless of case with already_exists (409)", async () => {
      expect((await reg("DupUser", "dup1@example.com")).status).toBe(201)
      const res = await reg("dupuser", "dup2@example.com")
      expect(res.status).toBe(409)
      expect((await json(res)).error).toBe("already_exists")
      const rows = await db.query("SELECT 1 FROM accounts WHERE email_lower = 'dup2@example.com'")
      expect(rows.rows).toHaveLength(0)
    })

    it("rejects a duplicate email regardless of case with already_exists (409)", async () => {
      expect((await reg("MailUser1", "Mail@Example.com")).status).toBe(201)
      const res = await reg("MailUser2", "mail@example.COM")
      expect(res.status).toBe(409)
      expect((await json(res)).error).toBe("already_exists")
    })

    it("creates exactly one Account and City for concurrent same-username registrations", async () => {
      const results = await Promise.all(
        ["Racer_1", "racer_1", "RACER_1", "rAcEr_1"].map((u, i) => reg(u, `racer${i}@example.com`)),
      )
      const statuses = results.map((r) => r.status).sort()
      expect(statuses).toEqual([201, 409, 409, 409])
      const acct = await db.query<{ id: string }>("SELECT id FROM accounts WHERE username_lower = 'racer_1'")
      expect(acct.rows).toHaveLength(1)
      const cities = await db.query("SELECT 1 FROM cities WHERE account_id = $1", [acct.rows[0].id])
      expect(cities.rows).toHaveLength(1)
      const orphans = await db.query("SELECT 1 FROM accounts WHERE email_lower LIKE 'racer%@example.com'")
      expect(orphans.rows).toHaveLength(1)
    })
  })

  describe("login lockout (Req 6.11)", () => {
    it("locks after 5 consecutive failures, even for the correct password, with Retry-After", async () => {
      await reg("Lock_1", "lock1@example.com")
      for (let i = 0; i < 5; i++) {
        const res = await login(post({ identifier: "lock_1", password: "wrong-password-1" }))
        expect(res.status).toBe(401)
        expect((await json(res)).error).toBe("invalid_credentials")
      }
      const locked = await login(post({ identifier: "lock_1", password: PASSWORD }))
      expect(locked.status).toBe(429)
      expect((await json(locked)).error).toBe("rate_limited")
      const retry = Number(locked.headers.get("retry-after"))
      expect(retry).toBeGreaterThan(0)
      expect(retry).toBeLessThanOrEqual(900)
      expect(locked.headers.get("set-cookie")).toBeNull()
    })

    it("does not lock after 4 failures and a success clears the count", async () => {
      await reg("Lock_2", "lock2@example.com")
      for (let i = 0; i < 4; i++) await login(post({ identifier: "lock_2", password: "wrong-password-1" }))
      expect((await login(post({ identifier: "lock_2", password: PASSWORD }))).status).toBe(200)
      for (let i = 0; i < 4; i++) await login(post({ identifier: "lock_2", password: "wrong-password-1" }))
      expect((await login(post({ identifier: "lock_2", password: PASSWORD }))).status).toBe(200)
    })

    it("unlocks once the failures are older than 15 minutes", async () => {
      await reg("Lock_3", "lock3@example.com")
      for (let i = 0; i < 5; i++) await login(post({ identifier: "lock_3", password: "wrong-password-1" }))
      expect((await login(post({ identifier: "lock_3", password: PASSWORD }))).status).toBe(429)
      await db.query(
        "UPDATE login_attempts SET attempted_at = now() - interval '16 minutes' WHERE username_lower = 'lock_3'",
      )
      expect((await login(post({ identifier: "lock_3", password: PASSWORD }))).status).toBe(200)
    })

    it("returns the same result for an unknown user and a wrong password (Req 6.2)", async () => {
      await reg("Same_1", "same1@example.com")
      const wrong = await login(post({ identifier: "same_1", password: "wrong-password-1" }))
      const unknown = await login(post({ identifier: "nobody_here", password: "wrong-password-1" }))
      expect(unknown.status).toBe(wrong.status)
      expect(await json(unknown)).toEqual(await json(wrong))
    })
  })

  describe("sessions (Req 6.5, 6.6, 6.8)", () => {
    it("stores only a hash of the token and verifies a fresh token", async () => {
      const { accountId } = await json(await reg("Sess_1", "sess1@example.com"))
      const { token } = await auth.createSession(accountId as string)
      expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/)
      const rows = await db.query<{ token_hash: string }>("SELECT token_hash FROM sessions WHERE account_id = $1", [accountId])
      expect(rows.rows.map((r) => r.token_hash)).toEqual([auth.hashSessionToken(token)])
      expect(await auth.verifySession(token)).toEqual({ accountId })
    })

    it("expires a Session idle for 30 days and deletes it", async () => {
      const { accountId } = await json(await reg("Sess_2", "sess2@example.com"))
      const { token } = await auth.createSession(accountId as string)
      await db.query(
        "UPDATE sessions SET last_seen_at = now() - interval '30 days 1 minute' WHERE token_hash = $1",
        [auth.hashSessionToken(token)],
      )
      expect(await auth.verifySession(token)).toBeNull()
      expect(await sessionCount(accountId as string)).toBe(0)
    })

    it("keeps a Session idle for just under 30 days and renews its idle window", async () => {
      const { accountId } = await json(await reg("Sess_3", "sess3@example.com"))
      const { token } = await auth.createSession(accountId as string)
      await db.query(
        "UPDATE sessions SET last_seen_at = now() - interval '29 days 23 hours' WHERE token_hash = $1",
        [auth.hashSessionToken(token)],
      )
      expect(await auth.verifySession(token)).toEqual({ accountId })
      const row = await db.query<{ idle: string }>(
        "SELECT EXTRACT(EPOCH FROM (now() - last_seen_at))::text AS idle FROM sessions WHERE token_hash = $1",
        [auth.hashSessionToken(token)],
      )
      expect(Number(row.rows[0].idle)).toBeLessThan(60)
    })

    it("rejects an expired Session at the route with unauthenticated", async () => {
      const { accountId } = await json(await reg("Sess_4", "sess4@example.com"))
      const { token } = await auth.createSession(accountId as string)
      await db.query("UPDATE sessions SET expires_at = now() - interval '1 second' WHERE token_hash = $1", [
        auth.hashSessionToken(token),
      ])
      const res = await logout(post({}, { cookie: `${auth.SESSION_COOKIE}=${token}` }))
      expect(res.status).toBe(401)
      expect((await json(res)).error).toBe("unauthenticated")
    })

    it("rejects malformed and unknown tokens", async () => {
      expect(await auth.verifySession("short")).toBeNull()
      expect(await auth.verifySession("A".repeat(43))).toBeNull()
    })

    it("invalidates the Session on logout (row deleted, token no longer verifies)", async () => {
      await reg("Out_1", "out1@example.com")
      const cookie = cookieOf(await login(post({ identifier: "out_1", password: PASSWORD })))
      const res = await logout(post({}, { cookie }))
      expect(res.status).toBe(200)
      expect(res.headers.get("set-cookie")).toMatch(/Max-Age=0/)
      const token = cookie.split("=")[1]
      expect(await auth.verifySession(token)).toBeNull()
      expect((await logout(post({}, { cookie }))).status).toBe(401)
    })

    it("rotates the token on login: the presented Session is deleted and a new one issued", async () => {
      const { accountId } = await json(await reg("Rot_1", "rot1@example.com"))
      const first = cookieOf(await login(post({ identifier: "rot_1", password: PASSWORD })))
      const second = await login(post({ identifier: "rot_1", password: PASSWORD }, { cookie: first }))
      const secondCookie = cookieOf(second)
      expect(second.status).toBe(200)
      expect(secondCookie).not.toBe(first)
      expect(await auth.verifySession(first.split("=")[1])).toBeNull()
      expect(await auth.verifySession(secondCookie.split("=")[1])).toEqual({ accountId })
    })

    it("a failed login does not delete the presented Session", async () => {
      await reg("Rot_2", "rot2@example.com")
      const cookie = cookieOf(await login(post({ identifier: "rot_2", password: PASSWORD })))
      await login(post({ identifier: "rot_2", password: "wrong-password-1" }, { cookie }))
      expect(await auth.verifySession(cookie.split("=")[1])).not.toBeNull()
    })
  })

  describe("CSRF / Origin (Req 6.10)", () => {
    it.each([
      ["register", () => register],
      ["login", () => login],
      ["logout", () => logout],
      ["password", () => changePassword],
    ])("%s rejects a foreign Origin with 403 forbidden_origin", async (_name, handler) => {
      const res = await handler()(post({}, { origin: "http://evil.example" }))
      expect(res.status).toBe(403)
      expect((await json(res)).error).toBe("forbidden_origin")
    })

    it.each([
      ["register", () => register],
      ["login", () => login],
      ["logout", () => logout],
      ["password", () => changePassword],
    ])("%s rejects a missing Origin with 403 forbidden_origin", async (_name, handler) => {
      const res = await handler()(post({}, { origin: null }))
      expect(res.status).toBe(403)
      expect((await json(res)).error).toBe("forbidden_origin")
    })

    it("does not change state when the Origin is foreign", async () => {
      const res = await register(
        post({ username: "Csrf_1", email: "csrf1@example.com", password: PASSWORD }, { origin: "http://evil.example" }),
      )
      expect(res.status).toBe(403)
      expect((await db.query("SELECT 1 FROM accounts WHERE username_lower = 'csrf_1'")).rows).toHaveLength(0)
    })

    it("a foreign-Origin logout leaves the Session intact", async () => {
      await reg("Csrf_2", "csrf2@example.com")
      const cookie = cookieOf(await login(post({ identifier: "csrf_2", password: PASSWORD })))
      expect((await logout(post({}, { cookie, origin: "http://evil.example" }))).status).toBe(403)
      expect(await auth.verifySession(cookie.split("=")[1])).not.toBeNull()
    })

    it("accepts a request with no Origin when a valid session-bound CSRF token is sent", async () => {
      await reg("Csrf_3", "csrf3@example.com")
      const cookie = cookieOf(await login(post({ identifier: "csrf_3", password: PASSWORD })))
      const csrf = auth.csrfTokenFor(cookie.split("=")[1], "x".repeat(40))
      expect((await logout(post({}, { cookie, origin: null, headers: { [auth.CSRF_HEADER]: "bad" } }))).status).toBe(403)
      expect((await logout(post({}, { cookie, origin: null, headers: { [auth.CSRF_HEADER]: csrf } }))).status).toBe(200)
    })

    it("treats safe methods as always allowed", () => {
      expect(auth.checkCsrf(new Request(`${ORIGIN}/x`, { method: "GET", headers: { origin: "http://evil.example" } }))).toBe(true)
    })
  })

  describe("demo account in production (Req 4.3, 4.6)", () => {
    it("rejects login and registration of demo_account and removes it, leaving no Session", async () => {
      const env = process.env as Record<string, string | undefined>
      const prev = env.NODE_ENV
      try {
        env.NODE_ENV = "development"
        await accounts.applyDemoAccountPolicy()
        const demo = await db.query<{ id: string }>("SELECT id FROM accounts WHERE username_lower = 'demo_account'")
        expect(demo.rows).toHaveLength(1)
        const before = await db.query("SELECT count(*) AS c FROM sessions")

        env.NODE_ENV = "production"
        for (const identifier of ["demo_account", "DEMO_ACCOUNT", "demo_account@demo.invalid"]) {
          const res = await login(post({ identifier, password: "demo-account-dev-only" }))
          expect(res.status).toBe(401)
          expect((await json(res)).error).toBe("invalid_credentials")
          expect(res.headers.get("set-cookie")).toBeNull()
        }
        expect(await db.query("SELECT count(*) AS c FROM sessions")).toEqual(before)

        const regRes = await reg("Demo_Account", "other-demo@example.com")
        expect(regRes.status).toBe(409)
        expect((await json(regRes)).error).toBe("already_exists")

        await accounts.applyDemoAccountPolicy()
        expect((await db.query("SELECT 1 FROM accounts WHERE username_lower = 'demo_account'")).rows).toHaveLength(0)
        expect((await db.query("SELECT 1 FROM cities WHERE account_id = $1", [demo.rows[0].id])).rows).toHaveLength(0)

        env.NODE_ENV = "development"
        await accounts.applyDemoAccountPolicy()
        expect((await db.query("SELECT 1 FROM accounts WHERE username_lower = 'demo_account'")).rows).toHaveLength(1)
        await accounts.applyDemoAccountPolicy() // idempotent
        expect((await db.query("SELECT 1 FROM accounts WHERE username_lower = 'demo_account'")).rows).toHaveLength(1)
      } finally {
        env.NODE_ENV = prev
      }
    })
  })
})
