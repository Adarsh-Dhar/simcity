import { describe, expect, it } from "vitest"
import { MARKETPLACE_ERRORS, MARKETPLACE_MIN_TRADE_RANK, MARKETPLACE_MIN_TRADE_RANK_LABEL, marketplaceCanTrade } from "../marketplace"
import { COMMUNITY_RANKS, RANK_LABEL, rankIndex } from "../reputation"

describe("marketplace trading rank gate", () => {
  it("locks the canonical rank ordering and the proven threshold", () => {
    expect(COMMUNITY_RANKS).toEqual(["newcomer", "resident", "contributor", "proven", "steward"])
    expect(MARKETPLACE_MIN_TRADE_RANK).toBe("proven")
    expect(MARKETPLACE_MIN_TRADE_RANK_LABEL).toBe("Proven Member")
    expect(RANK_LABEL.proven).toBe("Proven Member")
  })

  it("allows proven and steward, blocks every lower rank", () => {
    for (const rank of COMMUNITY_RANKS) {
      const eligible = rankIndex(rank) >= rankIndex(MARKETPLACE_MIN_TRADE_RANK)
      expect(marketplaceCanTrade(rank), rank).toBe(eligible)
    }
    expect(marketplaceCanTrade("proven")).toBe(true)
    expect(marketplaceCanTrade("steward")).toBe(true)
    expect(marketplaceCanTrade("newcomer")).toBe(false)
    expect(marketplaceCanTrade("resident")).toBe(false)
    expect(marketplaceCanTrade("contributor")).toBe(false)
    expect(marketplaceCanTrade(null)).toBe(false)
    expect(marketplaceCanTrade(undefined)).toBe(false)
  })

  it("exposes a stable rank_required error code", () => {
    expect(MARKETPLACE_ERRORS.rankRequired).toBe("marketplace_rank_required")
  })
})
