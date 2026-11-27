import { describe, expect, it } from "vitest"
import { CityActionSchema, engineCallFor } from "../cityActions"
import { OMEGA_BUILDING_TYPES } from "../../game/omega.catalogue"
import { VU_DISASTER_IDS } from "../../game/vu.catalogue"
import { ARCHITECT_POOL } from "../../game/architect.catalogue"

const base = { cityVersion: 0, idempotencyKey: "key-12345678" }

// Valid payloads for every action added by the mechanics-parity rebuild (Req 3.3, 4.2, 5.7, 6.1, 7.3, 8.3, 9.3).
const VALID: Record<string, Record<string, unknown>> = {
  buyTrain: { lineId: "line-1" },
  purchaseTrainCar: { carId: "car-1" },
  setTrainConfig: { lineId: "line-1", trainId: "t-1", carIds: ["car-1"] },
  dispatchTrain: { lineId: "line-1", trainId: "t-1", slotIndex: 0 },
  claimTrainPassTier: { tier: 1 },
  placeOmegaBuilding: { type: OMEGA_BUILDING_TYPES[0], x: 1, y: 2 },
  upgradeOmegaBuilding: { buildingId: "b-1" },
  collectNeoBank: {},
  sellToNeoMall: { buildingId: "b-1", goodId: "g-1", qty: 2 },
  requestSkyBridge: { anchorA: "a", anchorB: "b" },
  launchVuDisaster: { disasterType: VU_DISASTER_IDS[0], x: 1, y: 1 },
  completeRecoveryAction: { buildingId: "b-1", actionId: "r-1" },
  upgradeVuTower: {},
  setRegionTimeOfDay: { regionId: "capital", hour: 12 },
  setTimeOfDay: { mode: "noon", paused: false },
  upgradeHotSpot: { buildingId: "b-1" },
  buyArchitectOffer: { itemId: ARCHITECT_POOL[0].itemId },
  upgradeFestivalBuilding: { buildingId: "b-1" },
  claimFestivalTier: { tier: 1 },
}

describe("mechanics-parity action schemas", () => {
  for (const [kind, payload] of Object.entries(VALID)) {
    it(`${kind} accepts a valid payload and builds an engine call`, () => {
      const r = CityActionSchema.safeParse({ ...base, kind, payload })
      expect(r.success).toBe(true)
      if (r.success) expect(typeof engineCallFor(r.data)).toBe("function")
    })

    it(`${kind} rejects unknown payload keys and envelope keys`, () => {
      expect(CityActionSchema.safeParse({ ...base, kind, payload: { ...payload, extra: 1 } }).success).toBe(false)
      expect(CityActionSchema.safeParse({ ...base, kind, payload, simoleons: 1 }).success).toBe(false)
    })
  }

  it("rejects malformed values", () => {
    const bad = (kind: string, payload: unknown) => CityActionSchema.safeParse({ ...base, kind, payload }).success
    expect(bad("claimTrainPassTier", { tier: 0 })).toBe(false)
    expect(bad("dispatchTrain", { lineId: "l", trainId: "t", slotIndex: -1 })).toBe(false)
    expect(bad("placeOmegaBuilding", { type: "nope", x: 1, y: 1 })).toBe(false)
    expect(bad("launchVuDisaster", { disasterType: "nope", x: 1, y: 1 })).toBe(false)
    expect(bad("setTimeOfDay", { mode: "dusk", paused: false })).toBe(false)
    expect(bad("setRegionTimeOfDay", { regionId: "capital", hour: -1 })).toBe(false)
    expect(bad("buyArchitectOffer", { itemId: "nope" })).toBe(false)
    expect(bad("sellToNeoMall", { buildingId: "b", goodId: "g", qty: 0 })).toBe(false)
  })

  it("rejects the removed actions", () => {
    for (const kind of ["buyNeoCredits", "sellNeoCredits", "upgradeTrain", "collectRail"]) {
      expect(CityActionSchema.safeParse({ ...base, kind, payload: {} }).success).toBe(false)
    }
  })
})
