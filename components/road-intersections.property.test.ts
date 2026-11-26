import { describe, expect, it } from "vitest"
import fc from "fast-check"
import {
  DIR_E,
  DIR_N,
  DIR_S,
  DIR_W,
  connectedDirections,
  directionCount,
  intersectionShape,
  roadDirections,
} from "./road-intersections"
import type { Building } from "../lib/game/types"

const RUNS = { numRuns: 100 }

function road(id: string, gx: number, gy: number): Building {
  return {
    id,
    type: "dirt_road",
    x: gx * 2,
    y: gy * 2,
    rotation: 0,
    level: 1,
    status: "active",
    endsAt: null,
    buffer: 0,
    connected: true,
    jobs: [],
  } as Building
}

describe("Road intersection properties", () => {
  // Feature: buildit-parity-completion, Property 69: Intersection shape matches connected direction count
  // **Validates: Requirements 20.4**
  it("Property 69: shape category matches count and arrangement of directions", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 15 }), (mask) => {
        const n = directionCount(mask)
        const shape = intersectionShape(mask)
        if (n === 0) expect(shape).toBe("none")
        else if (n === 1) expect(shape).toBe("end")
        else if (n === 2) {
          const opposite = mask === (DIR_N | DIR_S) || mask === (DIR_E | DIR_W)
          expect(shape).toBe(opposite ? "straight" : "corner")
        } else if (n === 3) expect(shape).toBe("t")
        else expect(shape).toBe("cross")
      }),
      RUNS,
    )
  })

  it("Property 69: connectedDirections on a road grid yields masks matching adjacent roads", () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(fc.tuple(fc.integer({ min: 0, max: 4 }), fc.integer({ min: 0, max: 4 })), {
          minLength: 1,
          maxLength: 25,
          selector: ([x, y]) => `${x}:${y}`,
        }),
        (cells) => {
          const pieces = cells.map(([x, y]) => road(`r${x}_${y}`, x, y))
          const set = new Set(cells.map(([x, y]) => `${x}:${y}`))
          const masks = roadDirections(pieces)
          expect(connectedDirections(pieces, () => true)).toEqual(masks)
          for (const [x, y] of cells) {
            let expected = 0
            if (set.has(`${x}:${y - 1}`)) expected |= DIR_N
            if (set.has(`${x + 1}:${y}`)) expected |= DIR_E
            if (set.has(`${x}:${y + 1}`)) expected |= DIR_S
            if (set.has(`${x - 1}:${y}`)) expected |= DIR_W
            const mask = masks.get(`r${x}_${y}`)
            expect(mask).toBe(expected)
            expect(directionCount(mask!)).toBe(directionCount(expected))
          }
        },
      ),
      RUNS,
    )
  })
})
