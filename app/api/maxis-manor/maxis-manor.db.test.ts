// Route tests for /api/maxis-manor (GET, build). Requirements: 17.5, 17.9, 19.2 to 19.4
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
import {
  MAXIS_MANOR_MAX_COUNT,
  MAXIS_MANOR_REQUIRED_BUILDING,
  MAXIS_MANOR_SIMCASH_COSTS,
  MAXIS_MANOR_UNLOCK_LEVEL,
} from "@/lib/game/maxisManor.catalogue"

const databaseUrl = inject("databaseUrl") || process.env.TEST_DATABASE_URL || ""

type Json = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

describe.skipIf(!databaseUrl)("maxis manor routes (DB)", () => {
  let getManor: typeof import("./route").GET
  let build: typeof import("./build/route").POST
  let db: typeof import("@/lib/server/db")
  let n = 0

  beforeAll(async () => {
    process.env.DATABASE_URL = databaseUrl
    process.env.SESSION_SIGNING_KEY = "x".repeat(40)
    db = await import("@/lib/server/db")
    getManor = (await import("./route")).GET
    build = (await import("./build/route")).POST
  })
  afterAll(async () => {
    await db?.closePool()
  })

  const vuTower = {
    id: "b-vu",
    type: MAXIS_MANOR_REQUIRED_BUILDING,
    x: 0,
    y: 0,
    rotation: 0,
    level: 1,
    status: "active",
    endsAt: null,
    buffer: 0,
    connected: true,
    jobs: [],
  }

  /** Creates an Account with a City and a Session; `patch` is merged into the City JSON. */
  async function account(patch: Json = {}) {
    const [{ createInitialCity }, { createCity }, { createSession }] = await Promise.all([
      import("@/lib/game/engine"),
      import("@/lib/server/cities"),
      import("@/lib/server/auth"),
    ])
    const tag = `${Date.now()}-${n++}`
    const r = await db.query<{ id: string }>(
      "INSERT INTO accounts (username, email, password_hash) VALUES ($1, $2, 'x') RETURNING id",
      [`mm-${tag}`, `mm-${tag}@example.com`],
    )
    const id = r.rows[0].id
    const created = await createCity(id, createInitialCity(`mm-${tag}`, Date.now()))
    if (!created.ok) throw new Error("city not created")
    await db.query("UPDATE cities SET state = state || $2::jsonb WHERE account_id = $1", [id, JSON.stringify(patch)])
    const { token } = await createSession(id)
    return { id, cookie: `mn_session=${token}` }
  }

  const req = (body: unknown, cookie?: string) =>
    new Request("http://localhost/api", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "http://localhost", ...(cookie ? { cookie } : {}) },
      body: JSON.stringify(body),
    })
  const json = async (r: Response) => (await r.json()) as Json
  let keySeq = 0
  const key = () => `mm-route-key-${Date.now()}-${keySeq++}`
  const view = async (a: { cookie: string }) => {
    const res = await getManor(new Request("http://localhost/api/maxis-manor", { headers: { cookie: a.cookie } }))
    expect(res.status).toBe(200)
    return json(res)
  }
  const mutate = async (a: { cookie: string }, extra: Json = {}, idem = key()) => {
    const v = await view(a)
    return build(req({ cityVersion: v.cityVersion, idempotencyKey: idem, ...extra }, a.cookie))
  }
  const unlocked = {
    level: MAXIS_MANOR_UNLOCK_LEVEL,
    cityCash: 100_000,
    buildings: [vuTower],
  }

  describe("GET /api/maxis-manor", () => {
    it("returns 401 without a session", async () => {
      const res = await getManor(new Request("http://localhost/api/maxis-manor"))
      expect(res.status).toBe(401)
      expect((await json(res)).error).toBe("unauthenticated")
    })

    it("returns the locked default state and the next cost for a fresh City", async () => {
      const a = await account()
      const body = await view(a)
      expect(body.manor).toEqual({ level: 0 })
      expect(body.available).toBe(false)
      expect(body.nextCost).toBe(MAXIS_MANOR_SIMCASH_COSTS[0])
    })

    it("reports available once level and Vu Tower are met", async () => {
      const a = await account(unlocked)
      const body = await view(a)
      expect(body.available).toBe(true)
      expect(body.nextCost).toBe(MAXIS_MANOR_SIMCASH_COSTS[0])
    })
  })

  describe("build", () => {
    it("returns 401 without a session", async () => {
      const res = await build(req({ cityVersion: 0, idempotencyKey: key() }))
      expect(res.status).toBe(401)
    })

    it("returns 400 naming idempotencyKey when it is invalid", async () => {
      const a = await account(unlocked)
      const res = await build(req({ cityVersion: 0, idempotencyKey: "short" }, a.cookie))
      expect(res.status).toBe(400)
      expect(Object.keys((await json(res)).fields)).toContain("idempotencyKey")
    })

    it("rejects with locked below the unlock level and builds nothing", async () => {
      const a = await account({ ...unlocked, level: MAXIS_MANOR_UNLOCK_LEVEL - 1 })
      const res = await mutate(a)
      expect(res.status).toBe(400)
      const body = await json(res)
      expect(body.error).toBe("invalid_request")
      expect(body.fields).toEqual({ reason: "locked" })
      expect((await view(a)).manor).toEqual({ level: 0 })
    })

    it("rejects with locked without a completed Vu Tower", async () => {
      const a = await account({ level: MAXIS_MANOR_UNLOCK_LEVEL, cityCash: 100_000 })
      const res = await mutate(a)
      expect(res.status).toBe(400)
      expect((await json(res)).fields).toEqual({ reason: "locked" })
    })

    it("pays SimCash and builds the first Manor", async () => {
      const a = await account(unlocked)
      const res = await mutate(a)
      expect(res.status).toBe(200)
      const body = await json(res)
      expect(body.city.cityCash).toBe(100_000 - MAXIS_MANOR_SIMCASH_COSTS[0])
      expect(body.city.maxisManor.level).toBe(1)
      const v = await view(a)
      expect(v.manor.level).toBe(1)
      expect(v.nextCost).toBe(MAXIS_MANOR_SIMCASH_COSTS[1])
    })

    it("a repeated Idempotency_Key charges once", async () => {
      const a = await account(unlocked)
      const k = key()
      const v = await view(a)
      const first = await build(req({ cityVersion: v.cityVersion, idempotencyKey: k }, a.cookie))
      expect(first.status).toBe(200)
      const again = await build(req({ cityVersion: v.cityVersion, idempotencyKey: k }, a.cookie))
      expect(again.status).toBe(200)
      const after = await view(a)
      expect(after.city.cityCash).toBe(100_000 - MAXIS_MANOR_SIMCASH_COSTS[0])
      expect(after.manor.level).toBe(1)
    })

    it("rejects with insufficient_funds when SimCash is short and changes nothing", async () => {
      const a = await account({ ...unlocked, cityCash: MAXIS_MANOR_SIMCASH_COSTS[0] - 1 })
      const res = await mutate(a)
      expect(res.status).toBe(400)
      const body = await json(res)
      expect(body.error).toBe("insufficient_funds")
      expect(body.fields).toEqual({ reason: "unaffordable" })
      expect((await view(a)).manor).toEqual({ level: 0 })
    })

    it("rejects with limit_exceeded at the maximum count", async () => {
      const a = await account({ ...unlocked, maxisManor: { level: MAXIS_MANOR_MAX_COUNT } })
      const res = await mutate(a)
      expect(res.status).toBe(400)
      const body = await json(res)
      expect(body.error).toBe("limit_exceeded")
      expect(body.fields).toEqual({ reason: "limit_reached" })
    })
  })
})
