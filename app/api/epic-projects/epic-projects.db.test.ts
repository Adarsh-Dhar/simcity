// Route tests for /api/epic-projects (GET, start, contribute, claim). Requirements: 16.11, 16.12, 19.2 to 19.4
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
import { EPIC_PROJECTS, EPIC_PROJECT_UNLOCK_LEVEL } from "@/lib/game/epicProjects.catalogue"

const databaseUrl = inject("databaseUrl") || process.env.TEST_DATABASE_URL || ""

type Json = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

describe.skipIf(!databaseUrl)("epic project routes (DB)", () => {
  let getProjects: typeof import("./route").GET
  let start: typeof import("./start/route").POST
  let contribute: typeof import("./contribute/route").POST
  let claim: typeof import("./claim/route").POST
  let db: typeof import("@/lib/server/db")
  let n = 0

  const PROJECT = "epic_landmark_a"

  beforeAll(async () => {
    process.env.DATABASE_URL = databaseUrl
    process.env.SESSION_SIGNING_KEY = "x".repeat(40)
    db = await import("@/lib/server/db")
    getProjects = (await import("./route")).GET
    start = (await import("./start/route")).POST
    contribute = (await import("./contribute/route")).POST
    claim = (await import("./claim/route")).POST
  })
  afterAll(async () => {
    await db?.closePool()
  })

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
      [`ep-${tag}`, `ep-${tag}@example.com`],
    )
    const id = r.rows[0].id
    const created = await createCity(id, createInitialCity(`ep-${tag}`, Date.now()))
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
  const key = () => `ep-route-key-${Date.now()}-${keySeq++}`
  const view = async (a: { cookie: string }) => {
    const res = await getProjects(new Request("http://localhost/api/epic-projects", { headers: { cookie: a.cookie } }))
    expect(res.status).toBe(200)
    return json(res)
  }
  const mutate = async (post: (r: Request) => Promise<Response>, a: { cookie: string }, extra: Json = {}, idem = key()) => {
    const v = await view(a)
    return post(req({ cityVersion: v.cityVersion, idempotencyKey: idem, ...extra }, a.cookie))
  }
  const unlocked = { level: EPIC_PROJECT_UNLOCK_LEVEL, simoleons: 1_000_000, cityCash: 1_000 }
  /** Inventory holding every material the first stage of PROJECT needs, plus `extra` of each. */
  const stocked = async (extra = 0) => {
    const { createInitialCity } = await import("@/lib/game/engine")
    const stage1 = EPIC_PROJECTS.find((p) => p.id === PROJECT)!.stages[0]
    const inventory: Record<string, number> = { ...createInitialCity("x", 0).inventory }
    for (const [item, q] of Object.entries(stage1.materials)) inventory[item] = (inventory[item] ?? 0) + q + extra
    return { inventory }
  }
  const progress = (over: Json = {}) => ({
    epicProjects: { [PROJECT]: { stage: 1, progress: {}, startedAt: 1, ...over } },
  })

  describe("GET /api/epic-projects", () => {
    it("returns 401 without a session", async () => {
      const res = await getProjects(new Request("http://localhost/api/epic-projects"))
      expect(res.status).toBe(401)
      expect((await json(res)).error).toBe("unauthenticated")
    })

    it("returns the catalogue and empty progress for a fresh City", async () => {
      const a = await account()
      const body = await view(a)
      expect(body.projects.map((p: Json) => p.id)).toEqual(EPIC_PROJECTS.map((p) => p.id))
      expect(body.city.epicProjects ?? {}).toEqual({})
    })
  })

  describe("start", () => {
    it("returns 401 without a session", async () => {
      const res = await start(req({ cityVersion: 0, idempotencyKey: key(), projectId: PROJECT }))
      expect(res.status).toBe(401)
    })

    it("returns 400 naming idempotencyKey when it is invalid", async () => {
      const a = await account(unlocked)
      const res = await start(req({ cityVersion: 0, idempotencyKey: "short", projectId: PROJECT }, a.cookie))
      expect(res.status).toBe(400)
      expect(Object.keys((await json(res)).fields)).toContain("idempotencyKey")
    })

    it("returns 404 for an unknown project", async () => {
      const a = await account(unlocked)
      const res = await mutate(start, a, { projectId: "epic_nope" })
      expect(res.status).toBe(404)
      expect((await json(res)).error).toBe("not_found")
    })

    it("rejects with locked below the unlock level and starts nothing", async () => {
      const a = await account({ ...unlocked, level: EPIC_PROJECT_UNLOCK_LEVEL - 1 })
      const res = await mutate(start, a, { projectId: PROJECT })
      expect(res.status).toBe(400)
      const body = await json(res)
      expect(body.error).toBe("invalid_request")
      expect(body.fields).toEqual({ reason: "locked" })
      expect((await view(a)).city.epicProjects ?? {}).toEqual({})
    })

    it("starts the project at stage 1", async () => {
      const a = await account(unlocked)
      const res = await mutate(start, a, { projectId: PROJECT })
      expect(res.status).toBe(200)
      const body = await json(res)
      expect(body.city.epicProjects[PROJECT]).toMatchObject({ stage: 1, progress: {} })
    })

    it("a repeated Idempotency_Key is a no-op and a second start is rejected", async () => {
      const a = await account(unlocked)
      const k = key()
      const v = await view(a)
      const first = await start(req({ cityVersion: v.cityVersion, idempotencyKey: k, projectId: PROJECT }, a.cookie))
      expect(first.status).toBe(200)
      const again = await start(req({ cityVersion: v.cityVersion, idempotencyKey: k, projectId: PROJECT }, a.cookie))
      expect(again.status).toBe(200)
      const second = await mutate(start, a, { projectId: PROJECT })
      expect(second.status).toBe(400)
      expect((await json(second)).fields).toEqual({ reason: "invalid_state" })
    })
  })

  describe("contribute", () => {
    const stage1 = () => EPIC_PROJECTS.find((p) => p.id === PROJECT)!.stages[0]
    const ready = async (extra = 0) =>
      account({ ...unlocked, ...(await stocked(extra)), ...progress() })

    it("returns 401 without a session", async () => {
      const res = await contribute(req({ cityVersion: 0, idempotencyKey: key(), projectId: PROJECT, itemId: "metal", quantity: 1 }))
      expect(res.status).toBe(401)
    })

    it("deducts the accepted quantity and records progress", async () => {
      const a = await ready(5)
      const res = await mutate(contribute, a, { projectId: PROJECT, itemId: "metal", quantity: 3 })
      expect(res.status).toBe(200)
      const body = await json(res)
      const need = stage1().materials.metal
      expect(body.city.inventory.metal).toBe(need + 5 - 3)
      expect(body.city.epicProjects[PROJECT].progress.metal).toBe(3)
    })

    it("caps the accepted quantity at what the stage still needs", async () => {
      const a = await ready(0)
      const res = await mutate(contribute, a, { projectId: PROJECT, itemId: "metal", quantity: stage1().materials.metal + 10 })
      expect(res.status).toBe(200)
      const body = await json(res)
      expect(body.city.epicProjects[PROJECT].progress.metal).toBe(stage1().materials.metal)
    })

    it("rejects with insufficient_funds when the inventory is short and changes nothing", async () => {
      const a = await account({ ...unlocked, ...progress() })
      const res = await mutate(contribute, a, { projectId: PROJECT, itemId: "metal", quantity: 1 })
      expect(res.status).toBe(400)
      const body = await json(res)
      expect(body.error).toBe("insufficient_funds")
      expect(body.fields).toEqual({ reason: "unaffordable" })
      expect((await view(a)).city.epicProjects[PROJECT].progress).toEqual({})
    })

    it("rejects a material the stage does not need and an unstarted project", async () => {
      const a = await ready()
      const res = await mutate(contribute, a, { projectId: PROJECT, itemId: "seeds", quantity: 1 })
      expect(res.status).toBe(400)
      expect((await json(res)).fields).toEqual({ reason: "invalid_state" })
      const b = await account(unlocked)
      const res2 = await mutate(contribute, b, { projectId: PROJECT, itemId: "metal", quantity: 1 })
      expect(res2.status).toBe(400)
      expect((await json(res2)).fields).toEqual({ reason: "invalid_state" })
    })

    it("completing a stage activates the next one", async () => {
      const a = await ready()
      for (const [item, q] of Object.entries(stage1().materials)) {
        const res = await mutate(contribute, a, { projectId: PROJECT, itemId: item, quantity: q })
        expect(res.status).toBe(200)
      }
      const body = await view(a)
      expect(body.city.epicProjects[PROJECT]).toMatchObject({ stage: 2, progress: {} })
    })
  })

  describe("claim", () => {
    const def = () => EPIC_PROJECTS.find((p) => p.id === PROJECT)!
    const completed = { stage: def().stages.length, progress: {}, startedAt: 1, completedAt: 2 }

    it("returns 401 without a session", async () => {
      const res = await claim(req({ cityVersion: 0, idempotencyKey: key(), projectId: PROJECT }))
      expect(res.status).toBe(401)
    })

    it("grants the reward once", async () => {
      const a = await account({ simoleons: 100, ...progress(completed) })
      const res = await mutate(claim, a, { projectId: PROJECT })
      expect(res.status).toBe(200)
      const body = await json(res)
      expect(body.city.simoleons).toBe(100 + def().reward.amount)
      expect(body.city.epicProjects[PROJECT].claimedAt).toBeGreaterThan(0)
    })

    it("a repeated Idempotency_Key grants no second reward and a fresh claim is rejected", async () => {
      const a = await account({ simoleons: 100, ...progress(completed) })
      const k = key()
      const v = await view(a)
      const first = await claim(req({ cityVersion: v.cityVersion, idempotencyKey: k, projectId: PROJECT }, a.cookie))
      expect(first.status).toBe(200)
      const again = await claim(req({ cityVersion: v.cityVersion, idempotencyKey: k, projectId: PROJECT }, a.cookie))
      expect(again.status).toBe(200)
      const second = await mutate(claim, a, { projectId: PROJECT })
      expect(second.status).toBe(400)
      expect((await json(second)).fields).toEqual({ reason: "already_claimed" })
      expect((await view(a)).city.simoleons).toBe(100 + def().reward.amount)
    })

    it("rejects with not_reached while the project is unfinished", async () => {
      const a = await account({ simoleons: 100, ...progress() })
      const res = await mutate(claim, a, { projectId: PROJECT })
      expect(res.status).toBe(400)
      expect((await json(res)).fields).toEqual({ reason: "not_reached" })
      expect((await view(a)).city.simoleons).toBe(100)
    })
  })
})
