// Database property tests for City Wars combat orchestration.
import fc from "fast-check"
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
import { CITY_WARS_CONFIG, DISASTER_CARDS } from "../../game/cityWars"
import { createInitialCity } from "../../game/engine"
import type { Building, CityState } from "../../game/types"
import { ERROR_CODES } from "../../shared/errorCodes"
import { createCity, loadCity } from "../cities"
import { createClub, joinClub } from "../clubs"
import { performAttack, playDisasterCard, repairWarDamage } from "../cityWars"
import { resetConfigCache } from "../config"
import { closePool, query } from "../db"
import { createTestRegion } from "./testRegion"

const databaseUrl = inject("databaseUrl") || process.env.TEST_DATABASE_URL || ""
const HOUR = 3_600_000
const NOW = 1_800_000_000_000 - (1_800_000_000_000 % HOUR)
const RUNS = { numRuns: 15 }

describe.skipIf(!databaseUrl)("City Wars combat (database properties)", () => {
  let regionId = ""
  let seq = 0

  beforeAll(async () => {
    process.env.DATABASE_URL = databaseUrl
    process.env.SESSION_SIGNING_KEY ??= "test-signing-key-test-signing-key-0123456789"
    resetConfigCache()
    regionId = await createTestRegion()
  })
  afterAll(async () => {
    await closePool()
  })

  const building = (id: string): Building => ({
    id,
    type: "cottage",
    x: 0,
    y: 0,
    rotation: 0,
    level: 1,
    status: "active",
    endsAt: null,
    buffer: 0,
    connected: true,
    jobs: [],
  })

  async function acct(patch: Partial<CityState> = {}): Promise<string> {
    const n = `${Date.now()}-${seq++}`
    const a = await query<{ id: string }>(
      "INSERT INTO accounts (username, email, password_hash) VALUES ($1, $2, 'x') RETURNING id",
      [`cwc-${n}`, `cwc-${n}@example.com`],
    )
    const city: CityState = { ...createInitialCity(`cwc-${n}`, NOW), simoleons: 100_000, buildings: [building("b1")], ...patch }
    const c = await createCity(a.rows[0].id, city, { regionId })
    if (!c.ok) throw new Error("city not created")
    return a.rows[0].id
  }

  async function club(owner: string, extra: string[] = []): Promise<string> {
    const c = await createClub(owner, `C${Date.now().toString(36)}${seq++}`.slice(0, 24))
    if (!c.ok) throw new Error(c.error)
    for (const m of extra) {
      const j = await joinClub(m, c.club.id)
      if (!j.ok) throw new Error(j.error)
    }
    return c.club.id
  }

  /** Inserts a round between two Clubs; `offset` shifts its window relative to NOW. */
  async function round(a: string, b: string, startOffset = -HOUR, endOffset = HOUR): Promise<string> {
    const r = await query<{ id: string }>(
      "INSERT INTO city_war_rounds (starts_at, attack_starts_at, ends_at) VALUES (to_timestamp($1::float8 / 1000.0), to_timestamp($1::float8 / 1000.0), to_timestamp($2::float8 / 1000.0)) RETURNING id",
      [NOW + startOffset, NOW + endOffset],
    )
    for (const c of [a, b]) {
      await query("INSERT INTO city_war_round_clubs (round_id, club_id, club_name) VALUES ($1, $2, $3)", [r.rows[0].id, c, "x"])
    }
    return r.rows[0].id
  }

  const load = async (id: string) => {
    const l = await loadCity(id)
    if (!l.ok) throw new Error("missing city")
    return l.city
  }

  let keySeq = 0
  const key = () => `k-${Date.now()}-${keySeq++}`
  const clock = () => NOW

  async function attack(actor: string, target: string, actionId = "graffiti", k = key()) {
    const c = await load(actor)
    return performAttack({ accountId: actor, cityVersion: c.version, idempotencyKey: k, requestHash: `${actionId}:${target}`, actionId, targetAccountId: target, clock })
  }

  /** Actor and mate in club A, rival in club B, outsider in club C, with an active A-vs-B round. */
  async function world() {
    const actor = await acct()
    const mate = await acct()
    const rival = await acct()
    const outsider = await acct()
    const a = await club(actor, [mate])
    const b = await club(rival)
    const c = await club(outsider)
    const roundId = await round(a, b)
    return { actor, mate, rival, outsider, a, b, c, roundId }
  }

  it("Property 19: Attack target must be a rival", async () => {
    // Feature: buildit-parity-completion, Property 19: Attack target and round-state validation
    // **Validates: Requirements 7.6**
    await fc.assert(
      fc.asyncProperty(fc.constantFrom("teammate", "outsider", "self"), async (who) => {
        const w = await world()
        const target = { teammate: w.mate, outsider: w.outsider, self: w.actor }[who]
        const before = { actor: await load(w.actor), target: await load(target) }
        const r = await attack(w.actor, target)
        expect(r.ok).toBe(false)
        const after = { actor: await load(w.actor), target: await load(target) }
        expect(after.actor.version).toBe(before.actor.version)
        expect(after.actor.state.simoleons).toBe(before.actor.state.simoleons)
        expect(after.target.version).toBe(before.target.version)
        const scores = await query("SELECT 1 FROM city_war_scores WHERE round_id = $1", [w.roundId])
        expect(scores.rows).toHaveLength(0)
        // Control: the rival is a valid target.
        const ok = await attack(w.actor, w.rival)
        expect(ok.ok).toBe(true)
      }),
      RUNS,
    )
  })

  it("Property 20: Attack outside an active round is rejected", async () => {
    // Feature: buildit-parity-completion, Property 20: Attack outside an active round is rejected
    // **Validates: Requirements 7.7**
    await fc.assert(
      fc.asyncProperty(fc.constantFrom("ended", "future", "settled", "none"), async (kind) => {
        const actor = await acct()
        const rival = await acct()
        const a = await club(actor)
        const b = await club(rival)
        if (kind === "ended") await round(a, b, -2 * HOUR, -HOUR)
        if (kind === "future") await round(a, b, HOUR, 2 * HOUR)
        if (kind === "settled") {
          const id = await round(a, b)
          await query("UPDATE city_war_rounds SET settled_at = now() WHERE id = $1", [id])
        }
        const before = await load(actor)
        const r = await attack(actor, rival)
        expect(r.ok).toBe(false)
        if (!r.ok) expect(r.error).toBe(ERROR_CODES.invalidRequest)
        const after = await load(actor)
        expect(after.version).toBe(before.version)
        expect(after.state.simoleons).toBe(before.state.simoleons)
        expect((await load(rival)).state.damagedBuildings ?? {}).toEqual({})
      }),
      RUNS,
    )
  })

  it("Property 22: Disaster_Card ownership", async () => {
    // Feature: buildit-parity-completion, Property 22: Disaster_Card play state transition
    // **Validates: Requirements 8.3**
    await fc.assert(
      fc.asyncProperty(fc.constantFrom(...Object.keys(DISASTER_CARDS)), fc.integer({ min: 0, max: 3 }), async (cardId, owned) => {
        const w = await world()
        await query("UPDATE cities SET state = jsonb_set(state, '{disasterCards}', $2::jsonb) WHERE account_id = $1", [
          w.actor,
          JSON.stringify({ [cardId]: owned }),
        ])
        const before = await load(w.actor)
        const r = await playDisasterCard({
          accountId: w.actor,
          cityVersion: before.version,
          idempotencyKey: key(),
          requestHash: cardId,
          cardId,
          targetAccountId: w.rival,
          clock,
        })
        const effects = await query<{ ms: string }>(
          "SELECT round((extract(epoch FROM ends_at) - extract(epoch FROM started_at)) * 1000)::text AS ms FROM city_war_disaster_effects WHERE round_id = $1",
          [w.roundId],
        )
        const score = await query<{ score: number }>("SELECT score FROM city_war_round_clubs WHERE round_id = $1 AND club_id = $2", [w.roundId, w.a])
        const after = await load(w.actor)
        if (owned >= 1) {
          expect(r.ok).toBe(true)
          expect(after.state.disasterCards?.[cardId]).toBe(owned - 1)
          expect(effects.rows.map((e) => Number(e.ms))).toEqual([DISASTER_CARDS[cardId].durationMs])
          expect(score.rows[0].score).toBe(DISASTER_CARDS[cardId].points)
        } else {
          expect(r.ok).toBe(false)
          expect(after.version).toBe(before.version)
          expect(after.state.disasterCards?.[cardId] ?? 0).toBe(0)
          expect(effects.rows).toHaveLength(0)
          expect(score.rows[0].score).toBe(0)
        }
      }),
      RUNS,
    )
  })

  it("Property 24: Repair cost deducts exactly and restores the building", async () => {
    // Feature: buildit-parity-completion, Property 24: Repair clears damage for a cost
    // **Validates: Requirements 7.9**
    await fc.assert(
      fc.asyncProperty(fc.integer({ min: 1, max: CITY_WARS_CONFIG.maxBuildingDamage }), fc.integer({ min: 0, max: 1500 }), async (damage, money) => {
        const cost = damage * CITY_WARS_CONFIG.repairCostPerDamagePoint
        const id = await acct({ simoleons: money, damagedBuildings: { b1: damage } })
        const before = await load(id)
        const r = await repairWarDamage({ accountId: id, cityVersion: before.version, idempotencyKey: key(), requestHash: "b1", buildingId: "b1", clock })
        const after = await load(id)
        if (money >= cost) {
          expect(r.ok).toBe(true)
          expect(after.state.simoleons).toBe(money - cost)
          expect(after.state.damagedBuildings?.b1).toBeUndefined()
        } else {
          expect(r.ok).toBe(false)
          if (!r.ok) expect(r.error).toBe(ERROR_CODES.insufficientFunds)
          expect(after.version).toBe(before.version)
          expect(after.state.simoleons).toBe(money)
          expect(after.state.damagedBuildings?.b1).toBe(damage)
        }
      }),
      RUNS,
    )
  })

  it("Property 25: Combat action idempotency", async () => {
    // Feature: buildit-parity-completion, Property 25: Combat action idempotency
    // **Validates: Requirements 8.3, 7.9**
    await fc.assert(
      fc.asyncProperty(fc.constantFrom("attack", "disaster", "repair"), fc.integer({ min: 2, max: 3 }), async (kind, times) => {
        const w = await world()
        await query("UPDATE cities SET state = jsonb_set(jsonb_set(state, '{disasterCards}', '{\"blackout\":3}'), '{damagedBuildings}', '{\"b1\":5}') WHERE account_id = $1", [w.actor])
        const k = key()
        const run = async () => {
          const c = await load(w.actor)
          const base = { accountId: w.actor, cityVersion: c.version, idempotencyKey: k, clock }
          if (kind === "attack") return performAttack({ ...base, requestHash: "h", actionId: "graffiti", targetAccountId: w.rival })
          if (kind === "disaster") return playDisasterCard({ ...base, requestHash: "h", cardId: "blackout", targetAccountId: w.rival })
          return repairWarDamage({ ...base, requestHash: "h", buildingId: "b1" })
        }
        const first = await run()
        expect(first.ok).toBe(true)
        const afterFirst = await load(w.actor)
        const scoreFirst = await query("SELECT score FROM city_war_round_clubs WHERE round_id = $1 ORDER BY club_id", [w.roundId])
        for (let i = 1; i < times; i++) {
          // The replay is served from the stored result even though the City version has moved on.
          const again = await run()
          expect(JSON.parse(JSON.stringify(again))).toEqual(JSON.parse(JSON.stringify(first)))
        }
        const after = await load(w.actor)
        expect(after.version).toBe(afterFirst.version)
        expect(after.state).toEqual(afterFirst.state)
        const scoreAfter = await query("SELECT score FROM city_war_round_clubs WHERE round_id = $1 ORDER BY club_id", [w.roundId])
        expect(scoreAfter.rows).toEqual(scoreFirst.rows)
        const effects = await query("SELECT 1 FROM city_war_disaster_effects WHERE round_id = $1", [w.roundId])
        expect(effects.rows.length).toBe(kind === "disaster" ? 1 : 0)
      }),
      RUNS,
    )
  })
})
