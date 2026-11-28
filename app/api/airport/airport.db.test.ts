// Route tests for /api/airport (GET, build, skip, dispatch, claim). Requirements: 15.3 to 15.14, 19.2, 19.3, 19.4
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"

const databaseUrl = inject("databaseUrl") || process.env.TEST_DATABASE_URL || ""

type Json = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

describe.skipIf(!databaseUrl)("airport routes (DB)", () => {
  let getAirport: typeof import("./route").GET
  let build: typeof import("./build/route").POST
  let skip: typeof import("./skip/route").POST
  let dispatch: typeof import("./dispatch/route").POST
  let claim: typeof import("./claim/route").POST
  let db: typeof import("@/lib/server/db")
  let catalogue: typeof import("@/lib/game/airport.catalogue")
  let n = 0

  beforeAll(async () => {
    process.env.DATABASE_URL = databaseUrl
    process.env.SESSION_SIGNING_KEY = "x".repeat(40)
    db = await import("@/lib/server/db")
    catalogue = await import("@/lib/game/airport.catalogue")
    getAirport = (await import("./route")).GET
    build = (await import("./build/route")).POST
    skip = (await import("./skip/route")).POST
    dispatch = (await import("./dispatch/route")).POST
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
      [`ap-${tag}`, `ap-${tag}@example.com`],
    )
    const id = r.rows[0].id
    const created = await createCity(id, createInitialCity(`ap-${tag}`, Date.now()))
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
  const key = () => `ap-route-key-${Date.now()}-${keySeq++}`
  const view = async (a: { cookie: string }) => {
    const res = await getAirport(new Request("http://localhost/api/airport", { headers: { cookie: a.cookie } }))
    expect(res.status).toBe(200)
    return json(res)
  }
  const mutate = async (post: (r: Request) => Promise<Response>, a: { cookie: string }, extra: Json = {}, idem = key()) => {
    const v = await view(a)
    return post(req({ cityVersion: v.cityVersion, idempotencyKey: idem, ...extra }, a.cookie))
  }
  const richPatch = (extra: Json = {}) => ({
    population: 1_000_000,
    simoleons: 1_000_000,
    cityCash: 1_000,
    ...extra,
  })
  const now = () => Date.now()

  describe("GET /api/airport", () => {
    it("returns 401 without a session", async () => {
      const res = await getAirport(new Request("http://localhost/api/airport"))
      expect(res.status).toBe(401)
      expect((await json(res)).error).toBe("unauthenticated")
    })

    it("returns default state, destinations and config for a City that never built the Airport", async () => {
      const a = await account()
      const body = await view(a)
      expect(body.airport).toEqual({ built: false, planes: {} })
      expect(body.destinations.map((d: Json) => d.id)).toEqual(catalogue.AIRLINE_DESTINATIONS.map((d) => d.id))
      expect(body.config).toMatchObject({ cost: catalogue.AIRPORT_COST, skipPriceSimCash: catalogue.AIRPORT_SKIP_PRICE_SIMCASH })
    })
  })

  describe("build", () => {
    it("returns 401 without a session", async () => {
      const res = await build(req({ cityVersion: 0, idempotencyKey: key() }))
      expect(res.status).toBe(401)
      expect((await json(res)).error).toBe("unauthenticated")
    })

    it("returns 400 naming idempotencyKey when it is invalid", async () => {
      const a = await account(richPatch())
      const res = await build(req({ cityVersion: 0, idempotencyKey: "short" }, a.cookie))
      expect(res.status).toBe(400)
      const body = await json(res)
      expect(body.error).toBe("invalid_request")
      expect(Object.keys(body.fields)).toContain("idempotencyKey")
    })

    it("pays the cost and starts the build timer", async () => {
      const a = await account(richPatch())
      const res = await mutate(build, a)
      expect(res.status).toBe(200)
      const body = await json(res)
      expect(body.city.simoleons).toBe(1_000_000 - catalogue.AIRPORT_COST)
      expect(body.airport.built).toBe(false)
      expect(body.airport.buildEndsAt).toBeGreaterThan(now() + (catalogue.AIRPORT_BUILD_SECONDS - 60) * 1000)
      // Persisted under Server_Authority (Req 15.14).
      expect((await view(a)).airport.buildEndsAt).toBe(body.airport.buildEndsAt)
    })

    it("a repeated Idempotency_Key charges once", async () => {
      const a = await account(richPatch())
      const k = key()
      const v = await view(a)
      const first = await build(req({ cityVersion: v.cityVersion, idempotencyKey: k }, a.cookie))
      expect(first.status).toBe(200)
      const again = await build(req({ cityVersion: v.cityVersion, idempotencyKey: k }, a.cookie))
      expect(again.status).toBe(200)
      expect((await view(a)).city.simoleons).toBe(1_000_000 - catalogue.AIRPORT_COST)
    })

    it("rejects with locked below the unlock population", async () => {
      const a = await account(richPatch({ population: catalogue.AIRPORT_UNLOCK_POPULATION - 1 }))
      const res = await mutate(build, a)
      expect(res.status).toBe(400)
      const body = await json(res)
      expect(body.error).toBe("invalid_request")
      expect(body.fields).toEqual({ reason: "locked" })
    })

    it("rejects with insufficient_funds when Simoleons are short and changes nothing", async () => {
      const a = await account(richPatch({ simoleons: catalogue.AIRPORT_COST - 1 }))
      const res = await mutate(build, a)
      expect(res.status).toBe(400)
      const body = await json(res)
      expect(body.error).toBe("insufficient_funds")
      expect(body.fields).toEqual({ reason: "unaffordable" })
      const v = await view(a)
      expect(v.city.simoleons).toBe(catalogue.AIRPORT_COST - 1)
      expect(v.airport).toEqual({ built: false, planes: {} })
    })
  })

  describe("skip", () => {
    it("returns 401 without a session", async () => {
      const res = await skip(req({ cityVersion: 0, idempotencyKey: key() }))
      expect(res.status).toBe(401)
    })

    it("returns 400 naming cityVersion when it is invalid", async () => {
      const a = await account(richPatch())
      const res = await skip(req({ cityVersion: -1, idempotencyKey: key() }, a.cookie))
      expect(res.status).toBe(400)
      const body = await json(res)
      expect(body.error).toBe("invalid_request")
      expect(Object.keys(body.fields)).toContain("cityVersion")
    })

    it("pays SimCash and completes the Airport", async () => {
      const a = await account(richPatch({ airport: { built: false, buildEndsAt: now() + 3_600_000, planes: {} } }))
      const res = await mutate(skip, a)
      expect(res.status).toBe(200)
      const body = await json(res)
      expect(body.city.cityCash).toBe(1_000 - catalogue.AIRPORT_SKIP_PRICE_SIMCASH)
      expect(body.airport.built).toBe(true)
    })

    it("rejects with insufficient_funds when SimCash is short and leaves the timer unchanged", async () => {
      const endsAt = now() + 3_600_000
      const a = await account(richPatch({ cityCash: catalogue.AIRPORT_SKIP_PRICE_SIMCASH - 1, airport: { built: false, buildEndsAt: endsAt, planes: {} } }))
      const res = await mutate(skip, a)
      expect(res.status).toBe(400)
      const body = await json(res)
      expect(body.error).toBe("insufficient_funds")
      expect(body.fields).toEqual({ reason: "unaffordable" })
      const v = await view(a)
      expect(v.city.cityCash).toBe(catalogue.AIRPORT_SKIP_PRICE_SIMCASH - 1)
      expect(v.airport).toEqual({ built: false, buildEndsAt: endsAt, planes: {} })
    })

    it("rejects with invalid_state when nothing is under construction", async () => {
      const a = await account(richPatch())
      const res = await mutate(skip, a)
      expect(res.status).toBe(400)
      expect((await json(res)).fields).toEqual({ reason: "invalid_state" })
    })
  })

  describe("dispatch", () => {
    const paris = () => catalogue.AIRLINE_DESTINATIONS.find((d) => d.id === "paris")!
    const stock = (extra = 0) => ({ inventory: Object.fromEntries(Object.entries(paris().requirements).map(([k, q]) => [k, q + extra])) })
    const ready = (patch: Json = {}) => account(richPatch({ airport: { built: true, planes: {} }, ...patch }))

    it("returns 401 without a session", async () => {
      const res = await dispatch(req({ cityVersion: 0, idempotencyKey: key(), planeId: "p1", destinationId: "paris" }))
      expect(res.status).toBe(401)
    })

    it.each([
      ["planeId", { destinationId: "paris" }],
      ["destinationId", { planeId: "p1", destinationId: "" }],
    ])("returns 400 naming %s when it is missing or invalid", async (field, extra) => {
      const a = await ready()
      const res = await dispatch(req({ cityVersion: 0, idempotencyKey: key(), ...extra }, a.cookie))
      expect(res.status).toBe(400)
      const body = await json(res)
      expect(body.error).toBe("invalid_request")
      expect(Object.keys(body.fields)).toContain(field)
    })

    it("consumes the items and marks the plane busy", async () => {
      const a = await account(richPatch({ airport: { built: true, planes: {} }, ...(await inventoryPatch(stock(2))) }))
      const res = await mutate(dispatch, a, { planeId: "p1", destinationId: "paris" })
      expect(res.status).toBe(200)
      const body = await json(res)
      for (const [item, q] of Object.entries(paris().requirements)) expect(body.city.inventory[item]).toBe(2)
      const plane = body.airport.planes.p1
      expect(plane.destinationId).toBe("paris")
      expect(plane.busyUntil).toBeGreaterThan(now() + (paris().durationSeconds - 60) * 1000)
    })

    it("rejects with under_construction while the build timer runs and keeps the inventory", async () => {
      const a = await account(
        richPatch({ airport: { built: false, buildEndsAt: now() + 3_600_000, planes: {} }, ...(await inventoryPatch(stock())) }),
      )
      const res = await mutate(dispatch, a, { planeId: "p1", destinationId: "paris" })
      expect(res.status).toBe(400)
      expect((await json(res)).fields).toEqual({ reason: "under_construction" })
      const v = await view(a)
      for (const [item, q] of Object.entries(paris().requirements)) expect(v.city.inventory[item]).toBe(q)
    })

    it("rejects a busy plane with invalid_state", async () => {
      const a = await account(
        richPatch({
          airport: { built: true, planes: { p1: { destinationId: "paris", busyUntil: now() + 3_600_000, rewardClaimable: false } } },
          ...(await inventoryPatch(stock())),
        }),
      )
      const res = await mutate(dispatch, a, { planeId: "p1", destinationId: "paris" })
      expect(res.status).toBe(400)
      expect((await json(res)).fields).toEqual({ reason: "invalid_state" })
    })

    it("rejects with insufficient_funds when an item is missing and consumes nothing", async () => {
      const a = await ready(await inventoryPatch({ inventory: { bricks: paris().requirements.bricks } }))
      const res = await mutate(dispatch, a, { planeId: "p1", destinationId: "paris" })
      expect(res.status).toBe(400)
      const body = await json(res)
      expect(body.error).toBe("insufficient_funds")
      expect(body.fields).toEqual({ reason: "insufficient_input" })
      const v = await view(a)
      expect(v.city.inventory.bricks).toBe(paris().requirements.bricks)
      expect(v.airport.planes).toEqual({})
    })

    it("rejects an unknown destination with 404", async () => {
      const a = await ready()
      const res = await mutate(dispatch, a, { planeId: "p1", destinationId: "mars" })
      expect(res.status).toBe(404)
      expect((await json(res)).error).toBe("not_found")
    })
  })

  describe("claim", () => {
    const paris = () => catalogue.AIRLINE_DESTINATIONS.find((d) => d.id === "paris")!
    const withPlane = (busyUntil: number) =>
      account(richPatch({ airport: { built: true, planes: { p1: { destinationId: "paris", busyUntil, rewardClaimable: false } } } }))

    it("returns 401 without a session", async () => {
      const res = await claim(req({ cityVersion: 0, idempotencyKey: key(), planeId: "p1" }))
      expect(res.status).toBe(401)
    })

    it("returns 400 naming planeId when it is missing", async () => {
      const a = await withPlane(now() - 1000)
      const res = await claim(req({ cityVersion: 0, idempotencyKey: key() }, a.cookie))
      expect(res.status).toBe(400)
      const body = await json(res)
      expect(body.error).toBe("invalid_request")
      expect(Object.keys(body.fields)).toContain("planeId")
    })

    it("grants the reward once and frees the plane", async () => {
      const a = await withPlane(now() - 1000)
      const res = await mutate(claim, a, { planeId: "p1" })
      expect(res.status).toBe(200)
      const body = await json(res)
      expect(body.city.simoleons).toBe(1_000_000 + paris().reward.amount)
      expect(body.airport.planes.p1).toEqual({})
    })

    it("a repeated Idempotency_Key grants no second reward", async () => {
      const a = await withPlane(now() - 1000)
      const k = key()
      const v = await view(a)
      const first = await claim(req({ cityVersion: v.cityVersion, idempotencyKey: k, planeId: "p1" }, a.cookie))
      expect(first.status).toBe(200)
      const again = await claim(req({ cityVersion: v.cityVersion, idempotencyKey: k, planeId: "p1" }, a.cookie))
      expect(again.status).toBe(200)
      expect((await view(a)).city.simoleons).toBe(1_000_000 + paris().reward.amount)
    })

    it("rejects with not_reached before the timer ends and grants nothing", async () => {
      const a = await withPlane(now() + 3_600_000)
      const res = await mutate(claim, a, { planeId: "p1" })
      expect(res.status).toBe(400)
      expect((await json(res)).fields).toEqual({ reason: "not_reached" })
      expect((await view(a)).city.simoleons).toBe(1_000_000)
    })

    it("rejects a plane with no dispatch with invalid_state", async () => {
      const a = await account(richPatch({ airport: { built: true, planes: {} } }))
      const res = await mutate(claim, a, { planeId: "p9" })
      expect(res.status).toBe(400)
      expect((await json(res)).fields).toEqual({ reason: "invalid_state" })
    })
  })

  /** Merges extra inventory counts into the City's existing inventory JSON. */
  async function inventoryPatch(p: { inventory: Record<string, number> }): Promise<Json> {
    const { createInitialCity } = await import("@/lib/game/engine")
    return { inventory: { ...createInitialCity("x", 0).inventory, ...p.inventory } }
  }
})
