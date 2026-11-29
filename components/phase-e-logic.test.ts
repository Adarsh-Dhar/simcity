import { describe, expect, it } from "vitest"
import fc from "fast-check"
import {
  chatCursor,
  cityWarStatus,
  damagedBuildings,
  mergeChatMessages,
  parseTransferItems,
  seasonProgressFraction,
  seasonTierState,
  shipmentRows,
} from "./phase-e-logic"

const inv = (o: Record<string, number>) => o as never

describe("shipmentRows", () => {
  const ship = (id: string, index: number, items: Record<string, number>, expiresAt: number, fulfilledAt?: number) =>
    ({ id, index, items, reward: { simoleons: 10, xp: 2 }, createdAt: 0, expiresAt, replaceAt: expiresAt, fulfilledAt }) as never
  it("marks fulfillable, expired and fulfilled rows", () => {
    const rows = shipmentRows(
      { inventory: inv({ wood: 5 }), cargoShipments: [ship("a", 0, { wood: 5 }, 10_000), ship("b", 1, { wood: 6 }, 10_000), ship("c", 2, { wood: 1 }, 500), ship("d", 3, { wood: 1 }, 10_000, 1)] },
      1000,
    )
    expect(rows.map((r) => [r.id, r.status, r.canFulfill])).toEqual([
      ["a", "open", true],
      ["b", "open", false],
      ["c", "expired", false],
      ["d", "fulfilled", false],
    ])
    expect(rows[0].rewardText).toBe("10 Simoleons, 2 XP")
  })
  it("handles a city without shipments", () => {
    expect(shipmentRows({ inventory: inv({}) }, 0)).toEqual([])
  })
})

describe("damagedBuildings", () => {
  it("lists only damaged buildings with affordability", () => {
    const b = (id: string, damage?: object) => ({ id, type: "farm", damage }) as never
    const rows = damagedBuildings({ simoleons: 50, buildings: [b("x"), b("y", { disasterId: "d", repairCost: 40 }), b("z", { disasterId: "d", repairCost: 60 })] })
    expect(rows.map((r) => [r.id, r.cost, r.canAfford])).toEqual([
      ["y", 40, true],
      ["z", 60, false],
    ])
  })
})

describe("parseTransferItems", () => {
  it("accepts positive integers and skips blanks", () => {
    expect(parseTransferItems({ wood: "3", iron: " " })).toEqual({ ok: true, items: { wood: 3 } })
  })
  it("rejects empty, zero, negative and fractional input", () => {
    for (const bad of [{} as Record<string, string>, { wood: "0" }, { wood: "-1" }, { wood: "1.5" }, { wood: "abc" }]) expect(parseTransferItems(bad).ok).toBe(false)
  })
})

describe("season helpers", () => {
  it("derives tier state and progress", () => {
    expect(seasonTierState({ claimable: false, claimed: true })).toBe("claimed")
    expect(seasonTierState({ claimable: true, claimed: false })).toBe("claimable")
    expect(seasonTierState({ claimable: false, claimed: false })).toBe("locked")
    expect(seasonProgressFraction(50, [{ threshold: 10 }, { threshold: 100 }])).toBe(0.5)
    expect(seasonProgressFraction(500, [{ threshold: 100 }])).toBe(1)
    expect(seasonProgressFraction(5, [])).toBe(0)
  })
})

describe("chat merge and cursor", () => {
  it("orders numerically, drops duplicates and tracks the cursor", () => {
    const merged = mergeChatMessages([{ id: "9" }, { id: "10" }], [{ id: "10" }, { id: "11" }])
    expect(merged.map((m) => m.id)).toEqual(["9", "10", "11"])
    expect(chatCursor(merged)).toBe("11")
    expect(chatCursor([])).toBeUndefined()
  })
  it("keeps at most the limit, newest last", () => {
    expect(mergeChatMessages([{ id: "1" }, { id: "2" }, { id: "3" }], [], 2).map((m) => m.id)).toEqual(["2", "3"])
  })
  it("merge is idempotent and sorted for arbitrary ids", () => {
    fc.assert(
      fc.property(fc.array(fc.nat({ max: 100000 }).map((n) => ({ id: String(n) }))), (xs) => {
        const once = mergeChatMessages([], xs, 1000)
        expect(mergeChatMessages(once, xs, 1000)).toEqual(once)
        const nums = once.map((m) => Number(m.id))
        expect(nums).toEqual([...nums].sort((a, b) => a - b))
      }),
    )
  })
})

describe("cityWarStatus", () => {
  const base = { active: false, settled: true, result: "win" as const, winnerClubId: "a", ownClubId: "a" }
  it("describes each state", () => {
    expect(cityWarStatus({ ...base, active: true, settled: false })).toBe("In progress")
    expect(cityWarStatus({ ...base, settled: false, phase: "preparing" })).toBe("Preparing")
    expect(cityWarStatus({ ...base, settled: false, phase: "attack" })).toBe("In progress")
    expect(cityWarStatus({ ...base, settled: false })).toBe("Awaiting results")
    expect(cityWarStatus(base)).toBe("Your Club won")
    expect(cityWarStatus({ ...base, winnerClubId: "b" })).toBe("Your Club lost")
    expect(cityWarStatus({ ...base, result: "tie", winnerClubId: null })).toBe("Tie")
  })
})
