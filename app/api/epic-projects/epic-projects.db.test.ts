// Route tests for /api/epic-projects (GET, select, start, task, upgrade, collect).
// Epic Projects rebuild: residential-zone conversion model.
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
import { EPIC_PROJECT_UNLOCK_LEVEL } from "@/lib/game/epicProjects.catalogue"
import { residentialDefinition } from "@/lib/game/residential.catalogue"
import { refreshCargoAndDeals } from "@/lib/game/shipments"
import { runAction } from "@/lib/server/pipeline"

const databaseUrl = inject("databaseUrl") || process.env.TEST_DATABASE_URL || ""
const ZONE_DEF = "residential_zone"
const ZONE_LAST_STAGE = residentialDefinition(ZONE_DEF)!.stages.length - 1
const ZONE_POPULATION = residentialDefinition(ZONE_DEF)!.stages[ZONE_LAST_STAGE].populationCapacity

type Json = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

function zoneBuilding(id: string, x: number, y: number) {
  return {
    id,
    type: ZONE_DEF,
    x,
    y,
    rotation: 0,
    level: 1,
    status: "active",
    endsAt: null,
    buffer: 0,
    connected: true,
    jobs: [],
    tier: ZONE_DEF,
    residents: ZONE_POPULATION,
    evolutionStage: ZONE_LAST_STAGE,
  }
}

function specBuilding(id: string, x: number, y: number) {
  return {
    id,
    type: "spec_library",
    x,
    y,
    rotation: 0,
    level: 1,
    status: "active",
    endsAt: null,
    buffer: 0,
    connected: true,
    jobs: [],
  }
}

