import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { createInitialCity } from "./engine"
import { claimableTrainPassTiers, claimTrainPassTier, creditDelivery, deliveryAward, rankForProgress } from "./massTransit"
import { TRAIN_PASS_TIERS } from "./massTransit.catalogue"
import { settleTrains, type SlotTask } from "./railDispatch"
import { TRAINS } from "./tuning"
import type { Building, CityState } from "./types"

const NOW = 10_000_000
const LINE = "rail-a"

const piece = (id: string, type: string, x: number, y: number): Building => ({
  id,
  type,
  x,
  y,
  rotation: 0,
  level: 1,
  status: "active",
  endsAt: null,
  buffer: 0,
  connected: true,
  jobs: [],
})

function dispatchedCity(o: { simoleons: number; rank: number; rankProgress: number; reward: number; returnsAt: number; reqs: number }): { city: CityState; task: SlotTask } {
  const base = createInitialCity("trains-rewards", NOW)
  const task: SlotTask = {
    slotIndex: 0,
    requirements: [
      { itemId: "passenger", quantity: 50 },
      { itemId: "cargo", quantity: 50 },
    ].slice(0, o.reqs),
    timeLimitMs: 60_000,
    reward: o.reward,
    expiresAt: NOW + 60_000,
    seed: "x#0",
    dispatch: { trainId: "tr", dispatchedAt: NOW, returnsAt: o.returnsAt },
  }
  const city: CityState = {
    ...base,
    simoleons: o.simoleons,
    buildings: [piece("a", TRAINS.stationBuildingId, 0, 0), piece("t", TRAINS.trackBuildingId, 4, 0), piece("b", TRAINS.stationBuildingId, 6, 0)],
    massTransit: { rankProgress: o.rankProgress, rank: o.rank, railTokens: 0, passProgress: 0, passClaims: [] },
    rail: {
      lines: {
        [LINE]: {
          trains: [{ id: "tr", lineId: LINE, level: 1, config: { trainId: "tr", carIds: ["passenger_standard"] }, awayUntil: o.returnsAt }],
          pendingRailCurrency: 0,
        },
      },
    },
    deliverySlots: { [LINE]: [task] },
  }
  return { city, task }
}

// Feature: buildit-mechanics-parity-rebuild, Property 2: Rewards and credits are granted exactly once
// **Validates: Requirements 4.4, 5.1, 5.3, 5.7, 5.8, 5.9**
describe("Property 2: Train rewards and credits are granted exactly once", () => {
  it("credits a returned Delivery_Task reward, XP, Rail_Tokens and pass progress once", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 1_000_000 }),
        fc.integer({ min: 1, max: 10 }),
        fc.integer({ min: 0, max: 20_000 }),
        fc.integer({ min: 1, max: 100_000 }),
        fc.integer({ min: 1, max: 1_000_000 }),
        fc.integer({ min: 1, max: 2 }),
        fc.integer({ min: 1, max: 1_000_000 }),
        (simoleons, rank, rankProgress, reward, tripMs, reqs, later) => {
          const returnsAt = NOW + tripMs
          const { city, task } = dispatchedCity({ simoleons, rank, rankProgress, reward, returnsAt, reqs })

          // Before the return time nothing is credited.
          const early = settleTrains(city, returnsAt - 1)
          expect(early.simoleons).toBe(simoleons)
          expect(early.massTransit).toEqual(city.massTransit)

          const award = deliveryAward(task, rank)
          const once = settleTrains(city, returnsAt)
          expect(once.simoleons).toBe(simoleons + reward)
          expect(once.massTransit?.rankProgress).toBe(rankProgress + award.xp)
          expect(once.massTransit?.railTokens).toBe(award.railTokens)
          expect(once.massTransit?.passProgress).toBe(award.passProgress)
          expect(once.rail?.lines[LINE].trains[0].awayUntil).toBeUndefined()

          // Settling again, at the same or a later time, credits nothing more.
          for (const t of [returnsAt, returnsAt + later]) {
            const again = settleTrains(once, t)
            expect(again.simoleons).toBe(once.simoleons)
            expect(again.massTransit).toEqual(once.massTransit)
          }
        },
      ),
      { numRuns: 100 },
    )
  })

  it("rank credit adds the award XP once and never lowers the rank", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 20_000 }), fc.integer({ min: 1, max: 2 }), (progress, n) => {
        const rank = rankForProgress(progress)
        const { city, task } = dispatchedCity({ simoleons: 0, rank, rankProgress: progress, reward: 1, returnsAt: NOW + 1, reqs: n })
        const after = creditDelivery(city, task)
        const award = deliveryAward(task, rank)
        expect(after.massTransit?.rankProgress).toBe(progress + award.xp)
        expect(after.massTransit?.rank).toBe(rankForProgress(progress + award.xp))
        expect(after.massTransit!.rank).toBeGreaterThanOrEqual(rank)
      }),
      { numRuns: 100 },
    )
  })

  it("claims a Train_Pass tier reward exactly once", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 1_000 }),
        fc.integer({ min: 1, max: TRAIN_PASS_TIERS.length }),
        fc.integer({ min: 0, max: 1_000 }),
        fc.integer({ min: 0, max: 1_000 }),
        fc.option(fc.string({ minLength: 1 }), { nil: undefined }),
        (passProgress, tier, simoleons, cityCash, key) => {
          const base = createInitialCity("trains-pass", NOW)
          const city: CityState = { ...base, simoleons, cityCash, massTransit: { rankProgress: 0, rank: 1, railTokens: 3, passProgress, passClaims: [] } }
          const def = TRAIN_PASS_TIERS[tier - 1]
          const first = claimTrainPassTier(city, tier, NOW, key)
          if (passProgress < def.threshold) {
            expect(first.ok).toBe(false)
            expect(claimableTrainPassTiers(city)).not.toContain(tier)
            return
          }
          expect(claimableTrainPassTiers(city)).toContain(tier)
          expect(first.ok).toBe(true)
          if (!first.ok) return
          const s = first.state
          expect(s.simoleons).toBe(simoleons + (def.reward.simoleons ?? 0))
          expect(s.cityCash).toBe(cityCash + (def.reward.cityCash ?? 0))
          expect(s.massTransit?.railTokens).toBe(3 + (def.reward.railTokens ?? 0))
          expect(s.massTransit?.passClaims.filter((t) => t === tier)).toHaveLength(1)

          // A repeat claim (with or without the same key) changes nothing further.
          const second = claimTrainPassTier(s, tier, NOW + 1, key)
          const state2 = second.ok ? second.state : s
          expect(state2.simoleons).toBe(s.simoleons)
          expect(state2.cityCash).toBe(s.cityCash)
          expect(state2.massTransit).toEqual(s.massTransit)
        },
      ),
      { numRuns: 200 },
    )
  })
})
