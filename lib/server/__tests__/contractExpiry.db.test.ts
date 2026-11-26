// Feature: buildit-parity-completion, Property 5: Expiry wins over settlement
// **Validates: Requirements 3.8**
import fc from "fast-check"
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
import { createInitialCity } from "../../game/engine"
import type { CityState } from "../../game/types"
import { createCity, loadCity } from "../cities"
import { resetConfigCache } from "../config"
import { actOnContract, expireDueContracts, proposeContract } from "../contracts"
import { closePool, query } from "../db"
import { createTestRegion } from "./testRegion"

const databaseUrl = inject("databaseUrl") || process.env.TEST_DATABASE_URL || ""
const T0 = 1_700_000_000_000
const HOUR = 3_600_000
const START_METAL = 50
const START_SIMOLEONS = 10_000

describe.skipIf(!databaseUrl)("Property 5: Expiry wins over settlement", () => {
  let regionId = ""
  let seq = 0

  beforeAll(async () => {
    process.env.DATABASE_URL = databaseUrl
    process.env.SESSION_SIGNING_KEY ??= "test-signing-key-test-signing-key-0123456789"
    resetConfigCache()
    regionId = await createTestRegion()
  })
  afterAll(async () => {
    await closePool()
  })

  async function makeAccount(): Promise<string> {
    const n = `${Date.now()}-${seq++}-${Math.random().toString(36).slice(2, 8)}`
    const acct = await query<{ id: string }>(
      "INSERT INTO accounts (username, email, password_hash) VALUES ($1, $2, 'x') RETURNING id",
      [`exp-${n}`, `exp-${n}@example.com`],
    )
    const id = acct.rows[0].id
    const base = createInitialCity(`exp-${n}`, T0)
    const state: CityState = {
      ...base,
      simoleons: START_SIMOLEONS,
      inventory: { ...base.inventory, timber: 0, stone: 0, planks: 0, metal: START_METAL },
    }
    const created = await createCity(id, state, { regionId })
    if (!created.ok) throw new Error("city not created")
    return id
  }

  const cityOf = async (id: string) => {
    const l = await loadCity(id)
    if (!l.ok) throw new Error("missing city")
    return l.city.state
  }
  const statusOf = async (id: string) =>
    (await query<{ status: string }>("SELECT status FROM trade_contracts WHERE id = $1", [id])).rows[0].status

  it("any action on or sweep of a past-expiry pending Contract returns Escrow and sets status expired", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.constantFrom("accept", "decline", "cancel", "sweep"),
        fc.integer({ min: 1, max: 20 }), // offered metal
        fc.integer({ min: 0, max: 500 }), // offered simoleons
        fc.integer({ min: 1, max: 72 }), // hours until expiry
        fc.integer({ min: 0, max: 48 * HOUR }), // time past expiry when the action runs
        async (action, metal, simoleons, hours, pastExpiry) => {
          const proposer = await makeAccount()
          const recipient = await makeAccount()
          const expiresAt = T0 + hours * HOUR
          const proposed = await proposeContract({
            accountId: proposer,
            recipientAccountId: recipient,
            offered: { items: { metal }, simoleons },
            requested: { items: {}, simoleons: 10 },
            expiresAt,
            clock: () => T0,
          })
          if (!proposed.ok) throw new Error(proposed.error)
          const id = proposed.contract.id
          expect((await cityOf(proposer)).inventory.metal).toBe(START_METAL - metal)

          const now = expiresAt + pastExpiry
          if (action === "sweep") {
            expect(await expireDueContracts(now, { accountId: proposer })).toBe(1)
          } else {
            const actor = action === "cancel" ? proposer : recipient
            const r = await actOnContract({ accountId: actor, contractId: id, action, clock: () => now })
            // Past expiry no action settles the Contract.
            expect(r.ok).toBe(false)
          }

          const status = await statusOf(id)
          expect(status).toBe("expired")
          expect(["completed", "cancelled", "declined"]).not.toContain(status)

          const p = await cityOf(proposer)
          const rcp = await cityOf(recipient)
          expect(p.inventory.metal).toBe(START_METAL)
          expect(p.simoleons).toBe(START_SIMOLEONS)
          expect(rcp.inventory.metal).toBe(START_METAL)
          expect(rcp.simoleons).toBe(START_SIMOLEONS)
        },
      ),
      { numRuns: 25 },
    )
  }, 300_000)
})
