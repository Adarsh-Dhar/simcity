import { describe, expect, it } from "vitest"
import { BUILDINGS } from "@/lib/game/config"
import { BUILDING_MODEL_REGISTRY, geometrySignature } from "./building-models"

/**
 * Intentional same-footprint, same-geometry variants (Req 19.6). Each group lists ids that may share a
 * structural hash, with the reason. Keep empty unless a duplicate is deliberate.
 */
const INTENTIONAL_VARIANTS: { ids: string[]; reason: string }[] = []

const allowed = new Set(INTENTIONAL_VARIANTS.flatMap((g) => g.ids))

describe("model variety (Req 19.2, 19.6)", () => {
  it("has a model and a geometry hash for every catalogue id, naming any that are missing", () => {
    const missing = BUILDINGS.filter((d) => !BUILDING_MODEL_REGISTRY[d.id] || !geometrySignature(d.id)).map((d) => d.id)
    expect(missing).toEqual([])
  })

  it("has no same-footprint ids sharing a geometry hash outside the allow-list", () => {
    const seen = new Map<string, string>()
    const dupes: string[] = []
    for (const def of BUILDINGS) {
      const key = `${def.width}x${def.height}:${geometrySignature(def.id)}`
      const prior = seen.get(key)
      if (!prior) seen.set(key, def.id)
      else if (!(allowed.has(prior) && allowed.has(def.id))) dupes.push(`${prior} = ${def.id} (${key})`)
    }
    expect(dupes).toEqual([])
  })

  it("gives each level of multi-level lines a distinct hash (Req 19.2)", () => {
    const lines: Record<string, number> = {
      cottage: 4, small_house: 4, townhouse: 4, apartment_block: 4, highrise: 4,
      omega_pod: 6, omega_loft: 6, omega_spire: 6,
    }
    const dupes: string[] = []
    for (const [id, levels] of Object.entries(lines)) {
      const sigs = Array.from({ length: levels }, (_, i) => geometrySignature(id, i + 1))
      if (new Set(sigs).size !== levels) dupes.push(id)
    }
    expect(dupes).toEqual([])
  })

  it("allow-list entries reference real ids and carry a reason", () => {
    for (const g of INTENTIONAL_VARIANTS) {
      expect(g.reason.length).toBeGreaterThan(0)
      for (const id of g.ids) expect(BUILDINGS.some((d) => d.id === id), id).toBe(true)
    }
  })
})
