import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { createMemoryRedis } from "../memoryRedis"
import { docGet, docSet, setRedisClient } from "../db"
import { COMMUNITY_CITY_ID } from "../../shared/community"
import type { CityState } from "../../game/types"
import type { CommunityRank } from "../../shared/reputation"

/**
 * Global material marketplace (Devvit side): verifies the local warehouse
 * saga — listing escrow deducts units atomically, inbound deliveries are
 * added only on confirm, cancellation returns unsold units — with the shared
 * service mocked.
 */

const state = vi.hoisted(() => ({ userId: "t2_buyer" as string | null }))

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

vi.mock("../reputation", async (importOriginal) => {
  const mod = await importOriginal<typeof import("../reputation")>()
  return { ...mod, getRank: vi.fn(mod.getRank) }
})

import { commitCity, loadCity } from "../cities"
import { ensureCommunityCity, setModeratorChecker } from "../community"
import { emptyRep, getRank } from "../reputation"
import {
  globalMarketplaceCreateListing,
  globalMarketplaceCancelListing,
  globalMarketplacePurchase,
} from "../globalMarketplace"

const ACTOR = { accountId: "t2_mod", username: "ModUser" }

async function seedRank(rank: CommunityRank, playerId = "t2_buyer") {
  await docSet("rep", playerId, { ...emptyRep(playerId, Date.now()), rank })
}

let redis: ReturnType<typeof createMemoryRedis>
let fetchMock: ReturnType<typeof vi.fn>

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })
}

const listing = (over: Record<string, unknown> = {}) => ({
  listingId: "mkl_1",
  sellerCityId: "city_abc",
  sellerName: "testcity",
  materialId: "metal",
  materialName: "Metal",
  category: "materials",
  quantity: 50,
  remaining: 50,
  unitPriceCc: 2,
  totalPriceCc: 100,
  status: "open",
  createdAt: 1,
  updatedAt: 1,
  ...over,
})

function serviceRouter(url: string, init?: RequestInit) {
  const u = new URL(url)
  const path = u.pathname
  const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {}
  if (path === "/v1/registry/register") {
    return jsonResponse({ ok: true, city: { cityId: "city_abc" }, installKey: "ik_1" })
  }
  if (path === "/v1/marketplace/listings" && init?.method === "POST") {
    return jsonResponse({
      ok: true,
      idempotent: false,
      listing: listing({
        materialId: body.materialId,
        materialName: body.materialName ?? body.materialId,
        quantity: body.quantity,
        remaining: body.quantity,
        unitPriceCc: body.unitPriceCc,
        totalPriceCc: Number(body.quantity) * Number(body.unitPriceCc),
      }),
      serverTime: 1,
    })
  }
  if (path === "/v1/marketplace/listings/mkl_1" && init?.method !== "POST") {
    return jsonResponse({ ok: true, listing: listing(), serverTime: 1 })
  }
  if (path === "/v1/marketplace/listings/mkl_1/cancel") {
    return jsonResponse({
      ok: true,
      idempotent: false,
      listing: listing({ status: "cancelled", remaining: 0 }),
      return: { returnId: "mkr_1", listingId: "mkl_1", sellerCityId: "city_abc", materialId: "wood", quantity: 30, state: "pending", createdAt: 1, updatedAt: 1 },
      serverTime: 1,
    })
  }
  if (path === "/v1/marketplace/listings/mkl_1/purchase") {
    return jsonResponse({
      ok: true,
      idempotent: false,
      purchase: { purchaseId: "mkp_1", listingId: "mkl_1", buyerCityId: "city_abc", sellerCityId: "city_xyz", materialId: "metal", quantity: 20, unitPriceCc: 2, totalCc: 40, status: "paid", createdAt: 1 },
      delivery: { deliveryId: "mkd_1", purchaseId: "mkp_1", buyerCityId: "city_abc", sellerCityId: "city_xyz", materialId: "metal", quantity: 20, state: "pending", createdAt: 1, updatedAt: 1 },
      listing: listing({ remaining: 30 }),
      serverTime: 1,
    })
  }
  if (path === "/v1/marketplace/deliveries" && u.searchParams.get("state") === "pending") {
    return jsonResponse({
      ok: true,
      deliveries: [
        { deliveryId: "mkd_1", purchaseId: "mkp_1", listingId: "mkl_1", buyerCityId: "city_abc", sellerCityId: "city_xyz", materialId: "metal", quantity: 20, state: "pending", createdAt: 1, updatedAt: 1 },
      ],
      serverTime: 1,
    })
  }
  if (path === "/v1/marketplace/deliveries/mkd_1/confirm") {
    return jsonResponse({ ok: true, idempotent: false, delivery: { deliveryId: "mkd_1", state: "delivered" }, serverTime: 1 })
  }
  if (path === "/v1/marketplace/returns" && u.searchParams.get("state") === "pending") {
    return jsonResponse({
      ok: true,
      returns: [
        { returnId: "mkr_1", listingId: "mkl_1", sellerCityId: "city_abc", materialId: "wood", quantity: 30, state: "pending", createdAt: 1, updatedAt: 1 },
      ],
      serverTime: 1,
    })
  }
  if (path === "/v1/marketplace/returns/mkr_1/confirm") {
    return jsonResponse({ ok: true, idempotent: false, return: { returnId: "mkr_1", state: "returned" }, serverTime: 1 })
  }
  return jsonResponse({ ok: false, error: "not_found" }, 404)
}

