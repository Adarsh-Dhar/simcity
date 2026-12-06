import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { COMMUNITY_CITY_ID, COMMUNITY_CONFIG } from "../../shared/community"
import { TREASURY_CONFIG, allocatedOf, type TreasuryConfig } from "../../shared/treasury"
import { CityActionSchema, engineCallFor, type CityActionRequest } from "../cityActions"
import { loadCity } from "../cities"
import { dayKey, ensureCommunityCity, ensurePlayer, getPlayer, runCommunityAction, setModeratorChecker, type CommunityResult } from "../community"
import { docKey, setRedisClient } from "../db"
import { hashRequest } from "../idempotency"
import { createMemoryRedis } from "../memoryRedis"
import { currentAllowance, dailySpentKey, ensureDayAllocation, getSpentToday, getTreasuryView } from "../treasury"

const DAY = 24 * 60 * 60 * 1000
const T0 = 1_700_000_000_000
let now = T0
const clock = () => now

let redis: ReturnType<typeof createMemoryRedis>
let keyN = 0
beforeEach(async () => {
  redis = createMemoryRedis()
  setRedisClient(redis)
  setModeratorChecker(async (id) => id === "t2_mod")
  keyN = 0
  now = T0
  await ensureCommunityCity(now, redis)
})
afterEach(() => {
  setRedisClient(undefined)
  setModeratorChecker(undefined)
})

async function act(playerId: string, kind: CityActionRequest["kind"], payload: unknown, cfg: TreasuryConfig = TREASURY_CONFIG): Promise<CommunityResult> {
  const idempotencyKey = `treasury-key-${++keyN}-${playerId}`
  const req = CityActionSchema.parse({ kind, payload, cityVersion: 0, idempotencyKey })
  return runCommunityAction({
    playerId,
    username: `User_${playerId}`,
    kind: req.kind,
    idempotencyKey,
    requestHash: hashRequest({ kind: req.kind, payload: req.payload }),
    apply: engineCallFor(req),
    clock,
    redis,
    treasuryConfig: cfg,
  })
}
const road = (x: number, y: number) => ({ tiles: [{ x, y }], roadType: "dirt" })
const treasuryNow = async () => {
  const l = await loadCity(COMMUNITY_CITY_ID, { redis })
  if (!l.ok) throw new Error("no city")
  return l.city.state.simoleons
}
const cfgWith = (over: Partial<TreasuryConfig>): TreasuryConfig => ({ ...TREASURY_CONFIG, ...over })

describe("day allocation", () => {
  it("is frozen at first use: later treasury changes don't move today's budget", async () => {
    const a = await ensureDayAllocation(now, redis)
    await act("t2_a", "placeRoadPath", road(20, 22), cfgWith({ spendRatePct: 100, periodDays: 1 }))
    const b = await ensureDayAllocation(now, redis)
    expect({ ...b, lateClaimed: [] }).toEqual({ ...a, lateClaimed: [] }) // only late-joiner claims may change
    expect(a.budget).toBe(Math.floor((25_000 * 20) / 100 / 30))
  })

  it("converges when many requests open the day at once", async () => {
    const all = await Promise.all(Array.from({ length: 8 }, () => ensureDayAllocation(now, redis)))
    expect(new Set(all.map((x) => JSON.stringify(x))).size).toBe(1)
  })

  it("refuses to open against a missing city instead of freezing a zero budget", async () => {
    const empty = createMemoryRedis()
    await expect(ensureDayAllocation(now, empty)).rejects.toThrow()
  })

  it("serves accounting fields for allocations frozen before they existed", async () => {
    const alloc = await ensureDayAllocation(now, redis)
    const legacy: Record<string, unknown> = {
      ...alloc,
      byRank: alloc.byRank.map(({ perMemberMax: _max, total: _total, ...row }) => row),
    }
    delete legacy.latePool
    delete legacy.rosterPool
    await redis.set(docKey("alloc", dayKey(now)), JSON.stringify(legacy))

    const view = await getTreasuryView(now, redis)
    expect(view.byRank.every((row) => row.perMemberMax >= row.perMember)).toBe(true)
    expect(view.allocated + view.lateRemaining + view.unallocated).toBe(view.dailyBudget)
  })
})

