// Unit tests for Season logic. Requirements: 27.9-27.12
import { describe, expect, it } from "vitest"
import { addProgress, claimableTiers, claimTier, emptyProgress, rolloverProgress, seasonAt, SEASON_CONFIG, SEASON_EPOCH_MS } from "./seasons"

describe("Season progress (27.9, 27.10)", () => {
  it("adds only qualifying Action values and exposes every crossed tier", () => {
    let p = emptyProgress(0)
    expect(addProgress(p, "unknownAction")).toBe(p)
    p = { ...p, progress: 49 }
    p = addProgress(p, "placeBuilding") // +5 -> 54
    expect(claimableTiers(p)).toEqual([0])
    p = { ...p, progress: 1000 }
    expect(claimableTiers(p)).toEqual([0, 1, 2])
  })
  it("seasonAt is stable within a Season", () => {
    expect(seasonAt(SEASON_EPOCH_MS)).toBe(0)
    expect(seasonAt(SEASON_EPOCH_MS + SEASON_CONFIG.lengthMs - 1)).toBe(0)
    expect(seasonAt(SEASON_EPOCH_MS + SEASON_CONFIG.lengthMs)).toBe(1)
  })
})

describe("claims (27.10, 27.11)", () => {
  it("grants once, rejects unreached, repeated and unknown tiers", () => {
    const p = { season: 0, progress: 60, claimed: [] as number[] }
    const first = claimTier(p, 0)
    if (!first.ok) throw new Error(first.error)
    expect(first.simoleons).toBe(SEASON_CONFIG.tiers[0].simoleons)
    expect(claimTier(first.progress, 0)).toEqual({ ok: false, error: "tier_already_claimed" })
    expect(claimTier(p, 1)).toEqual({ ok: false, error: "tier_not_reached" })
    expect(claimTier(p, 9)).toEqual({ ok: false, error: "unknown_tier" })
  })
})

describe("rollover (27.12)", () => {
  it("forfeits unclaimed tiers and restarts at zero", () => {
    const r = rolloverProgress({ season: 0, progress: 200, claimed: [0] }, 1)
    expect(r.forfeited).toEqual([1])
    expect(r.progress).toEqual(emptyProgress(1))
    const same = { season: 1, progress: 5, claimed: [] }
    expect(rolloverProgress(same, 1).progress).toBe(same)
  })
})
