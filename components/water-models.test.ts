import { describe, expect, it } from "vitest"
import { BUILDING_BY_ID } from "@/lib/game/config"
import { WATER_FEATURE_IDS, waterShimmer } from "./water-models"

describe("water features (Req 15.6)", () => {
  it("defines water, canal and bridge in the catalogue", () => {
    for (const id of ["water", "canal", "bridge"]) {
      expect(WATER_FEATURE_IDS.has(id)).toBe(true)
      expect(BUILDING_BY_ID.get(id)).toBeDefined()
    }
  })

  it("keeps the shimmer inside the opacity band", () => {
    for (let t = 0; t < 20; t += 0.37) {
      const s = waterShimmer(t, 3)
      expect(s).toBeGreaterThanOrEqual(0.55)
      expect(s).toBeLessThanOrEqual(0.85)
    }
  })
})
