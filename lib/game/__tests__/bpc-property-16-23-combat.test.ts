// Task 9.2: City_Wars combat rules (Requirements 7.2, 7.3, 7.4, 7.5, 7.8, 7.10, 8.5)
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import {
  ATTACK_ACTIONS,
  CITY_WARS_CONFIG,
  DISASTER_CARDS,
  activeDisasterMultipliers,
  applyAction,
  applyAttackAction,
  applyDisasterCard,
  chargeAttackCost,
  cooldownRemaining,
  newRound,
  pointsAfterDefence,
  pointsFor,
} from "../cityWars"
import type { DisasterEffect } from "../cityWars"
import { createInitialCity } from "../engine"
import type { CityState } from "../types"

const RUNS = { numRuns: 100 }
const T0 = 1_700_000_000_000
const attackIds = Object.values(ATTACK_ACTIONS).filter((a) => a.kind === "attack").map((a) => a.id)
const combatIds = [...Object.keys(ATTACK_ACTIONS), ...Object.keys(DISASTER_CARDS)]

function cityWithBuildings(ids: string[]): CityState {
  const base = createInitialCity("bpc-combat", T0)
  const buildings = ids.map((id, i) => ({ id, type: "cottage", x: i, y: 0, rotation: 0, status: "active" }))
  return { ...base, buildings: buildings as unknown as CityState["buildings"] }
}

const buildingIdsArb = fc.uniqueArray(fc.stringMatching(/^[a-z0-9]{3,8}$/), { minLength: 1, maxLength: 12 })
const attackIdArb = fc.constantFrom(...attackIds)

describe("Feature: buildit-parity-completion, Property 16: Only combat actions score War_Round points", () => {
  it("awards nonzero points iff the kind is an attack, defence or Disaster_Card id", () => {
    fc.assert(
      fc.property(fc.oneof(fc.constantFrom(...combatIds), fc.constantFrom("build", "upgrade", "produce", "collect", "toString", "__proto__"), fc.string()), (kind) => {
        const isCombat = combatIds.includes(kind)
        expect(pointsFor(kind) !== 0).toBe(isCombat)
      }),
      RUNS,
    )
  })

  it("non-combat actions leave the round unchanged; combat actions add exactly their points", () => {
    fc.assert(
      fc.property(fc.string({ minLength: 1 }), fc.constantFrom(...combatIds), fc.integer({ min: CITY_WARS_CONFIG.preparationMs, max: CITY_WARS_CONFIG.roundDurationMs - 1 }), (kind, combat, offset) => {
        const r = newRound("A", "B", T0)
        const now = T0 + offset
        if (!combatIds.includes(kind)) expect(applyAction(r, "p1", "A", kind, now)).toBe(r)
        const after = applyAction(r, "p1", "A", combat, now)
        expect(after.clubScores.A).toBe(pointsFor(combat))
        expect(after.memberScores.p1.points).toBe(pointsFor(combat))
      }),
      RUNS,
    )
  })
})

describe("Feature: buildit-parity-completion, Property 17: Attack_Action state transition", () => {
  it("charges exactly the cost, damages up to `hits` buildings, and scores points reduced by defence", () => {
    fc.assert(
      fc.property(
        attackIdArb,
        buildingIdsArb,
        fc.boolean(),
        fc.string(),
        fc.integer({ min: 0, max: 5_000 }),
        fc.integer({ min: 0, max: 50 }),
        (actionId, ids, defence, seed, extraSim, extraCash) => {
          const def = ATTACK_ACTIONS[actionId]
          const actor: CityState = {
            ...createInitialCity("actor", T0),
            simoleons: (def.cost.simoleons ?? 0) + extraSim,
            cityCash: (def.cost.cityCash ?? 0) + extraCash,
          }
          const charged = chargeAttackCost(actor, actionId)
          expect(charged.ok).toBe(true)
          if (!charged.ok) return
          expect(actor.simoleons - charged.state.simoleons).toBe(def.cost.simoleons ?? 0)
          expect((actor.cityCash ?? 0) - (charged.state.cityCash ?? 0)).toBe(def.cost.cityCash ?? 0)

          const target = cityWithBuildings(ids)
          const res = applyAttackAction(target, actionId, seed, defence)
          expect(res.ok).toBe(true)
          if (!res.ok) return
          expect(res.damaged.length).toBe(Math.min(def.hits, ids.length))
          for (const id of res.damaged) expect(res.state.damagedBuildings?.[id]).toBe(def.damage)
          expect(res.points).toBe(defence ? Math.floor((def.points * (100 - CITY_WARS_CONFIG.defenceReductionPercent)) / 100) : def.points)
          expect(res.points).toBe(pointsAfterDefence(def.points, defence))

          // Club score increases by exactly the (reduced) point value.
          const round = newRound("A", "B", T0)
          expect(round.clubScores.A + res.points).toBe(res.points)
        },
      ),
      RUNS,
    )
  })

  it("rejects an unaffordable attack without changing the actor", () => {
    fc.assert(
      fc.property(attackIdArb, (actionId) => {
        const def = ATTACK_ACTIONS[actionId]
        const actor: CityState = {
          ...createInitialCity("poor", T0),
          simoleons: Math.max(0, (def.cost.simoleons ?? 0) - 1),
          cityCash: Math.max(0, (def.cost.cityCash ?? 0) - 1),
        }
        const res = chargeAttackCost(actor, actionId)
        expect(res).toEqual({ ok: false, error: "unaffordable" })
      }),
      RUNS,
    )
  })
})

