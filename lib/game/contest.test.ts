// Unit tests for the RNG move (Req 9.2) and the contest functions (Req 9.4-9.17, 9.19).
import { describe, expect, it } from "vitest"
import { disasterForSlot } from "./disasters"
import {
  ASSIGNMENT_CATALOGUE,
  WEEKLY_CONTEST_POINT_CAP,
  advanceSlotProgress,
  assignmentChoicesForSlot,
  assignmentDefById,
  choicesPerSlot,
  claimAssignment,
  claimLeagueReward,
  creditContestPoints,
  initialSlotState,
  leagueReward,
  pickAssignmentChoice,
  reroll,
  rerollsPerWeek,
  CONTEST_EPOCH_MS,
  CONTEST_WEEK_MS,
  MAX_LEAGUE,
  nextLeague,
  settleContestWeek,
  toAssignment,
  weekIndexAt,
  weekWindow,
  type ContestStanding,
} from "./contest"
import { hashString, randInt, rngFor } from "./rng"
import { CONTEST } from "./tuning"

describe("disaster schedule after the RNG move (Req 9.2)", () => {
  // Literals captured from the pre-move implementation (helpers were moved verbatim).
  const expected: Record<string, { first: unknown[]; count: number }> = {
    "acct-1": {
      count: 70,
      first: [
        { id: "disaster-2", slot: 2, at: 59542124, x: 8, y: 5, radius: 5 },
        { id: "disaster-3", slot: 3, at: 69214635, x: 4, y: 20, radius: 4 },
        { id: "disaster-4", slot: 4, at: 102715331, x: 8, y: 23, radius: 7 },
      ],
    },
    "city-abc": {
      count: 87,
      first: [
        { id: "disaster-0", slot: 0, at: 15652309, x: 18, y: 36, radius: 3 },
        { id: "disaster-1", slot: 1, at: 29157618, x: 35, y: 9, radius: 4 },
        { id: "disaster-2", slot: 2, at: 45543564, x: 41, y: 33, radius: 6 },
      ],
    },
    "seed-42": {
      count: 87,
      first: [
        { id: "disaster-0", slot: 0, at: 17410910, x: 26, y: 14, radius: 6 },
        { id: "disaster-3", slot: 3, at: 79348014, x: 43, y: 14, radius: 8 },
        { id: "disaster-5", slot: 5, at: 109703943, x: 7, y: 33, radius: 3 },
      ],
    },
  }
  for (const [seed, exp] of Object.entries(expected)) {
    it(`matches the stored schedule for ${seed}`, () => {
      const events = []
      for (let s = 0; s < 400; s++) {
        const e = disasterForSlot(seed, s)
        if (e) events.push(e)
      }
      expect(events.length).toBe(exp.count)
      expect(events.slice(0, 3)).toEqual(exp.first)
    })
  }
  it("exposes the shared rng helpers deterministically", () => {
    expect(hashString("x")).toBe(hashString("x"))
    expect(rngFor("a")()).toBe(rngFor("a")())
    const v = randInt(rngFor("a"), 3, 5)
    expect(v).toBeGreaterThanOrEqual(3)
    expect(v).toBeLessThanOrEqual(5)
  })
})

