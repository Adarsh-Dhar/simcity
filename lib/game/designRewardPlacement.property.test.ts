// Feature: buildit-parity-completion, Design_Challenge reward placement grants.
// **Validates: Requirements 14.5, 14.6**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { BUILDINGS } from "./config"
import { grantedRewardBuildings, REWARD_TRACK } from "./designChallenges"
import { createInitialCity, placeBuilding, validatePlacement } from "./engine"
import type { CityState } from "./types"

const REWARD_IDS = BUILDINGS.filter((b) => b.designReward).map((b) => b.id)
const TRACK_IDS = REWARD_TRACK.map((r) => r.id)

/** First tile where `type` can be placed when it is granted, on a rich city. */
function findSpot(city: CityState, type: string): { x: number; y: number } {
  const granted = new Set([type])
  for (let x = -20; x < 40; x++) {
    for (let y = -20; y < 40; y++) {
      if (!validatePlacement(city, { type, x, y }, granted)) return { x, y }
    }
  }
  throw new Error(`no spot for ${type}`)
}

/** Rich city with a City Hall and a connected street so buildings can be placed. */
const rich = (): CityState => {
  const hall = placeBuilding({ ...createInitialCity("c", 0), buildings: [], simoleons: 1_000_000, level: 50 }, { type: "city_hall", x: 10, y: 10 }, 0)
  if (!hall.ok) throw new Error("hall failed")
  const street = placeBuilding(hall.state, { type: "street", x: 14, y: 10 }, 0)
  if (!street.ok) throw new Error("street failed")
  return street.state
}

describe("designReward placement grants", () => {
  it("catalogue has deco_* and bp_* designReward buildings", () => {
    expect(REWARD_IDS.length).toBe(REWARD_TRACK.length)
  })

  it("rejects ungranted and accepts granted designReward buildings", () => {
    const city = rich()
    const spots = new Map(REWARD_IDS.map((id) => [id, findSpot(city, id)]))
    fc.assert(
      fc.property(fc.subarray(TRACK_IDS), fc.constantFrom(...REWARD_IDS), (claimed, id) => {
        const granted = grantedRewardBuildings(claimed)
        const spot = spots.get(id)!
        const r = placeBuilding(city, { type: id, ...spot }, 0, undefined, granted)
        if (granted.has(id)) {
          expect(r.ok).toBe(true)
        } else {
          expect(r.ok).toBe(false)
          if (!r.ok) expect(r.error.code).toBe("locked")
        }
      }),
      { numRuns: 100 },
    )
  })

  it("claiming a reward grants exactly its building", () => {
    for (const r of REWARD_TRACK) {
      const id = r.kind === "blueprint" ? r.designId : r.buildingId
      expect([...grantedRewardBuildings([r.id])]).toEqual([id])
    }
  })
})
