// Feature: mayors-network-online, Property 4: Schema-invalid requests are rejected without side effects
// **Validates: Requirements 7.10**
import fc from "fast-check"
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"

const databaseUrl = inject("databaseUrl") || process.env.TEST_DATABASE_URL || ""

// Tables whose contents must not change. `sessions` is projected without the
// timestamps, because a valid Session lookup renews its idle window (Req 6.5).
const FINGERPRINTS: Record<string, string> = {
  accounts: "SELECT t::text AS r FROM accounts t",
  sessions: "SELECT (t.id, t.account_id, t.token_hash)::text AS r FROM sessions t",
  cities: "SELECT t::text AS r FROM cities t",
  ledger_entries: "SELECT t::text AS r FROM ledger_entries t",
  idempotency_keys: "SELECT t::text AS r FROM idempotency_keys t",
  login_attempts: "SELECT t::text AS r FROM login_attempts t",
  audit_log: "SELECT t::text AS r FROM audit_log t",
}

describe.skipIf(!databaseUrl)("Property 4: schema-invalid requests are rejected without side effects", () => {
  let db: typeof import("@/lib/server/db")
  let register: typeof import("@/app/api/auth/register/route").POST
  let action: typeof import("@/app/api/city/action/route").POST
  let buildingType: string
  let kinds: string[]
  let sessionToken = ""
  let ip = 0
  let keyN = 0

  beforeAll(async () => {
    process.env.DATABASE_URL = databaseUrl
    process.env.SESSION_SIGNING_KEY = "x".repeat(40)
    db = await import("@/lib/server/db")
    register = (await import("@/app/api/auth/register/route")).POST
    action = (await import("@/app/api/city/action/route")).POST
    const { CityActionSchema } = await import("@/lib/server/cityActions")
    kinds = CityActionSchema.options.map((o) => o.shape.kind.value as string)
    buildingType = (await import("@/lib/game/config")).BUILDINGS[0].id
    const accounts = await import("@/lib/server/accounts")
    const auth = await import("@/lib/server/auth")
    const reg = await accounts.registerAccount("prop4_user", "prop4@example.com", "correct-horse-1")
    if (!reg.ok) throw new Error(`setup failed: ${reg.error}`)
    sessionToken = (await auth.createSession(reg.accountId)).token
  })

  afterAll(async () => {
    await db?.closePool()
  })

  async function snapshot(): Promise<Record<string, string>> {
    const out: Record<string, string> = {}
    for (const [table, sql] of Object.entries(FINGERPRINTS)) {
      const res = await db.query<{ h: string; n: string }>(
        `SELECT count(*)::text AS n, md5(coalesce(string_agg(r, '|' ORDER BY r), '')) AS h FROM (${sql}) q`,
      )
      out[table] = `${res.rows[0].n}:${res.rows[0].h}`
    }
    return out
  }

  // Rate-limit counters are bookkeeping, not business data; reset them so every run reaches validation.
  const resetRateLimits = () => db.query("DELETE FROM rate_limit_windows")

  const registerReq = (body: unknown) =>
    new Request("http://localhost/api/auth/register", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": `10.1.${(++ip >> 8) & 255}.${ip & 255}` },
      body: JSON.stringify(body),
    })

  const actionReq = (body: unknown) =>
    new Request("http://localhost/api/city/action", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "http://localhost",
        cookie: `mn_session=${sessionToken}`,
        "x-forwarded-for": "10.2.0.1",
      },
      body: JSON.stringify(body),
    })

  async function expectRejectedWithoutSideEffects(call: () => Promise<Response>) {
    await resetRateLimits()
    const before = await snapshot()
    const res = await call()
    expect(res.status).toBeGreaterThanOrEqual(400)
    expect(res.status).toBeLessThan(500)
    expect(res.status).not.toBe(429) // must have reached validation, not the limiter
    expect(await snapshot()).toEqual(before)
  }

  // ---- register: shape violations of { username: string, email: string, password: string } ----
  const notString = fc.oneof(
    fc.integer(),
    fc.boolean(),
    fc.constant(null),
    fc.array(fc.string(), { maxLength: 3 }),
    fc.dictionary(fc.string({ maxLength: 5 }), fc.string({ maxLength: 5 }), { maxKeys: 2 }),
  )
  const field = fc.oneof(fc.constant(undefined), notString, fc.string({ maxLength: 20 }))
  const invalidRegisterBody = fc.oneof(
    // Non-object bodies
    fc.oneof(fc.integer(), fc.boolean(), fc.constant(null), fc.string({ maxLength: 20 }), fc.array(fc.jsonValue(), { maxLength: 3 })),
    // Objects where at least one required field is missing or not a string
    fc
      .record({ username: field, email: field, password: field }, { requiredKeys: [] })
      .filter((o) => !(typeof o.username === "string" && typeof o.email === "string" && typeof o.password === "string")),
  )

  it("register rejects schema-invalid bodies with 4xx and leaves the Database unchanged", async () => {
    await fc.assert(
      fc.asyncProperty(invalidRegisterBody, (body) => expectRejectedWithoutSideEffects(() => register(registerReq(body)))),
      { numRuns: 100 },
    )
  }, 120_000)

  // ---- /api/city/action: violations of CityActionSchema ----
  const templates = (): Array<{ kind: string; payload: unknown }> => [
    { kind: "collectTaxes", payload: {} },
    { kind: "claimObjective", payload: { objectiveId: "obj-1" } },
    { kind: "placeBuilding", payload: { type: buildingType, x: 1, y: 2 } },
    { kind: "discardItem", payload: { itemId: "wood", qty: 1 } },
  ]
  const validEnvelope = (t: { kind: string; payload: unknown }) => ({
    kind: t.kind,
    payload: t.payload,
    cityVersion: 0,
    idempotencyKey: `prop4-key-${++keyN}`,
  })
  const base = fc.constantFrom(...templates().keys()).map((i) => validEnvelope(templates()[i]))
  const junk = fc.jsonValue()
  const extraKey = fc.constantFrom("simoleons", "cityCash", "balance", "price", "inventory", "extra")

  const invalidActionBody = fc.oneof(
    // Non-object bodies
    fc.oneof(fc.integer(), fc.boolean(), fc.constant(null), fc.string({ maxLength: 20 }), fc.array(fc.jsonValue(), { maxLength: 3 })),
    // Unknown kind
    fc
      .tuple(base, fc.oneof(fc.string({ maxLength: 20 }), fc.integer(), fc.constant(null)))
      .filter(([, k]) => typeof k !== "string" || !kinds.includes(k))
      .map(([b, k]) => ({ ...b, kind: k })),
    // Missing required envelope field
    fc.tuple(base, fc.constantFrom("kind", "cityVersion", "idempotencyKey")).map(([b, k]) => {
      const o: Record<string, unknown> = { ...b }
      delete o[k]
      return o
    }),
    // Bad cityVersion
    fc
      .tuple(base, fc.oneof(fc.integer({ max: -1 }), fc.double({ noInteger: true, noNaN: true, noDefaultInfinity: true }), fc.string(), fc.constant(null)))
      .map(([b, v]) => ({ ...b, cityVersion: v })),
    // Bad idempotencyKey
    fc
      .tuple(
        base,
        fc.oneof(
          fc.string({ maxLength: 7 }).filter((s) => !/^[A-Za-z0-9._:-]{8,128}$/.test(s)),
          fc.constant("bad key with spaces"),
          fc.string({ minLength: 129, maxLength: 140 }),
          fc.integer(),
          fc.constant(null),
        ),
      )
      .map(([b, v]) => ({ ...b, idempotencyKey: v })),
    // Unknown top-level field (strict envelope), including balance-like fields
    fc.tuple(base, extraKey, junk).map(([b, k, v]) => ({ ...b, [k]: v })),
    // Unknown payload field (strict payload)
    fc.tuple(base, extraKey, junk).map(([b, k, v]) => ({ ...b, payload: { ...(b.payload as object), [k]: v } })),
    // Payload of the wrong type
    fc
      .tuple(base, fc.oneof(fc.string(), fc.integer(), fc.constant(null), fc.array(fc.jsonValue(), { maxLength: 2 })))
      .map(([b, p]) => ({ ...b, payload: p })),
    // Invalid payload field values
    fc
      .tuple(
        fc.record({
          type: fc.oneof(fc.constant("not_a_building"), fc.integer(), fc.constant(null)),
          x: fc.oneof(fc.double({ noInteger: true, noNaN: true, noDefaultInfinity: true }), fc.integer({ min: 1025 }), fc.string()),
          y: fc.integer(),
        }),
      )
      .map(([p]) => ({ ...validEnvelope({ kind: "placeBuilding", payload: p }), payload: p })),
  )

  it("/api/city/action rejects schema-invalid bodies with 4xx and leaves the Database unchanged", async () => {
    await fc.assert(
      fc.asyncProperty(invalidActionBody, (body) => expectRejectedWithoutSideEffects(() => action(actionReq(body)))),
      { numRuns: 100 },
    )
  }, 120_000)
})