describe("spending against the allowance", () => {
  it("rejects spend beyond the daily allowance and leaves treasury and allowance untouched", async () => {
    const cfg = cfgWith({ spendRatePct: 100, periodDays: 1, minTotalWeight: 10 }) // limit = floor(22,500 / 10) = 2,250 for a newcomer
    expect((await act("t2_a", "placeRoadPath", road(20, 22), cfg)).kind).toBe("applied")
    const tiny = cfgWith({ spendRatePct: 1, periodDays: 30 })
    await redis.del(`doc:alloc:${dayKey(now)}`)
    const before = await treasuryNow()
    const res = await act("t2_b", "placeRoadPath", road(20, 24), tiny) // tiny budget: a newcomer's limit rounds to 0
    expect(res.kind === "rejected" ? res.code : res.kind).toBe("allowance_exceeded")
    expect(await treasuryNow()).toBe(before)
  })

  it("never lets total spending exceed the day's budget, however many players act", async () => {
    const cfg = cfgWith({ spendRatePct: 1, periodDays: 1 }) // budget 250
    const players = Array.from({ length: 30 }, (_, i) => `t2_p${i}`)
    for (const p of players) await ensurePlayer(p, `User_${p}`, now, redis) // everyone is on the roster
    await redis.del(`doc:alloc:${dayKey(now)}`)
    const t0 = await treasuryNow()
    const tile = (k: number) => road(8 + 2 * (k % 13), 8 + 2 * Math.floor(k / 13)) // distinct, in-bounds tiles
    const results = await Promise.all(players.flatMap((p, i) => [0, 1].map((j) => act(p, "placeRoadPath", tile(i * 2 + j), cfg))))
    expect(results.filter((r) => r.kind === "applied").length).toBeGreaterThan(0)
    const spent = t0 - (await treasuryNow())
    const alloc = await ensureDayAllocation(now, redis)
    expect(spent).toBeGreaterThan(0)
    expect(spent).toBeLessThanOrEqual(alloc.budget)
    for (const p of players) {
      const a = (await getPlayer(p, redis))!.allowance
      if (a) expect(a.spent).toBeLessThanOrEqual(a.limit + a.carry)
    }
  })

  it("enforces the community daily budget even when rollover allowance remains", async () => {
    const cfg = cfgWith({ spendRatePct: 100, periodDays: 1 }) // budget 25,000
    await ensurePlayer("t2_cap", "User_t2_cap", now, redis)
    const day = dayKey(now)
    const player = (await getPlayer("t2_cap", redis))!
    await redis.set(docKey("player", "t2_cap"), JSON.stringify({ ...player, allowance: { date: day, limit: 1, carry: 1_000, spent: 0 } }))
    await ensureDayAllocation(now, redis, undefined, cfg)
    await redis.set(dailySpentKey(day), "24996") // 4 Simoleons of the daily budget remain

    const res = await act("t2_cap", "placeRoadPath", road(20, 22), cfg) // costs 5
    expect(res.kind === "rejected" ? res.code : res.kind).toBe("daily_budget_exceeded")
    expect(await getSpentToday(day, redis)).toBe(24996)
    expect((await getPlayer("t2_cap", redis))!.allowance!.spent).toBe(0)
    expect(await treasuryNow()).toBe(COMMUNITY_CONFIG.starterTreasury)
  })

  it("stops spending at the protected reserve", async () => {
    // Tiny reserve headroom: with reservePct 100 the floor equals the day-open treasury, so any spend dips below it.
    const cfg = cfgWith({ spendRatePct: 100, periodDays: 1, reservePct: 100 })
    const res = await act("t2_a", "placeRoadPath", road(20, 22), cfg)
    expect(res.kind === "rejected" ? res.code : res.kind).toBe("treasury_floor")
  })

  it("keeps the wallet out of it", async () => {
    const cfg = cfgWith({ spendRatePct: 100, periodDays: 1 })
    await act("t2_a", "placeRoadPath", road(20, 22), cfg)
    expect((await getPlayer("t2_a", redis))!.wallet).toBe(1250)
  })

  it("counts today's total spend for the dashboard", async () => {
    const cfg = cfgWith({ spendRatePct: 100, periodDays: 1 })
    await act("t2_a", "placeRoadPath", road(20, 22), cfg)
    await act("t2_b", "placeRoadPath", road(20, 24), cfg)
    const view = await getTreasuryView(now, redis)
    expect(view.spentToday).toBe(10)
    expect(view.treasury).toBe(await treasuryNow())
    expect(view.allocated).toBe(allocatedOf((await ensureDayAllocation(now, redis))!))
    expect(view.remainingBudget).toBe(view.dailyBudget - 10)
    expect(view.rosterAllocated + view.lateAllocated).toBe(view.allocated)
    expect(view.allocated + view.lateRemaining + view.unallocated).toBe(view.dailyBudget)
  })
})

describe("daily reset and rollover", () => {
  it("resets spend at 00:00 UTC and rolls unused allowance over, capped", async () => {
    const cfg = cfgWith({ spendRatePct: 100, periodDays: 1 })
    await act("t2_a", "placeRoadPath", road(20, 22), cfg) // 5 spent on day 1
    now = T0 + DAY
    const { allowance } = await currentAllowance("t2_a", (await getPlayer("t2_a", redis))!.allowance, now, redis, { claim: false, cfg })
    expect(allowance.date).toBe(dayKey(now))
    expect(allowance.spent).toBe(0)
    expect(allowance.carry).toBeGreaterThan(0)
    expect(allowance.carry).toBeLessThanOrEqual(allowance.limit * cfg.rolloverDays)
  })
})

describe("late joiners", () => {
  it("lets a player who appears after the day opened claim a slot, and only once", async () => {
    const cfg = cfgWith({ spendRatePct: 100, periodDays: 1 })
    await ensureDayAllocation(now, redis, undefined, cfg)
    await act("t2_late", "placeRoadPath", road(20, 22), cfg)
    await act("t2_late", "placeRoadPath", road(20, 24), cfg)
    const alloc = await ensureDayAllocation(now, redis)
    expect(alloc.lateClaimed.filter((id) => id === "t2_late").length).toBe(1)
  })

  it("does not consume a slot just by opening the panel", async () => {
    await ensureDayAllocation(now, redis)
    await ensurePlayer("t2_looker", "User_t2_looker", now, redis)
    await currentAllowance("t2_looker", undefined, now, redis, { claim: false })
    expect((await ensureDayAllocation(now, redis)).lateClaimed).toEqual([])
  })
})

describe("compatibility", () => {
  it("leaves actions that cost nothing free of allowance", async () => {
    // collectTaxes has payer "none": it never touches the allowance.
    const before = await treasuryNow()
    const res = await act("t2_a", "collectTaxes", {})
    expect(res.kind === "rejected" ? res.code : res.kind).not.toBe("allowance_exceeded")
    expect(await treasuryNow()).toBeGreaterThanOrEqual(before)
  })
})
