// Feature: simcity-buildit-parity, Property 58: Saves from a newer schema version are never loaded or altered
// Reworked for mayors-network-online task 7.2: the Local_Save reader never writes during reads.
// **Validates: Requirements 17.4**
import { describe, expect, it } from "vitest"
import fc from "fast-check"
import { ACCOUNTS_KEY, SAVE_VERSION, findLocalSaves, type StorageLike } from "../../accounts"

function memoryStorage(initial: Record<string, string> = {}): StorageLike & { data: Map<string, string>; writes: number } {
  const data = new Map(Object.entries(initial))
  const s = {
    data,
    writes: 0,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      s.writes++
      data.set(k, String(v))
    },
    removeItem: (k: string) => {
      s.writes++
      data.delete(k)
    },
  }
  return s
}

const arbPayload = fc.record({
  anything: fc.jsonValue(),
  buildings: fc.jsonValue(),
  extra: fc.string(),
})

describe("Property 58: Saves from a newer schema version are never loaded or altered", () => {
  it("reading a newer-version save leaves storage byte-identical and reports its version", () => {
    fc.assert(
      fc.property(fc.integer({ min: SAVE_VERSION + 1, max: SAVE_VERSION + 1000 }), arbPayload, fc.nat({ max: 1_000_000 }), (version, payload, n) => {
        const username = `user_${n}`
        const city = { ...payload, buildings: [], inventory: {}, lastSettledAt: 1 }
        const raw = JSON.stringify({ [username]: { username, city: { v: version, city } } })
        const storage = memoryStorage({ [ACCOUNTS_KEY]: raw })

        const found = findLocalSaves(storage)

        expect(found.map((e) => e.version)).toEqual([version])
        expect(storage.getItem(ACCOUNTS_KEY)).toBe(raw)
        expect(storage.writes).toBe(0)
      }),
      { numRuns: 100 },
    )
  })
})
