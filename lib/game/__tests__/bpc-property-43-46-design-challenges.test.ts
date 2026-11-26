import { describe, it, expect } from "vitest"
import fc from "fast-check"
import {
  DESIGN_CHALLENGE,
  REWARD_TRACK,
  claimTrackReward,
  emptyPlayerState,
  isChallengeError,
  recordObjectiveProgress,
  scheduleChallenge,
  settleLeague,
  type ChallengePlayerState,
} from "../designChallenges"

const RUNS = { numRuns: 100 }

describe("Design_Challenges properties", () => {
  // Feature: buildit-parity-completion, Property 43: Scheduled Design_Challenges have well-formed objective sets
  // **Validates: Requirements 14.1**
  it("Property 43: 3-8 distinct objectives and start before end", () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 24 }),
        fc.integer({ min: 0, max: 4_000_000_000_000 }),
        fc.integer({ min: 1, max: 30 * 24 * 3600 * 1000 }),
        (id, start, dur) => {
          const c = scheduleChallenge(id, start, dur)
          expect(c.objectives.length).toBeGreaterThanOrEqual(DESIGN_CHALLENGE.minObjectives)
          expect(c.objectives.length).toBeLessThanOrEqual(DESIGN_CHALLENGE.maxObjectives)
          expect(new Set(c.objectives.map((o) => o.id)).size).toBe(c.objectives.length)
          expect(c.startsAt).toBeLessThan(c.endsAt)
        },
      ),
      RUNS,
    )
  })

  // Feature: buildit-parity-completion, Property 44: Objective completion grants Design_Currency exactly once
  // **Validates: Requirements 14.2**
  it("Property 44: reward granted only on the incomplete-to-complete transition", () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 12 }),
        fc.array(fc.integer({ min: -10, max: 5000 }), { minLength: 1, maxLength: 15 }),
        fc.nat(7),
        (id, values, pick) => {
          const c = scheduleChallenge(id, 1000)
          const obj = c.objectives[pick % c.objectives.length]
          let state: ChallengePlayerState = emptyPlayerState()
          let totalGranted = 0
          for (const v of values) {
            const r = recordObjectiveProgress(c, state, obj.id, v, 2000)
            expect(isChallengeError(r)).toBe(false)
            if (isChallengeError(r)) return
            totalGranted += r.granted
            expect(state.designCurrency + r.granted).toBe(r.state.designCurrency)
            state = r.state
          }
          const completed = values.some((v) => v >= obj.target)
          expect(totalGranted).toBe(completed ? obj.designCurrencyReward : 0)
          expect(state.designCurrency).toBe(totalGranted)
          // repeated checks after completion grant nothing more
          if (completed) {
            const again = recordObjectiveProgress(c, state, obj.id, obj.target * 2, 3000)
            if (isChallengeError(again)) throw new Error("unexpected error")
            expect(again.granted).toBe(0)
            expect(again.state.designCurrency).toBe(state.designCurrency)
          }
        },
      ),
      RUNS,
    )
  })

  // Feature: buildit-parity-completion, Property 45: Reward-track claim is an all-or-nothing currency transition
  // **Validates: Requirements 14.5, 14.6**
  it("Property 45: claim deducts exactly the cost or leaves the balance unchanged", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 400 }),
        fc.constantFrom(...REWARD_TRACK.map((r) => r.id)),
        (balance, rewardId) => {
          const reward = REWARD_TRACK.find((r) => r.id === rewardId)!
          const state: ChallengePlayerState = { ...emptyPlayerState(), designCurrency: balance }
          const r = claimTrackReward(state, rewardId)
          if (balance >= reward.cost) {
            expect(isChallengeError(r)).toBe(false)
            if (isChallengeError(r)) return
            expect(r.state.designCurrency).toBe(balance - reward.cost)
            expect(r.state.claimedRewards).toEqual([rewardId])
            // a repeat claim is rejected and changes nothing
            const repeat = claimTrackReward(r.state, rewardId)
            expect(isChallengeError(repeat)).toBe(true)
          } else {
            expect(isChallengeError(r)).toBe(true)
            expect(state.designCurrency).toBe(balance)
            expect(state.claimedRewards).toEqual([])
          }
        },
      ),
      RUNS,
    )
  })

  // Feature: buildit-parity-completion, Property 46: League promotion and demotion is an exact top/bottom 20% partition
  // **Validates: Requirements 14.8**
  it("Property 46: promoted/demoted are exact disjoint top/bottom 20% by rank", () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(fc.string({ minLength: 1, maxLength: 8 }), { minLength: 0, maxLength: 60 }),
        fc.array(fc.integer({ min: 0, max: 50 }), { minLength: 60, maxLength: 60 }),
        (ids, scores) => {
          const participants = ids.map((accountId, i) => ({ accountId, score: scores[i] }))
          const s = settleLeague(participants)
          const n = ids.length
          const k = Math.floor(n * 0.2)
          expect(s.ranking.length).toBe(n)
          expect(s.promoted).toEqual(s.ranking.slice(0, k))
          expect(s.demoted).toEqual(k === 0 ? [] : s.ranking.slice(n - k))
          expect(s.promoted.length).toBe(k)
          expect(s.demoted.length).toBe(k)
          const overlap = s.promoted.filter((a) => s.demoted.includes(a))
          expect(overlap).toEqual([])
          // ranking is by score descending
          const byId = new Map(participants.map((p) => [p.accountId, p.score]))
          for (let i = 1; i < s.ranking.length; i++) {
            expect(byId.get(s.ranking[i - 1])!).toBeGreaterThanOrEqual(byId.get(s.ranking[i])!)
          }
        },
      ),
      RUNS,
    )
  })
})
