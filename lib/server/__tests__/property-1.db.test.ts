// Feature: mayors-network-online, Property 1: Register-then-login round trip
// **Validates: Requirements 5.8**
import fc from "fast-check"
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"

const databaseUrl = inject("databaseUrl") || process.env.TEST_DATABASE_URL || ""

describe.skipIf(!databaseUrl)("Property 1: Register-then-login round trip", () => {
  let registerAccount: typeof import("../accounts").registerAccount
  let loginWithPassword: typeof import("../auth").loginWithPassword
  let verifySession: typeof import("../auth").verifySession
  let closePool: typeof import("../db").closePool
  let resetConfigCache: typeof import("../config").resetConfigCache

  beforeAll(async () => {
    process.env.DATABASE_URL = databaseUrl
    process.env.SESSION_SIGNING_KEY ||= "test-signing-key-test-signing-key-0123456789"
    ;({ resetConfigCache } = await import("../config"))
    resetConfigCache()
    ;({ registerAccount } = await import("../accounts"))
    ;({ loginWithPassword, verifySession } = await import("../auth"))
    ;({ closePool } = await import("../db"))
  })

  afterAll(async () => {
    await closePool?.()
  })

  const alnum = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"
  const arbUsername = fc
    .array(fc.constantFrom(...(alnum + "_")), { minLength: 3, maxLength: 16 })
    .map((cs) => cs.join(""))
  const arbEmail = fc
    .tuple(
      fc.array(fc.constantFrom(...alnum), { minLength: 1, maxLength: 20 }).map((cs) => cs.join("")),
      fc.array(fc.constantFrom(..."abcdefghijklmnopqrstuvwxyz"), { minLength: 2, maxLength: 12 }).map((cs) => cs.join("")),
    )
    .map(([local, domain]) => `${local}@${domain}.com`)
  const arbPassword = fc.string({ minLength: 10, maxLength: 64 })

  const usedNames = new Set<string>()
  const usedEmails = new Set<string>()

  it(
    "registering then logging in by username and by email authenticates that account",
    async () => {
      await fc.assert(
        fc.asyncProperty(arbUsername, arbEmail, arbPassword, async (username, email, password) => {
          fc.pre(!usedNames.has(username.toLowerCase()) && !usedEmails.has(email.toLowerCase()))
          usedNames.add(username.toLowerCase())
          usedEmails.add(email.toLowerCase())

          const reg = await registerAccount(username, email, password)
          expect(reg.ok).toBe(true)
          if (!reg.ok) return

          for (const identifier of [username, email]) {
            const login = await loginWithPassword(identifier, password)
            expect(login.ok).toBe(true)
            if (!login.ok) return
            expect(login.accountId).toBe(reg.accountId)
            const verified = await verifySession(login.token)
            expect(verified?.accountId).toBe(reg.accountId)
          }
        }),
        { numRuns: 100 },
      )
    },
    600_000,
  )
})