async function city(): Promise<CityState> {
  const l = await loadCity(COMMUNITY_CITY_ID)
  if (!l.ok) throw new Error("no community city")
  return l.city.state
}

async function held(materialId: string): Promise<number> {
  return (await city()).inventory[materialId as keyof CityState["inventory"]] ?? 0
}

async function seedInventory(patch: Record<string, number>) {
  const l = await loadCity(COMMUNITY_CITY_ID)
  if (!l.ok) throw new Error("no community city")
  const inventory = { ...(l.city.state.inventory as Record<string, number>), ...patch }
  const committed = await commitCity(COMMUNITY_CITY_ID, { ...l.city.state, inventory: inventory as CityState["inventory"] }, l.city.version)
  if (!committed.ok) throw new Error("seed commit failed")
}

beforeEach(async () => {
  redis = createMemoryRedis()
  setRedisClient(redis)
  setModeratorChecker(async (id) => id === "t2_mod")
  state.userId = "t2_buyer"
  vi.mocked(getRank).mockClear()
  await seedRank("proven")
  await ensureCommunityCity()
  fetchMock = vi.fn(async (input: unknown, init?: RequestInit) => serviceRouter(String(input), init))
  vi.stubGlobal("fetch", fetchMock)
})

afterEach(() => {
  setRedisClient(undefined)
  setModeratorChecker(undefined)
  vi.unstubAllGlobals()
})

describe("globalMarketplaceCreateListing", () => {
  it("reserves warehouse units and is idempotent on retry", async () => {
    await seedInventory({ metal: 60 })
    const r = await globalMarketplaceCreateListing({ materialId: "metal", quantity: 50, unitPriceCc: 2, idempotencyKey: "list-metal-1" }, ACTOR)
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.listing?.listingId).toBe("mkl_1")
    expect(await held("metal")).toBe(10)
    const escrow = await docGet<{ state: string; listingId?: string }>("global_marketplace_escrow", "list-metal-1")
    expect(escrow?.state).toBe("active")
    expect(escrow?.listingId).toBe("mkl_1")

    const retry = await globalMarketplaceCreateListing({ materialId: "metal", quantity: 50, unitPriceCc: 2, idempotencyKey: "list-metal-1" }, ACTOR)
    expect(retry.ok).toBe(true)
    if (retry.ok) expect((retry as { idempotent?: boolean }).idempotent).toBe(true)
    expect(await held("metal")).toBe(10)
  })

  it("rejects more units than the warehouse holds without calling the service", async () => {
    await seedInventory({ metal: 60 })
    const r = await globalMarketplaceCreateListing({ materialId: "metal", quantity: 100, unitPriceCc: 2, idempotencyKey: "list-too-many" }, ACTOR)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toBe("insufficient_stock")
    const createCalls = fetchMock.mock.calls.filter(
      ([u, i]) => String(u).endsWith("/v1/marketplace/listings") && (i as RequestInit | undefined)?.method === "POST",
    )
    expect(createCalls).toHaveLength(0)
    expect(await held("metal")).toBe(60)
  })
})

describe("globalMarketplacePurchase", () => {
  it("settles CC service-side then delivers units into the warehouse once", async () => {
    await seedInventory({ metal: 60 })
    await globalMarketplaceCreateListing({ materialId: "metal", quantity: 50, unitPriceCc: 2, idempotencyKey: "list-metal-2" }, ACTOR)
    expect(await held("metal")).toBe(10)

    const r = await globalMarketplacePurchase("mkl_1", { quantity: 20, idempotencyKey: "buy-metal-1" }, ACTOR)
    expect(r.ok).toBe(true)
    expect(await held("metal")).toBe(30)
    const inbox = await docGet<{ state: string }>("global_marketplace_delivery_inbox", "mkd_1")
    expect(inbox?.state).toBe("delivered")
    const confirmCalls = fetchMock.mock.calls.filter(([u]) => String(u).includes("/deliveries/mkd_1/confirm"))
    expect(confirmCalls).toHaveLength(1)
  })
})

