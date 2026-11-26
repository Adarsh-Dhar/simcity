import { readdirSync, readFileSync, statSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import { createKeyBook, describePassReward, heldSpecialItems, storeErrorMessage } from "./store-logic"

describe("store-logic", () => {
  it("reuses one idempotency key until the server answers", () => {
    let n = 0
    const book = createKeyBook(() => `key-${++n}`)
    const a = book.keyFor("buy:x")
    book.settle("buy:x", { ok: false, error: "action_failed" })
    expect(book.keyFor("buy:x")).toBe(a)
    book.settle("buy:x", { ok: true })
    expect(book.keyFor("buy:x")).not.toBe(a)
    const b = book.keyFor("buy:x")
    book.settle("buy:x", { ok: false, error: "insufficient_funds" })
    expect(book.keyFor("buy:x")).not.toBe(b)
  })

  it("describes rewards and claim errors", () => {
    expect(describePassReward({ simoleons: 1000, specialItems: { golden_key: 2 } })).toContain("2 × Golden Key")
    expect(describePassReward(null)).toBe("No reward")
    expect(storeErrorMessage({ error: "invalid_request", fields: { claim: "season_ended" } })).toMatch(/season has ended/)
  })

  it("lists only held special items", () => {
    const held = heldSpecialItems({ golden_key: 3, platinum_key: 0 })
    expect(held.map((h) => [h.def.id, h.count])).toEqual([["golden_key", 3]])
  })
})

/** No payment provider, card data or payment token exists in the code (Req 17.2). */
describe("payment audit", () => {
  const FORBIDDEN = /stripe|paypal|braintree|adyen|square\s?up|razorpay|checkout\.com|card[_-]?number|\bcvv\b|\bcvc\b|payment[_-]?(intent|method|token)|apple\s?pay|google\s?pay/i
  const SKIP = new Set(["node_modules", ".next", ".git", ".kiro"])
  function walk(dir: string, out: string[]) {
    for (const name of readdirSync(dir)) {
      if (SKIP.has(name)) continue
      const p = join(dir, name)
      if (statSync(p).isDirectory()) walk(p, out)
      else if (/\.(ts|tsx|sql)$/.test(name) && !/\.test\.ts$/.test(name)) out.push(p)
    }
  }
  it("finds no payment provider references in app, components or lib", () => {
    const files: string[] = []
    for (const d of ["app", "components", "lib"]) walk(join(process.cwd(), d), files)
    const hits = files.filter((f) => FORBIDDEN.test(readFileSync(f, "utf8")))
    expect(hits).toEqual([])
  })
})
