import { describe, expect, it } from "vitest"
import { createInitialCity } from "./engine"
import { claimableTrainPassTiers, claimTrainPassTier, creditDelivery, deliveryAward, rankForProgress } from "./massTransit"
import { MAX_RANK, RANK_THRESHOLDS, TRAIN_PASS_TIERS } from "./massTransit.catalogue"
import { dispatchTrain, settleTrains, type SlotTask } from "./railDispatch"
import { buyTrain, purchaseTrainCar, setTrainConfig } from "./trains"
import { TRAINS } from "./tuning"
import type { Building, CityState } from "./types"

const NOW = 1_000_000
const LINE = "rail-a"
const b = (id: string, type: string, x: number): Building => ({ id, type, x, y: 0, rotation: 0, level: 1, status: "active", endsAt: null, buffer: 0, connected: true, jobs: [] })
const base = (): CityState => ({
  ...createInitialCity("mt", NOW),
  simoleons: 1_000_000,
  lastSettledAt: NOW,
  buildings: [b("a", TRAINS.stationBuildingId, 0), b("t", TRAINS.trackBuildingId, 4), b("s", TRAINS.stationBuildingId, 6)],
  massTransit: { rankProgress: 0, rank: 2, railTokens: 0, passProgress: 0, passClaims: [] },
})
const ok = (r: ReturnType<typeof buyTrain>): CityState => {
  if (!r.ok) throw new Error(r.error.message)
  return r.state
}

describe("rank", () => {
  it("rises one level per threshold and caps at the highest rank", () => {
    expect(rankForProgress(0)).toBe(1)
    expect(rankForProgress(RANK_THRESHOLDS[0])).toBe(2)
    expect(rankForProgress(RANK_THRESHOLDS[1])).toBe(3)
    expect(rankForProgress(10 ** 9)).toBe(MAX_RANK)
  })
  it("creditDelivery adds integer xp, tokens and pass progress and raises rank", () => {
    const task = { requirements: [{ itemId: "cargo", quantity: 10 }] }
    const a = deliveryAward(task, 1)
    expect(Number.isInteger(a.xp) && Number.isInteger(a.railTokens) && Number.isInteger(a.passProgress)).toBe(true)
    const c = creditDelivery({ ...base(), massTransit: { rankProgress: RANK_THRESHOLDS[0] - 1, rank: 1, railTokens: 0, passProgress: 0, passClaims: [] } }, task)
    expect(c.massTransit).toMatchObject({ rank: 2, railTokens: a.railTokens, passProgress: a.passProgress, rankProgress: RANK_THRESHOLDS[0] - 1 + a.xp })
  })
})

describe("settleTrains credits progression once per delivery", () => {
  it("credits on return and not again on a repeat settle", () => {
    let c = ok(buyTrain(base(), LINE, NOW))
    c = ok(purchaseTrainCar(c, "materials_car", NOW))
    c = ok(setTrainConfig(c, LINE, `${LINE}-train-1`, ["materials_car"], NOW))
    const task: SlotTask = { slotIndex: 0, requirements: [{ itemId: "cargo", quantity: 10 }], timeLimitMs: 1e6, reward: 100, expiresAt: NOW + 1e6, seed: "x#0" }
    c = { ...c, deliverySlots: { [LINE]: [task] } }
    const sent = dispatchTrain(c, LINE, `${LINE}-train-1`, 0, NOW)
    if (!sent.ok) throw new Error(sent.error.message)
    const at = sent.state.rail!.lines[LINE].trains[0].awayUntil!
    const done = settleTrains(sent.state, at)
    const a = deliveryAward(task, 2)
    expect(done.massTransit).toMatchObject({ rankProgress: a.xp, railTokens: a.railTokens, passProgress: a.passProgress })
    expect(settleTrains(done, at).massTransit).toEqual(done.massTransit)
  })
})

describe("claimTrainPassTier", () => {
  const withProgress = (passProgress: number, passClaims: number[] = []): CityState => ({ ...base(), massTransit: { rankProgress: 0, rank: 1, railTokens: 0, passProgress, passClaims } })
  it("rejects a tier that is not yet reachable and leaves state unchanged", () => {
    const c = withProgress(TRAIN_PASS_TIERS[0].threshold - 1)
    const r = claimTrainPassTier(c, 1, NOW)
    expect(r.ok).toBe(false)
    expect(claimableTrainPassTiers(c)).toEqual([])
  })
  it("credits exactly once, then rejects a second claim", () => {
    const c = withProgress(TRAIN_PASS_TIERS[0].threshold)
    expect(claimableTrainPassTiers(c)).toEqual([1])
    const r = claimTrainPassTier(c, 1, NOW)
    if (!r.ok) throw new Error(r.error.message)
    expect(r.state.simoleons).toBe(c.simoleons + TRAIN_PASS_TIERS[0].reward.simoleons!)
    expect(r.state.massTransit!.passClaims).toEqual([1])
    expect(claimTrainPassTier(r.state, 1, NOW).ok).toBe(false)
  })
  it("credits Rail_Token tiers and honours the idempotency key", () => {
    const c = withProgress(TRAIN_PASS_TIERS[1].threshold)
    const r = claimTrainPassTier(c, 2, NOW, "key-claim-0001")
    if (!r.ok) throw new Error(r.error.message)
    expect(r.state.massTransit!.railTokens).toBe(TRAIN_PASS_TIERS[1].reward.railTokens)
    const again = claimTrainPassTier(r.state, 2, NOW, "key-claim-0001")
    expect(again.ok && again.state.massTransit!.railTokens).toBe(TRAIN_PASS_TIERS[1].reward.railTokens)
  })
})
