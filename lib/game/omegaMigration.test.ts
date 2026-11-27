import { describe, expect, it } from "vitest"

import { migrateFutureDistrict } from "./omegaMigration"
import type { CityState } from "./types"

function city(extra: Record<string, unknown> = {}): CityState {
  return {
    buildings: [
      { id: "b1", type: "omega_pod", level: 2 },
      { id: "b2", type: "neo_exchange", level: 1 },
    ],
    inventory: { omega_alloy: 3, omega_cell: 0 },
    neoCredits: 40,
    ...extra,
  } as unknown as CityState
}

describe("migrateFutureDistrict", () => {
  it("converts credits and residences, and logs unconvertible items", () => {
    const r = migrateFutureDistrict(city(), 1000)
    if (!r.ok) throw new Error("expected success")
    expect(r.city.neoCredits).toBeUndefined()
    expect(r.city.omega?.neoSimoleons).toBe(40)
    expect(r.city.omega?.buildings.b1).toEqual({ level: 2 })
    expect(r.city.buildings.map((b) => b.id)).toEqual(["b1"])
    expect(r.city.omegaMigratedAt).toBe(1000)
    expect(r.conversions).toHaveLength(2)
    expect(r.unconvertible.map((u) => u.source)).toEqual(["neo_exchange", "omega_alloy"])
    expect(r.unconvertible.every((u) => u.reason)).toBe(true)
  })

  it("is a no-op once omegaMigratedAt is set", () => {
    const first = migrateFutureDistrict(city(), 1000)
    if (!first.ok) throw new Error("expected success")
    const again = migrateFutureDistrict(first.city, 2000)
    expect(again).toEqual({ ok: true, city: first.city, conversions: [], unconvertible: [] })
  })

  it("returns a typed failure for invalid credits and leaves input untouched", () => {
    const input = city({ neoCredits: Number.NaN })
    const r = migrateFutureDistrict(input)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toBe("omega_migration_failed")
    expect(input.omegaMigratedAt).toBeUndefined()
  })
})
