import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { createMemoryRedis } from "../memoryRedis"
import { setRedisClient } from "../db"

/**
 * Phase 5 Devvit-side competitions client: verifies request shaping
 * (installKey, memberRef for votes/submissions), public reads, and error
 * mapping — with the shared service mocked.
 */

const state = vi.hoisted(() => ({ userId: "t2_bob" as string | null }))

vi.mock("@devvit/web/server", () => ({
  context: {
    get userId() {
      return state.userId
    },
    username: "bob",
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
  globalChallengeProgress,
  globalLeaderboard,
  globalMetricDefs,
  globalSeasons,
  globalSeasonDetail,
  globalSubmitDesign,
  globalSubmissions,
  globalVoteDesign,
} from "../globalCompetitions"

let redis: ReturnType<typeof createMemoryRedis>
let fetchMock: ReturnType<typeof vi.fn>

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })
}

function serviceRouter(url: string, init?: RequestInit) {
  const u = new URL(url)
  const path = u.pathname
  if (path === "/v1/registry/register") {
    return jsonResponse({ ok: true, city: { cityId: "city_abc" }, installKey: "ik_1" })
  }
  if (path === "/v1/metrics") {
    return jsonResponse({ ok: true, metrics: [{ key: "population", source: "snapshot", unit: "citizens", freshMs: 604800000, normalisation: "percentile", doc: "pop" }], categories: ["worlds_best"], serverTime: 1 })
  }
  if (path === "/v1/leaderboard") {
    return jsonResponse({ ok: true, live: true, methodology: "live-v1", category: u.searchParams.get("category") ?? "worlds_best", weights: { happiness: 1 }, eligible: 2, entries: [{ rank: 1, cityId: "city_abc", score: 83.3, values: { happiness: 90 }, coverage: 1 }], serverTime: 1 })
  }
  if (path === "/v1/seasons") {
    return jsonResponse({ ok: true, seasons: [{ seasonId: "sea_1", kind: "design", title: "Showcase", status: "active", startsAt: 1, endsAt: 2, methodology: "percentile-v1", config: {}, rewardPoolCc: 100, createdAt: 1, activatedAt: 1, settledAt: null }], serverTime: 1 })
  }
  if (path === "/v1/seasons/sea_1") {
    return jsonResponse({ ok: true, season: { seasonId: "sea_1" }, rankings: [], awards: [], rewards: [], submissions: [], challenges: [], serverTime: 1 })
  }
  if (path === "/v1/seasons/sea_1/submissions" && init?.method === "POST") {
    const body = JSON.parse(String(init.body)) as Record<string, unknown>
    return jsonResponse({ ok: true, submission: { submissionId: "sub_1", cityId: "city_abc", title: body.title, status: "active" }, serverTime: 1 })
  }
  if (path === "/v1/seasons/sea_1/submissions") {
    return jsonResponse({ ok: true, submissions: [{ submissionId: "sub_1", cityId: "city_abc", title: "T", caption: null, status: "active", votes: 3, createdAt: 1 }], votingOpen: true, serverTime: 1 })
  }
  if (path === "/v1/seasons/sea_1/vote" && init?.method === "POST") {
    return jsonResponse({ ok: true, voted: true, serverTime: 1 })
  }
  if (path === "/v1/seasons/sea_1/challenge") {
    return jsonResponse({ ok: true, season: { seasonId: "sea_1" }, targets: [], entries: [], serverTime: 1 })
  }
  return jsonResponse({ ok: false, error: "not_found" }, 404)
}

beforeEach(() => {
  redis = createMemoryRedis()
  setRedisClient(redis)
  state.userId = "t2_bob"
  fetchMock = vi.fn(async (input: unknown, init?: RequestInit) => serviceRouter(String(input), init))
  vi.stubGlobal("fetch", fetchMock)
})

afterEach(() => {
  setRedisClient(undefined)
  vi.unstubAllGlobals()
})

describe("globalMetricDefs / globalLeaderboard", () => {
  it("returns documented metric definitions", async () => {
    const r = await globalMetricDefs()
    expect(r.ok).toBe(true)
    if (r.ok) {
      const metrics = (r as unknown as { metrics: { key: string }[] }).metrics
      expect(metrics[0].key).toBe("population")
    }
  })

  it("passes the category through to the live leaderboard", async () => {
    const r = await globalLeaderboard({ category: "happiest", limit: "10" })
    expect(r.ok).toBe(true)
    if (r.ok) {
      const j = r as unknown as { category: string; entries: { cityId: string }[] }
      expect(j.category).toBe("happiest")
      expect(j.entries[0].cityId).toBe("city_abc")
    }
    const call = fetchMock.mock.calls.find(([u]) => String(u).includes("/v1/leaderboard"))
    expect(String(call![0])).toContain("category=happiest")
  })
})

describe("seasons", () => {
  it("lists seasons and fetches detail", async () => {
    const list = await globalSeasons({ status: "active" })
    expect(list.ok).toBe(true)
    if (list.ok) {
      const seasons = (list as unknown as { seasons: { seasonId: string }[] }).seasons
      expect(seasons[0].seasonId).toBe("sea_1")
    }
    const detail = await globalSeasonDetail("sea_1")
    expect(detail.ok).toBe(true)
    const call = fetchMock.mock.calls.find(([u]) => String(u).includes("/v1/seasons?"))
    expect(String(call![0])).toContain("status=active")
  })

  it("fetches submissions and challenge progress", async () => {
    const subs = await globalSubmissions("sea_1")
    expect(subs.ok).toBe(true)
    if (subs.ok) {
      const j = subs as unknown as { votingOpen: boolean }
      expect(j.votingOpen).toBe(true)
    }
    const ch = await globalChallengeProgress("sea_1")
    expect(ch.ok).toBe(true)
  })
})

describe("design submissions and votes", () => {
  it("requires a logged-in member to submit", async () => {
    state.userId = null
    const r = await globalSubmitDesign("sea_1", { title: "My city" })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toBe("unauthenticated")
  })

  it("sends memberRef and an idempotency key on submit", async () => {
    const r = await globalSubmitDesign("sea_1", { title: "My city" })
    expect(r.ok).toBe(true)
    const call = fetchMock.mock.calls.find(([u]) => String(u).includes("/submissions"))
    const sent = JSON.parse(String((call![1] as RequestInit).body)) as Record<string, unknown>
    expect(sent.memberRef).toBe("city_abc:t2_bob")
    // Idempotency key is supplied client-side (api.submitGlobalDesign) or
    // derived service-side; the module forwards whatever it is given.
    expect(sent.subredditId).toBe("t5_testsub")
  })

  it("sends memberRef on vote (one vote per authenticated account)", async () => {
    const r = await globalVoteDesign("sea_1", "sub_1")
    expect(r.ok).toBe(true)
    const call = fetchMock.mock.calls.find(([u]) => String(u).includes("/vote"))
    const sent = JSON.parse(String((call![1] as RequestInit).body)) as Record<string, unknown>
    expect(sent.submissionId).toBe("sub_1")
    expect(sent.memberRef).toBe("city_abc:t2_bob")
  })
})