function departmentBuilding(id: string) {
  return {
    id,
    type: "epic_department",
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
}

describe.skipIf(!databaseUrl)("epic project routes (DB)", () => {
  let getProjects: typeof import("./route").GET
  let select: typeof import("./select/route").POST
  let start: typeof import("./start/route").POST
  let task: typeof import("./task/route").POST
  let upgrade: typeof import("./upgrade/route").POST
  let collect: typeof import("./collect/route").POST
  let db: typeof import("@/lib/server/db")
  let n = 0

  beforeAll(async () => {
    process.env.DATABASE_URL = databaseUrl
    process.env.SESSION_SIGNING_KEY = "x".repeat(40)
    db = await import("@/lib/server/db")
    getProjects = (await import("./route")).GET
    select = (await import("./select/route")).POST
    start = (await import("./start/route")).POST
    task = (await import("./task/route")).POST
    upgrade = (await import("./upgrade/route")).POST
    collect = (await import("./collect/route")).POST
  })
  afterAll(async () => {
    await db?.closePool()
  })

  /** Account whose City is ready for Epic Projects: level, department, zone and covering spec. */
  async function readyAccount(patch: Json = {}) {
    const { createInitialCity } = await import("@/lib/game/engine")
    const base = createInitialCity(`ep-${Date.now()}-${n++}`, Date.now())
    const buildings = [departmentBuilding("b-dept"), zoneBuilding("b-zone", 4, 4), specBuilding("b-spec", 6, 4)]
    return account({
      ...patch,
      level: EPIC_PROJECT_UNLOCK_LEVEL,
      simoleons: 100_000,
      buildings,
    })
  }

  async function account(patch: Json = {}) {
    const [{ createInitialCity }, { createCity }, { createSession }] = await Promise.all([
      import("@/lib/game/engine"),
      import("@/lib/server/cities"),
      import("@/lib/server/auth"),
    ])
    void createInitialCity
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

  describe("GET /api/epic-projects", () => {
    it("returns 401 without a session", async () => {
      const res = await getProjects(new Request("http://localhost/api/epic-projects"))
      expect(res.status).toBe(401)
      expect((await json(res)).error).toBe("unauthenticated")
    })

    it("returns the view for a fresh City", async () => {
      const a = await account()
      const body = await view(a)
      expect(body.epic.departmentBuilt).toBe(false)
      expect(body.epic.eligibleTargets).toEqual([])
      expect(body.epic.project).toBeNull()
    })
  })

  describe("select + start", () => {
    it("returns 401 without a session", async () => {
      const res = await start(req({ cityVersion: 0, idempotencyKey: key(), buildingId: "b", specializationId: "education" }))
      expect(res.status).toBe(401)
    })

    it("rejects start without the Department and below level 24", async () => {
      const a = await account({ level: EPIC_PROJECT_UNLOCK_LEVEL, simoleons: 100_000 })
      const res = await mutate(start, a, { buildingId: "b-zone", specializationId: "education" })
      expect(res.status).toBe(400)
      expect((await json(res)).fields).toEqual({ reason: "locked" })
    })

    it("selects a target, starts the project and lists tasks", async () => {
      const a = await readyAccount()
      const sel = await mutate(select, a, { buildingId: "b-zone", specializationId: "education" })
      expect(sel.status).toBe(200)
      const started = await mutate(start, a, { buildingId: "b-zone", specializationId: "education" })
      expect(started.status).toBe(200)
      const body = await json(started)
      const project = body.city.epic.project
      expect(project.buildingId).toBe("b-zone")
      expect(project.specializationId).toBe("education")
      expect(project.endsAt - project.startedAt).toBe(24 * 3_600_000)
      expect(project.tasks.length).toBeGreaterThan(0)
      const viewBody = await view(a)
      expect(viewBody.epic.project.tasks.length).toBe(project.tasks.length)
    })

    it("a repeated Idempotency_Key is a no-op and a second start is rejected", async () => {
      const a = await readyAccount()
      const k = key()
      const v = await view(a)
      const first = await start(req({ cityVersion: v.cityVersion, idempotencyKey: k, buildingId: "b-zone", specializationId: "education" }, a.cookie))
      expect(first.status).toBe(200)
      const again = await start(req({ cityVersion: v.cityVersion, idempotencyKey: k, buildingId: "b-zone", specializationId: "education" }, a.cookie))
      expect(again.status).toBe(200)
      const second = await mutate(start, a, { buildingId: "b-zone", specializationId: "education" })
      expect(second.status).toBe(400)
      expect((await json(second)).fields).toEqual({ reason: "invalid_state" })
    })
  })

  describe("task + upgrade + collect", () => {
    async function startedAccount() {
      const a = await readyAccount()
      const v = await view(a)
      const res = await start(req({ cityVersion: v.cityVersion, idempotencyKey: key(), buildingId: "b-zone", specializationId: "education" }, a.cookie))
      expect(res.status).toBe(200)
      const body = await json(res)
      // Stock every item the generated tasks ask for.
      const tasks = body.city.epic.project.tasks as { itemId: string; quantity: number }[]
      const inventory: Record<string, number> = {}
      for (const t of tasks) inventory[t.itemId] = (inventory[t.itemId] ?? 0) + t.quantity
      const patch = { inventory }
      await db.query("UPDATE cities SET state = state || $2::jsonb WHERE account_id = $1", [a.id, JSON.stringify(patch)])
      return a
    }

    it("completing a task deducts the item and awards points", async () => {
      const a = await startedAccount()
      const v = await view(a)
      const taskId = v.epic.project.tasks[0].id
      const itemId = v.epic.project.tasks[0].itemId
      const qty = v.epic.project.tasks[0].quantity
      const before = (v.city.inventory[itemId] ?? 0) as number
      const res = await mutate(task, a, { taskId })
      expect(res.status).toBe(200)
      const body = await json(res)
      expect(body.city.inventory[itemId]).toBe(before - qty)
      expect(body.city.epic.project.points).toBe(v.epic.project.tasks[0].points)
    })

    it("upgrade before finish is rejected; after settle it converts the zone", async () => {
      const a = await startedAccount()
      const early = await mutate(upgrade, a, {})
      expect(early.status).toBe(400)
      expect((await json(early)).fields).toEqual({ reason: "invalid_state" })

      // Force the project past its end, then settle via a mutation.
      await db.query(
        "UPDATE cities SET state = jsonb_set(state, '{epic,project,endsAt}', to_jsonb($2::bigint)) WHERE account_id = $1",
        [a.id, Date.now() - 1000],
      )
      const v = await view(a)
      const settled = await runAction({
        accountId: a.id,
        cityVersion: v.cityVersion,
        idempotencyKey: key(),
        requestHash: key(),
        reason: "refreshCargoAndDeals",
        apply: (c, now, k) => refreshCargoAndDeals(c, now, k),
      })
      expect(settled.kind).toBe("applied")
      const after = await view(a)
      expect(after.epic.project.finishedAt).toBeDefined()
      const up = await mutate(upgrade, a, {})
      expect(up.status).toBe(200)
      const body = await json(up)
      const zone = body.city.buildings.find((b: Json) => b.id === "b-zone")
      expect(zone.epic).toBeDefined()
      expect(zone.residents).toBeGreaterThan(8)
      expect(body.city.epic.cooldownUntil).toBeGreaterThan(Date.now())
    })

    it("collect moves pending parts into special items", async () => {
      const a = await startedAccount()
      // Give the zone epic state directly, then settle to accrue parts.
      await db.query(
        `UPDATE cities SET state = jsonb_set(state, '{buildings}', (
           SELECT jsonb_agg(CASE WHEN b->>'id' = 'b-zone'
             THEN b || '{"epic":{"tier":1,"specializationId":"education","lastTokenAt":1,"pendingParts":{"turtle":3}}}'::jsonb
             ELSE b END)
           FROM jsonb_array_elements(state->'buildings') b)) WHERE account_id = $1`,
        [a.id],
      )
      const res = await mutate(collect, a, { buildingId: "b-zone" })
      expect(res.status).toBe(200)
      const body = await json(res)
      expect(body.city.specialItems.epic_turtle_part).toBe(3)
      const zone = body.city.buildings.find((b: Json) => b.id === "b-zone")
      expect(zone.epic.pendingParts.turtle ?? 0).toBe(0)
    })
  })
})
