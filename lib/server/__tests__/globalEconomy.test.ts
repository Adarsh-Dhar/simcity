import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { createMemoryRedis } from "../memoryRedis"
import { docGet, setRedisClient } from "../db"

/**
 * Phase 2 Devvit-side economy client: verifies request shaping (installKey,
 * memberRef, rank from the local reputation model), idempotency keys, and the
 * local inbox/outbox durability records — with the shared service mocked.
 */

const state = vi.hoisted(() => ({ userId: "t2_alice" as string | null }))

vi.mock("@devvit/web/server", () => ({
  context: {
    get userId() {
      return state.userId
    },
    username: "alice",
    subredditId: "t5_testsub",
    subredditName: "testcity",
    appVersion: "1.0.0",
  },
  settings: {
    get: async (name: string) =>
      ({ mayors_world_api_url: "http://mw.test", mayors_world_secret: "s3cret" })[name as string],
  },
}))

import {
  globalAckDelivery,
  globalEconomyBalance,
  globalMyOrders,
  globalPlaceOrder,
} from "../globalEconomy"

let redis: ReturnType<typeof createMemoryRedis>
let fetchMock: ReturnType<typeof vi.fn>

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })
}

function serviceRouter(url: string, init?: RequestInit) {
  const path = new URL(url).pathname
  const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {}
  if (path === "/v1/registry/register") {
    return jsonResponse({ ok: true, city: { cityId: "city_abc" }, installKey: "ik_1" })
  }
  if (path === "/v1/economy/balance") {
    return jsonResponse({
      ok: true,
      cityId: "city_abc",
      balanceCc: 12345,
      daily: { cityLimit: 5000, citySpent: 100, cityRemaining: 4900, memberLimit: 750, memberSpent: 10, memberRemaining: 740, day: "2025-01-01" },
      serverTime: 1,
    })
  }
  if (path === "/v1/market/orders" && init?.method === "POST") {
    return jsonResponse({ ok: true, idempotent: false, order: { orderId: "ord_1", cityId: "city_abc", side: body.side, itemId: body.itemId, quantity: body.quantity, filledQuantity: 0, remaining: body.quantity, unitPrice: body.unitPrice ?? null, maxUnitPrice: body.maxUnitPrice ?? null, status: "open", recurring: null, createdAt: 1, expiresAt: null, updatedAt: 1 }, fills: [], serverTime: 1 })
  }
  if (path === "/v1/market/my-orders") {
    return jsonResponse({ ok: true, orders: [], serverTime: 1 })
  }
  if (path.startsWith("/v1/deliveries/") && path.endsWith("/ack")) {
    return jsonResponse({ ok: true, idempotent: false, delivery: { deliveryId: "dlv_1", state: body.outcome, tradeId: "trd_1", buyerCity: "city_abc", sellerCity: "city_xyz", itemId: "wood", quantity: 5, routeId: null, createdAt: 1, updatedAt: 1, ackedAt: 1 } })
  }
  return jsonResponse({ ok: false, error: "not_found" }, 404)
}

beforeEach(() => {
  redis = createMemoryRedis()
  setRedisClient(redis)
  state.userId = "t2_alice"
  fetchMock = vi.fn(async (input: unknown, init?: RequestInit) => serviceRouter(String(input), init))
  vi.stubGlobal("fetch", fetchMock)
})

afterEach(() => {
  setRedisClient(undefined)
  vi.unstubAllGlobals()
})

describe("globalEconomyBalance", () => {
  it("returns the city CC balance and daily limits", async () => {
    const r = await globalEconomyBalance()
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(r.balanceCc).toBe(12345)
      expect(r.cityId).toBe("city_abc")
      expect((r.daily as { cityRemaining: number }).cityRemaining).toBe(4900)
    }
  })

  it("sends installKey + subredditId + memberRef/rank to the service", async () => {
    await globalEconomyBalance()
    const balanceCall = fetchMock.mock.calls.find(([u]) => String(u).includes("/v1/economy/balance"))
    expect(balanceCall).toBeTruthy()
    const init = balanceCall![1] as RequestInit
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer ik_1")
    const sent = JSON.parse(String(init.body)) as Record<string, unknown>
    expect(sent.subredditId).toBe("t5_testsub")
    expect(sent.memberRef).toBe("city_abc:t2_alice")
    expect(sent.rank).toBe("newcomer")
  })
})

