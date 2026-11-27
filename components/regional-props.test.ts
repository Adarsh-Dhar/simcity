import { describe, expect, it } from "vitest"
import { PROP_SHAPES, regionPropSpots, sceneRegionForTheme } from "./regional-props"
import { ALL_REGION_DEFS } from "@/lib/game/config"
import { FUTURE_DISTRICT_ID } from "@/lib/game/future"

describe("regional props", () => {
  it("resolves every ladder, retired and future theme to its palette and props", () => {
    for (const id of [...ALL_REGION_DEFS.map((d) => d.id), FUTURE_DISTRICT_ID]) {
      const r = sceneRegionForTheme(id)
      expect(r, id).not.toBeNull()
      expect(r!.props.length).toBeGreaterThan(0)
      for (const p of r!.props) expect(PROP_SHAPES[p], `${id}:${p}`).toBeDefined()
    }
  })
  it("returns null for the capital and unknown themes", () => {
    expect(sceneRegionForTheme(undefined)).toBeNull()
    expect(sceneRegionForTheme("nope")).toBeNull()
  })
  it("places props deterministically", () => {
    expect(regionPropSpots(12)).toEqual(regionPropSpots(12))
  })
})
