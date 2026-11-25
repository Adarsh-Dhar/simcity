// Feature: simcity-buildit-parity, Property 58: Saves from a newer schema version are never loaded or altered
// **Validates: Requirements 17.4**
import { describe, expect, it } from "vitest"
import fc from "fast-check"
import { ACCOUNTS_KEY, MESSAGES, SAVE_VERSION, loadCityResult, saveCity, type StorageLike } from "../../accounts"
import { createInitialCity } from "../engine"

function memoryStorage(initial: Record<string, string> = {}): StorageLike & { data: Map<string, string> } {
  const data = new Map(Object.entries(initial))
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, String(v)),
    removeItem: (k: string) => void data.delete(k),
  }
}

const arbPayload = fc.record({
  anything: fc.jsonValue(),
  buildings: fc.jsonValue(),
  extra: fc.string(),
})

describe("Property 58: Saves from a newer schema version are never loaded or altered", () => {
  it("refuses to load a newer-version save and leaves storage byte-identical, including after saveCity", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: SAVE_VERSION + 1, max: SAVE_VERSION + 1000 }),
        arbPayload,
        fc.boolean(),
        fc.nat({ max: 1_000_000 }),
        (version, payload, loadFirst, n) => {
          const username = `user_${n}`
          const store = {
            [username]: { username, passwordHash: "x", createdAt: 1, city: { v: version, city: payload } },
          }
          const raw = JSON.stringify(store)
          const storage = memoryStorage({ [ACCOUNTS_KEY]: raw })

          if (loadFirst) {
            const result = loadCityResult(username, storage, 1_000)
            expect(result.status).toBe("newer_version")
            expect(result.saved).toBeNull()
            expect(result.messages).toEqual([MESSAGES.newerVersion])
            expect(storage.getItem(ACCOUNTS_KEY)).toBe(raw)
          }

          const write = saveCity(username, { city: createInitialCity(`c-${n}`, 1_000), v: SAVE_VERSION }, storage)
          expect(write.ok).toBe(false)
          expect(storage.getItem(ACCOUNTS_KEY)).toBe(raw)
        },
      ),
      { numRuns: 100 },
    )
  })
})
