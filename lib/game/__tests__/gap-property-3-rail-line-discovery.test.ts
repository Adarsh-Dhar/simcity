// Feature: buildit-parity-gap-closure, Property 3: Rail line discovery matches connectivity
// **Validates: Requirements 5.3, 5.4**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { BUILDING_BY_ID } from "../config"
import { findRailLines } from "../rail"
import { TRAINS } from "../tuning"
import type { Building, Rotation } from "../types"

const pieceArb = (id: string): fc.Arbitrary<Building> =>
  fc
    .record({
      type: fc.constantFrom(TRAINS.trackBuildingId, TRAINS.stationBuildingId),
      x: fc.integer({ min: 0, max: 14 }),
      y: fc.integer({ min: 0, max: 14 }),
      rotation: fc.constantFrom<Rotation>(0, 1, 2, 3),
      status: fc.constantFrom<Building["status"]>("active", "active", "active", "under_construction"),
      abandoned: fc.boolean(),
      suspended: fc.boolean(),
    })
    .map(
      (r): Building => ({
        id,
        type: r.type,
        x: r.x,
        y: r.y,
        rotation: r.rotation,
        level: 1,
        status: r.status,
        endsAt: null,
        buffer: 0,
        connected: true,
        jobs: [],
        abandoned: r.abandoned && r.status === "active" ? r.abandoned : false,
        suspended: r.suspended && r.status === "active" ? r.suspended : false,
      }),
    )

function tiles(b: Building): string[] {
  const def = BUILDING_BY_ID.get(b.type)!
  const swap = b.rotation === 1 || b.rotation === 3
  const w = swap ? def.height : def.width
  const h = swap ? def.width : def.height
  const out: string[] = []
  for (let dx = 0; dx < w; dx++) for (let dy = 0; dy < h; dy++) out.push(`${b.x + dx}:${b.y + dy}`)
  return out
}

function overlapFree(bs: Building[]): boolean {
  const seen = new Set<string>()
  for (const b of bs) {
    for (const t of tiles(b)) {
      if (seen.has(t)) return false
      seen.add(t)
    }
  }
  return true
}

const isActive = (b: Building) => b.status === "active" && !b.abandoned && !b.suspended

/** Independent oracle: union-find over active pieces whose tiles touch (8-way). */
function expectedGroups(bs: Building[]): { pieces: string[]; stations: string[] }[] {
  const active = bs.filter(isActive)
  const parent = new Map(active.map((b) => [b.id, b.id]))
  const find = (a: string): string => {
    while (parent.get(a) !== a) a = parent.get(a)!
    return a
  }
  const owner = new Map<string, string>()
  for (const b of active) for (const t of tiles(b)) owner.set(t, b.id)
  for (const b of active) {
    for (const t of tiles(b)) {
      const [x, y] = t.split(":").map(Number)
      for (let dx = -1; dx <= 1; dx++)
        for (let dy = -1; dy <= 1; dy++) {
          const o = owner.get(`${x + dx}:${y + dy}`)
          if (o && o !== b.id) parent.set(find(o), find(b.id))
        }
    }
  }
  const groups = new Map<string, string[]>()
  for (const b of active) {
    const r = find(b.id)
    groups.set(r, [...(groups.get(r) ?? []), b.id])
  }
  const type = new Map(active.map((b) => [b.id, b.type]))
  return [...groups.values()]
    .map((ids) => ({
      pieces: [...ids].sort(),
      stations: ids.filter((i) => type.get(i) === TRAINS.stationBuildingId).sort(),
    }))
    .filter((g) => g.stations.length >= 2)
    .sort((a, b) => (a.pieces[0] < b.pieces[0] ? -1 : 1))
}

const buildingsArb = fc
  .integer({ min: 0, max: 25 })
  .chain((n) => fc.tuple(...Array.from({ length: n }, (_, i) => pieceArb(`b${String(i).padStart(3, "0")}`))))
  .filter(overlapFree)

describe("Feature: buildit-parity-gap-closure, Property 3: Rail line discovery matches connectivity", () => {
  it("lines are exactly the connected active groups with at least two stations", () => {
    fc.assert(
      fc.property(buildingsArb, (bs) => {
        const lines = findRailLines(bs)
        const got = lines
          .map((l) => ({
            pieces: [...l.pieceIds].sort(),
            stations: [...l.stationIds].sort(),
          }))
          .sort((a, b) => (a.pieces[0] < b.pieces[0] ? -1 : 1))
        expect(got).toEqual(expectedGroups(bs))
        for (const l of lines) expect(l.stationIds.length).toBeGreaterThanOrEqual(2)
      }),
      { numRuns: 200 },
    )
  })
})
