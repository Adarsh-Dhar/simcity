// Task 9.6: Monster_Trouble properties (Requirements 9.2, 9.4, 9.5, 9.7)
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import {
  CITY_WARS_CONFIG,
  applyMonsterDamage,
  closeMonsterRound,
  newRound,
  planMonsterRewards,
  processRoundEnd,
  rewardKey,
  spawnMonster,
} from "../cityWars"
import type { MonsterState } from "../cityWars"

const account = fc.constantFrom("a1", "a2", "a3", "a4")
const hit = fc.record({ id: account, damage: fc.integer({ min: 1, max: 400 }) })

function run(maxHealth: number, hits: { id: string; damage: number }[]): MonsterState {
  return hits.reduce((m, h) => applyMonsterDamage(m, h.id, h.damage), spawnMonster(maxHealth))
}

describe("Monster_Trouble properties", () => {
  // Feature: buildit-parity-completion, Property 24: Monster damage accumulates contribution
  it("Property 24: health drops by the damage sum (floored at 0); contributions equal per-player damage", () => {
    // **Validates: Requirements 9.2**
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 3000 }), fc.array(hit, { maxLength: 30 }), (maxHealth, hits) => {
        // Only hits applied while alive count; replay to find them.
        let m = spawnMonster(maxHealth)
        const expected: Record<string, number> = {}
        let total = 0
        for (const h of hits) {
          if (m.status === "alive") {
            expected[h.id] = (expected[h.id] ?? 0) + h.damage
            total += h.damage
          }
          m = applyMonsterDamage(m, h.id, h.damage)
        }
        expect(m.health).toBe(Math.max(0, maxHealth - total))
        expect(m.contributions).toEqual(expected)
        expect(m.status).toBe(m.health === 0 ? "defeated" : "alive")
      }),
      { numRuns: 100 },
    )
  })

  // Feature: buildit-parity-completion, Property 25: Monster Trouble rewards are proportional and exclusive
  it("Property 25: defeated monster pays shares proportional to damage", () => {
    // **Validates: Requirements 9.4**
    fc.assert(
      fc.property(fc.array(hit, { minLength: 1, maxLength: 30 }), (hits) => {
        const total = hits.reduce((s, h) => s + h.damage, 0)
        const m = run(total, hits) // exactly lethal
        expect(m.status).toBe("defeated")
        const pool = CITY_WARS_CONFIG.monsterVictoryPool
        const rewards = planMonsterRewards(m)
        let paid = 0
        for (const r of rewards) {
          expect(r.simoleons).toBe(Math.floor((pool * m.contributions[r.accountId]) / total))
          paid += r.simoleons
        }
        expect(paid).toBeLessThanOrEqual(pool)
        // Larger contribution never earns less.
        for (const a of rewards) for (const b of rewards) {
          if (m.contributions[a.accountId] >= m.contributions[b.accountId]) expect(a.simoleons).toBeGreaterThanOrEqual(b.simoleons)
        }
      }),
      { numRuns: 100 },
    )
  })

  it("Property 25: alive or undefeated monster yields no victory reward", () => {
    // **Validates: Requirements 9.5**
    fc.assert(
      fc.property(fc.array(hit, { maxLength: 10 }), (hits) => {
        const m = run(1_000_000, hits)
        expect(m.status).toBe("alive")
        expect(planMonsterRewards(m)).toEqual([])
        const closed = closeMonsterRound(m)
        expect(closed.status).toBe("undefeated")
        expect(planMonsterRewards(closed)).toEqual([])
        // Further damage is ignored once closed.
        expect(applyMonsterDamage(closed, "a1", 50)).toBe(closed)
      }),
      { numRuns: 50 },
    )
  })

  // Feature: buildit-parity-completion, Property 26: Reward grants are idempotent per account
  it("Property 26: repeated round-end processing grants each (account, type) key at most once", () => {
    // **Validates: Requirements 9.7**
    fc.assert(
      fc.property(
        fc.dictionary(account, fc.record({ points: fc.integer({ min: 0, max: 100 }), side: fc.boolean() }), { minKeys: 1 }),
        fc.integer({ min: 2, max: 5 }),
        (members, repeats) => {
          let round = newRound("clubA", "clubB", 0)
          const memberScores: Record<string, { clubId: string; points: number }> = {}
          let a = 0
          let b = 0
          for (const [id, v] of Object.entries(members)) {
            const clubId = v.side ? "clubA" : "clubB"
            memberScores[id] = { clubId, points: v.points }
            if (v.side) a += v.points
            else b += v.points
          }
          round = { ...round, memberScores, clubScores: { clubA: a, clubB: b } } as typeof round
          const seen = new Set<string>()
          let cur = round
          for (let i = 0; i < repeats; i++) {
            const out = processRoundEnd(cur, round.endsAt + i)
            for (const g of out.grants) {
              const k = rewardKey(g.type, g.accountId)
              expect(seen.has(k)).toBe(false)
              seen.add(k)
            }
            if (i > 0) expect(out.grants).toEqual([])
            cur = out.round
          }
        },
      ),
      { numRuns: 100 },
    )
  })
})