describe("contest functions", () => {
  it("weekIndexAt and weekWindow agree and tile", () => {
    expect(weekIndexAt(CONTEST_EPOCH_MS)).toBe(0)
    expect(weekIndexAt(CONTEST_EPOCH_MS + CONTEST_WEEK_MS - 1)).toBe(0)
    expect(weekIndexAt(CONTEST_EPOCH_MS + CONTEST_WEEK_MS)).toBe(1)
    expect(weekWindow(4).endsAt).toBe(weekWindow(5).startsAt)
  })

  it("toAssignment flattens a catalogue entry", () => {
    const def = assignmentChoicesForSlot(10, 2, 0, false)[0]
    expect(toAssignment(def)).toEqual({ templateId: def.id, name: def.name, target: def.target, contestPoints: def.points, passPoints: def.passPoints })
    expect(assignmentDefById(def.id)).toBe(def)
  })

  it("the old fixed assignments are gone", () => {
    const ids = new Set(ASSIGNMENT_CATALOGUE.map((d) => d.id))
    expect(ids.has("build_buildings")).toBe(false)
    expect(ids.has("serve_citizens")).toBe(false)
    expect(ids.has("complete_contracts")).toBe(false)
  })

  it("choices are seeded and sized; festival adds a festival choice; rerolls differ and count down", () => {
    expect(assignmentChoicesForSlot(3, 1, 0, false)).toEqual(assignmentChoicesForSlot(3, 1, 0, false))
    expect(assignmentChoicesForSlot(3, 1, 0, false)).toHaveLength(choicesPerSlot(false))
    expect(assignmentChoicesForSlot(3, 1, 0, false).some((d) => d.festival)).toBe(false)
    const fest = assignmentChoicesForSlot(3, 1, 0, true)
    expect(fest).toHaveLength(choicesPerSlot(true))
    expect(fest.some((d) => d.festival)).toBe(true)
    expect(choicesPerSlot(true)).toBeGreaterThan(choicesPerSlot(false))
    expect(rerollsPerWeek(true)).toBe(2 * rerollsPerWeek(false))
    const s0 = initialSlotState(3, 1, 0, false)
    const r = reroll(s0, 2)
    if ("error" in r) throw new Error(r.error)
    expect(r.remainingRerolls).toBe(1)
    expect(r.state.offered.some((id) => s0.offered.includes(id))).toBe(false)
    expect(reroll(s0, 0)).toEqual({ error: "no_rerolls_remaining", remainingRerolls: 0 })
  })

  it("pick starts the timer, rejects repeats and unoffered ids, and the timer can fail the slot", () => {
    const s0 = initialSlotState(3, 1, 0, false)
    expect(pickAssignmentChoice(s0, "not_offered", 0)).toEqual({ error: "choice_not_offered" })
    const p = pickAssignmentChoice(s0, s0.offered[0], 1000)
    if ("error" in p) throw new Error(p.error)
    const def = assignmentDefById(s0.offered[0])!
    expect(p).toMatchObject({ status: "active", progress: 0, endsAt: 1000 + def.durationMs })
    expect(pickAssignmentChoice(p, s0.offered[1], 2000)).toEqual({ error: "slot_already_picked" })
    const half = advanceSlotProgress(p, def.target - 1, 2000)
    expect(half.progress).toBe(def.target - 1)
    const failed = advanceSlotProgress(half, 5, p.endsAt!)
    expect(failed).toMatchObject({ status: "failed", progress: def.target - 1 })
    expect(advanceSlotProgress(half, 1, p.endsAt! - 1).status).toBe("completed")
  })

  it("creditContestPoints never passes the weekly cap", () => {
    expect(creditContestPoints(WEEKLY_CONTEST_POINT_CAP - 3, 10)).toBe(3)
    expect(creditContestPoints(WEEKLY_CONTEST_POINT_CAP, 10)).toBe(0)
  })

  it("claimLeagueReward pays once", () => {
    const a = claimLeagueReward([], 4, 1)
    expect(a).toMatchObject({ ok: true, amount: leagueReward(1) })
    expect(claimLeagueReward([4], 4, 1)).toEqual({ ok: false, code: "already_claimed", amount: 0 })
  })

  it("nextLeague promotes the top, demotes the bottom and respects bounds", () => {
    expect(nextLeague(2, 1, 10)).toBe(3)
    expect(nextLeague(2, 10, 10)).toBe(1)
    expect(nextLeague(2, 5, 10)).toBe(2)
    expect(nextLeague(MAX_LEAGUE, 1, 10)).toBe(MAX_LEAGUE)
    expect(nextLeague(0, 10, 10)).toBe(0)
  })

  it("settleContestWeek ranks, rewards, resets and is idempotent", () => {
    const now = CONTEST_EPOCH_MS + 3 * CONTEST_WEEK_MS + 1000
    const rows: ContestStanding[] = ["a", "b", "c", "d", "e"].map((id, i) => ({
      accountId: id,
      league: 1,
      points: 50 - i * 10,
      progress: { x: 1 },
      settledWeekIndex: null,
      rewardsGranted: 0,
    }))
    const once = settleContestWeek(rows, now)
    expect(once.find((r) => r.accountId === "a")!.league).toBe(2)
    expect(once.find((r) => r.accountId === "e")!.league).toBe(0)
    expect(once.every((r) => r.points === 0 && r.settledWeekIndex === 2 && r.rewardsGranted === 200)).toBe(true)
    expect(settleContestWeek(once, now)).toEqual(once)
  })

  it("claimAssignment requires completion, grants once and honors the weekly cap", () => {
    const pass = { points: 0, premiumUnlocked: false, premiumPlusUnlocked: false }
    const first = toAssignment(assignmentChoicesForSlot(7, 0, 0, false)[0])
    const base = { pass }
    const early = claimAssignment(base, first, first.target - 1, 7)
    expect(early.ok).toBe(false)
    const done = claimAssignment(base, first, first.target, 7)
    expect(done.ok).toBe(true)
    if (!done.ok) return
    expect(done.contestPointsGranted).toBe(first.contestPoints)
    expect(claimAssignment(done.state, first, first.target, 7)).toMatchObject({ ok: false, code: "already_claimed" })
    const capped = claimAssignment({ pass, weekIndex: 7, assignmentPassPointsGrantedThisWeek: CONTEST.weeklyPassPointCap }, first, first.target, 7)
    expect(capped.ok && capped.passPointsGranted).toBe(0)
    // A new week resets the claimed set.
    expect(claimAssignment(done.state, first, first.target, 8).ok).toBe(true)
  })
})

describe("festival season end (Req 11.5, 11.7)", () => {
  it("clamps remaining rerolls to max(0, min(remaining, standard - used))", async () => {
    const { clampRerollsAtSeasonEnd, festivalActiveForWeek, rerollsPerWeek, weekIndexAt } = await import("./contest")
    const std = rerollsPerWeek(false)
    expect(clampRerollsAtSeasonEnd(std * 2, 0)).toBe(std)
    expect(clampRerollsAtSeasonEnd(1, 0)).toBe(1)
    expect(clampRerollsAtSeasonEnd(5, std + 3)).toBe(0)
    const { FESTIVAL_SEASON } = await import("./festival.catalogue")
    expect(festivalActiveForWeek(weekIndexAt(FESTIVAL_SEASON.startUtc + 1))).toBe(true)
    expect(festivalActiveForWeek(weekIndexAt(FESTIVAL_SEASON.endUtc) + 1)).toBe(false)
  })
})
