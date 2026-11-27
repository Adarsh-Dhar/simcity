import { describe, expect, it } from "vitest"
import { findRailLines } from "./rail"
import { TRAINS } from "./tuning"
import type { Building } from "./types"

export function piece(id: string, type: string, x: number, y: number, over: Partial<Building> = {}): Building {
  return { id, type, x, y, rotation: 0, level: 1, status: "active", endsAt: null, buffer: 0, connected: true, jobs: [], ...over }
}
const S = TRAINS.stationBuildingId
const T = TRAINS.trackBuildingId

describe("findRailLines", () => {
  it("returns no lines for an empty city", () => {
    expect(findRailLines([])).toEqual([])
  })

  it("joins two stations through a track into one line", () => {
    const lines = findRailLines([piece("a", S, 0, 0), piece("t", T, 4, 0), piece("b", S, 6, 0)])
    expect(lines).toHaveLength(1)
    expect(lines[0].pieceIds).toEqual(["a", "b", "t"])
    expect(lines[0].stationIds).toHaveLength(2)
    expect(lines[0].path).toHaveLength(2)
    expect(lines[0].length).toBeGreaterThan(0)
  })

  it("forms no line for a lone station or stations with no joining track", () => {
    expect(findRailLines([piece("a", S, 0, 0)])).toEqual([])
    expect(findRailLines([piece("a", S, 0, 0), piece("b", S, 20, 20)])).toEqual([])
  })

  it("ignores inactive pieces (under construction, abandoned, suspended)", () => {
    for (const over of [{ status: "under_construction" as const }, { abandoned: true }, { suspended: true }]) {
      expect(findRailLines([piece("a", S, 0, 0), piece("t", T, 4, 0, over), piece("b", S, 6, 0)])).toEqual([])
    }
  })

  it("keeps separate lines apart and is independent of input order", () => {
    const bs = [
      piece("a", S, 0, 0), piece("t", T, 4, 0), piece("b", S, 6, 0),
      piece("c", S, 0, 10), piece("u", T, 4, 10), piece("d", S, 6, 10),
    ]
    const fwd = findRailLines(bs)
    expect(fwd).toHaveLength(2)
    expect(findRailLines([...bs].reverse())).toEqual(fwd)
  })

  it("does not treat streetcar or bus buildings as rail", () => {
    expect(findRailLines([piece("a", "bus_stop", 0, 0), piece("b", "bus_stop", 3, 0)])).toEqual([])
  })
})
