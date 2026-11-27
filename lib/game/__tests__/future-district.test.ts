// Unit tests for the Future District naming constants. Requirements: 8.1
import { describe, expect, it } from "vitest"
import { BUILDINGS, OMEGA_ITEM_IDS, OMEGA_MATERIAL_IDS, SERVICE_NETWORKS } from "../config"
import { FUTURE_DISTRICT_ID, FUTURE_DISTRICT_THEME, NEO_EXCHANGE_BUILDING_ID } from "../future"

const def = (id: string) => BUILDINGS.find((b) => b.id === id)

describe("Future District naming (Req 8.1)", () => {
  it("uses the original building names", () => {
    expect(def("neo_exchange")?.name).toBe("Neo Exchange")
    expect(def("neo_vault")?.name).toBe("Neo Vault")
    expect(def("neo_bank")?.name).toBe("Neo Bank")
    expect(def("courier_drone")?.name).toBe("Courier Drone")
    expect(NEO_EXCHANGE_BUILDING_ID).toBe("neo_exchange")
  })

  it("names the currency Neo Credits and the theme Future District", () => {
    expect(FUTURE_DISTRICT_ID).toBe("future")
    expect(FUTURE_DISTRICT_THEME.name).toBe("Future District")
    expect(FUTURE_DISTRICT_THEME.regionalCurrency).toEqual({ id: "neo_credits", name: "Neo Credits" })
  })

  it("names the service network Control Grid under the id `control`", () => {
    expect(SERVICE_NETWORKS.control.id).toBe("control")
    expect(SERVICE_NETWORKS.control.name).toBe("Control Grid")
  })

  it("prefixes Omega goods and residences with omega_ and names them Omega", () => {
    for (const id of [...OMEGA_MATERIAL_IDS, ...OMEGA_ITEM_IDS]) expect(id.startsWith("omega_")).toBe(true)
    for (const id of ["omega_pod", "omega_loft", "omega_spire"]) {
      const b = def(id)
      expect(b?.name.startsWith("Omega ")).toBe(true)
      expect(b?.category).toBe("housing")
    }
  })

  it("marks every Future District building future-only", () => {
    for (const id of ["neo_exchange", "neo_vault", "neo_bank", "courier_drone", "control_hub", "omega_pod", "omega_loft", "omega_spire"]) {
      expect(def(id)?.futureOnly).toBe(true)
    }
  })
})
