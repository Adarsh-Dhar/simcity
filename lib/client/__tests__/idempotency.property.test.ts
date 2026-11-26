import { describe, expect, it, vi } from "vitest"
import fc from "fast-check"
import { createApiClient, CONTRACT_MAX_RETRIES } from "../api"

function jsonRes(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } })
}

type Failure = "network" | "db503"
type Method = "create" | "accept" | "decline" | "cancel"

const input = {
  toUserId: "u2",
  offered: { wood: 1 },
  requested: { iron: 1 },
} as never

describe("API_Client contract mutations: idempotency key", () => {
  it("Feature: buildit-parity-completion, Property 2: Idempotency key is generated once and reused across retries", async () => {
    // Feature: buildit-parity-completion, Property 2: Idempotency key is generated once and reused across retries
    // **Validates: Requirements 2.2, 2.5**
    await fc.assert(
      fc.asyncProperty(
        fc.constantFrom<Method>("create", "accept", "decline", "cancel"),
        fc.array(fc.constantFrom<Failure>("network", "db503"), { minLength: 0, maxLength: CONTRACT_MAX_RETRIES + 1 }),
        fc.boolean(),
        fc.string({ minLength: 1, maxLength: 20 }),
        async (method, failures, supplyKey, suppliedKey) => {
          let calls = 0
          const bodies: Array<{ idempotencyKey?: unknown }> = []
          let generated = 0
          const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
            bodies.push(JSON.parse(init!.body as string))
            const f = failures[calls++]
            if (f === "network") throw new TypeError("network")
            if (f === "db503") return jsonRes({ ok: false, error: "database_unavailable" }, 503)
            return jsonRes({ ok: false, error: "not_found" }, 404)
          })
          const client = createApiClient({
            fetch: fetchImpl as unknown as typeof fetch,
            clock: { sync: () => undefined },
            connection: { isOnline: () => true, markLost: () => undefined },
            timers: { setTimeout: (fn) => (fn(), 0) },
            retryDelayMs: 0,
            newIdempotencyKey: () => `gen-${++generated}`,
          })
          const key = supplyKey ? suppliedKey : undefined
          if (method === "create") await client.createContract(input, key)
          else if (method === "accept") await client.acceptContract("c1", key)
          else if (method === "decline") await client.declineContract("c1", key)
          else await client.cancelContract("c1", key)

          expect(bodies.length).toBeGreaterThanOrEqual(1)
          expect(bodies.length).toBeLessThanOrEqual(CONTRACT_MAX_RETRIES + 1)
          const keys = new Set(bodies.map((b) => b.idempotencyKey))
          expect(keys.size).toBe(1)
          const only = bodies[0].idempotencyKey
          expect(typeof only).toBe("string")
          if (supplyKey) {
            expect(only).toBe(suppliedKey)
            expect(generated).toBe(0)
          } else {
            expect(generated).toBe(1)
          }
        },
      ),
      { numRuns: 100 },
    )
  })
})
