import { describe, expect, it } from "vitest"
import {
  acceptOmegaAdvisorOffer,
  declineOmegaAdvisorOffer,
  generateOmegaAdvisorOffers,
  omegaAdvisorSlot,
  refreshOmegaAdvisors,
  sellableOmegaItems,
} from "./omegaAdvisors"
import type { CityState } from "./types"
import { freshCity } from "./test-utils"

const NOW = Date.UTC(2026, 0, 1)

function cityWithResearch(research: Record<string, number>): CityState {
  const city = freshCity()
  return {
    ...city,
    omega: { buildings: {}, neoSimoleons: 0, neoBankAccrual: 0, skyBridges: [], drones: [], research },
  }
}

describe("omega advisor bubbles (Update 83 sale rules)", () => {
  it("offers only held research items, deterministically per slot", () => {
    const city = cityWithResearch({ robopet: 2, jet_pack: 5, omega_material_1: 9 })
    expect(sellableOmegaItems(city)).toEqual([
      { itemId: "jet_pack", held: 5 },
      { itemId: "robopet", held: 2 },
    ])
    const a = generateOmegaAdvisorOffers(city, NOW)
    const b = generateOmegaAdvisorOffers(city, NOW)
    expect(a).toEqual(b)
    expect(a.length).toBeGreaterThan(0)
    for (const o of a) {
      expect(o.qty).toBeGreaterThanOrEqual(1)
      expect(o.totalPrice).toBe(o.unitPrice * o.qty)
      expect(o.expiresAt).toBe((omegaAdvisorSlot(NOW) + 1) * 12 * 3600_000)
    }
  })

  it("generates nothing without research items", () => {
    expect(generateOmegaAdvisorOffers(freshCity(), NOW)).toEqual([])
    expect(generateOmegaAdvisorOffers(cityWithResearch({}), NOW)).toEqual([])
  })

  it("refresh is idempotent within a slot and re-rolls across slots", () => {
    const city = refreshOmegaAdvisors(cityWithResearch({ robopet: 3 }), NOW)
    expect(refreshOmegaAdvisors(city, NOW)).toBe(city)
    const later = refreshOmegaAdvisors(city, NOW + 13 * 3600_000)
    expect(later.omegaAdvisorSlot).toBe(omegaAdvisorSlot(NOW + 13 * 3600_000))
  })

  it("accept consumes the research item and pays NeoSimoleons", () => {
    const city = refreshOmegaAdvisors(cityWithResearch({ robopet: 3, jet_pack: 1 }), NOW)
    const offer = city.omegaAdvisorOffers![0]
    const before = city.omega!.neoSimoleons
    const res = acceptOmegaAdvisorOffer(city, offer.id, NOW, "k1")
    expect(res.ok).toBe(true)
    if (!res.ok) return
    const held = res.state.omega!.research![offer.itemId] ?? 0
    expect(held).toBe(3 - offer.qty >= 0 ? (offer.itemId === "robopet" ? 3 : 1) - offer.qty : held)
    expect(res.state.omega!.neoSimoleons).toBe(before + offer.totalPrice)
    expect(res.state.omegaAdvisorOffers!.find((o) => o.id === offer.id)!.status).toBe("accepted")
    // replay is idempotent
    const replay = acceptOmegaAdvisorOffer(res.state, offer.id, NOW, "k1")
    expect(replay.ok && replay.state).toBe(res.state)
  })

  it("accept rejects unknown, expired and under-stocked offers", () => {
    const city = refreshOmegaAdvisors(cityWithResearch({ robopet: 1 }), NOW)
    const offer = city.omegaAdvisorOffers![0]
    expect(acceptOmegaAdvisorOffer(city, "nope", NOW).ok).toBe(false)
    const later = NOW + 13 * 3600_000
    expect(acceptOmegaAdvisorOffer(city, offer.id, later).ok).toBe(false)
    // force an offer qty above stock
    const fat = { ...city, omegaAdvisorOffers: [{ ...offer, qty: 99, totalPrice: 99 * offer.unitPrice }] }
    const res = acceptOmegaAdvisorOffer(fat, offer.id, NOW)
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error.code).toBe("insufficient_input")
  })

  it("decline marks the offer and never touches research", () => {
    const city = refreshOmegaAdvisors(cityWithResearch({ robopet: 2 }), NOW)
    const offer = city.omegaAdvisorOffers![0]
    const res = declineOmegaAdvisorOffer(city, offer.id, NOW)
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.state.omegaAdvisorOffers!.find((o) => o.id === offer.id)!.status).toBe("declined")
    expect(res.state.omega!.research).toEqual(city.omega!.research)
    expect(declineOmegaAdvisorOffer(res.state, offer.id, NOW).ok).toBe(true)
  })
})
