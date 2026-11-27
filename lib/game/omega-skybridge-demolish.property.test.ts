import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { createInitialCity, demolishBuilding } from "./engine"
import { SKY_BRIDGE_REFUND } from "./omega.catalogue"
import { skyBridgeId } from "./omegaServices"
import { BASE_TIME } from "./test-utils"
import type { Building, CityState } from "./types"

function omegaBuilding(id: string, x: number, y: number): Building {
  return { id, type: "omega_pod", x, y, level: 5, status: "active", connected: true, rotation: 0, jobs: [] } as unknown as Building
}

describe("Sky Bridge demolition", () => {
  // Feature: buildit-mechanics-parity-rebuild, Property 10: Sky Bridge demolition removes the bridge and refunds atomically
  it("removes every bridge anchored to the demolished building and refunds in the same transition", () => {
    // **Validates: Requirements 8.6**
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 4 }),
        fc.boolean(),
        fc.integer({ min: 0, max: 1_000_000 }),
        (partners, unrelated, balance) => {
          const ids = ["anchor", ...Array.from({ length: partners }, (_, i) => `p${i}`), "other1", "other2"]
          const bs = ids.map((id, i) => omegaBuilding(id, 10 + i * 4, 10))
          const bridges = [
            ...Array.from({ length: partners }, (_, i) => ({ id: skyBridgeId("anchor", `p${i}`), fromBuildingId: i % 2 ? `p${i}` : "anchor", toBuildingId: i % 2 ? "anchor" : `p${i}`, createdAt: BASE_TIME })),
            ...(unrelated ? [{ id: skyBridgeId("other1", "other2"), fromBuildingId: "other1", toBuildingId: "other2", createdAt: BASE_TIME }] : []),
          ]
          const base = createInitialCity("sky", BASE_TIME)
          const city: CityState = {
            ...base,
            simoleons: balance,
            buildings: [...base.buildings, ...bs],
            omega: { buildings: Object.fromEntries(bs.map((b) => [b.id, { level: b.level }])), neoSimoleons: 0, neoBankAccrual: 0, skyBridges: bridges, drones: [] },
          }
          const r = demolishBuilding(city, "anchor", BASE_TIME)
          expect(r.ok).toBe(true)
          if (!r.ok) return
          const left = r.state.omega!.skyBridges
          expect(left.some((x) => x.fromBuildingId === "anchor" || x.toBuildingId === "anchor")).toBe(false)
          expect(left).toHaveLength(unrelated ? 1 : 0)
          expect(r.state.buildings.some((b) => b.id === "anchor")).toBe(false)
          expect(r.state.simoleons).toBe(balance + partners * SKY_BRIDGE_REFUND)
        },
      ),
      { numRuns: 100 },
    )
  })
})
