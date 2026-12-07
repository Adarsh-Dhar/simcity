import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { createMemoryRedis } from "../memoryRedis"
import { setRedisClient } from "../db"

/**
 * Phase 6 Devvit-side governance client: verifies request shaping
 * (installKey, memberRef, subredditId), public reads (constitution,
 * council, proposals, rules, disputes, sanctions, events) and error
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
  globalConstitution,
  globalCouncil,
  globalEvents,
  globalEventDetail,
  globalGovProposal,
  globalGovProposals,
  globalGovRules,
  globalMyDisputes,
  globalOpenDispute,
  globalParticipateEvent,
  globalProposeGov,
  globalPublicDispute,
  globalSanctions,
  globalVoteGov,
} from "../globalGovernance"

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
  if (path === "/v1/governance/constitution") {
    return jsonResponse({ ok: true, safetyInvariants: ["ledger_conservation"], authorityMatrix: { globalAdmin: "x" }, versions: [], serverTime: 1 })
  }
  if (path === "/v1/governance/council") {
    return jsonResponse({ ok: true, seats: [{ cityId: "city_abc", name: "testcity", role: "mayor", verified: true, appointedAt: 1 }], eligibleCount: 3, serverTime: 1 })
  }
  if (path === "/v1/governance/proposals" && init?.method === "POST") {
    return jsonResponse({ ok: true, proposal: { proposalId: "prop_1", status: "voting" }, serverTime: 1 })
  }
  if (path === "/v1/governance/proposals") {
    return jsonResponse({ ok: true, proposals: [{ proposalId: "prop_1", title: "T", kind: "rule_change", status: "voting" }], serverTime: 1 })
  }
  if (path === "/v1/governance/proposals/prop_1/vote" && init?.method === "POST") {
    return jsonResponse({ ok: true, voted: true, serverTime: 1 })
  }
  if (path === "/v1/governance/proposals/prop_1") {
    return jsonResponse({ ok: true, proposal: { proposalId: "prop_1" }, votes: [{ cityId: "city_abc", vote: "yes", memberRef: null, at: 1 }], serverTime: 1 })
  }
  if (path === "/v1/governance/rules") {
    return jsonResponse({ ok: true, rules: [{ ruleId: "r1", domain: "economy", key: "market.fee_bps", value: 250, version: 1, status: "active" }], serverTime: 1 })
  }
  if (path === "/v1/disputes" && init?.method === "POST") {
    return jsonResponse({ ok: true, dispute: { disputeId: "dsp_1", status: "open" }, serverTime: 1 })
  }
  if (path === "/v1/disputes") {
    return jsonResponse({ ok: true, disputes: [{ disputeId: "dsp_1", kind: "delivery", status: "open" }], serverTime: 1 })
  }
  if (path === "/v1/disputes/dsp_1/public") {
    return jsonResponse({ ok: true, dispute: { disputeId: "dsp_1", kind: "delivery", status: "open", publicSummary: "x", createdAt: 1, decidedAt: null }, serverTime: 1 })
  }
  if (path === "/v1/sanctions") {
    return jsonResponse({ ok: true, sanctions: [{ sanctionId: "snc_1", cityId: "city_xyz", kind: "restrict_trade", status: "active" }], serverTime: 1 })
  }
  if (path === "/v1/events" && init?.method === "POST") {
    return jsonResponse({ ok: true, event: { eventId: "evt_1", status: "scheduled" }, serverTime: 1 })
  }
  if (path === "/v1/events") {
    return jsonResponse({ ok: true, events: [{ eventId: "evt_1", template: "festival", title: "Fest", status: "active", live: true }], serverTime: 1 })
  }
  if (path === "/v1/events/evt_1/participate" && init?.method === "POST") {
    return jsonResponse({ ok: true, contributionCc: 100, serverTime: 1 })
  }
  if (path === "/v1/events/evt_1") {
    return jsonResponse({ ok: true, event: { eventId: "evt_1" }, participants: [], effects: [], rewards: [], serverTime: 1 })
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

describe("public governance reads", () => {
  it("returns constitution, council, proposals, rules", async () => {
    const c = await globalConstitution()
    expect(c.ok).toBe(true)
    const co = await globalCouncil()
    expect(co.ok).toBe(true)
    if (co.ok) {
      const j = co as unknown as { seats: { cityId: string }[] }
      expect(j.seats[0].cityId).toBe("city_abc")
    }
    const p = await globalGovProposals({ status: "voting" })
    expect(p.ok).toBe(true)
    const call = fetchMock.mock.calls.find(([u]) => String(u).includes("/v1/governance/proposals?"))
    expect(String(call![0])).toContain("status=voting")
    const r = await globalGovRules({ domain: "economy" })
    expect(r.ok).toBe(true)
    if (r.ok) {
      const j = r as unknown as { rules: { key: string; value: number }[] }
      expect(j.rules[0].key).toBe("market.fee_bps")
    }
  })

  it("fetches proposal detail with votes", async () => {
    const d = await globalGovProposal("prop_1")
    expect(d.ok).toBe(true)
    if (d.ok) {
      const j = d as unknown as { votes: { vote: string }[] }
      expect(j.votes[0].vote).toBe("yes")
    }
  })
})

describe("council writes", () => {
  it("requires login to propose", async () => {
    state.userId = null
    const r = await globalProposeGov({ kind: "rule_change", title: "x" })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toBe("unauthenticated")
  })

  it("sends subredditId + memberRef on propose and vote", async () => {
    const r = await globalProposeGov({ kind: "rule_change", title: "Raise fee" })
    expect(r.ok).toBe(true)
    const propCall = fetchMock.mock.calls.find(([u, i]) => String(u).endsWith("/v1/governance/proposals") && (i as RequestInit | undefined)?.method === "POST")
    const sent = JSON.parse(String((propCall![1] as RequestInit).body)) as Record<string, unknown>
    expect(sent.subredditId).toBe("t5_testsub")
    expect(sent.memberRef).toBe("city_abc:t2_bob")

    const v = await globalVoteGov("prop_1", "yes")
    expect(v.ok).toBe(true)
    const voteCall = fetchMock.mock.calls.find(([u]) => String(u).includes("/vote"))
    const vsent = JSON.parse(String((voteCall![1] as RequestInit).body)) as Record<string, unknown>
    expect(vsent.vote).toBe("yes")
    expect(vsent.memberRef).toBe("city_abc:t2_bob")
  })
})

describe("disputes and sanctions", () => {
  it("lists own disputes and opens a new one", async () => {
    const list = await globalMyDisputes()
    expect(list.ok).toBe(true)
    const open = await globalOpenDispute({ kind: "delivery", summary: "missing goods", againstCityId: "city_xyz" })
    expect(open.ok).toBe(true)
    const call = fetchMock.mock.calls.find(([u, i]) => String(u).endsWith("/v1/disputes") && (i as RequestInit | undefined)?.method === "POST")
    const sent = JSON.parse(String((call![1] as RequestInit).body)) as Record<string, unknown>
    expect(sent.kind).toBe("delivery")
    expect(sent.subredditId).toBe("t5_testsub")
  })

  it("reads public (privacy-safe) dispute projection and sanctions", async () => {
    const d = await globalPublicDispute("dsp_1")
    expect(d.ok).toBe(true)
    const s = await globalSanctions({ status: "active" })
    expect(s.ok).toBe(true)
    if (s.ok) {
      const j = s as unknown as { sanctions: { kind: string }[] }
      expect(j.sanctions[0].kind).toBe("restrict_trade")
    }
    const call = fetchMock.mock.calls.find(([u]) => String(u).includes("/v1/sanctions?"))
    expect(String(call![0])).toContain("status=active")
  })
})

describe("world events", () => {
  it("lists events and participates with a CC contribution", async () => {
    const list = await globalEvents()
    expect(list.ok).toBe(true)
    if (list.ok) {
      const j = list as unknown as { events: { live: boolean }[] }
      expect(j.events[0].live).toBe(true)
    }
    const d = await globalEventDetail("evt_1")
    expect(d.ok).toBe(true)
    const p = await globalParticipateEvent("evt_1", { amountCc: 100 })
    expect(p.ok).toBe(true)
    const call = fetchMock.mock.calls.find(([u]) => String(u).includes("/participate"))
    const sent = JSON.parse(String((call![1] as RequestInit).body)) as Record<string, unknown>
    expect(sent.amountCc).toBe(100)
    expect(sent.subredditId).toBe("t5_testsub")
  })
})
