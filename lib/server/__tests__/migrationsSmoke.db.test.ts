import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { randomUUID } from "node:crypto"
import { Client } from "pg"
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
import { MigrationError, isSchemaCurrent, listMigrationNames, runMigrations } from "../migrate"

/**
 * Req 28.2, 28.3, 28.5, 28.6: migrations on an empty database and on a
 * previous-release snapshot, failing-migration rollback, and a post-build
 * smoke test (register, one read per major panel, /api/health).
 * Each test uses its own scratch database, so the shared test database is untouched.
 */
const baseUrl = inject("databaseUrl") || process.env.TEST_DATABASE_URL || ""
const MIGRATIONS_DIR = path.join(process.cwd(), "migrations")

function urlFor(dbName: string): string {
  const u = new URL(baseUrl)
  u.pathname = `/${dbName}`
  return u.toString()
}

async function admin<T>(fn: (c: Client) => Promise<T>, dbUrl = baseUrl): Promise<T> {
  const c = new Client({ connectionString: dbUrl })
  await c.connect()
  try {
    return await fn(c)
  } finally {
    await c.end()
  }
}

const created: string[] = []
async function scratchDb(): Promise<string> {
  const name = `mig_${randomUUID().replace(/-/g, "").slice(0, 16)}`
  await admin((c) => c.query(`CREATE DATABASE ${name}`))
  created.push(name)
  return urlFor(name)
}

async function tableCounts(url: string): Promise<Record<string, number>> {
  return admin(async (c) => {
    const t = await c.query<{ tablename: string }>("SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> 'pgmigrations'")
    const out: Record<string, number> = {}
    for (const { tablename } of t.rows) out[tablename] = Number((await c.query(`SELECT count(*) FROM "${tablename}"`)).rows[0].count)
    return out
  }, url)
}

function tmpDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), "mig-fixture-"))
}

