import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { placeBuilding } from "../../game/engine"
import type { CityState } from "../../game/types"
import { COMMUNITY_CITY_ID, COMMUNITY_CONFIG } from "../../shared/community"
import { CityActionSchema, engineCallFor, type CityActionRequest } from "../cityActions"
import { loadCity } from "../cities"
import {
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
async function act(playerId: string, kind: CityActionRequest["kind"], payload: unknown, key?: string): Promise<CommunityResult> {
  const idempotencyKey = key ?? `test-key-${++keyN}-${playerId}`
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

describe("community city", () => {
  it("creates exactly one shared city, idempotently", async () => {
    await ensureCommunityCity(NOW, redis)
    await ensureCommunityCity(NOW, redis)
    const { state, version } = await city()
    expect(version).toBe(0)
    expect(state.simoleons).toBe(COMMUNITY_CONFIG.starterTreasury)
  })

  it("bills the player's wallet, not the treasury, and stamps ownership", async () => {
    const before = (await city()).state
    const res = await act("t2_alice", "placeRoadPath", { tiles: [{ x: 20, y: 22 }, { x: 20, y: 24 }], roadType: "dirt" })
    expect(res.kind).toBe("applied")
    const after = (await city()).state
    expect(after.simoleons).toBe(before.simoleons) // treasury untouched
    const alice = await getPlayer("t2_alice", redis)
    expect(alice!.wallet).toBe(COMMUNITY_CONFIG.starterWallet - 10) // 2 dirt road pieces at 5
    expect(alice!.stats.spent).toBe(10)
    const roads = after.buildings.filter((b) => b.type === "dirt_road")
    expect(roads.length).toBe(2)
    expect(roads.every((b) => b.ownerId === "t2_alice" && b.ownerName === "User_t2_alice" && b.builtAt === NOW)).toBe(true)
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
      expect(doc!.wallet).toBe(COMMUNITY_CONFIG.starterWallet - 100)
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
    expect((await getPlayer(loser, redis))!.wallet).toBe(COMMUNITY_CONFIG.starterWallet) // loser not charged
    expect((await city()).state.buildings.filter((b) => b.type === "cottage").length).toBe(1)
  })

  it("refuses to overdraw a wallet, and charges nothing (not even a work order)", async () => {
    await layRoad()
    const spot = (await pickSpots(1))[0]
    await ensurePlayer("t2_broke", "User_t2_broke", NOW, redis)
    const doc = (await getPlayer("t2_broke", redis))!
    await redis.set(docKey("player", "t2_broke"), JSON.stringify({ ...doc, wallet: 50, rev: doc.rev + 1 }))
    const res = await act("t2_broke", "placeBuilding", { type: "cottage", ...spot }) // costs 100
    expect(rejectedCode(res)).toBe("insufficient_wallet")
    const after = (await getPlayer("t2_broke", redis))!
    expect(after.wallet).toBe(50)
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
    expect(doc!.wallet).toBe(COMMUNITY_CONFIG.starterWallet - 300) // 4th was not charged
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
    expect((await getPlayer("t2_a", redis))!.wallet).toBe(COMMUNITY_CONFIG.starterWallet - 10)
    const reused = await act("t2_a", "placeRoadPath", { tiles: [{ x: 20, y: 26 }], roadType: "dirt" }, "replay-key-0001")
    expect(reused.kind).toBe("key_reuse")
  })

  it("keeps money conserved: treasury + wallets only change by what was billed", async () => {
    const treasury0 = (await city()).state.simoleons
    await act("t2_a", "placeRoadPath", { tiles: [{ x: 20, y: 22 }, { x: 20, y: 24 }, { x: 20, y: 26 }], roadType: "dirt" })
    await act("t2_b", "placeRoadPath", { tiles: [{ x: 20, y: 28 }], roadType: "dirt" })
    const a = (await getPlayer("t2_a", redis))!
    const b = (await getPlayer("t2_b", redis))!
    const minted = 2 * COMMUNITY_CONFIG.starterWallet
    const walletsNow = a.wallet + b.wallet
    const billed = a.stats.spent + b.stats.spent
    expect(walletsNow + billed).toBe(minted) // nothing created or destroyed
    expect((await city()).state.simoleons).toBe(treasury0)
  })
})
