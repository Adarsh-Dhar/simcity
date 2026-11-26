// Integration tests for Regional_Projects.
// Requirements: 22.1, 22.2, 22.3, 22.4, 22.5, 22.6
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from "vitest"
import { createInitialCity } from "../../game/engine"
import type { CityState } from "../../game/types"
import { createCity, loadCity } from "../cities"
import { resetConfigCache } from "../config"
import { closePool, query } from "../db"
import { contribute, createProject, listProjects, settleDueProjects } from "../projects"
import { createTestRegion } from "./testRegion"

const databaseUrl = inject("databaseUrl") || process.env.TEST_DATABASE_URL || ""
const T0 = 1_700_000_000_000

describe.skipIf(!databaseUrl)("Regional_Projects (database)", () => {
  let regionId = ""
  let seq = 0
  beforeAll(() => {
    process.env.DATABASE_URL = databaseUrl
    process.env.SESSION_SIGNING_KEY ??= "test-signing-key-test-signing-key-0123456789"
    resetConfigCache()
  })
  beforeEach(async () => {
    regionId = await createTestRegion()
  })
  afterAll(async () => {
    await closePool()
  })

  async function makeAccount(over: Partial<CityState> = {}): Promise<string> {
    const n = `${Date.now()}-${seq++}`
    const acct = await query<{ id: string }>(
      "INSERT INTO accounts (username, email, password_hash) VALUES ($1, $2, 'x') RETURNING id",
      [`prj-${n}`, `prj-${n}@example.com`],
    )
    const base = createInitialCity(`prj-${n}`, T0)
    const state: CityState = { ...base, simoleons: 1000, inventory: { ...base.inventory, metal: 50, wood: 50 }, ...over }
    const created = await createCity(acct.rows[0].id, state, { regionId })
    if (!created.ok) throw new Error("city not created")
    return acct.rows[0].id
  }
  const city = async (id: string) => {
    const l = await loadCity(id)
    if (!l.ok) throw new Error("missing city")
    return l.city.state
  }
  const mk = async (required: Record<string, number>, reward = { simoleons: 100, minimum: 10 }, deadline = T0 + 60_000) => {
    const r = await createProject({ regionId, required, reward, deadline, now: T0 })
    if (!r.ok) throw new Error(`create failed: ${r.error}`)
    return r.project
  }
  const give = (accountId: string, projectId: string, itemId: string, quantity: number, t = T0) =>
    contribute({ accountId, projectId, itemId, quantity, clock: () => t })

  it("allows at most 3 active projects per Region (22.1) and rejects invalid requirements", async () => {
    await mk({ metal: 5 })
    await mk({ metal: 5 })
    await mk({ metal: 5 })
    const fourth = await createProject({ regionId, required: { metal: 5 }, reward: { simoleons: 1, minimum: 0 }, deadline: T0 + 1000, now: T0 })
    expect(fourth).toMatchObject({ ok: false, error: "limit_exceeded" })
    const bad = await createProject({ regionId, required: { metal: 0 }, reward: { simoleons: 1, minimum: 0 }, deadline: T0 + 1000, now: T0 })
    expect(bad).toMatchObject({ ok: false, error: "invalid_request" })
  })

  it("moves items into the project and records the contributor atomically (22.2)", async () => {
    const a = await makeAccount()
    const p = await mk({ metal: 10 })
    const r = await give(a, p.id, "metal", 4)
    expect(r).toMatchObject({ ok: true, accepted: 4, completed: false })
    expect((await city(a)).inventory.metal).toBe(46)
    const listed = await listProjects(a, T0 + 5000)
    expect(listed.ok && listed.projects[0]).toMatchObject({ contributed: { metal: 4 }, contributors: { [a]: { metal: 4 } }, remainingSeconds: 55 })
    const ledger = await query("SELECT delta FROM ledger_entries WHERE account_id = $1 AND reason = 'region_project_contribute'", [a])
    expect(ledger.rows.map((x) => Number(x.delta))).toEqual([-4])
  })

  it("clamps to the remaining quantity and deducts only that (22.3)", async () => {
    const a = await makeAccount()
    const p = await mk({ metal: 10, wood: 100 })
    await give(a, p.id, "metal", 8)
    const r = await give(a, p.id, "metal", 30)
    expect(r).toMatchObject({ ok: true, accepted: 2 })
    expect((await city(a)).inventory.metal).toBe(40)
  })

  it("rejects insufficient, non-positive, unrequired and inactive contributions without changes (22.4)", async () => {
    const a = await makeAccount()
    const p = await mk({ metal: 10 })
    expect(await give(a, p.id, "metal", 51)).toMatchObject({ ok: false, error: "insufficient_input" })
    expect(await give(a, p.id, "metal", 0)).toMatchObject({ ok: false, error: "invalid_request" })
    expect(await give(a, p.id, "metal", -3)).toMatchObject({ ok: false, error: "invalid_request" })
    expect(await give(a, p.id, "wood", 1)).toMatchObject({ ok: false, error: "invalid_request" })
    const done = await mk({ metal: 1 })
    await give(a, done.id, "metal", 1)
    expect(await give(a, done.id, "metal", 1)).toMatchObject({ ok: false, error: "invalid_request" })
    expect((await city(a)).inventory.metal).toBe(49)
    const row = await query("SELECT contributed FROM region_projects WHERE id = $1", [p.id])
    expect(row.rows[0].contributed).toEqual({})
  })

  it("completes at once and pays proportional rewards with a minimum (22.5)", async () => {
    const a = await makeAccount()
    const b = await makeAccount()
    const c = await makeAccount()
    const p = await mk({ metal: 10 }, { simoleons: 100, minimum: 10 })
    await give(a, p.id, "metal", 7)
    await give(c, p.id, "metal", 0.0 + 0 || 1) // 1 of 10
    const last = await give(b, p.id, "metal", 5)
    expect(last).toMatchObject({ ok: true, accepted: 2, completed: true })
    // a: 7/10, b: 2/10, c: 1/10 of 100 -> 70, 20, 10 (min 10).
    expect((await city(a)).simoleons).toBe(1070)
    expect((await city(b)).simoleons).toBe(1020)
    expect((await city(c)).simoleons).toBe(1010)
    const status = await query("SELECT status FROM region_projects WHERE id = $1", [p.id])
    expect(status.rows[0].status).toBe("completed")
    const listed = await listProjects(a, T0 + 1)
    expect(listed.ok && listed.projects.map((x) => x.id)).not.toContain(p.id)
  })

  it("fails at the deadline and queues contributed items for return (22.6)", async () => {
    const a = await makeAccount()
    const b = await makeAccount()
    const p = await mk({ metal: 10, wood: 10 }, { simoleons: 100, minimum: 10 }, T0 + 1000)
    await give(a, p.id, "metal", 3)
    await give(b, p.id, "wood", 4)
    expect(await settleDueProjects(T0 + 999, { regionId })).toBe(0)
    expect(await settleDueProjects(T0 + 1000, { regionId })).toBe(1)
    expect((await city(a)).tradeReturnQueue.metal).toBe(3)
    expect((await city(b)).tradeReturnQueue.wood).toBe(4)
    expect((await city(a)).simoleons).toBe(1000)
    const row = await query("SELECT status FROM region_projects WHERE id = $1", [p.id])
    expect(row.rows[0].status).toBe("failed")
    expect(await give(a, p.id, "metal", 1, T0 + 2000)).toMatchObject({ ok: false })
  })
})
