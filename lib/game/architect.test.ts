// Validates: Requirements 16.8, 16.9, 16.10
import { describe, expect, it } from "vitest"
import { architectOffers, architectPurchased, architectWindow, buyArchitectOffer } from "./architect"
import { ARCHITECT_ROTATION_MS, ARCHITECT_SLOT_COUNT } from "./architect.catalogue"
import { createInitialCity } from "./engine"
const NOW = 5 * ARCHITECT_ROTATION_MS + 1000
const rich = { ...createInitialCity("architect", 0), cityCash: 1000 }
const offer = architectOffers(architectWindow(NOW))[0]
describe("Architect_Shop", () => {
  it("offers depend only on the rotation index", () => {
    expect(architectOffers(5)).toHaveLength(ARCHITECT_SLOT_COUNT)
    expect(architectOffers(5)).toEqual(architectOffers(architectWindow(NOW)))
  })
  it("debits the price, grants the quantity and marks the offer purchased", () => {
    const r = buyArchitectOffer(rich, offer.itemId, NOW)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.state.cityCash).toBe(1000 - offer.price)
    expect(r.state.architectItems?.[offer.itemId]).toBe(offer.quantity)
    expect(architectPurchased(r.state, architectWindow(NOW))).toContain(offer.itemId)
  })
  it("rejects a second purchase in the same rotation and allows it in the next if offered", () => {
    const first = buyArchitectOffer(rich, offer.itemId, NOW)
    if (!first.ok) throw new Error("setup")
    const again = buyArchitectOffer(first.state, offer.itemId, NOW + 1)
    expect(again.ok).toBe(false)
    if (!again.ok) expect(again.error.code).toBe("already_claimed")
    const next = architectWindow(NOW) + 1
    expect(architectPurchased(first.state, next)).toEqual([])
  })
  it("rejects unaffordable and out-of-rotation purchases", () => {
    const poor = buyArchitectOffer({ ...rich, cityCash: 0 }, offer.itemId, NOW)
    expect(!poor.ok && poor.error.code).toBe("unaffordable")
    const absent = buyArchitectOffer(rich, "nope", NOW)
    expect(!absent.ok && absent.error.code).toBe("not_found")
  })
})
