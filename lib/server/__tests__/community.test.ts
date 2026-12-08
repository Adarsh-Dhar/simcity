import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { placeBuilding } from "../../game/engine"
import type { CityState } from "../../game/types"
import { COMMUNITY_CITY_ID, COMMUNITY_CONFIG } from "../../shared/community"
import { TREASURY_CONFIG } from "../../shared/treasury"
import { CityActionSchema, engineCallFor, type CityActionRequest } from "../cityActions"
import { commitCity, loadCity } from "../cities"
import {
  communityExpandStorage,
  dayKey,
  ensureCommunityCity,
  ensurePlayer,
  getActivity,
  getPlayer,
  ownershipViolation,
  runCommunityAction,
  setModeratorChecker,
  type CommunityResult,
} from "../community"
import { docKey, setRedisClient } from "../db"
import { hashRequest } from "../idempotency"
import { createMemoryRedis } from "../memoryRedis"

const NOW = 1_700_000_000_000
const clock = () => NOW
/** Roomy budget (the whole treasury per day) so gameplay tests aren't limited by the allowance; allowance tests override it. */
const ROOMY = { ...TREASURY_CONFIG, spendRatePct: 100, periodDays: 1 }

let redis: ReturnType<typeof createMemoryRedis>
let keyN = 0

beforeEach(async () => {
  redis = createMemoryRedis()
  setRedisClient(redis)
  setModeratorChecker(async (id) => id === "t2_mod")
  keyN = 0
  await ensureCommunityCity(NOW, redis)
})
afterEach(() => {
  setRedisClient(undefined)
  setModeratorChecker(undefined)
})

/** Runs one action as a player, building the request exactly like the HTTP route does. */
async function act(playerId: string, kind: CityActionRequest["kind"], payload: unknown, key?: string, treasuryConfig = ROOMY): Promise<CommunityResult> {
  const idempotencyKey = key ?? `test-key-${++keyN}-${playerId}`
  const req = CityActionSchema.parse({ kind, payload, cityVersion: 0, idempotencyKey })
  return runCommunityAction({
    playerId,
    username: `User_${playerId}`,
    kind: req.kind,
    idempotencyKey,
    requestHash: hashRequest({ kind: req.kind, payload: req.payload }),
    apply: engineCallFor(req),
    payload: req.payload,
    clock,
    redis,
    treasuryConfig,
  })
}

const city = async (): Promise<{ state: CityState; version: number }> => {
  const l = await loadCity(COMMUNITY_CITY_ID, { redis })
  if (!l.ok) throw new Error("no city")
  return { state: l.city.state, version: l.city.version }
}

/** Lays a road from beside City Hall so cottages have somewhere valid to go. */
async function layRoad(playerId = "t2_roadie") {
  const res = await act(playerId, "placeRoadPath", {
    tiles: Array.from({ length: 12 }, (_, i) => ({ x: 20, y: 8 + 2 * i })),
    roadType: "dirt",
  })
  expect(res.kind === "rejected" ? res.message : res.kind).toBe("applied")
}

/**
 * `n` non-overlapping valid cottage anchors, found by asking the engine (not by guessing): place on a
 * scratch copy of the city, then search again so later picks respect earlier ones.
 */
async function pickSpots(n: number): Promise<{ x: number; y: number }[]> {
  let scratch = (await city()).state
  const spots: { x: number; y: number }[] = []
  for (let i = 0; i < n; i++) {
    let found = false
    for (let x = 8; x < 32 && !found; x += 2) {
      for (let y = 8; y < 32 && !found; y += 2) {
        const r = placeBuilding(scratch, { type: "cottage" as never, x, y }, NOW, `probe-${i}-${x}-${y}-key`)
        if (r.ok) {
          scratch = r.state
          spots.push({ x, y })
          found = true
        }
      }
    }
  }
  return spots
}

const rejectedCode = (r: CommunityResult) => (r.kind === "rejected" ? r.code : r.kind)