describe.skipIf(!baseUrl)("migrations and smoke (DB)", () => {
  const dirs: string[] = []
  afterAll(async () => {
    for (const d of dirs) fs.rmSync(d, { recursive: true, force: true })
    await admin(async (c) => {
      for (const n of created) await c.query(`DROP DATABASE IF EXISTS ${n} WITH (FORCE)`)
    })
  })

  it("applies every migration to an empty database and reports the schema as current", async () => {
    const url = await scratchDb()
    const applied = await runMigrations({ databaseUrl: url, dir: MIGRATIONS_DIR })
    expect(applied).toEqual(listMigrationNames(MIGRATIONS_DIR))
    const current = await admin((c) => isSchemaCurrent((sql) => c.query(sql)), url)
    expect(current).toBe(true)
    // Re-running is a no-op.
    expect(await runMigrations({ databaseUrl: url, dir: MIGRATIONS_DIR })).toEqual([])
  })

  it("upgrades a previous-release snapshot without losing rows", async () => {
    const all = listMigrationNames(MIGRATIONS_DIR)
    const previous = all.slice(0, Math.max(1, all.length - 3))
    const snapDir = tmpDir()
    dirs.push(snapDir)
    for (const n of previous) fs.copyFileSync(path.join(MIGRATIONS_DIR, `${n}.sql`), path.join(snapDir, `${n}.sql`))

    const url = await scratchDb()
    await runMigrations({ databaseUrl: url, dir: snapDir })
    expect(await admin((c) => isSchemaCurrent((sql) => c.query(sql)), url)).toBe(false)

    await admin(async (c) => {
      for (let i = 0; i < 3; i++) {
        const a = await c.query<{ id: string }>(
          "INSERT INTO accounts (username, email, password_hash) VALUES ($1, $2, 'hash') RETURNING id",
          [`snap_user_${i}`, `snap${i}@example.com`],
        )
        await c.query("INSERT INTO sessions (account_id, token_hash, expires_at) VALUES ($1, $2, now() + interval '1 day')", [a.rows[0].id, `tok${i}`])
      }
    }, url)
    const before = await tableCounts(url)
    expect(before.accounts).toBe(3)

    const applied = await runMigrations({ databaseUrl: url, dir: MIGRATIONS_DIR })
    expect(applied).toEqual(all.filter((n) => !previous.includes(n)))
    const after = await tableCounts(url)
    for (const [table, count] of Object.entries(before)) expect(after[table]).toBe(count)
    expect(await admin((c) => isSchemaCurrent((sql) => c.query(sql)), url)).toBe(true)
  })

  it("rolls back a failing migration, names the failing step, and keeps earlier ones applied", async () => {
    const dir = tmpDir()
    dirs.push(dir)
    fs.writeFileSync(path.join(dir, "0001_good.sql"), "-- Up Migration\nCREATE TABLE good_t (id int);\n")
    fs.writeFileSync(
      path.join(dir, "0002_bad.sql"),
      "-- Up Migration\nCREATE TABLE half_t (id int);\nINSERT INTO no_such_table VALUES (1);\n",
    )
    const url = await scratchDb()
    let err: unknown
    try {
      await runMigrations({ databaseUrl: url, dir })
    } catch (e) {
      err = e
    }
    expect(err).toBeInstanceOf(MigrationError)
    expect((err as MigrationError).version).toBe("0002_bad")
    expect((err as MigrationError).rolledBack).toBe(true)
    await admin(async (c) => {
      const tables = (await c.query<{ tablename: string }>("SELECT tablename FROM pg_tables WHERE schemaname = 'public'")).rows.map((r) => r.tablename)
      expect(tables).toContain("good_t")
      expect(tables).not.toContain("half_t")
      const recorded = (await c.query<{ name: string }>("SELECT name FROM pgmigrations")).rows.map((r) => r.name)
      expect(recorded).toEqual(["0001_good"])
      expect(await isSchemaCurrent((sql) => c.query(sql), dir)).toBe(false)
    }, url)
  })

  describe("post-build smoke", () => {
    let dbUrl = ""
    let db: typeof import("@/lib/server/db")
    let prevEnv: Record<string, string | undefined>

    beforeAll(async () => {
      dbUrl = await scratchDb()
      await runMigrations({ databaseUrl: dbUrl, dir: MIGRATIONS_DIR })
      prevEnv = { DATABASE_URL: process.env.DATABASE_URL, SESSION_SIGNING_KEY: process.env.SESSION_SIGNING_KEY }
      process.env.DATABASE_URL = dbUrl
      process.env.SESSION_SIGNING_KEY = "x".repeat(40)
      db = await import("@/lib/server/db")
      await db.closePool() // drop any pool created against another URL
    })
    afterAll(async () => {
      await db?.closePool()
      for (const [k, v] of Object.entries(prevEnv ?? {})) {
        if (v === undefined) delete process.env[k]
        else process.env[k] = v
      }
    })

    it("registers, reads each major panel, and /api/health is ok then 503 when schema is outdated", async () => {
      const { GET: health } = await import("@/app/api/health/route")
      const { POST: register } = await import("@/app/api/auth/register/route")
      const { GET: cityGet } = await import("@/app/api/city/route")
      const { GET: orders } = await import("@/app/api/market/orders/route")
      const { GET: contracts } = await import("@/app/api/contracts/route")
      const { GET: friends } = await import("@/app/api/friends/route")
      const { GET: cityWars } = await import("@/app/api/city-wars/route")
      const { GET: board } = await import("@/app/api/leaderboards/[metric]/route")

      const h1 = await health(new Request("http://localhost/api/health"))
      expect(h1.status).toBe(200)

      const reg = await register(
        new Request("http://localhost/api/auth/register", {
          method: "POST",
          headers: { "content-type": "application/json", origin: "http://localhost", "x-forwarded-for": "10.9.9.9" },
          body: JSON.stringify({ username: "smoke_user", email: "smoke@example.com", password: "correct-horse-1" }),
        }),
      )
      expect(reg.status).toBe(201)
      const { POST: login } = await import("@/app/api/auth/login/route")
      const lg = await login(
        new Request("http://localhost/api/auth/login", {
          method: "POST",
          headers: { "content-type": "application/json", origin: "http://localhost", "x-forwarded-for": "10.9.9.9" },
          body: JSON.stringify({ identifier: "smoke_user", password: "correct-horse-1" }),
        }),
      )
      expect(lg.status).toBe(200)
      const cookie = (lg.headers.get("set-cookie") ?? "").split(";")[0]
      expect(cookie).not.toBe("")
      const get = (p: string) => new Request(`http://localhost${p}`, { headers: { cookie, origin: "http://localhost", "x-forwarded-for": "10.9.9.9" } })

      const city = await cityGet(get("/api/city"))
      expect(city.status).toBe(200)
      expect(((await city.json()) as { city?: unknown }).city).toBeTruthy()
      expect((await orders(get("/api/market/orders"))).status).toBe(200)
      expect((await contracts(get("/api/contracts"))).status).toBe(200)
      expect((await friends(get("/api/friends"))).status).toBe(200)
      // A new account has no Club, so City Wars answers with a controlled 4xx rather than a 5xx.
      expect([200, 404]).toContain((await cityWars(get("/api/city-wars"))).status)
      expect((await board(get("/api/leaderboards/population"), { params: Promise.resolve({ metric: "population" }) })).status).toBe(200)

      // Schema version no longer current: health must fail (Req 28.4).
      await db.query("DELETE FROM pgmigrations WHERE name = (SELECT max(name) FROM pgmigrations)")
      const h2 = await health(new Request("http://localhost/api/health"))
      expect(h2.status).toBe(503)
      expect(((await h2.json()) as { status: string }).status).toBe("schema_outdated")
    })
  })
})
