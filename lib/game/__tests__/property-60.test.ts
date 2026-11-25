// Feature: simcity-buildit-parity, Property 60: Every serialized City carries an integer schema version
// **Validates: Requirements 17.7**
import { describe, expect, it } from "vitest"
import fc from "fast-check"
import { ACCOUNTS_KEY, SAVE_VERSION, saveCity, serializeSavedCity, type StorageLike } from "../../accounts"
import { arbCity } from "../test-utils"

function memoryStorage(): StorageLike {
  const data = new Map<string, string>()
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, String(v)),
    removeItem: (k: string) => void data.delete(k),
  }
}

describe("Property 60: Every serialized City carries an integer schema version", () => {
  it("serializeSavedCity stamps an integer schemaVersion inside the city", () => {
    fc.assert(
      fc.property(arbCity(), (city) => {
        // Even when the incoming city has a missing or bogus version.
        const parsed = JSON.parse(serializeSavedCity({ city: { ...city, schemaVersion: undefined as unknown as number } }))
        expect(Number.isInteger(parsed.city.schemaVersion)).toBe(true)
        expect(parsed.city.schemaVersion).toBe(SAVE_VERSION)
      }),
      { numRuns: 100 },
    )
  })

  it("saveCity persists a city whose schemaVersion is an integer", () => {
    fc.assert(
      fc.property(arbCity(), (city) => {
        const storage = memoryStorage()
        const res = saveCity("demo_account", { city }, storage)
        expect(res.ok).toBe(true)
        const stored = JSON.parse(storage.getItem(ACCOUNTS_KEY) as string)
        expect(Number.isInteger(stored["demo_account"].city.city.schemaVersion)).toBe(true)
      }),
      { numRuns: 100 },
    )
  })
})