// ---------------------------------------------------------------------------
// Production-economy helpers: seed buildings/inventory directly so tests don't
// depend on construction timers or city level.
// ---------------------------------------------------------------------------

/** Applies a mutation to the shared city and commits it (bypasses action billing; test setup only). */
async function mutateCity(fn: (s: CityState) => CityState): Promise<void> {
  const l = await loadCity(COMMUNITY_CITY_ID, { redis })
  if (!l.ok) throw new Error("no city")
  const committed = await commitCity(COMMUNITY_CITY_ID, fn(l.city.state), l.city.version, { redis })
  if (!committed.ok) throw new Error(`seed commit failed: ${committed.error}`)
}

/** Finds a free spot for `type` by asking the engine, like pickSpots does for cottages. */
async function spotFor(type: string): Promise<{ x: number; y: number }> {
  const s = (await city()).state
  for (let x = 8; x < 48; x += 2) {
    for (let y = 8; y < 48; y += 2) {
      const r = placeBuilding({ ...s, level: 99, simoleons: 1_000_000 }, { type: type as never, x, y }, NOW, `probe-${type}-${x}-${y}`)
      if (r.ok) return { x, y }
    }
  }
  throw new Error(`no spot for ${type}`)
}

/** Places `type` on the shared city, finishes construction instantly and returns its id. */
async function addActiveBuilding(type: string): Promise<string> {
  const { x, y } = await spotFor(type)
  let id = ""
  await mutateCity((s) => {
    const r = placeBuilding({ ...s, level: 99 }, { type: type as never, x, y }, NOW, `seed-${type}-${x}-${y}`)
    if (!r.ok) throw new Error(`placing ${type} failed: ${r.error.message}`)
    const added = r.state.buildings.find((b) => !s.buildings.some((o) => o.id === b.id))
    if (!added) throw new Error(`placing ${type} added nothing`)
    id = added.id
    return {
      ...r.state,
      buildings: r.state.buildings.map((b) => (b.id === id ? { ...b, status: "active" as const, endsAt: null } : b)),
    }
  })
  return id
}

const seedInventory = (inv: Record<string, number>) => mutateCity((s) => ({ ...s, inventory: { ...s.inventory, ...inv } }))

/** Marks a building's running job(s) ready — the fixed test clock never advances real timers. */
const markJobReady = (buildingId: string, jobId?: string) =>
  mutateCity((s) => ({
    ...s,
    buildings: s.buildings.map((b) =>
      b.id === buildingId
        ? { ...b, jobs: b.jobs.map((j) => (j.status === "running" && (!jobId || j.id === jobId) ? { ...j, status: "ready" as const, endsAt: NOW } : j)) }
        : b,
    ),
  }))

const building = async (id: string) => (await city()).state.buildings.find((b) => b.id === id)!

/** Runs the community-only expandStorage pseudo-action. */
const expandStorage = (playerId: string, key?: string) =>
  runCommunityAction({
    playerId,
    username: `User_${playerId}`,
    kind: "expandStorage",
    idempotencyKey: key ?? `expand-${++keyN}-${playerId}`,
    requestHash: hashRequest({ kind: "expandStorage" }),
    apply: communityExpandStorage(),
    payload: {},
    clock,
    redis,
    treasuryConfig: ROOMY,
  })

