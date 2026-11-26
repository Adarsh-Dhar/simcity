// Feature: simcity-buildit-parity, Property 59: Corrupt or invalid saves are never offered or altered
// Reworked for mayors-network-online task 7.2: the Local_Save reader skips invalid saves and never writes.
// **Validates: Requirements 17.5**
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
      data.set(k, v)
    },
    removeItem: (k: string) => {
      s.writes++
      data.delete(k)
    },
  }
  return s
}

const isJsonRecord = (s: string) => {
  try {
    const v = JSON.parse(s)
    return typeof v === "object" && v !== null && !Array.isArray(v)
  } catch {
    return false
  }
}

const badStoreText = fc.oneof(fc.string({ minLength: 1 }), fc.constantFrom("null", "123", "[]", "true", '"x"', "{oops")).filter((s) => !isJsonRecord(s))

const invalidCity = fc.oneof(
  fc.record({ v: fc.constant(SAVE_VERSION), city: fc.oneof(fc.constant(null), fc.integer(), fc.string(), fc.constant({}), fc.record({ buildings: fc.string() })) }),
  fc.record({ v: fc.integer({ min: 1, max: SAVE_VERSION - 1 }), city: fc.oneof(fc.constant(null), fc.integer(), fc.string(), fc.constant({}), fc.record({ buildings: fc.string() })) }),
)

describe("Property 59: corrupt or invalid saves are not offered and storage is not modified", () => {
  it("an unparseable account store yields no saves and no writes", () => {
    fc.assert(
      fc.property(badStoreText, (raw) => {
        const storage = memoryStorage({ [ACCOUNTS_KEY]: raw })
        expect(findLocalSaves(storage)).toEqual([])
        expect(storage.writes).toBe(0)
        expect(storage.data.get(ACCOUNTS_KEY)).toBe(raw)
      }),
      { numRuns: 100 },
    )
  })

  it("invalid per-account cities are skipped and storage is unchanged", () => {
    fc.assert(
      fc.property(invalidCity, (city) => {
        const raw = JSON.stringify({ alice: { username: "alice", city } })
        const storage = memoryStorage({ [ACCOUNTS_KEY]: raw })
        expect(findLocalSaves(storage)).toEqual([])
        expect(storage.writes).toBe(0)
        expect(storage.data.get(ACCOUNTS_KEY)).toBe(raw)
      }),
      { numRuns: 100 },
    )
  })
})
