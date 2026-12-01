import { describe, expect, it } from "vitest"
import { BUILDING_BY_ID } from "./config"
import { createInitialCity, storageCapacity } from "./engine"
import { NEO_BANK_CAPACITY, NEO_STORAGE_CAPACITY } from "./omega.catalogue"
import { collectNeoBank, controlNetCoverageFor, neoMallUnitPrice, omegaOf, ownsOmegaBuilding, sellToNeoMall } from "./omega"
import { BASE_TIME } from "./test-utils"
import type { Building, CityState } from "./types"

function active(id: string, type: string, x: number, y: number): Building {
  return { id, type, x, y, rotation: 0, level: 1, status: "active", endsAt: null, buffer: 0, connected: true, jobs: [] }
}
function cityWith(...buildings: Building[]): CityState {
  const base = createInitialCity("neo", BASE_TIME)
  return { ...base, buildings: [...base.buildings.filter((b) => b.type !== "city_hall"), ...buildings], inventory: { ...base.inventory, metal: 20 } }
}

describe("NeoMall and NeoBank (Req 7.1-7.5, 7.9)", () => {
  it("sells goods into the NeoBank accrual in whole units", () => {
    const r = sellToNeoMall(cityWith(active("m", "neomall", 40, 40)), "m", "metal", 5, BASE_TIME, "k1")
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.state.inventory.metal).toBe(15)
    expect(omegaOf(r.state).neoBankAccrual).toBe(5 * (neoMallUnitPrice("metal") ?? 0))
  })
  it("caps accrual at the NeoBank capacity", () => {
    const c = cityWith(active("m", "neomall", 40, 40))
    const full = { ...c, omega: { ...omegaOf(c), neoBankAccrual: NEO_BANK_CAPACITY - 1 } }
    const r = sellToNeoMall(full, "m", "metal", 5, BASE_TIME)
    expect(r.ok && omegaOf(r.state).neoBankAccrual).toBe(NEO_BANK_CAPACITY)
  })
  it("rejects selling without a NeoMall or enough stock, leaving the city unchanged", () => {
    const c = cityWith(active("m", "neomall", 40, 40))
    expect(sellToNeoMall(c, "missing", "metal", 1, BASE_TIME).ok).toBe(false)
    expect(sellToNeoMall(c, "m", "metal", 999, BASE_TIME).ok).toBe(false)
  })
  it("rejects a zero collection, collects once per key and replays the original amount", () => {
    const c = cityWith()
    expect(collectNeoBank(c, BASE_TIME, "z").ok).toBe(false)
    const accrued = { ...c, omega: { ...omegaOf(c), neoBankAccrual: 120 } }
    const first = collectNeoBank(accrued, BASE_TIME, "k")
    expect(first.ok && first.collected).toBe(120)
    if (!first.ok) return
    expect(omegaOf(first.state)).toMatchObject({ neoSimoleons: 120, neoBankAccrual: 0 })
    const replay = collectNeoBank(first.state, BASE_TIME, "k")
    expect(replay.ok && replay.collected).toBe(120)
    expect(replay.ok && omegaOf(replay.state).neoSimoleons).toBe(120)
  })
})

describe("ControlNet and NeoStorage (Req 7.6-7.8, 7.10)", () => {
  it("covers OMEGA buildings in range of a powered Control Hub only", () => {
    const power = active("p", "power_plant", 10, 10)
    const hub = active("h", "control_hub", 12, 10)
    const near = active("n", "omega_pod", 18, 10)
    const far = active("f", "omega_pod", 90, 90)
    const covered = controlNetCoverageFor([power, hub, near, far])
    expect(covered.has("f")).toBe(false)
    expect(covered.has("n")).toBe(true)
    expect(controlNetCoverageFor([near, far]).size).toBe(0)
  })
  it("raises storage capacity by the NeoStorage amount", () => {
    const c = cityWith(active("hall", "city_hall", 40, 40))
    const hall = active("hall", "city_hall", 40, 40)
    const def = BUILDING_BY_ID.get("neostorage")!
    // Left of the City Hall, linked to it by a street (buildings must touch a road, not the hall itself).
    const withStorage = cityWith(hall, active("s", "neostorage", hall.x - def.width, hall.y), active("r", "street", hall.x - 2, hall.y + def.height))
    expect(BUILDING_BY_ID.get("neostorage")?.storageCapacity).toBe(NEO_STORAGE_CAPACITY)
    expect(storageCapacity(withStorage, BASE_TIME) - storageCapacity(c, BASE_TIME)).toBe(NEO_STORAGE_CAPACITY)
  })
  it("detects ownership of an OMEGA building", () => {
    expect(ownsOmegaBuilding(cityWith())).toBe(false)
    expect(ownsOmegaBuilding(cityWith(active("m", "neomall", 40, 40)))).toBe(true)
  })
})
