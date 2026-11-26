// DB-backed properties for offline settlement and cross-device saves.
import fc from "fast-check"
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
import { SIMULATION } from "../../game/config"
import { createInitialCity, settle } from "../../game/engine"
import { arbCityAt } from "../../game/test-utils"
import type { ActionResult, CityState } from "../../game/types"
import { createCity, loadCity } from "../cities"
import { resetConfigCache } from "../config"
import { closePool, query } from "../db"
import { loadSettledCity, runAction } from "../pipeline"
import { createTestRegion } from "./testRegion"

const databaseUrl = inject("databaseUrl") || process.env.TEST_DATABASE_URL || ""
const HOUR = 3_600_000
const CAP = SIMULATION.settleCapHours * HOUR
const T0 = 1_700_000_000_000

describe.skipIf(!databaseUrl)("Settlement and saves (database)", () => {
  let regionId = ""
  let seq = 0

  beforeAll(async () => {
    process.env.DATABASE_URL = databaseUrl
    process.env.SESSION_SIGNING_KEY ??= "test-signing-key-test-signing-key-0123456789"
    resetConfigCache()
    regionId = await createTestRegion()
  })
  afterAll(async () => {
    await closePool()
  })

  async function makeAccount(state: CityState): Promise<string> {
    const n = `${Date.now()}-${seq++}`
    const acct = await query<{ id: string }>(
      "INSERT INTO accounts (username, email, password_hash) VALUES ($1, $2, 'x') RETURNING id",
      [`ss-${n}`, `ss-${n}@example.com`],
    )
    const id = acct.rows[0].id
    const created = await createCity(id, state, { regionId })
    if (!created.ok) throw new Error("city not created")
    return id
  }

  // Feature: buildit-parity-completion, Property 80: Offline settlement respects the per-city cap
  // **Validates: Requirements 26.1**
  it("Property 80: each of an account's Cities settles by min(its own absence, cap)", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(fc.integer({ min: 0, max: 100 * HOUR }), { minLength: 2, maxLength: 4 }),
        async (absences) => {
          const now = T0 + 1000 * HOUR
          const ids: { id: string; absence: number; state: CityState }[] = []
          for (const absence of absences) {
            const state = { ...createInitialCity(`c${seq}`, now - absence), lastSettledAt: now - absence }
            ids.push({ id: await makeAccount(state), absence, state })
          }
          for (const { id, absence, state } of ids) {
            const r = await loadSettledCity(id, () => now)
            if (!r.ok) throw new Error("load failed")
            const expected = settle({ ...state, lastSettledAt: now - Math.min(absence, CAP) }, now).state
            expect(r.city).toEqual(expected)
          }
        },
      ),
      { numRuns: 10 },
    )
  }, 120_000)

  // Feature: buildit-parity-completion, Property 82: Repeated reads without an intervening write are consistent
  // **Validates: Requirements 26.3**
  it("Property 82: two reads with no write between them return identical City data", async () => {
    await fc.assert(
      fc.asyncProperty(arbCityAt(10), fc.integer({ min: 0, max: 48 * HOUR }), async ({ city }, gap) => {
        const id = await makeAccount(city)
        const at = city.lastSettledAt + gap
        const a = await loadSettledCity(id, () => at)
        const b = await loadSettledCity(id, () => at)
        if (!a.ok || !b.ok) throw new Error("load failed")
        expect(b).toEqual(a)
        const l1 = await loadCity(id)
        const l2 = await loadCity(id)
        if (!l1.ok || !l2.ok) throw new Error("load failed")
        expect(l2.city.state).toEqual(l1.city.state)
        expect(l2.city.version).toBe(l1.city.version)
      }),
      { numRuns: 10 },
    )
  }, 120_000)

  // Feature: buildit-parity-completion, Property 83: Optimistic concurrency rejects the losing concurrent write
  // **Validates: Requirements 26.4**
  it("Property 83: of concurrent submissions at one version, exactly one applies; the other conflicts and changes nothing", async () => {
    await fc.assert(
      fc.asyncProperty(fc.integer({ min: 2, max: 6 }), fc.integer({ min: 1, max: 50 }), async (n, amount) => {
        const base = createInitialCity("conc", T0)
        const id = await makeAccount({ ...base, simoleons: 1000 })
        const start = await loadCity(id)
        if (!start.ok) throw new Error("load failed")
        const add = (city: CityState): ActionResult => ({ ok: true, state: { ...city, simoleons: city.simoleons + amount }, events: [] })
        const results = await Promise.all(
          Array.from({ length: n }, (_, k) =>
            runAction({
              accountId: id,
              cityVersion: start.city.version,
              idempotencyKey: `p83-${seq}-${k}-${String(Date.now())}`.padEnd(16, "x"),
              requestHash: `h${k}`,
              reason: "p83",
              clock: () => T0,
              apply: add,
            }),
          ),
        )
        expect(results.filter((r) => r.kind === "applied")).toHaveLength(1)
        const losers = results.filter((r) => r.kind === "version_conflict")
        expect(losers).toHaveLength(n - 1)
        const end = await loadCity(id)
        if (!end.ok) throw new Error("load failed")
        expect(end.city.version).toBe(start.city.version + 1)
        expect(end.city.state.simoleons).toBe(1000 + amount)
        for (const l of losers) if (l.kind === "version_conflict") expect(l.cityVersion).toBe(end.city.version)
      }),
      { numRuns: 8 },
    )
  }, 120_000)

  // Feature: buildit-parity-completion, Property 84: Save round-trip is lossless
  // **Validates: Requirements 26.6**
  it("Property 84: a City written to the database loads back equal to the original", async () => {
    await fc.assert(
      fc.asyncProperty(arbCityAt(20), async ({ city }) => {
        const id = await makeAccount(city)
        const loaded = await loadCity(id)
        if (!loaded.ok) throw new Error("load failed")
        expect(loaded.city.state).toEqual(city)
      }),
      { numRuns: 15 },
    )
  }, 120_000)
})