describe("globalPlaceOrder", () => {
  it("requires a logged-in member", async () => {
    state.userId = null
    const r = await globalPlaceOrder({ side: "buy", itemId: "wood", quantity: 1, maxUnitPrice: 10 })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toBe("unauthenticated")
  })

  it("generates an idempotency key and records the outbox entry", async () => {
    const r = await globalPlaceOrder({ side: "buy", itemId: "wood", quantity: 4, maxUnitPrice: 60 })
    expect(r.ok).toBe(true)
    const orderCall = fetchMock.mock.calls.find(([u]) => String(u).includes("/v1/market/orders"))
    const sent = JSON.parse(String((orderCall![1] as RequestInit).body)) as Record<string, unknown>
    expect(typeof sent.idempotencyKey).toBe("string")
    expect(sent.side).toBe("buy")
    expect(sent.memberRef).toBe("city_abc:t2_alice")
    const outbox = await docGet<{ kind: string; refId: string }>("global_outbox", String(sent.idempotencyKey))
    expect(outbox?.kind).toBe("order")
    expect(outbox?.refId).toBe("ord_1")
  })

  it("honours a client-supplied idempotency key", async () => {
    await globalPlaceOrder({ side: "sell", itemId: "iron", quantity: 2, unitPrice: 90, idempotencyKey: "my-key-1" })
    const sent = JSON.parse(String((fetchMock.mock.calls.find(([u]) => String(u).includes("/v1/market/orders"))![1] as RequestInit).body)) as Record<string, unknown>
    expect(sent.idempotencyKey).toBe("my-key-1")
    expect(await docGet("global_outbox", "my-key-1")).toBeTruthy()
  })
})

describe("globalMyOrders", () => {
  it("lists orders for the installed city", async () => {
    const r = await globalMyOrders()
    expect(r.ok).toBe(true)
    const call = fetchMock.mock.calls.find(([u]) => String(u).includes("/v1/market/my-orders"))
    expect(((call![1] as RequestInit).headers as Record<string, string>).authorization).toBe("Bearer ik_1")
    expect(String(call![0])).toContain("subredditId=t5_testsub")
  })
})

describe("globalAckDelivery", () => {
  it("acks once locally and idempotently on retry with the same key", async () => {
    const r1 = await globalAckDelivery("dlv_1", "delivered", "ack-key-1")
    expect(r1.ok).toBe(true)
    const callsAfterFirst = fetchMock.mock.calls.filter(([u]) => String(u).includes("/ack")).length
    expect(callsAfterFirst).toBe(1)

    const r2 = await globalAckDelivery("dlv_1", "delivered", "ack-key-1")
    expect(r2.ok).toBe(true)
    if (r2.ok) expect((r2 as { idempotent?: boolean }).idempotent).toBe(true)
    // No second service call — the local inbox record short-circuits.
    expect(fetchMock.mock.calls.filter(([u]) => String(u).includes("/ack")).length).toBe(1)

    const inbox = await docGet<{ state: string; idemKey: string }>("global_delivery_inbox", "dlv_1")
    expect(inbox?.state).toBe("delivered")
    expect(inbox?.idemKey).toBe("ack-key-1")
  })

  it("a different key reaches the service (service-side dedupe is authoritative)", async () => {
    await globalAckDelivery("dlv_1", "failed", "ack-key-2")
    const r = await globalAckDelivery("dlv_1", "delivered", "ack-key-3")
    expect(r.ok).toBe(true)
    expect(fetchMock.mock.calls.filter(([u]) => String(u).includes("/ack")).length).toBe(2)
  })
})