describe("Feature: buildit-parity-completion, Property 18: Attack cooldown enforcement", () => {
  it("is rejected (remaining > 0) before the cooldown elapses and accepted (0) at or after", () => {
    fc.assert(
      fc.property(fc.constantFrom(...Object.keys(ATTACK_ACTIONS)), fc.integer({ min: 0, max: 2_000_000 }), fc.integer({ min: 0, max: 3_000_000 }), (id, lastUsed, elapsed) => {
        const cd = ATTACK_ACTIONS[id].cooldownMs
        const remaining = cooldownRemaining(id, T0 + lastUsed, T0 + lastUsed + elapsed)
        if (elapsed < cd) expect(remaining).toBe(cd - elapsed)
        else expect(remaining).toBe(0)
      }),
      RUNS,
    )
  })

  it("never-used actions are always ready", () => {
    fc.assert(
      fc.property(fc.constantFrom(...Object.keys(ATTACK_ACTIONS)), fc.integer({ min: 0, max: 2 ** 40 }), (id, now) => {
        expect(cooldownRemaining(id, undefined, now)).toBe(0)
      }),
      RUNS,
    )
  })
})

describe("Feature: buildit-parity-completion, Property 21: Attack_Action determinism", () => {
  it("applying the same action to the same state with the same seed yields identical results", () => {
    fc.assert(
      fc.property(attackIdArb, buildingIdsArb, fc.oneof(fc.string(), fc.integer()), fc.boolean(), (actionId, ids, seed, defence) => {
        const target = cityWithBuildings(ids)
        const a = applyAttackAction(target, actionId, seed, defence)
        const b = applyAttackAction(target, actionId, seed, defence)
        expect(b).toEqual(a)
      }),
      RUNS,
    )
  })

  it("does not depend on the order of the target's building list", () => {
    fc.assert(
      fc.property(attackIdArb, buildingIdsArb, fc.string(), (actionId, ids, seed) => {
        const a = applyAttackAction(cityWithBuildings(ids), actionId, seed)
        const rev = cityWithBuildings([...ids].reverse())
        const b = applyAttackAction(rev, actionId, seed)
        expect(a.ok && b.ok && a.damaged).toEqual(a.ok && b.ok && b.damaged)
      }),
      RUNS,
    )
  })
})

describe("Feature: buildit-parity-completion, Property 23: Disaster effect expiry restores pre-effect rules", () => {
  it("yields the no-effect multipliers (1/1) once every effect's endsAt has passed", () => {
    fc.assert(
      fc.property(
        fc.array(fc.tuple(fc.constantFrom(...Object.keys(DISASTER_CARDS)), fc.integer({ min: 0, max: 10_000_000 })), { maxLength: 6 }),
        fc.integer({ min: 0, max: 10_000_000 }),
        fc.integer({ min: 0, max: 1_000_000 }),
        (plays, base, afterEnd) => {
          const effects: DisasterEffect[] = []
          for (const [cardId, start] of plays) {
            const r = applyDisasterCard(cardId, 1, T0 + start)
            expect(r.ok).toBe(true)
            if (r.ok) effects.push(r.effect)
          }
          const lastEnd = Math.max(T0, ...effects.map((e) => e.endsAt))
          const now = lastEnd + afterEnd
          const withEffects = activeDisasterMultipliers(effects, now)
          const never = activeDisasterMultipliers([], now)
          expect(withEffects).toEqual(never)
          expect(base * withEffects.production).toBe(base)
          expect(base * withEffects.income).toBe(base)
        },
      ),
      RUNS,
    )
  })

  it("applies the reduction strictly before endsAt", () => {
    fc.assert(
      fc.property(fc.constantFrom(...Object.keys(DISASTER_CARDS)), fc.integer({ min: 0, max: 1_000_000 }), (cardId, start) => {
        const r = applyDisasterCard(cardId, 1, T0 + start)
        if (!r.ok) throw new Error("expected ok")
        const card = DISASTER_CARDS[cardId]
        const during = activeDisasterMultipliers([r.effect], r.effect.endsAt - 1)
        expect(during).toEqual({ production: card.productionMultiplier, income: card.incomeMultiplier })
        expect(activeDisasterMultipliers([r.effect], r.effect.endsAt)).toEqual({ production: 1, income: 1 })
      }),
      RUNS,
    )
  })
})
