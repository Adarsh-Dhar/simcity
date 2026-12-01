// Server enforcement of Design_Challenge reward building grants.
// Requirements: 14.5, 14.6
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from "vitest"
import { createInitialCity, placeBuilding, validatePlacement } from "../../game/engine"
import { REWARD_TRACK } from "../../game/designChallenges"
import { createCity } from "../cities"
import { resetConfigCache } from "../config"
import { closePool, query } from "../db"
import { engineCallFor, CityActionSchema } from "../cityActions"
import { runAction } from "../pipeline"

const databaseUrl = inject("databaseUrl") || process.env.TEST_DATABASE_URL || ""
const T0 = 1_700_000_000_000
const DECO = REWARD_TRACK.find((r) => r.kind === "decoration")!
const DECO_ID = (DECO as { buildingId: string }).buildingId

describe.skipIf(!databaseUrl)("Design reward placement (database)", () => {
  let accountId = ""
  let seq = 0
  let spot = { x: 0, y: 0 }
  beforeAll(() => {
    process.env.DATABASE_URL = databaseUrl
    process.env.SESSION_SIGNING_KEY ??= "test-signing-key-test-signing-key-0123456789"
    resetConfigCache()
  })
  afterAll(async () => {
    await closePool()
  })
  beforeEach(async () => {
    const n = `${Date.now()}-${seq++}`
    const acct = await query<{ id: string }>(
      "INSERT INTO accounts (username, email, password_hash) VALUES ($1, $2, 'x') RETURNING id",
      [`drp-${n}`, `drp-${n}@example.com`],
    )
    accountId = acct.rows[0].id
    const hall = placeBuilding({ ...createInitialCity(`drp-${n}`, T0), buildings: [], simoleons: 1_000_000, level: 50 }, { type: "city_hall", x: 10, y: 10 }, T0)
    if (!hall.ok) throw new Error("hall failed")
    const street = placeBuilding(hall.state, { type: "street", x: 14, y: 10 }, T0)
    if (!street.ok) throw new Error("street failed")
    const city = street.state
    const created = await createCity(accountId, city)
    if (!created.ok) throw new Error("city not created")
    const granted = new Set([DECO_ID])
    outer: for (let x = -20; x < 40; x++) {
      for (let y = -20; y < 40; y++) {
        if (!validatePlacement(city, { type: DECO_ID, x, y }, granted)) {
          spot = { x, y }
          break outer
        }
      }
    }
  })

  const place = (idempotencyKey: string, cityVersion = 0) => {
    const req = CityActionSchema.parse({
      kind: "placeBuilding",
      cityVersion,
      idempotencyKey,
      payload: { type: DECO_ID, ...spot },
    })
    return runAction({
      accountId,
      cityVersion,
      idempotencyKey,
      requestHash: idempotencyKey,
      reason: "placeBuilding",
      clock: () => T0,
      apply: engineCallFor(req),
    })
  }

  it("rejects an ungranted designReward building without changing the city", async () => {
    const r = await place("key-design-1-xxxx")
    expect(r.kind).toBe("engine_rejected")
    if (r.kind === "engine_rejected") expect(r.code).toBe("locked")
    const l = await query<{ n: string }>("SELECT count(*)::text AS n FROM ledger_entries WHERE account_id = $1", [accountId])
    expect(Number(l.rows[0].n)).toBe(0)
  })

  it("accepts the building once its reward is claimed", async () => {
    await query("INSERT INTO design_challenge_track_claims (account_id, reward_id) VALUES ($1, $2)", [accountId, DECO.id])
    const r = await place("key-design-2-xxxx")
    expect(r.kind).toBe("applied")
    if (r.kind === "applied") expect(r.body.city.buildings.some((b) => b.type === DECO_ID)).toBe(true)
  })

  it("a different reward's claim does not grant the building", async () => {
    const other = REWARD_TRACK.find((r) => r.id !== DECO.id)!
    await query("INSERT INTO design_challenge_track_claims (account_id, reward_id) VALUES ($1, $2)", [accountId, other.id])
    const r = await place("key-design-3-xxxx")
    expect(r.kind).toBe("engine_rejected")
  })
})