describe("community city", () => {
  it("creates exactly one shared city, idempotently", async () => {
    await ensureCommunityCity(NOW, redis)
    await ensureCommunityCity(NOW, redis)
    const { state, version } = await city()
    expect(version).toBe(0)
    expect(state.simoleons).toBe(COMMUNITY_CONFIG.starterTreasury)
  })

  it("bills the treasury (within the player's allowance), not the wallet, and stamps ownership", async () => {
    const before = (await city()).state
    const res = await act("t2_alice", "placeRoadPath", { tiles: [{ x: 20, y: 22 }, { x: 20, y: 24 }], roadType: "dirt" })
    expect(res.kind).toBe("applied")
    const after = (await city()).state
    expect(after.simoleons).toBe(before.simoleons - 10) // treasury paid 2 dirt road pieces at 5
    const alice = await getPlayer("t2_alice", redis)
    expect(alice!.wallet).toBe(COMMUNITY_CONFIG.starterWallet) // wallet untouched
    expect(alice!.allowance!.spent).toBe(10)
    expect(alice!.stats.spent).toBe(10)
    const roads = after.buildings.filter((b) => b.type === "dirt_road")
    expect(roads.length).toBe(2)
    expect(roads.every((b) => b.ownerId === "t2_alice" && b.ownerName === "User_t2_alice" && b.builtAt === NOW)).toBe(true)
  })

  it("ledgers treasury-paid construction as treasury spending", async () => {
    const before = (await city()).state
    const res = await act("t2_payer", "placeRoadPath", { tiles: [{ x: 20, y: 22 }, { x: 20, y: 24 }], roadType: "dirt" })
    expect(res.kind).toBe("applied")
    const after = (await city()).state
    expect(after.simoleons).toBe(before.simoleons - 10)
    const appended = after.ledger.filter((e) => !before.ledger.some((o) => o.id === e.id))
    expect(appended.filter((e) => e.resource === "simoleons").reduce((n, e) => n + e.delta, 0)).toBe(-10)
  })

  it("lets five accounts build at the same time without losing anyone's work", async () => {
    await layRoad()
    const chosen = await pickSpots(5)
    expect(chosen.length).toBe(5)
    const players = ["t2_a", "t2_b", "t2_c", "t2_d", "t2_e"]
    const before = (await city()).version
    const results = await Promise.all(players.map((p, i) => act(p, "placeBuilding", { type: "cottage", ...chosen[i] })))
    expect(results.map((r) => r.kind)).toEqual(["applied", "applied", "applied", "applied", "applied"])
    const { state, version } = await city()
    expect(version).toBe(before + 5) // five commits, none lost
    const cottages = state.buildings.filter((b) => b.type === "cottage")
    expect(cottages.length).toBe(5)
    expect(new Set(cottages.map((b) => b.ownerId))).toEqual(new Set(players))
    for (const p of players) {
      const doc = await getPlayer(p, redis)
      expect(doc!.wallet).toBe(COMMUNITY_CONFIG.starterWallet)
      expect(doc!.allowance!.spent).toBe(100)
      expect(doc!.rev).toBeGreaterThan(0)
    }
    expect((await getActivity(50, redis)).length).toBeGreaterThanOrEqual(6)
  })

  it("lets exactly one of two players win a contested plot", async () => {
    await layRoad()
    const spot = (await pickSpots(1))[0]
    const [r1, r2] = await Promise.all([
      act("t2_a", "placeBuilding", { type: "cottage", ...spot }),
      act("t2_b", "placeBuilding", { type: "cottage", ...spot }),
    ])
    const kinds = [r1.kind, r2.kind].sort()
    expect(kinds).toEqual(["applied", "rejected"])
    const loser = r1.kind === "rejected" ? "t2_a" : "t2_b"
    expect((await getPlayer(loser, redis))!.allowance?.spent ?? 0).toBe(0) // loser not charged
    expect((await city()).state.buildings.filter((b) => b.type === "cottage").length).toBe(1)
  })

  it("refuses to exceed the daily allowance, and charges nothing (not even a work order)", async () => {
    await layRoad()
    const spot = (await pickSpots(1))[0]
    // A tiny budget: a lone newcomer's limit is floor(pool / 10) = a few coins, far below a 100-coin cottage.
    const tiny = { ...TREASURY_CONFIG, spendRatePct: 1, periodDays: 30 }
    await redis.del(docKey("alloc", dayKey(NOW))) // drop the roomy allocation layRoad opened
    const res = await act("t2_broke", "placeBuilding", { type: "cottage", ...spot }, undefined, tiny) // costs 100
    expect(rejectedCode(res)).toBe("allowance_exceeded")
    const after = (await getPlayer("t2_broke", redis))!
    expect(after.allowance?.spent ?? 0).toBe(0)
    expect(after.workOrders.used).toBe(0)
    expect((await city()).state.buildings.some((b) => b.type === "cottage")).toBe(false)
  })

  it("enforces three work orders per UTC day", async () => {
    await layRoad()
    const chosen = await pickSpots(4)
    expect(chosen.length).toBe(4)
    for (let i = 0; i < 3; i++) expect((await act("t2_worker", "placeBuilding", { type: "cottage", ...chosen[i] })).kind).toBe("applied")
    expect(rejectedCode(await act("t2_worker", "placeBuilding", { type: "cottage", ...chosen[3] }))).toBe("no_work_orders")
    const doc = await getPlayer("t2_worker", redis)
    expect(doc!.workOrders).toEqual({ date: dayKey(NOW), used: 3 })
    expect(doc!.allowance!.spent).toBe(300) // 4th was not charged
  })

  it("only owners (or moderators) may remove a building", async () => {
    await layRoad()
    const spot = (await pickSpots(1))[0]
    expect((await act("t2_owner", "placeBuilding", { type: "cottage", ...spot })).kind).toBe("applied")
    const cottage = (await city()).state.buildings.find((b) => b.type === "cottage")!
    expect(rejectedCode(await act("t2_other", "demolishBuilding", { buildingId: cottage.id }))).toBe("not_owner")
    expect((await city()).state.buildings.some((b) => b.id === cottage.id)).toBe(true)
    expect((await act("t2_mod", "demolishBuilding", { buildingId: cottage.id })).kind).toBe("applied")
    expect((await city()).state.buildings.some((b) => b.id === cottage.id)).toBe(false)
  })

  it("lets the owner remove their own building", async () => {
    await layRoad()
    const spot = (await pickSpots(1))[0]
    await act("t2_owner", "placeBuilding", { type: "cottage", ...spot })
    const cottage = (await city()).state.buildings.find((b) => b.type === "cottage")!
    expect((await act("t2_owner", "demolishBuilding", { buildingId: cottage.id })).kind).toBe("applied")
  })

  it("does not let a non-owner bulldoze someone else's road", async () => {
    await act("t2_owner", "placeRoadPath", { tiles: [{ x: 20, y: 22 }], roadType: "dirt" })
    expect(rejectedCode(await act("t2_other", "bulldozeRoadPath", { tiles: [{ x: 20, y: 22 }] }))).toBe("not_owner")
  })

  it("protects the starter City Hall from non-moderators", async () => {
    const hall = (await city()).state.buildings.find((b) => b.type === "city_hall")!
    // The engine itself refuses to demolish City Hall; the diff rule must also hold for unowned pieces.
    const after = { ...(await city()).state, buildings: (await city()).state.buildings.filter((b) => b.id !== hall.id) }
    expect(ownershipViolation((await city()).state, after, "t2_x", false)?.code).toBe("not_owner")
    expect(ownershipViolation((await city()).state, after, "t2_mod", true)).toBeNull()
  })

  it("lets any player pay to upgrade a road piece, but not move it", async () => {
    await act("t2_owner", "placeRoadPath", { tiles: [{ x: 20, y: 22 }], roadType: "dirt" })
    const before = (await city()).state
    const road = before.buildings.find((b) => b.type === "dirt_road")!
    const upgraded = {
      ...before,
      buildings: before.buildings.map((b) => (b.id === road.id ? { ...b, type: "street" } : b)),
    }
    expect(ownershipViolation(before, upgraded, "t2_other", false)).toBeNull()
    const moved = {
      ...before,
      buildings: before.buildings.map((b) => (b.id === road.id ? { ...b, x: b.x + 1 } : b)),
    }
    expect(ownershipViolation(before, moved, "t2_other", false)?.code).toBe("not_owner")
  })

  it("treats residential tier/plan changes as owned upgrades", async () => {
    await layRoad()
    const spot = (await pickSpots(1))[0]
    await act("t2_owner", "placeBuilding", { type: "cottage", ...spot })
    const before = (await city()).state
    const cottage = before.buildings.find((b) => b.type === "cottage")!
    const upgraded = {
      ...before,
      buildings: before.buildings.map((b) =>
        b.id === cottage.id ? { ...b, tier: "house_2" as never, evolutionStage: 1, plan: { stage: 1 } as never } : b,
      ),
    }
    expect(ownershipViolation(before, upgraded, "t2_other", false)?.code).toBe("not_owner")
    expect(ownershipViolation(before, upgraded, "t2_owner", false)).toBeNull()
  })

  it("rejects actions outside the community allowlist", async () => {
    const res = await act("t2_a", "collectNeoBank" as never, {})
    expect(rejectedCode(res)).toBe("action_not_allowed")
    expect(rejectedCode(await act("t2_a", "municipalTrade", { side: "buy", itemId: "wood", qty: 1 }))).toBe("action_not_allowed")
  })

  it("restricts expandPlot to moderators", async () => {
    const plot = (await import("../../game/config")).PLOTS.find((p) => !(p as { startsUnlocked?: boolean }).startsUnlocked) ?? (await import("../../game/config")).PLOTS[1]
    expect(rejectedCode(await act("t2_a", "expandPlot", { plotId: plot.id }))).toBe("mod_only")
  })

  it("replays an identical request without charging twice, and rejects key reuse", async () => {
    const payload = { tiles: [{ x: 20, y: 22 }, { x: 20, y: 24 }], roadType: "dirt" }
    const first = await act("t2_a", "placeRoadPath", payload, "replay-key-0001")
    expect(first.kind).toBe("applied")
    const again = await act("t2_a", "placeRoadPath", payload, "replay-key-0001")
    expect(again.kind).toBe("replayed")
    expect((await getPlayer("t2_a", redis))!.allowance!.spent).toBe(10)
    const reused = await act("t2_a", "placeRoadPath", { tiles: [{ x: 20, y: 26 }], roadType: "dirt" }, "replay-key-0001")
    expect(reused.kind).toBe("key_reuse")
  })

  it("keeps money conserved: the treasury drops by exactly what players' allowances record", async () => {
    const treasury0 = (await city()).state.simoleons
    await act("t2_a", "placeRoadPath", { tiles: [{ x: 20, y: 22 }, { x: 20, y: 24 }, { x: 20, y: 26 }], roadType: "dirt" })
    await act("t2_b", "placeRoadPath", { tiles: [{ x: 20, y: 28 }], roadType: "dirt" })
    const a = (await getPlayer("t2_a", redis))!
    const b = (await getPlayer("t2_b", redis))!
    expect(a.wallet + b.wallet).toBe(2 * COMMUNITY_CONFIG.starterWallet) // wallets untouched
    const billed = a.allowance!.spent + b.allowance!.spent
    expect(billed).toBe(a.stats.spent + b.stats.spent)
    expect((await city()).state.simoleons).toBe(treasury0 - billed)
  })
})