describe("globalMarketplaceCancelListing", () => {
  it("closes the escrow and returns unsold units to the warehouse", async () => {
    await seedInventory({ wood: 40 })
    const created = await globalMarketplaceCreateListing({ materialId: "wood", quantity: 30, unitPriceCc: 3, idempotencyKey: "list-wood-1" }, ACTOR)
    expect(created.ok).toBe(true)
    expect(await held("wood")).toBe(10)

    const r = await globalMarketplaceCancelListing("mkl_1", "cancel-wood-1", ACTOR)
    expect(r.ok).toBe(true)
    expect(await held("wood")).toBe(40)
    const escrow = await docGet<{ state: string }>("global_marketplace_escrow", "list-wood-1")
    expect(escrow?.state).toBe("closed")
    const inbox = await docGet<{ state: string }>("global_marketplace_return_inbox", "mkr_1")
    expect(inbox?.state).toBe("returned")
  })
})

describe("marketplace rank gate", () => {
  it.each(["newcomer", "resident", "contributor"] as const)("rejects %s before reserving inventory", async (rank) => {
    await seedRank(rank)
    await seedInventory({ metal: 60 })
    const r = await globalMarketplaceCreateListing({ materialId: "metal", quantity: 50, unitPriceCc: 2, idempotencyKey: `gate-${rank}` }, ACTOR)
    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(r.error).toBe("marketplace_rank_required")
      expect(r.details).toMatchObject({ requiredRank: "proven", requiredRankLabel: "Proven Member", currentRank: rank })
    }
    expect(await held("metal")).toBe(60)
    const createCalls = fetchMock.mock.calls.filter(
      ([u, i]) => String(u).endsWith("/v1/marketplace/listings") && (i as RequestInit | undefined)?.method === "POST",
    )
    expect(createCalls).toHaveLength(0)
  })

  it("lets a steward create a listing and reserves stock exactly once", async () => {
    await seedRank("steward")
    await seedInventory({ metal: 60 })
    const r = await globalMarketplaceCreateListing({ materialId: "metal", quantity: 50, unitPriceCc: 2, idempotencyKey: "gate-steward" }, ACTOR)
    expect(r.ok).toBe(true)
    expect(await held("metal")).toBe(10)
    const escrow = await docGet<{ state: string }>("global_marketplace_escrow", "gate-steward")
    expect(escrow?.state).toBe("active")
  })

  it("fails closed when the rank lookup fails: no reservation, no service call", async () => {
    vi.mocked(getRank).mockRejectedValueOnce(new Error("redis down"))
    await seedInventory({ metal: 60 })
    const r = await globalMarketplaceCreateListing({ materialId: "metal", quantity: 50, unitPriceCc: 2, idempotencyKey: "gate-lookup-fail" }, ACTOR)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toBe("marketplace_rank_required")
    expect(await held("metal")).toBe(60)
    const createCalls = fetchMock.mock.calls.filter(
      ([u, i]) => String(u).endsWith("/v1/marketplace/listings") && (i as RequestInit | undefined)?.method === "POST",
    )
    expect(createCalls).toHaveLength(0)
  })

  it("sends the server-resolved rank to the shared service on purchase", async () => {
    await seedRank("steward")
    await seedInventory({ metal: 60 })
    await globalMarketplaceCreateListing({ materialId: "metal", quantity: 50, unitPriceCc: 2, idempotencyKey: "gate-buy-list" }, ACTOR)
    const r = await globalMarketplacePurchase("mkl_1", { quantity: 20, idempotencyKey: "gate-buy-1" }, ACTOR)
    expect(r.ok).toBe(true)
    const purchaseCall = fetchMock.mock.calls.find(
      ([u, i]) => String(u).endsWith("/v1/marketplace/listings/mkl_1/purchase") && (i as RequestInit | undefined)?.method === "POST",
    )
    expect(purchaseCall).toBeDefined()
    const body = JSON.parse(String((purchaseCall![1] as RequestInit).body)) as Record<string, unknown>
    expect(body.rank).toBe("steward")
    expect(body.memberRef).toBe("city_abc:t2_buyer")
  })

  it("does not gate cancellation: a member below the threshold still recovers escrow", async () => {
    await seedInventory({ wood: 40 })
    const created = await globalMarketplaceCreateListing({ materialId: "wood", quantity: 30, unitPriceCc: 3, idempotencyKey: "gate-cancel-list" }, ACTOR)
    expect(created.ok).toBe(true)
    expect(await held("wood")).toBe(10)

    await seedRank("newcomer")
    const r = await globalMarketplaceCancelListing("mkl_1", "gate-cancel-1", ACTOR)
    expect(r.ok).toBe(true)
    expect(await held("wood")).toBe(40)
    const escrow = await docGet<{ state: string }>("global_marketplace_escrow", "gate-cancel-list")
    expect(escrow?.state).toBe("closed")
  })
})
