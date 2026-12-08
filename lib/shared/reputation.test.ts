import { describe, expect, it } from "vitest"
import { COMMUNITY_RANKS, RANK_LABEL, rankForCityLevel } from "./reputation"

describe("rankForCityLevel", () => {
  it("maps 20-level bands onto the five community ranks", () => {
    expect(rankForCityLevel(1)).toBe("newcomer")
    expect(rankForCityLevel(20)).toBe("newcomer")
    expect(rankForCityLevel(21)).toBe("resident")
    expect(rankForCityLevel(40)).toBe("resident")
    expect(rankForCityLevel(41)).toBe("contributor")
    expect(rankForCityLevel(60)).toBe("contributor")
    expect(rankForCityLevel(61)).toBe("proven")
    expect(rankForCityLevel(80)).toBe("proven")
    expect(rankForCityLevel(81)).toBe("steward")
    expect(rankForCityLevel(100)).toBe("steward")
  })

  it("clamps out-of-range levels into the first and last bands", () => {
    expect(rankForCityLevel(0)).toBe(COMMUNITY_RANKS[0])
    expect(rankForCityLevel(250)).toBe(COMMUNITY_RANKS[COMMUNITY_RANKS.length - 1])
    expect(RANK_LABEL[rankForCityLevel(1)]).toBe("Newcomer")
    expect(RANK_LABEL[rankForCityLevel(100)]).toBe("Community Steward")
  })
})
