import { afterEach, describe, expect, it } from "vitest"
import { MARKET, SPECIAL_ITEMS } from "./config"
import { createInitialCity } from "./engine"
import { buyMunicipalSpecial, municipalSpecialPrice, setMarketplaceEnabled, settleTrade, splitLegacyTrade } from "./trade"
import type { CityState } from "./types"

const HOUR = 3_600_000
function legacyCity(): CityState {
  const c = createInitialCity("c", 0)
  return {
    ...c,
    simoleons: 100_000,
    tradeListings: [
      { id: "a", buildingId: "b", itemId: "planks", qty: 5, price: 6, expiresAt: 24 * HOUR, proceeds: 30 },
      { id: "b", buildingId: "b", itemId: "planks", qty: 0, price: 6, expiresAt: 24 * HOUR, proceeds: 12 },
    ],
    globalOffers: [{ id: "o1", itemId: "shovel", qty: 1, price: 800, sold: false }],
  }
}

afterEach(() => setMarketplaceEnabled(false))

describe("Marketplace mode (Req 15)", () => {
  it("leaves every listing unchanged by settleTrade while enabled", () => {
    setMarketplaceEnabled(true)
    const c = legacyCity()
    expect(settleTrade(c, 0, 48 * HOUR)).toBe(c)
  })

  it("splits legacy listings, keeps proceeds, and expires offers without refund", () => {
    const c = legacyCity()
    const { city, listings } = splitLegacyTrade(c)
    expect(listings).toEqual([{ itemId: "planks", qty: 5, price: 6, expiresAt: 24 * HOUR }])
    expect(city.tradeListings.map((l) => [l.id, l.qty, l.proceeds])).toEqual([["a", 0, 30], ["b", 0, 12]])
    expect(city.globalOffers[0].expired).toBe(true)
    expect(city.simoleons).toBe(c.simoleons)
  })

  it("sells Special_Items at the reference price adjusted by the spread", () => {
    const c = legacyCity()
    const price = municipalSpecialPrice("shovel")
    expect(price).toBe(Math.round(SPECIAL_ITEMS.shovel.tradePrice! * (1 + MARKET.municipalExchangeSpread)))
    const r = buyMunicipalSpecial(c, "shovel", 2, 0)
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(r.state.specialItems.shovel).toBe(c.specialItems.shovel + 2)
      expect(r.state.simoleons).toBe(c.simoleons - 2 * price)
    }
  })
})