describe("community production", () => {
  // Buildings must touch a road connected to City Hall; the shared city starts with none.
  beforeEach(() => layRoad())

  it("runs a factory job end to end: work order spent, shared output collected by another member", async () => {
    const factoryId = await addActiveBuilding("small_factory")
    const start = await act("t3_alice", "startFactoryJob", { buildingId: factoryId, recipeId: "raw_metal" })
    expect(start.kind).toBe("applied")

    let b = await building(factoryId)
    expect(b.jobs).toHaveLength(1)
    const job = b.jobs[0]
    expect(job.startedByPlayerId).toBe("t3_alice")
    expect(job.startedByUsername).toBe("User_t3_alice")
    expect((await getPlayer("t3_alice", redis))!.workOrders.used).toBe(1)

    await markJobReady(factoryId, job.id)
    const metalBefore = (await city()).state.inventory.metal ?? 0
    const collect = await act("t3_bob", "collectFactoryJob", { buildingId: factoryId, jobId: job.id })
    expect(collect.kind).toBe("applied")
    expect(((await city()).state.inventory.metal ?? 0) - metalBefore).toBeGreaterThan(0)
    expect((await building(factoryId)).jobs).toHaveLength(0)
    expect((await getPlayer("t3_bob", redis))!.workOrders.used).toBe(0) // collecting is free
  })

  it("craft job deducts exactly the recipe inputs from the shared warehouse", async () => {
    const storeId = await addActiveBuilding("building_supplies_store")
    await seedInventory({ metal: 5, wood: 3 })

    const start = await act("t3_cara", "startCraftJob", { buildingId: storeId, recipeId: "nails" })
    expect(start.kind).toBe("applied")
    let s = (await city()).state
    expect(s.inventory.metal).toBe(3) // nails: { metal: 2 }
    const job = (await building(storeId)).jobs[0]
    expect(job.inputs).toEqual({ metal: 2 })
    expect(job.startedByPlayerId).toBe("t3_cara")

    // A second job needs 2 more metal; only 3 remain minus nothing else spent — it fits once.
    const second = await act("t3_dan", "startCraftJob", { buildingId: storeId, recipeId: "nails" })
    expect(second.kind).toBe("applied")
    s = (await city()).state
    expect(s.inventory.metal).toBe(1)

    // Third job: only 1 metal left — rejected without touching inventory or work orders.
    const third = await act("t3_eve", "startCraftJob", { buildingId: storeId, recipeId: "nails" })
    expect(rejectedCode(third)).toBe("insufficient_input")
    s = (await city()).state
    expect(s.inventory.metal).toBe(1)
    expect((await building(storeId)).jobs).toHaveLength(2)
    expect((await getPlayer("t3_eve", redis))!.workOrders.used).toBe(0)
  })

  it("collects a finished craft job into the warehouse and replays safely", async () => {
    const storeId = await addActiveBuilding("building_supplies_store")
    await seedInventory({ metal: 5 })
    const start = await act("t3_fay", "startCraftJob", { buildingId: storeId, recipeId: "nails" }, "craft-replay-1")
    expect(start.kind).toBe("applied")
    const job = (await building(storeId)).jobs[0]

    // Same idempotency key replays the stored response; materials are not deducted twice.
    const replay = await act("t3_fay", "startCraftJob", { buildingId: storeId, recipeId: "nails" }, "craft-replay-1")
    expect(replay.kind).toBe("replayed")
    expect((await city()).state.inventory.metal).toBe(3)
    expect((await building(storeId)).jobs).toHaveLength(1)

    await markJobReady(storeId, job.id)
    const nailsBefore = (await city()).state.inventory.nails ?? 0
    const collect = await act("t3_gus", "collectCraftJob", { buildingId: storeId, jobId: job.id })
    expect(collect.kind).toBe("applied")
    expect(((await city()).state.inventory.nails ?? 0) - nailsBefore).toBe(1)
  })

  it("lets only the job starter (or a moderator) cancel a running job, with the engine refund", async () => {
    const storeId = await addActiveBuilding("building_supplies_store")
    await seedInventory({ metal: 5 })
    await act("t3_hank", "startCraftJob", { buildingId: storeId, recipeId: "nails" })
    const job = (await building(storeId)).jobs[0]
    expect((await city()).state.inventory.metal).toBe(3)

    expect(rejectedCode(await act("t3_iris", "cancelCraftJob", { buildingId: storeId, jobId: job.id }))).toBe("not_owner")
    expect((await building(storeId)).jobs).toHaveLength(1)

    const cancel = await act("t3_hank", "cancelCraftJob", { buildingId: storeId, jobId: job.id })
    expect(cancel.kind).toBe("applied")
    // floor(2 * 0.5) = 1 metal refunded into the shared warehouse.
    expect((await city()).state.inventory.metal).toBe(4)
    expect((await building(storeId)).jobs).toHaveLength(0)

    // Moderators may cancel anyone's job.
    await act("t3_hank", "startCraftJob", { buildingId: storeId, recipeId: "nails" })
    const job2 = (await building(storeId)).jobs[0]
    expect((await act("t2_mod", "cancelCraftJob", { buildingId: storeId, jobId: job2.id })).kind).toBe("applied")
  })

  it("rejects cancelling a factory job started by someone else", async () => {
    const factoryId = await addActiveBuilding("small_factory")
    await act("t3_jack", "startFactoryJob", { buildingId: factoryId, recipeId: "raw_wood" })
    const job = (await building(factoryId)).jobs[0]
    expect(rejectedCode(await act("t3_kate", "cancelFactoryJob", { buildingId: factoryId, jobId: job.id }))).toBe("not_owner")
    expect((await act("t3_jack", "cancelFactoryJob", { buildingId: factoryId, jobId: job.id })).kind).toBe("applied")
    expect((await building(factoryId)).jobs).toHaveLength(0) // factory jobs refund nothing
  })

  it("delivers construction materials to a zone plan, billing Simoleons to the allowance when the stage starts", async () => {
    const cottageId = await addActiveBuilding("cottage")
    await mutateCity((s) => ({
      ...s,
      inventory: { ...s.inventory, wood: 10 },
      buildings: s.buildings.map((b) =>
        b.id === cottageId
          ? {
              ...b,
              ownerId: "t3_liam",
              ownerName: "User_t3_liam",
              plan: {
                tier: "house_2" as never,
                stage: 1,
                stages: [{ materials: { wood: 4 }, delivered: {}, durationSeconds: 60, startedAt: null, endsAt: null, coinsCost: 50 }],
              },
            }
          : b,
      ),
    }))

    // Non-owner cannot deliver to someone else's plan (plan diff = owned change).
    expect(rejectedCode(await act("t3_mia", "deliverMaterial", { buildingId: cottageId, material: "wood", qty: 2 }))).toBe("not_owner")

    const deliver = await act("t3_liam", "deliverMaterial", { buildingId: cottageId, material: "wood", qty: 4 })
    expect(deliver.kind).toBe("applied")
    let s = (await city()).state
    expect(s.inventory.wood).toBe(6)
    let stage = buildingPlanStage(s, cottageId)
    expect(stage.delivered.wood).toBe(4)
    // Delivering materials alone does not start construction or bill coins.
    expect(stage.startedAt).toBeNull()
    expect((await getPlayer("t3_liam", redis))!.allowance!.spent).toBe(0)

    const start = await act("t3_liam", "startPlanStage", { buildingId: cottageId })
    expect(start.kind).toBe("applied")
    s = (await city()).state
    const liam = (await getPlayer("t3_liam", redis))!
    expect(liam.allowance!.spent).toBe(50) // stage coinsCost billed to the allowance
    expect(liam.workOrders.used).toBe(2)
    stage = buildingPlanStage(s, cottageId)
    expect(stage.startedAt).not.toBeNull()
  })

  it("discards only the requested stock and refuses special items", async () => {
    await seedInventory({ wood: 5 })
    const discard = await act("t3_ned", "discardItem", { itemId: "wood", qty: 2 })
    expect(discard.kind).toBe("applied")
    expect((await city()).state.inventory.wood).toBe(3)
    expect(rejectedCode(await act("t3_ned", "discardItem", { itemId: "wood", qty: 99 }))).toBe("invalid_state")
    expect((await city()).state.inventory.wood).toBe(3)
  })

  it("counts production starts against the daily work-order limit", async () => {
    const factoryId = await addActiveBuilding("small_factory")
    const storeId = await addActiveBuilding("building_supplies_store")
    await seedInventory({ metal: 10 })
    expect((await act("t3_olive", "startFactoryJob", { buildingId: factoryId, recipeId: "raw_metal" })).kind).toBe("applied")
    expect((await act("t3_olive", "startCraftJob", { buildingId: storeId, recipeId: "nails" })).kind).toBe("applied")
    expect((await act("t3_olive", "startFactoryJob", { buildingId: factoryId, recipeId: "raw_wood" })).kind).toBe("applied")
    expect((await getPlayer("t3_olive", redis))!.workOrders.used).toBe(3)

    const { x, y } = await spotFor("cottage")
    const fourth = await act("t3_olive", "placeBuilding", { type: "cottage", x, y })
    expect(rejectedCode(fourth)).toBe("no_work_orders")
  })

  it("keeps purchaseCraftSlot and City Cash spending closed", async () => {
    const storeId = await addActiveBuilding("building_supplies_store")
    const before = (await city()).state
    expect(rejectedCode(await act("t3_pete", "purchaseCraftSlot", { buildingId: storeId }))).toBe("action_not_allowed")
    expect(rejectedCode(await act("t3_pete", "spendCityCashSpeedup", { buildingId: storeId }))).toBe("action_not_allowed")
    expect((await city()).state.cityCash).toBe(before.cityCash)
    expect((await building(storeId)).craftSlotPurchases ?? 0).toBe(0)
  })

  it("serializes concurrent craft starts so materials are never consumed twice", async () => {
    const storeId = await addActiveBuilding("building_supplies_store")
    await seedInventory({ metal: 3 }) // exactly one nails job (needs 2)
    const [r1, r2] = await Promise.all([
      act("t3_q1", "startCraftJob", { buildingId: storeId, recipeId: "nails" }),
      act("t3_q2", "startCraftJob", { buildingId: storeId, recipeId: "nails" }),
    ])
    expect([r1.kind, r2.kind].sort()).toEqual(["applied", "rejected"])
    const s = (await city()).state
    expect(s.inventory.metal).toBe(1) // one job consumed 2, the loser changed nothing
    expect((await building(storeId)).jobs).toHaveLength(1)
  })

  it("keeps a ready job when the warehouse is full, then collects after discarding", async () => {
    const factoryId = await addActiveBuilding("small_factory")
    await act("t3_r1", "startFactoryJob", { buildingId: factoryId, recipeId: "raw_metal" })
    const job = (await building(factoryId)).jobs[0]
    await markJobReady(factoryId, job.id)

    // Fill the warehouse past capacity (startingCapacity 200, no storage buildings connected).
    await mutateCity((s) => ({
      ...s,
      inventory: { timber: 0, stone: 0, planks: 250, bricks: 0, food: 0, metal: 0, goods: 0 },
    }))
    expect(rejectedCode(await act("t3_r2", "collectFactoryJob", { buildingId: factoryId, jobId: job.id }))).toBe("storage_full")
    expect((await building(factoryId)).jobs[0].status).toBe("ready") // retained, not lost

    expect((await act("t3_r2", "discardItem", { itemId: "planks", qty: 60 })).kind).toBe("applied")
    expect((await act("t3_r2", "collectFactoryJob", { buildingId: factoryId, jobId: job.id })).kind).toBe("applied")
    expect((await city()).state.inventory.metal).toBe(1)
  })

  it("expands shared storage for moderators only, atomically with the city commit", async () => {
    const capBefore = (await city()).state.storageExpansionsUsed ?? 0
    expect(rejectedCode(await expandStorage("t3_quin"))).toBe("mod_only")
    expect((await expandStorage("t2_mod", "expand-mod-1")).kind).toBe("applied")
    const s = (await city()).state
    expect(s.storageExpansionsUsed).toBe(capBefore + 1)
    // Replay: same key returns the stored result without granting twice.
    expect((await expandStorage("t2_mod", "expand-mod-1")).kind).toBe("replayed")
    expect((await city()).state.storageExpansionsUsed).toBe(capBefore + 1)
  })
})

function buildingPlanStage(s: CityState, buildingId: string) {
  const b = s.buildings.find((x) => x.id === buildingId)!
  return b.plan!.stages[b.plan!.stage - 1]
}
