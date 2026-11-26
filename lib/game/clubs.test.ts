// Requirements: 29.1-29.6, 29.11-29.15, 29.18
import { describe, expect, it } from "vitest"
import {
  applyClubOperation,
  canRemoveMember,
  chooseSuccessor,
  clubInvariantsHold,
  EMPTY_CLUB_WORLD,
  isValidClubName,
  type ClubOperation,
  type ClubWorld,
} from "./clubs"

function run(world: ClubWorld, ...ops: ClubOperation[]): ClubWorld {
  let w = world
  for (const op of ops) {
    const r = applyClubOperation(w, op)
    if (!r.ok) throw new Error(`${op.type}: ${r.error}`)
    w = r.world
  }
  return w
}
const create = (accountId: string, clubId = "c1", name = "Builders", now = 0): ClubOperation => ({ type: "create", accountId, clubId, name, now })
const join = (accountId: string, now: number, clubId = "c1"): ClubOperation => ({ type: "join", accountId, clubId, now })

describe("club names", () => {
  it("accepts 3 to 24 characters only", () => {
    expect(isValidClubName("ab")).toBe(false)
    expect(isValidClubName("abc")).toBe(true)
    expect(isValidClubName("a".repeat(24))).toBe(true)
    expect(isValidClubName("a".repeat(25))).toBe(false)
  })
})

describe("club rules", () => {
  it("create makes the creator sole owner; invalid name or existing club is rejected", () => {
    const w = run(EMPTY_CLUB_WORLD, create("a"))
    expect(w.clubs[0].members).toEqual([{ accountId: "a", role: "owner", joinedAt: 0 }])
    expect(applyClubOperation(w, create("a", "c2", "Other"))).toEqual({ ok: false, error: "already_in_club" })
    expect(applyClubOperation(w, create("b", "c2", "ab"))).toEqual({ ok: false, error: "invalid_name" })
  })

  it("join: open ok, closed needs invitation, full rejected, already in club rejected", () => {
    let w = run(EMPTY_CLUB_WORLD, { ...create("a"), open: false } as ClubOperation)
    expect(applyClubOperation(w, join("b", 1))).toEqual({ ok: false, error: "forbidden" })
    w = run(w, { type: "invite", accountId: "a", clubId: "c1", target: "b" }, join("b", 1))
    expect(w.clubs[0].members.find((m) => m.accountId === "b")?.role).toBe("member")
    expect(applyClubOperation(w, join("b", 2))).toEqual({ ok: false, error: "already_in_club" })
    let open = run(EMPTY_CLUB_WORLD, create("m0"))
    for (let i = 1; i < 30; i++) open = run(open, join(`m${i}`, i))
    expect(applyClubOperation(open, join("late", 99))).toEqual({ ok: false, error: "club_full" })
  })

  it("removal requires strictly higher rank", () => {
    expect(canRemoveMember("owner", "officer")).toBe(true)
    expect(canRemoveMember("officer", "member")).toBe(true)
    expect(canRemoveMember("officer", "officer")).toBe(false)
    expect(canRemoveMember("member", "member")).toBe(false)
    expect(canRemoveMember("officer", "owner")).toBe(false)
  })

  it("transfer makes target owner and old owner officer; non-owner is forbidden", () => {
    const w = run(EMPTY_CLUB_WORLD, create("a"), join("b", 1))
    expect(applyClubOperation(w, { type: "transfer", accountId: "b", target: "a" })).toEqual({ ok: false, error: "forbidden" })
    const t = run(w, { type: "transfer", accountId: "a", target: "b" })
    expect(t.clubs[0].members.map((m) => [m.accountId, m.role])).toEqual([["a", "officer"], ["b", "owner"]])
  })

  it("owner leaving passes ownership to the longest-serving officer, else longest-serving member", () => {
    let w = run(EMPTY_CLUB_WORLD, create("a"), join("b", 5), join("c", 3), join("d", 9))
    w = run(w, { type: "leave", accountId: "a" })
    expect(w.clubs[0].members.find((m) => m.role === "owner")?.accountId).toBe("c")
    w = run(EMPTY_CLUB_WORLD, create("a"), join("b", 5), join("c", 3), join("d", 9), { type: "promote", accountId: "a", target: "d" }, { type: "promote", accountId: "a", target: "b" })
    w = run(w, { type: "leave", accountId: "a" })
    expect(w.clubs[0].members.find((m) => m.role === "owner")?.accountId).toBe("b")
    expect(chooseSuccessor([])).toBeNull()
  })

  it("last member leaving deletes the club", () => {
    const w = run(EMPTY_CLUB_WORLD, create("a"), { type: "leave", accountId: "a" })
    expect(w.clubs).toEqual([])
    expect(clubInvariantsHold(w)).toBe(true)
  })
})
