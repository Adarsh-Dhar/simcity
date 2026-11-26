// Unit tests for Design_Competition logic. Requirements: 27.1-27.8
import { describe, expect, it } from "vitest"
import {
  castVote,
  competitionWindow,
  newCompetition,
  phaseAt,
  rankSubmissions,
  settleCompetition,
  submitEntry,
  type Competition,
} from "./competitions"

const W = competitionWindow(1_750_000_000_000)
const OPEN = W.startsAt + 1000
const VOTING = W.submissionEndsAt + 1000
const ENDED = W.votingEndsAt
const ok = (r: ReturnType<typeof submitEntry>): Competition => {
  if (!r.ok) throw new Error(r.error)
  return r.competition
}

describe("submissions (27.1-27.3)", () => {
  it("stores a snapshot copy once and rejects duplicates and closed phases", () => {
    const city = { simoleons: 5 }
    const c = ok(submitEntry(newCompetition(W), "a", city, OPEN))
    city.simoleons = 99
    expect(c.submissions[0].snapshot).toEqual({ simoleons: 5 })
    const dup = submitEntry(c, "a", { simoleons: 1 }, OPEN + 1)
    expect(dup).toEqual({ ok: false, error: "duplicate_submission" })
    expect(submitEntry(newCompetition(W), "a", {}, VOTING)).toEqual({ ok: false, error: "competition_closed" })
  })
})

describe("votes (27.4-27.6)", () => {
  const base = ok(submitEntry(ok(submitEntry(newCompetition(W), "a", {}, OPEN)), "b", {}, OPEN + 1))
  it("records one vote, rejects self, repeat and wrong phase without change", () => {
    const v = castVote(base, "b", "a", VOTING)
    if (!v.ok) throw new Error(v.error)
    expect(v.competition.submissions[0].voters).toEqual(["b"])
    expect(castVote(v.competition, "b", "a", VOTING)).toEqual({ ok: false, error: "duplicate_vote" })
    expect(castVote(base, "a", "a", VOTING)).toEqual({ ok: false, error: "self_vote" })
    expect(castVote(base, "b", "a", OPEN)).toEqual({ ok: false, error: "voting_closed" })
    expect(castVote(base, "b", "a", ENDED)).toEqual({ ok: false, error: "voting_closed" })
  })
})

describe("ranking and settlement (27.7, 27.8)", () => {
  it("ranks by votes then earliest submission", () => {
    const subs = [
      { playerId: "a", snapshot: null, submittedAt: 30, voters: ["x"] },
      { playerId: "b", snapshot: null, submittedAt: 10, voters: ["x"] },
      { playerId: "c", snapshot: null, submittedAt: 20, voters: ["x", "y"] },
    ]
    expect(rankSubmissions(subs).map((r) => r.playerId)).toEqual(["c", "b", "a"])
  })
  it("rewards ranks once and only after voting ends", () => {
    let c = newCompetition(W)
    for (const [i, p] of ["a", "b", "c", "d"].entries()) c = ok(submitEntry(c, p, {}, OPEN + i))
    c = (castVote(c, "b", "a", VOTING) as { ok: true; competition: Competition }).competition
    expect(settleCompetition(c, VOTING).rewards).toEqual([])
    const s = settleCompetition(c, ENDED)
    expect(s.rewards.map((r) => [r.playerId, r.rank])).toEqual([["a", 1], ["b", 2], ["c", 3]])
    expect(settleCompetition(s.competition, ENDED + 5).rewards).toEqual([])
  })
  it("closes an empty competition without rewards", () => {
    const s = settleCompetition(newCompetition(W), ENDED)
    expect(s.rewards).toEqual([])
    expect(s.competition.settled).toBe(true)
    expect(phaseAt(s.competition, ENDED)).toBe("ended")
  })
})
