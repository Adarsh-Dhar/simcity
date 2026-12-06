import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { placeBuilding } from "../../game/engine"
import type { CityState } from "../../game/types"
import { COMMUNITY_CITY_ID } from "../../shared/community"
import { REPUTATION_CONFIG, WORK_ORDERS_BY_RANK } from "../../shared/reputation"
import { TREASURY_CONFIG } from "../../shared/treasury"
import { CityActionSchema, engineCallFor, type CityActionRequest } from "../cityActions"
import { commitCity, loadCity } from "../cities"
import { ensureCommunityCity, ensurePlayer, getActivity, runCommunityAction, setModeratorChecker, type CommunityResult } from "../community"
import { setRedisClient } from "../db"
import { hashRequest } from "../idempotency"
import { createMemoryRedis } from "../memoryRedis"
import {
  PENDING_KEY,
  applyModAction,
  applyOutcomes,
  categoryBucket,
  computeRank,
  dayKey,
  emptyRep,
  evaluateRank,
  getActivityProfile,
  getAuditLog,
  getLeaderboard,
  getRep,
  runReputationJob,
  scoreRep,
  verifyDueTasks,
  votingEligible,
  weekStartKey,
  type JudgedTask,
  type RepDoc,
  type TaskDoc,
} from "../reputation"

const DAY = 24 * 60 * 60 * 1000
/** The whole treasury per day, so the daily allowance never gets in the way of rank tests. */
const ROOMY = { ...TREASURY_CONFIG, spendRatePct: 100, periodDays: 1 }
const T0 = 1_700_000_000_000

let redis: ReturnType<typeof createMemoryRedis>
let keyN = 0

beforeEach(async () => {
  redis = createMemoryRedis()
  setRedisClient(redis)
  setModeratorChecker(async (id) => id === "t2_mod")
  keyN = 0
  await ensureCommunityCity(T0, redis)
})
afterEach(() => {
  setRedisClient(undefined)
  setModeratorChecker(undefined)
})

/** Runs one action as a player at an explicit time. */
async function actAt(now: number, playerId: string, kind: CityActionRequest["kind"], payload: unknown): Promise<CommunityResult> {
  const idempotencyKey = `rep-key-${++keyN}-${playerId}`
  const req = CityActionSchema.parse({ kind, payload, cityVersion: 0, idempotencyKey })
  return runCommunityAction({
    playerId,
    username: `User_${playerId}`,
    kind: req.kind,
    idempotencyKey,
    requestHash: hashRequest({ kind: req.kind, payload: req.payload }),
    apply: engineCallFor(req),
    clock: () => now,
    redis,
    treasuryConfig: ROOMY, // ranking tests aren't about the allowance
  })
}

const city = async (): Promise<CityState> => {
  const l = await loadCity(COMMUNITY_CITY_ID, { redis })
  if (!l.ok) throw new Error("no city")
  return l.city.state
}

async function layRoad() {
  const res = await actAt(T0, "t2_roadie", "placeRoadPath", {
    tiles: Array.from({ length: 12 }, (_, i) => ({ x: 20, y: 8 + 2 * i })),
    roadType: "dirt",
  })
  expect(res.kind === "rejected" ? res.message : res.kind).toBe("applied")
}

/**
 * Places starter power and water service through the engine directly, so the
 * community city can host more than one finished home. City Hall no longer
 * provides utilities, and completed homes create demand that blocks further
 * placement until supply exists. Bypasses the action layer: no work orders,
 * no verification tasks.
 */
