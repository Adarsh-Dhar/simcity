import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { BUILDINGS, ITEM_IDS, MATERIAL_IDS, SERVICE_NETWORK_IDS, SPECIAL_ITEM_IDS } from "@/lib/game/config"
import { ICON_IDS, ICON_SET, ICON_SIZES, Icon, getIconSpec, iconId, missingIconIds } from "."

describe("icon set (Requirement 23.1)", () => {
  it("has unique ids and unique drawings", () => {
    expect(new Set(ICON_IDS).size).toBe(ICON_IDS.length)
    const looks = ICON_SET.map((i) => `${i.frame}|${i.mark}|${i.hue}|${i.pips}`)
    expect(new Set(looks).size).toBe(looks.length)
  })

  it("covers every currency, token, item, building and service", () => {
    const required = [
      iconId.currency("simoleons"),
      iconId.currency("cityCash"),
      iconId.currency("neoSimoleons"),
      iconId.token("railToken"),
      iconId.token("festivalToken"),
      ...MATERIAL_IDS.map(iconId.material),
      ...ITEM_IDS.map(iconId.item),
      ...SPECIAL_ITEM_IDS.map(iconId.special),
      ...SERVICE_NETWORK_IDS.map(iconId.service),
      ...BUILDINGS.map((b) => iconId.building(b.id)),
    ]
    expect(missingIconIds(required)).toEqual([])
  })

  it("renders each icon at 32 and 64 px with an accessible name", () => {
    expect(ICON_SIZES).toEqual([32, 64])
    for (const spec of ICON_SET) {
      expect(spec.label.length).toBeGreaterThan(0)
      for (const size of ICON_SIZES) {
        const html = renderToStaticMarkup(<Icon id={spec.id} size={size} />)
        expect(html).toContain(`width="${size}"`)
        expect(html).toContain(`height="${size}"`)
        expect(html).toContain('role="img"')
        expect(html).toContain("aria-label=")
      }
    }
  })

  it("reports ids that are not in the set", () => {
    expect(getIconSpec("building.nope")).toBeUndefined()
    expect(missingIconIds(["currency.simoleons", "x.y"])).toEqual(["x.y"])
  })
})
