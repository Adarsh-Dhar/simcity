// Route tests for POST /api/contest/pick and /api/contest/reroll. Requirements: 8.1, 8.2, 19.2, 19.3, 19.4
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"

const databaseUrl = inject("databaseUrl") || process.env.TEST_DATABASE_URL || ""

type Json = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

describe.skipIf(!databaseUrl)("contest pick and reroll routes (DB)", () => {
  let pick: typeof import("./pick/route").POST
  let reroll: typeof import("./reroll/route").POST
  let db: typeof import("@/lib/server/db")
  let contest: typeof import("@/lib/game/contest")
  let catalogue: typeof import("@/lib/game/contest.catalogue")
  let n = 0

  beforeAll(async () => {
    process.env.DATABASE_URL = databaseUrl
    process.env.SESSION_SIGNING_KEY = "x".repeat(40)
    db = await import("@/lib/server/db")
    contest = await import("@/lib/game/contest")
    catalogue = await import("@/lib/game/contest.catalogue")
    pick = (await import("./pick/route")).POST
    reroll = (await import("./reroll/route")).POST
  })
  afterAll(async () => {
    await db?.closePool()
  })

  /** Creates an Account with a City and a Session; returns its cookie. */
  async function account(simoleons?: number) {
    const [{ createInitialCity }, { createCity }, { createSession }] = await Promise.all([
      import("@/lib/game/engine"),
      import("@/lib/server/cities"),
      import("@/lib/server/auth"),
    ])
    const tag = `${Date.now()}-${n++}`
    const r = await db.query<{ id: string }>(
      "INSERT INTO accounts (username, email, password_hash) VALUES ($1, $2, 'x') RETURNING id",
      [`cr-${tag}`, `cr-${tag}@example.com`],
    )
    const id = r.rows[0].id
    const created = await createCity(id, createInitialCity(`cr-${tag}`, Date.now()))
    if (!created.ok) throw new Error("city not created")
    if (simoleons !== undefined) {
      await db.query("UPDATE cities SET state = jsonb_set(state, '{simoleons}', to_jsonb($2::int)) WHERE account_id = $1", [id, simoleons])
    }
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
  const key = () => `ct-route-key-${Date.now()}-${keySeq++}`
  const getView = async (id: string) => {
    const { getContest } = await import("@/lib/server/contest")
    const r = await getContest(id)
    if (!r.ok) throw new Error("contest not loaded")
    return r.body as unknown as { cityVersion: number; contest: Json }
  }

  describe("pick", () => {
    it("returns 401 without a session", async () => {
      const res = await pick(req({ cityVersion: 0, idempotencyKey: key(), slotIndex: 0, choiceId: "x" }))
      expect(res.status).toBe(401)
      expect((await json(res)).error).toBe("unauthenticated")
    })

    it.each([
      ["choiceId", { slotIndex: 0 }],
      ["slotIndex", { choiceId: "abc", slotIndex: -1 }],
    ])("returns 400 naming %s when it is invalid", async (field, extra) => {
      const a = await account()
      const res = await pick(req({ cityVersion: 0, idempotencyKey: key(), ...extra }, a.cookie))
      expect(res.status).toBe(400)
      const body = await json(res)
      expect(body.error).toBe("invalid_request")
      expect(Object.keys(body.fields)).toContain(field)
    })

    it("picks an offered choice and starts its timer", async () => {
      const a = await account()
      const v = await getView(a.id)
      const choiceId = v.contest.slots[0].choices[0].templateId as string
      const res = await pick(req({ cityVersion: v.cityVersion, idempotencyKey: key(), slotIndex: 0, choiceId }, a.cookie))
      expect(res.status).toBe(200)
      const body = await json(res)
      expect(body.ok).toBe(true)
      expect(body.contest.slots[0]).toMatchObject({ status: "active", pickedId: choiceId })
      expect(body.contest.slots[0].endsAt).toBeGreaterThan(body.contest.slots[0].startedAt)
    })

    it("rejects an option the slot did not offer with option_not_offered", async () => {
      const a = await account()
      const v = await getView(a.id)
      const offered = new Set<string>(v.contest.slots[0].choices.map((c: Json) => c.templateId))
      const other = (v.contest.slots[1].choices as Json[]).find((c) => !offered.has(c.templateId))
      expect(other).toBeDefined()
      const res = await pick(req({ cityVersion: v.cityVersion, idempotencyKey: key(), slotIndex: 0, choiceId: other!.templateId }, a.cookie))
      expect(res.status).toBe(400)
      expect((await json(res)).fields).toEqual({ reason: "option_not_offered" })
    })
  })

  describe("reroll", () => {
    it("returns 401 without a session", async () => {
      const res = await reroll(req({ cityVersion: 0, idempotencyKey: key(), slotIndex: 0 }))
      expect(res.status).toBe(401)
      expect((await json(res)).error).toBe("unauthenticated")
    })

    it("returns 400 naming slotIndex when it is invalid", async () => {
      const a = await account()
      const res = await reroll(req({ cityVersion: 0, idempotencyKey: key(), slotIndex: "zero" }, a.cookie))
      expect(res.status).toBe(400)
      const body = await json(res)
      expect(body.error).toBe("invalid_request")
      expect(Object.keys(body.fields)).toContain("slotIndex")
    })

    it("rerolls a slot and charges the Reroll cost", async () => {
      const a = await account(10_000)
      const v = await getView(a.id)
      const res = await reroll(req({ cityVersion: v.cityVersion, idempotencyKey: key(), slotIndex: 0 }, a.cookie))
      expect(res.status).toBe(200)
      const body = await json(res)
      expect(body.city.simoleons).toBe(10_000 - catalogue.REROLL_COST_SIMOLEONS)
      expect(body.contest.rerollsUsed).toBe(1)
      expect(body.contest.slots[0].status).toBe("offered")
    })

    it("rejects with reroll_limit_reached once the weekly Rerolls are used", async () => {
      const a = await account(1_000_000)
      const limit = contest.rerollsPerWeek(contest.festivalActiveForWeek(contest.weekIndexAt(Date.now())))
      let version = (await getView(a.id)).cityVersion
      for (let i = 0; i < limit; i++) {
        const ok = await reroll(req({ cityVersion: version, idempotencyKey: key(), slotIndex: 0 }, a.cookie))
        expect(ok.status).toBe(200)
        version = (await json(ok)).cityVersion
      }
      const res = await reroll(req({ cityVersion: version, idempotencyKey: key(), slotIndex: 0 }, a.cookie))
      expect(res.status).toBe(400)
      const body = await json(res)
      expect(body.error).toBe("limit_exceeded")
      expect(body.fields).toEqual({ reason: "reroll_limit_reached" })
    })

    it("rejects with insufficient_balance when the Account cannot pay", async () => {
      const a = await account(catalogue.REROLL_COST_SIMOLEONS - 1)
      const v = await getView(a.id)
      const res = await reroll(req({ cityVersion: v.cityVersion, idempotencyKey: key(), slotIndex: 0 }, a.cookie))
      expect(res.status).toBe(400)
      const body = await json(res)
      expect(body.error).toBe("insufficient_funds")
      expect(body.fields).toEqual({ reason: "insufficient_balance" })
      expect((await getView(a.id)).contest.rerollsUsed).toBe(0)
    })
  })
})
