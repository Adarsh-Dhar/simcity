import { beforeAll, describe, expect, it, vi } from "vitest"
import { z } from "zod"

// The rate limiter needs a Database; stub only it so the wrappers run unchanged.
vi.mock("../rateLimit", async (orig) => ({
  ...(await orig<typeof import("../rateLimit")>()),
  checkAndIncrement: async () => ({ allowed: true, count: 1, retryAfterSeconds: 1 }),
}))

import { withDatabaseGuard } from "../availability"
import { okResponse, setSessionVerifier, withAuth, withRateLimit, withValidation } from "../http"

type Route = { params: Promise<{ id: string }> }

describe("Next.js (req, { params }) calling convention", () => {
  beforeAll(() => {
    setSessionVerifier(async () => ({ accountId: "acct-1" }))
  })

  it("passes route params through withDatabaseGuard(withAuth(handler))", async () => {
    const seen: { id?: string; accountId?: string } = {}
    const GET = withDatabaseGuard(
      withAuth(async (_req, ctx, route: Route) => {
        seen.id = (await route.params).id
        seen.accountId = ctx.accountId
        return okResponse({ id: seen.id })
      }),
    )
    // Exactly how Next invokes a dynamic Route Handler.
    const res = await GET(new Request("http://x/api/market/orders/wood"), { params: Promise.resolve({ id: "wood" }) })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true, id: "wood" })
    expect(seen).toEqual({ id: "wood", accountId: "acct-1" })
  })

  it("passes route params through withRateLimit", async () => {
    let id = ""
    const GET = withRateLimit(async (_req, _ctx, route: Route) => {
      id = (await route.params).id
      return okResponse({})
    })
    await GET(new Request("http://x/"), { params: Promise.resolve({ id: "abc" }) })
    expect(id).toBe("abc")
  })

  it("withValidation accepts Next's second argument without error", async () => {
    const POST = withValidation(z.object({ n: z.number() }), async (_req, body, ctx) =>
      okResponse({ n: body.n, hasId: ctx.requestId.length > 0 }),
    )
    const res = await POST(
      new Request("http://x/", { method: "POST", body: JSON.stringify({ n: 3 }) }),
      { params: Promise.resolve({ id: "z" }) },
    )
    expect(await res.json()).toEqual({ ok: true, n: 3, hasId: true })
  })

  it("still supports the internal (req, ctx, route) call shape", async () => {
    let id = ""
    const GET = withDatabaseGuard(
      withAuth(async (_req, _ctx, route: Route) => {
        id = (await route.params).id
        return okResponse({})
      }),
    )
    await GET(new Request("http://x/"), { requestId: "r1", accountId: "" }, { params: Promise.resolve({ id: "q" }) })
    expect(id).toBe("q")
  })
})
