// Feature: simcity-buildit-parity, Property 59: Corrupt or invalid saves are backed up and replaced with a fresh City
// **Validates: Requirements 17.5**
import { describe, expect, it } from "vitest"
import fc from "fast-check"
import { ACCOUNTS_KEY, MESSAGES, SAVE_VERSION, backupKey, loadCityResult, type StorageLike } from "../../accounts"

function memoryStorage(initial: Record<string, string> = {}): StorageLike & { data: Map<string, string> } {
  const data = new Map(Object.entries(initial))
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  }
}

const isJsonRecord = (s: string) => {
  try {
    const v = JSON.parse(s)
    return typeof v === "object" && v !== null && !Array.isArray(v)
  } catch {
    return false
  }
}

// Non-empty text that is not a JSON object (unparseable, or parses to a non-object).
const badStoreText = fc.oneof(fc.string({ minLength: 1 }), fc.constantFrom("null", "123", "[]", "true", '"x"', "{oops")).filter((s) => !isJsonRecord(s))

// City payloads that fail validation for their claimed version.
const invalidCity = fc.oneof(
  fc.record({ v: fc.constant(SAVE_VERSION), city: fc.oneof(fc.constant(null), fc.integer(), fc.string(), fc.constant({}), fc.record({ buildings: fc.constant([]) })) }),
  fc.record({ v: fc.integer({ min: 1, max: SAVE_VERSION - 1 }), city: fc.oneof(fc.constant(null), fc.integer(), fc.string(), fc.constant({}), fc.record({ buildings: fc.string() })) }),
)

describe("Property 59: corrupt or invalid saves are backed up and replaced", () => {
  it("unparseable account stores are copied to a backup key and replaced", () => {
    fc.assert(
      fc.property(badStoreText, fc.integer({ min: 0, max: 2_000_000_000_000 }), (raw, now) => {
        const storage = memoryStorage({ [ACCOUNTS_KEY]: raw })
        const result = loadCityResult("demo_account", storage, now)
        expect(storage.data.get(backupKey(now))).toBe(raw)
        expect(result.saved).not.toBeNull()
        expect(result.saved!.v).toBe(SAVE_VERSION)
        const stored = storage.data.get(ACCOUNTS_KEY)!
        expect(stored).not.toBe(raw)
        expect(isJsonRecord(stored)).toBe(true)
      }),
      { numRuns: 100 },
    )
  })

  it("invalid per-account cities are backed up and replaced with a fresh city", () => {
    fc.assert(
      fc.property(invalidCity, fc.integer({ min: 0, max: 2_000_000_000_000 }), (city, now) => {
        const record = { username: "alice", passwordHash: "h", createdAt: 1, city }
        const storage = memoryStorage({ [ACCOUNTS_KEY]: JSON.stringify({ alice: record }) })
        const result = loadCityResult("alice", storage, now)
        expect(JSON.parse(storage.data.get(`${backupKey(now)}:alice`)!)).toEqual(record)
        expect(result.status).toBe("corrupt")
        expect(result.messages).toContain(MESSAGES.corrupt)
        expect(result.saved!.city.id).toBe("city-alice")
        expect(result.saved!.city.buildings.length).toBeGreaterThanOrEqual(0)
        expect(result.saved!.v).toBe(SAVE_VERSION)
        const stored = JSON.parse(storage.data.get(ACCOUNTS_KEY)!)
        expect(stored.alice.city.city.id).toBe("city-alice")
      }),
      { numRuns: 100 },
    )
  })
})