async function layUtilities() {
  const l = await loadCity(COMMUNITY_CITY_ID, { redis })
  if (!l.ok) throw new Error("no city")
  let state = l.city.state
  for (const [type, x, y] of [["wind_turbine", 18, 8], ["water_tower", 18, 12]] as const) {
    const r = placeBuilding(state, { type: type as never, x, y }, T0)
    if (!r.ok) throw new Error(`placing ${type} failed: ${r.error.message}`)
    state = r.state
  }
  // The utilities cost more than the starter treasury's spendable share; top
  // the city back up so member actions stay above the protected reserve.
  state = { ...state, simoleons: state.simoleons + 200_000 }
  const committed = await commitCity(COMMUNITY_CITY_ID, state, l.city.version, { redis })
  if (!committed.ok) throw new Error("utility commit failed")
}

/** `n` non-overlapping valid cottage anchors, found by asking the engine. */
async function pickSpots(n: number): Promise<{ x: number; y: number }[]> {
  let scratch = await city()
  const spots: { x: number; y: number }[] = []
  for (let i = 0; i < n; i++) {
    let found = false
    for (let x = 8; x < 32 && !found; x += 2) {
      for (let y = 8; y < 32 && !found; y += 2) {
        const r = placeBuilding(scratch, { type: "cottage" as never, x, y }, T0, `probe-${i}-${x}-${y}-key`)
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

const pendingCount = async () => (await redis.zRange(PENDING_KEY, 0, -1, { by: "rank" })).length

function task(over: Partial<TaskDoc> & { id: string }): TaskDoc {
  return {
    playerId: "t2_p",
    kind: "build",
    buildingId: "b1",
    category: "housing",
    level: 1,
    stage: 0,
    createdAt: T0,
    verifyAt: T0 + DAY,
    status: "pending",
    ...over,
  }
}
const verified = (t: TaskDoc): JudgedTask => ({ task: t, outcome: "verified" })

/** A reputation document with the given facts, for rank tests. */
function repWith(over: Partial<RepDoc>, now: number): RepDoc {
  return { ...emptyRep("t2_p", now), ...over }
}

describe("activity ranking: pure rules", () => {
  it("buckets building categories and ignores roads", () => {
    expect(categoryBucket("cottage")).toBe("housing")
    expect(categoryBucket("dirt_road")).toBeNull()
    expect(categoryBucket("no_such_building")).toBeNull()
  })

  it("caps points per UTC day and keeps counting verified tasks", () => {
    const tasks = Array.from({ length: 7 }, (_, i) => verified(task({ id: `t${i}`, createdAt: T0 + i })))
    const rep = applyOutcomes(emptyRep("t2_p", T0), tasks, T0 + DAY)
    expect(rep.pointsAll).toBe(REPUTATION_CONFIG.dailyCap) // 7 x 10 capped to 50
    expect(rep.verified).toBe(7)
    expect(rep.daily[dayKey(T0)]).toBe(50)
    expect(rep.firstActiveAt).toBe(T0)
  })

  it("scores upgrades lower than builds and counts rejected tasks only against acceptance", () => {
    const rep = applyOutcomes(
      emptyRep("t2_p", T0),
      [verified(task({ id: "a" })), verified(task({ id: "b", kind: "upgrade" })), { task: task({ id: "c" }), outcome: "rejected" }],
      T0,
    )
    expect(rep.pointsAll).toBe(15)
    expect(rep.rejected).toBe(1)
    expect(rep.verified).toBe(2)
  })

  it("applies the reliability multiplier only after enough judged tasks", () => {
    const few = repWith({ verified: 2, rejected: 2, pointsAll: 20, daily: { [dayKey(T0)]: 20 } }, T0)
    expect(scoreRep(few, T0).multiplier).toBe(1) // 4 judged < 5
    const many = repWith({ verified: 5, rejected: 5, pointsAll: 100, daily: { [dayKey(T0)]: 100 } }, T0)
    const s = scoreRep(many, T0)
    expect(s.acceptance).toBe(0.5)
    expect(s.multiplier).toBe(0.75)
    expect(s.score30).toBe(75)
  })

  it("drops points older than the 30-day window from the 30-day score only", () => {
    const rep = repWith({ pointsAll: 30, daily: { [dayKey(T0 - 40 * DAY)]: 20, [dayKey(T0 - 2 * DAY)]: 10 } }, T0)
    const s = scoreRep(rep, T0)
    expect(s.points30).toBe(10)
    expect(s.pointsAll).toBe(30)
    expect(s.activeDays30).toBe(1)
  })

  it("computes weekly points from the current UTC week only", () => {
    const monday = weekStartKey(T0)
    const lastWeek = dayKey(Date.parse(monday) - DAY)
    const rep = repWith({ pointsAll: 30, daily: { [monday]: 10, [lastWeek]: 20 } }, T0)
    expect(scoreRep(rep, T0).scoreWeek).toBe(10)
  })

  const earned = (over: Partial<RepDoc>): RepDoc => {
    const first = T0 - 90 * DAY
    const daily: Record<string, number> = {}
    for (let i = 0; i < 16; i++) daily[dayKey(T0 - i * DAY)] = 10
    return repWith(
      { verified: 45, rejected: 1, firstActiveAt: first, daily, byCategory: { housing: 20, commerce: 15, industry: 10, services: 0 }, ...over },
      T0,
    )
  }

  it("ranks by absolute milestones, never auto-promoting to Steward", () => {
    expect(computeRank(emptyRep("t2_p", T0), T0)).toBe("newcomer")
    expect(computeRank(earned({}), T0)).toBe("proven")
    expect(computeRank(earned({ stewardAppointed: true }), T0)).toBe("steward")
    // appointed but not yet qualified stays Proven
    expect(computeRank(earned({ stewardAppointed: true, verified: 30 }), T0)).toBe("proven")
  })

  it("does not demote automatically, and obeys freeze and override", () => {
    const base = earned({ rank: "proven" })
    const inactive = { ...base, daily: {} }
    expect(computeRank(inactive, T0)).not.toBe("proven") // not earned any more...
    expect(evaluateRank(inactive, T0)).toBe("proven") // ...but never auto-demoted
    expect(evaluateRank({ ...earned({}), frozen: true, rank: "newcomer" }, T0)).toBe("newcomer")
    expect(evaluateRank({ ...earned({}), override: "contributor", rank: "newcomer" }, T0)).toBe("contributor")
  })

  it("requires Resident and recent activity to be eligible to vote", () => {
    const daily = { [dayKey(T0)]: 10, [dayKey(T0 - DAY)]: 10, [dayKey(T0 - 2 * DAY)]: 10 }
    expect(votingEligible(repWith({ rank: "resident", daily }, T0), T0)).toBe(true)
    expect(votingEligible(repWith({ rank: "newcomer", daily }, T0), T0)).toBe(false)
    expect(votingEligible(repWith({ rank: "resident", daily: { [dayKey(T0)]: 10 } }, T0), T0)).toBe(false)
    expect(votingEligible(repWith({ rank: "resident", daily: { [dayKey(T0 - 20 * DAY)]: 10, [dayKey(T0 - 21 * DAY)]: 10, [dayKey(T0 - 22 * DAY)]: 10 } }, T0), T0)).toBe(false)
  })
})

describe("activity ranking: capture and verification", () => {
  it("creates a pending task for a building but never for roads", async () => {
    await layRoad()
    expect(await pendingCount()).toBe(0) // roads earn nothing
    const spot = (await pickSpots(1))[0]
    expect((await actAt(T0, "t2_priya", "placeBuilding", { type: "cottage", ...spot })).kind).toBe("applied")
    expect(await pendingCount()).toBe(1)
  })

  it("verifies a building that is still standing after 24 hours and awards points", async () => {
    await layRoad()
    const spot = (await pickSpots(1))[0]
    await actAt(T0, "t2_priya", "placeBuilding", { type: "cottage", ...spot })

    const early = await verifyDueTasks(T0 + DAY - 1000, redis)
    expect(early.verified + early.rejected).toBe(0) // not due yet

    const res = await verifyDueTasks(T0 + DAY + 1000, redis)
    expect(res).toMatchObject({ verified: 1, rejected: 0 })
    const rep = (await getRep("t2_priya", redis))!
    expect(rep.verified).toBe(1)
    expect(rep.pointsAll).toBe(REPUTATION_CONFIG.points.build)
    expect(rep.byCategory.housing).toBe(1)
    expect(await pendingCount()).toBe(0)
  })

  it("rejects a building demolished before it verified, with no points", async () => {
    await layRoad()
    const spot = (await pickSpots(1))[0]
    await actAt(T0, "t2_flip", "placeBuilding", { type: "cottage", ...spot })
    const cottage = (await city()).buildings.find((b) => b.type === "cottage")!
    expect((await actAt(T0 + 3600_000, "t2_flip", "demolishBuilding", { buildingId: cottage.id })).kind).toBe("applied")

    const res = await verifyDueTasks(T0 + DAY + 1000, redis)
    expect(res).toMatchObject({ verified: 0, rejected: 1 })
    const rep = (await getRep("t2_flip", redis))!
    expect(rep.pointsAll).toBe(0)
    expect(rep.rejected).toBe(1)
  })

  it("is idempotent: running the job twice never double-counts", async () => {
    await layRoad()
    const spot = (await pickSpots(1))[0]
    await actAt(T0, "t2_priya", "placeBuilding", { type: "cottage", ...spot })
    const at = T0 + DAY + 1000
    await runReputationJob(at, redis)
    const first = await getRep("t2_priya", redis)
    const again = await runReputationJob(at + 1000, redis)
    expect(again.verify.verified).toBe(0)
    expect(await getRep("t2_priya", redis)).toEqual(first)
  })

  it("promotes a steady player to Resident, announces it, and raises her work orders", async () => {
    await layRoad()
    await layUtilities()
    const spots = await pickSpots(8)
    expect(spots.length).toBe(8)
    // One building on each of three days across a week (3 active days, 7+ days since the first).
    for (const [i, day] of [0, 3, 7].entries()) {
      expect((await actAt(T0 + day * DAY, "t2_priya", "placeBuilding", { type: "cottage", ...spots[i] })).kind).toBe("applied")
    }
    const at = T0 + 9 * DAY
    const job = await runReputationJob(at, redis)
    expect(job.verify.verified).toBe(3)

    const profile = await getActivityProfile("t2_priya", at, redis)
    expect(profile.rank).toBe("resident")
    expect(profile.verified).toBe(3)
    expect(profile.activeDays30).toBe(3)
    expect(profile.votingEligible).toBe(true)
    expect(profile.nextRank).toBe("contributor")
    expect(profile.progress.find((p) => p.label === "Verified tasks")).toMatchObject({ have: 3, need: 10, met: false })
    expect((await getActivity(20, redis)).some((e) => e.kind === "rank" && e.summary.includes("Resident"))).toBe(true)

    // Resident gets 4 work orders a day (Newcomer 3): the 4th build succeeds and the 5th is refused.
    expect(WORK_ORDERS_BY_RANK.resident).toBe(4)
    for (let i = 0; i < 4; i++) {
      const r = await actAt(at, "t2_priya", "placeBuilding", { type: "cottage", ...spots[3 + i] })
      expect(r.kind === "rejected" ? r.message : r.kind).toBe("applied")
    }
    const fifth = await actAt(at, "t2_priya", "placeBuilding", { type: "cottage", ...(await pickSpots(1))[0] })
    expect(fifth.kind === "rejected" ? fifth.code : fifth.kind).toBe("no_work_orders")
  })

  it("keeps a newcomer at three work orders a day", async () => {
    await layRoad()
    const spots = await pickSpots(4)
    for (let i = 0; i < 3; i++) expect((await actAt(T0, "t2_new", "placeBuilding", { type: "cottage", ...spots[i] })).kind).toBe("applied")
    const fourth = await actAt(T0, "t2_new", "placeBuilding", { type: "cottage", ...spots[3] })
    expect(fourth.kind === "rejected" ? fourth.code : fourth.kind).toBe("no_work_orders")
  })
})

describe("activity ranking: leaderboards and moderators", () => {
  async function priyaWithOneVerifiedBuild() {
    await layRoad()
    const spot = (await pickSpots(1))[0]
    await actAt(T0, "t2_priya", "placeBuilding", { type: "cottage", ...spot })
    await ensurePlayer("t2_other", "User_t2_other", T0, redis)
    return T0 + DAY + 1000
  }

  it("lists players by verified activity on the 30-day, weekly, all-time and newcomer boards", async () => {
    const at = await priyaWithOneVerifiedBuild()
    await runReputationJob(at, redis)
    for (const board of ["30d", "all", "newcomers"] as const) {
      const rows = await getLeaderboard(board, 10, at, redis)
      expect(rows.map((r) => [r.playerId, r.score, r.rank])).toEqual([["t2_priya", 10, "newcomer"]])
      expect(rows[0].username).toBe("User_t2_priya")
    }
    expect((await getLeaderboard("week", 10, at, redis)).map((r) => r.playerId)).toEqual(["t2_priya"])
    // The roadie only laid roads and the other player did nothing: neither is ranked.
    expect((await getLeaderboard("all", 10, at, redis)).some((r) => r.playerId === "t2_roadie")).toBe(false)
  })

  it("removes ranked-up players from the newcomers board", async () => {
    const at = await priyaWithOneVerifiedBuild()
    await runReputationJob(at, redis)
    expect((await getLeaderboard("newcomers", 10, at, redis)).length).toBe(1)
    await applyModAction("t2_mod", "Mod", { action: "set_rank", playerId: "t2_priya", rank: "proven" }, at, redis)
    await runReputationJob(at + 1000, redis)
    expect(await getLeaderboard("newcomers", 10, at, redis)).toEqual([])
    expect((await getLeaderboard("30d", 10, at, redis)).length).toBe(1) // still on the main board
  })

  it("lets moderators override, freeze and appoint, and writes an audit log", async () => {
    const at = await priyaWithOneVerifiedBuild()
    await runReputationJob(at, redis)

    const set = await applyModAction("t2_mod", "ModUser", { action: "set_rank", playerId: "t2_priya", rank: "contributor" }, at, redis)
    expect(set.ok && set.rep.rank).toBe("contributor")
    const cleared = await applyModAction("t2_mod", "ModUser", { action: "set_rank", playerId: "t2_priya", rank: null }, at, redis)
    expect(cleared.ok && cleared.rep.rank).toBe("newcomer") // back to what activity has earned
    const appointed = await applyModAction("t2_mod", "ModUser", { action: "appoint_steward", playerId: "t2_priya" }, at, redis)
    expect(appointed.ok && appointed.rep.stewardAppointed).toBe(true)
    expect(appointed.ok && appointed.rep.rank).toBe("newcomer") // appointment alone skips no requirements
    const frozen = await applyModAction("t2_mod", "ModUser", { action: "freeze", playerId: "t2_priya", frozen: true }, at, redis)
    expect(frozen.ok && frozen.rep.frozen).toBe(true)

    const audit = (await getAuditLog(10, redis)) as { action: string; actorName: string; targetName: string }[]
    expect(audit.map((a) => a.action).sort()).toEqual(["appoint_steward", "freeze", "set_rank", "set_rank"])
    expect(audit[0].actorName).toBe("ModUser")
    expect(audit[0].targetName).toBe("User_t2_priya")
  })

  it("rejects moderator actions on players that don't exist", async () => {
    const res = await applyModAction("t2_mod", "ModUser", { action: "freeze", playerId: "t2_ghost", frozen: true }, T0, redis)
    expect(res).toEqual({ ok: false, code: "invalid_target" })
  })
})
