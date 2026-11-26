// Unit and integration tests for the Action pipeline.
// Requirements: 9.7, 9.10, 9.11, 10.3, 10.4, 10.7, 10.8, 11.3
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from "vitest"
import { createInitialCity } from "../../game/engine"
import type { ActionResult, CityState } from "../../game/types"
import { createCity, loadCity } from "../cities"
import { resetConfigCache } from "../config"
import { closePool, query } from "../db"
import { runAction, type ActionInput } from "../pipeline"

const databaseUrl = inject("databaseUrl") || process.env.TEST_DATABASE_URL || ""
const T0 = 1_700_000_000_000

/** Engine stand-in that adds `n` Simoleons. */
const earn =
  (n: number) =>
  (city: CityState): ActionResult => ({ ok: true, state: { ...city, simoleons: city.simoleons + n }, events: [] })

describe.skipIf(!databaseUrl)("Action pipeline (database)", () => {
  let accountId = ""
  let seq = 0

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
      [`pipe-${n}`, `pipe-${n}@example.com`],
    )
    accountId = acct.rows[0].id
    const created = await createCity(accountId, createInitialCity(`pipe-${n}`, T0))
    if (!created.ok) throw new Error("city not created")
  })

  const act = (over: Partial<ActionInput> & Pick<ActionInput, "idempotencyKey">) =>
    runAction({
      accountId,
      cityVersion: 0,
      requestHash: "h1",
      reason: "test",
      clock: () => T0,
      apply: earn(100),
      ...over,
    })

  async function counts() {
    const l = await query<{ n: string }>("SELECT count(*)::text AS n FROM ledger_entries WHERE account_id = $1", [accountId])
    const k = await query<{ n: string }>("SELECT count(*)::text AS n FROM idempotency_keys WHERE account_id = $1", [accountId])
    const loaded = await loadCity(accountId)
    if (!loaded.ok) throw new Error("city missing")
    return { ledger: Number(l.rows[0].n), keys: Number(k.rows[0].n), version: loaded.city.version, simoleons: loaded.city.state.simoleons }
  }

  it("applies an Action: bumps version, writes ledger and key atomically", async () => {
    const start = await counts()
    const r = await act({ idempotencyKey: "key-apply-0001" })
    expect(r.kind).toBe("applied")
    const end = await counts()
    expect(end.version).toBe(start.version + 1)
    expect(end.simoleons).toBe(start.simoleons + 100)
    expect(end.ledger).toBe(start.ledger + 1)
    expect(end.keys).toBe(1)
  })

  it("returns version_conflict for a stale cityVersion without writing (Req 9.10)", async () => {
    const before = await counts()
    const r = await act({ idempotencyKey: "key-stale-0001", cityVersion: before.version + 5 })
    expect(r.kind).toBe("version_conflict")
    if (r.kind === "version_conflict") expect(r.cityVersion).toBe(before.version)
    expect(await counts()).toEqual(before)
  })

  it("replays the stored result for the same key and content, applying once (Req 9.11, 10.7)", async () => {
    const first = await act({ idempotencyKey: "key-replay-0001" })
    const afterFirst = await counts()
    // Retry carries the now-stale version; it must still get the stored result.
    const second = await act({ idempotencyKey: "key-replay-0001", cityVersion: 0 })
    expect(first.kind).toBe("applied")
    expect(second.kind).toBe("replayed")
    if (first.kind === "applied" && second.kind === "replayed") {
      expect(JSON.parse(JSON.stringify(second.body))).toEqual(JSON.parse(JSON.stringify(first.body)))
    }
    expect(await counts()).toEqual(afterFirst)
  })

  it("rejects key reuse with different content and changes nothing (Req 10.8)", async () => {
    await act({ idempotencyKey: "key-reuse-0001" })
    const afterFirst = await counts()
    const r = await act({ idempotencyKey: "key-reuse-0001", requestHash: "different", cityVersion: afterFirst.version })
    expect(r.kind).toBe("key_reuse")
    expect(await counts()).toEqual(afterFirst)
  })

  it("rolls back City, Ledger and key when commit fails (Req 9.7, 11.3)", async () => {
    const before = await counts()
    // A deferred constraint trigger raises at COMMIT, after all statements succeeded.
    await query(`CREATE OR REPLACE FUNCTION pipe_test_fail() RETURNS trigger AS $$
      BEGIN RAISE EXCEPTION 'forced commit failure'; END; $$ LANGUAGE plpgsql`)
    await query(`CREATE CONSTRAINT TRIGGER pipe_test_commit_fail AFTER INSERT ON idempotency_keys
      DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.key = 'key-commitfail-1') EXECUTE FUNCTION pipe_test_fail()`)
    try {
      await expect(act({ idempotencyKey: "key-commitfail-1" })).rejects.toThrow(/forced commit failure/)
    } finally {
      await query("DROP TRIGGER IF EXISTS pipe_test_commit_fail ON idempotency_keys")
      await query("DROP FUNCTION IF EXISTS pipe_test_fail()")
    }
    expect(await counts()).toEqual(before)
    // The key was not consumed, so the retry applies.
    expect((await act({ idempotencyKey: "key-commitfail-1" })).kind).toBe("applied")
  })

  it("leaves City and Ledger unchanged when the Engine rejects (Req 10.3, 10.4)", async () => {
    const before = await counts()
    const r = await act({
      idempotencyKey: "key-engrej-0001",
      apply: () => ({ ok: false, error: { code: "out_of_bounds", message: "nope" } }) as ActionResult,
    })
    expect(r.kind).toBe("engine_rejected")
    expect(await counts()).toEqual(before)
  })

  it("rejects a limit violation without writing (Req 10.3)", async () => {
    const before = await counts()
    const r = await act({ idempotencyKey: "key-limit-00001", apply: earn(-1e12) })
    expect(r.kind).toBe("limit_exceeded")
    expect(await counts()).toEqual(before)
  })

  it("serializes concurrent Actions on one City: one applies, the rest conflict", async () => {
    const before = await counts()
    const results = await Promise.all(
      Array.from({ length: 8 }, (_, i) => act({ idempotencyKey: `key-conc-${i}-0001`, requestHash: `h${i}` })),
    )
    expect(results.filter((r) => r.kind === "applied")).toHaveLength(1)
    expect(results.filter((r) => r.kind === "version_conflict")).toHaveLength(7)
    const after = await counts()
    expect(after.version).toBe(before.version + 1)
    expect(after.simoleons).toBe(before.simoleons + 100)
    expect(after.ledger).toBe(before.ledger + 1)
    expect(after.keys).toBe(1)
  })

  it("applies concurrent Actions with fresh versions one after another without lost updates", async () => {
    const first = await act({ idempotencyKey: "key-seq-000001" })
    if (first.kind !== "applied") throw new Error("setup")
    const v = first.body.cityVersion
    const before = await counts()
    // Same version, same key content hash, different keys: still only one wins.
    const results = await Promise.all([
      act({ idempotencyKey: "key-seq-000002", cityVersion: v }),
      act({ idempotencyKey: "key-seq-000003", cityVersion: v }),
    ])
    expect(results.map((r) => r.kind).sort()).toEqual(["applied", "version_conflict"])
    expect((await counts()).simoleons).toBe(before.simoleons + 100)
  })
})
