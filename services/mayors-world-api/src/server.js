import http from "node:http"
import { getDb } from "./db.js"
import { json, readJson, HttpError, CORS_HEADERS } from "./util.js"
import * as registry from "./domain/registry.js"
import * as social from "./domain/social.js"
import * as economy from "./domain/economy.js"
import * as marketplace from "./domain/marketplace.js"
import * as transport from "./domain/transport.js"
import * as diplomacy from "./domain/diplomacy.js"
import * as projects from "./domain/projects.js"
import * as competitions from "./domain/competitions.js"
import * as metrics from "./domain/metrics.js"
import * as governance from "./domain/governance.js"
import * as disputes from "./domain/disputes.js"
import * as events from "./domain/events.js"

/**
 * Minimal router: routes are [method, pattern, handler].
 * Patterns support ":param" segments. Handlers receive (req, params, query, body)
 * for writes or (req, params, query) for reads, and return the JSON body.
 */

const routes = []
const route = (method, pattern, handler) => routes.push({ method, pattern, segments: pattern.split("/").filter(Boolean), handler })

const q = (req) => Object.fromEntries(new URL(req.url, "http://x").searchParams)

function match(pathname, segments) {
  const parts = pathname.split("/").filter(Boolean)
  if (parts.length !== segments.length) return null
  const params = {}
  for (let i = 0; i < segments.length; i++) {
    if (segments[i].startsWith(":")) params[segments[i].slice(1)] = decodeURIComponent(parts[i])
    else if (segments[i] !== parts[i]) return null
  }
  return params
}

// ---------------------------------------------------------------------------
// Public (read-only) routes
// ---------------------------------------------------------------------------

route("GET", "/health", () => ({ ok: true, service: "mayors-world-api", time: Date.now() }))

route("GET", "/v1/cities", (_req, _p, query) => registry.directory(query))
route("GET", "/v1/cities/:cityId", (_req, p) => {
  const out = registry.profile(p.cityId)
  registry.recordProfileView(p.cityId)
  return out
})
route("GET", "/v1/cities/:cityId/snapshot", (_req, p) => registry.snapshot(p.cityId))
route("GET", "/v1/cities/:cityId/reviews", (_req, p, query) => social.listReviews(p.cityId, query))
route("GET", "/v1/compare", (_req, _p, query) => registry.compare(query))

// Visit start. Anonymous hits count toward aggregate stats; when the caller
// presents a valid installation installKey + memberRef (body.homeCityId
// identifies the caller's city), the visit is also attributed (hashed) for
// unique-visitor stats. See registry.recordVisit.
route("POST", "/v1/cities/:cityId/visit", async (req, p, _q, body) => registry.recordVisit(req, p.cityId, body ?? {}))

// ---------------------------------------------------------------------------
// Installation routes (Bearer installKey, or X-MW-Key for register)
// ---------------------------------------------------------------------------

route("POST", "/v1/registry/register", async (req, _p, _q, body) => registry.register(req, body))
route("POST", "/v1/heartbeat", async (req, _p, _q, body) => registry.heartbeat(req, body))
route("PUT", "/v1/snapshot", async (req, _p, _q, body) => registry.publishSnapshot(req, body))

route("PUT", "/v1/cities/:cityId/bookmark", async (req, p, _q, body) => social.setBookmark(req, p.cityId, body))
route("GET", "/v1/me/bookmarks", async (req, _p, query) => social.listBookmarks(req, { ...query }))
route("PUT", "/v1/cities/:cityId/follow", async (req, p, _q, body) => social.setFollow(req, p.cityId, body))
route("GET", "/v1/me/following", async (req, _p, query) => social.listFollowing(req, { ...query }))
route("PUT", "/v1/cities/:cityId/review", async (req, p, _q, body) => social.upsertReview(req, p.cityId, body))
route("DELETE", "/v1/cities/:cityId/review", async (req, p, _q, body) => social.deleteReview(req, p.cityId, body))

// ---------------------------------------------------------------------------
// Admin routes (Bearer MW_ADMIN_TOKEN)
// ---------------------------------------------------------------------------

route("POST", "/v1/admin/cities/:cityId/status", async (req, p, _q, body) => registry.adminSetStatus(req, p.cityId, body))

// ---------------------------------------------------------------------------
// Phase 2 — economy (CC, treasuries, limits, marketplace, deliveries)
// ---------------------------------------------------------------------------

route("POST", "/v1/economy/balance", async (req, _p, _q, body) => economy.balanceView(req, body))
route("GET", "/v1/economy/treasury", () => economy.treasurySummary())
route("POST", "/v1/treasury/transfer", async (req, _p, _q, body) => economy.transfer(req, body))
route("POST", "/v1/market/orders", async (req, _p, _q, body) => economy.placeOrder(req, body))
route("POST", "/v1/market/orders/:orderId/cancel", async (req, p, _q, body) => economy.cancelOrder(req, p.orderId, body))
route("GET", "/v1/market/my-orders", async (req, _p, query) => economy.myOrders(req, query))
route("GET", "/v1/market/book", (_req, _p, query) => economy.orderBook(query))
route("GET", "/v1/market/stats", (_req, _p, query) => economy.marketStats(query))
route("GET", "/v1/deliveries", async (req, _p, query) => economy.deliveries(req, query))
route("POST", "/v1/deliveries/:deliveryId/ack", async (req, p, _q, body) => economy.ackDelivery(req, p.deliveryId, body))
route("POST", "/v1/admin/cc", async (req, _p, _q, body) => economy.adminCc(req, body))

// Global material marketplace (listing + warehouse escrow saga).
route("GET", "/v1/marketplace/listings", (_req, _p, query) => marketplace.listListings(query))
route("GET", "/v1/marketplace/listings/:listingId", (_req, p) => marketplace.listingDetail(p.listingId))
route("POST", "/v1/marketplace/listings", async (req, _p, _q, body) => marketplace.createListing(req, body))
route("POST", "/v1/marketplace/listings/:listingId/cancel", async (req, p, _q, body) => marketplace.cancelListing(req, p.listingId, body))
route("POST", "/v1/marketplace/listings/:listingId/purchase", async (req, p, _q, body) => marketplace.purchaseListing(req, p.listingId, body))
route("GET", "/v1/marketplace/my-listings", async (req, _p, query) => marketplace.myListings(req, query))
route("GET", "/v1/marketplace/my-purchases", async (req, _p, query) => marketplace.myPurchases(req, query))
route("GET", "/v1/marketplace/my-sales", async (req, _p, query) => marketplace.mySales(req, query))
route("GET", "/v1/marketplace/history", async (req, _p, query) => marketplace.tradeHistory(req, query))
route("GET", "/v1/marketplace/deliveries", async (req, _p, query) => marketplace.marketplaceDeliveries(req, query))
route("POST", "/v1/marketplace/deliveries/:deliveryId/confirm", async (req, p, _q, body) => marketplace.confirmDelivery(req, p.deliveryId, body))
route("GET", "/v1/marketplace/returns", async (req, _p, query) => marketplace.marketplaceReturns(req, query))
route("POST", "/v1/marketplace/returns/:returnId/confirm", async (req, p, _q, body) => marketplace.confirmReturn(req, p.returnId, body))
route("GET", "/v1/marketplace/history/prices", (_req, _p, query) => marketplace.publicPriceHistory(query))
route("GET", "/v1/marketplace/stats", (_req, _p, query) => marketplace.marketplaceStats(query))

// ---------------------------------------------------------------------------
// Phase 3 — global transport (routes, proposals, shipments)
// ---------------------------------------------------------------------------

// Static two-segment paths MUST precede /v1/routes/:routeId.
route("GET", "/v1/routes", (_req, _p, query) => transport.listRoutes(query))
route("GET", "/v1/routes/graph", () => transport.routeGraph())
route("GET", "/v1/routes/proposals", (_req, _p, query) => transport.listProposals(query))
route("GET", "/v1/routes/proposals/:proposalId", (_req, p) => transport.proposalDetail(p.proposalId))
route("POST", "/v1/routes/propose", async (req, _p, _q, body) => transport.proposeRoute(req, body))
route("POST", "/v1/routes/proposals/:proposalId/revise", async (req, p, _q, body) => transport.reviseProposal(req, p.proposalId, body))
route("POST", "/v1/routes/proposals/:proposalId/decide", async (req, p, _q, body) => transport.decideProposal(req, p.proposalId, body))
route("POST", "/v1/routes/proposals/:proposalId/withdraw", async (req, p, _q, body) => transport.withdrawProposal(req, p.proposalId, body))
route("POST", "/v1/routes/proposals/:proposalId/contribute", async (req, p, _q, body) => transport.contribute(req, p.proposalId, body))
route("POST", "/v1/routes/tick", async (req, _p, _q, body) => {
  // Scheduler endpoint: global-key (installations' shared secret) or admin.
  const { requireGlobalSecret, requireAdmin } = await import("./auth.js")
  try {
    requireAdmin(req)
  } catch {
    requireGlobalSecret(req)
  }
  return { ok: true, ...transport.tickTransport(body?.at ? Number(body.at) : undefined) }
})
route("GET", "/v1/routes/:routeId", (_req, p) => transport.routeDetail(p.routeId))
route("POST", "/v1/routes/:routeId/status", async (req, p, _q, body) => transport.setRouteStatus(req, p.routeId, body))
route("POST", "/v1/routes/:routeId/maintain", async (req, p, _q, body) => transport.payMaintenance(req, p.routeId, body))
route("GET", "/v1/shipments", async (req, _p, query) => transport.listShipments(req, query))
route("POST", "/v1/shipments", async (req, _p, _q, body) => transport.proposeShipment(req, body))
route("POST", "/v1/shipments/:shipmentId/cancel", async (req, p, _q, body) => transport.cancelShipment(req, p.shipmentId, body))

// ---------------------------------------------------------------------------
// Phase 4 — diplomacy (treaties, relationships, violations, reputation)
// ---------------------------------------------------------------------------

route("GET", "/v1/diplomacy/relations", async (req, _p, query) => diplomacy.listRelations(req, query))
route("GET", "/v1/diplomacy/relations/:cityA/:cityB", (_req, p) => diplomacy.relationPair(p.cityA, p.cityB))
route("GET", "/v1/diplomacy/treaties", (_req, _p, query) => diplomacy.listTreaties(query))
route("GET", "/v1/diplomacy/treaties/:treatyId", (_req, p) => diplomacy.treatyDetail(p.treatyId))
route("POST", "/v1/diplomacy/treaties", async (req, _p, _q, body) => diplomacy.proposeTreaty(req, body))
route("POST", "/v1/diplomacy/treaties/:treatyId/revise", async (req, p, _q, body) => diplomacy.reviseTreaty(req, p.treatyId, body))
route("POST", "/v1/diplomacy/treaties/:treatyId/decide", async (req, p, _q, body) => diplomacy.decideTreaty(req, p.treatyId, body))
route("POST", "/v1/diplomacy/treaties/:treatyId/community-approve", async (req, p, _q, body) => diplomacy.communityApproveTreaty(req, p.treatyId, body))
route("POST", "/v1/diplomacy/treaties/:treatyId/withdraw", async (req, p, _q, body) => diplomacy.withdrawTreaty(req, p.treatyId, body))
route("POST", "/v1/diplomacy/treaties/:treatyId/cancel", async (req, p, _q, body) => diplomacy.cancelTreaty(req, p.treatyId, body))
route("POST", "/v1/diplomacy/invitations", async (req, _p, _q, body) => diplomacy.invite(req, body))
route("GET", "/v1/diplomacy/invitations", async (req, _p, query) => diplomacy.listInvitations(req, query))
route("POST", "/v1/diplomacy/invitations/:invitationId/respond", async (req, p, _q, body) => diplomacy.respondInvitation(req, p.invitationId, body))
route("POST", "/v1/diplomacy/invitations/:invitationId/cancel", async (req, p, _q, body) => diplomacy.cancelInvitation(req, p.invitationId, body))
route("GET", "/v1/diplomacy/missions", async (req, _p, query) => diplomacy.listMissions(req, query))
route("POST", "/v1/diplomacy/missions/:missionId/status", async (req, p, _q, body) => diplomacy.updateMission(req, p.missionId, body))
route("POST", "/v1/diplomacy/violations", async (req, _p, _q, body) => diplomacy.reportViolation(req, body))
route("GET", "/v1/diplomacy/violations", async (req, _p, query) => diplomacy.listViolations(req, query))
route("GET", "/v1/diplomacy/violations/:violationId", (_req, p) => diplomacy.violationDetail(p.violationId))
route("POST", "/v1/diplomacy/violations/:violationId/appeal", async (req, p, _q, body) => diplomacy.appealViolation(req, p.violationId, body))
route("GET", "/v1/diplomacy/reputation/:cityId", (_req, p) => diplomacy.reputationForCity(p.cityId))
route("GET", "/v1/diplomacy/reputation", (_req, _p, query) => diplomacy.reputationBoard(query))
route("POST", "/v1/diplomacy/tick", async (req, _p, _q, body) => {
  const { requireGlobalSecret, requireAdmin } = await import("./auth.js")
  try { requireAdmin(req) } catch { requireGlobalSecret(req) }
  return { ok: true, ...diplomacy.tickDiplomacy(body?.at ? Number(body.at) : undefined) }
})
route("POST", "/v1/admin/violations/:violationId/resolve", async (req, p, _q, body) => diplomacy.adminResolveViolation(req, p.violationId, body))
route("GET", "/v1/admin/violations", async (req, _p, query) => diplomacy.adminListViolations(req, query))

// ---------------------------------------------------------------------------
// Phase 4 — international projects
// ---------------------------------------------------------------------------

route("GET", "/v1/projects/templates", () => projects.listTemplates())
route("GET", "/v1/projects", (_req, _p, query) => projects.listProjects(query))
route("GET", "/v1/projects/contributors", (_req, _p, query) => projects.contributorBoard(query))
route("GET", "/v1/projects/:projectId", (_req, p) => projects.projectDetail(p.projectId))
route("GET", "/v1/projects/:projectId/contributors", (_req, p) => projects.projectContributors(p.projectId))
route("POST", "/v1/projects", async (req, _p, _q, body) => projects.proposeProject(req, body))
route("POST", "/v1/projects/:projectId/respond", async (req, p, _q, body) => projects.respondProject(req, p.projectId, body))
route("POST", "/v1/projects/:projectId/contribute", async (req, p, _q, body) => projects.contributeProject(req, p.projectId, body))
route("POST", "/v1/projects/:projectId/withdraw", async (req, p, _q, body) => projects.withdrawContribution(req, p.projectId, body))
route("POST", "/v1/projects/:projectId/cancel", async (req, p, _q, body) => projects.cancelProject(req, p.projectId, body))
route("POST", "/v1/projects/:projectId/materials/:deliveryId/dispatch", async (req, p, _q, body) => projects.dispatchMaterial(req, p.projectId, p.deliveryId, body))
route("POST", "/v1/projects/:projectId/materials/:deliveryId/ack", async (req, p, _q, body) => projects.ackMaterial(req, p.projectId, p.deliveryId, body))
route("POST", "/v1/projects/tick", async (req, _p, _q, body) => {
  const { requireGlobalSecret, requireAdmin } = await import("./auth.js")
  try { requireAdmin(req) } catch { requireGlobalSecret(req) }
  return { ok: true, ...projects.tickProjects(body?.at ? Number(body.at) : undefined) }
})

// ---------------------------------------------------------------------------
// Phase 5 — metrics, rankings, seasons, competitions, awards
// ---------------------------------------------------------------------------

route("GET", "/v1/metrics", () => ({ ok: true, metrics: Object.entries(metrics.METRIC_DEFS).map(([key, d]) => ({ key, ...d })), categories: metrics.RANK_CATEGORIES }))
route("GET", "/v1/leaderboard", (_req, _p, query) => competitions.liveLeaderboard(query))
route("GET", "/v1/news", (_req, _p, query) => competitions.worldNews(query))
route("GET", "/v1/awards", (_req, _p, query) => competitions.awardBoard(query))
route("GET", "/v1/cities/:cityId/awards", (_req, p) => competitions.cityAwards(p.cityId))

route("GET", "/v1/seasons", (_req, _p, query) => competitions.listSeasons(query))
route("GET", "/v1/seasons/:seasonId", (_req, p) => competitions.seasonDetail(p.seasonId))
route("POST", "/v1/seasons", async (req, _p, _q, body) => competitions.createSeason(req, body))
const schedulerAuth = async (req) => {
  const { requireGlobalSecret, requireAdmin } = await import("./auth.js")
  try {
    requireAdmin(req)
  } catch {
    requireGlobalSecret(req)
  }
}
route("POST", "/v1/seasons/:seasonId/activate", async (req, p, _q, body) => {
  await schedulerAuth(req)
  return competitions.activateSeason(p.seasonId, body?.at ? Number(body.at) : undefined)
})
route("POST", "/v1/seasons/:seasonId/settle", async (req, p, _q, body) => {
  await schedulerAuth(req)
  return competitions.settleSeason(p.seasonId, body?.at ? Number(body.at) : undefined)
})
route("POST", "/v1/seasons/:seasonId/submissions", async (req, p, _q, body) => competitions.submitDesign(req, p.seasonId, body))
route("GET", "/v1/seasons/:seasonId/submissions", (_req, p) => competitions.listSubmissions(p.seasonId))
route("POST", "/v1/seasons/:seasonId/vote", async (req, p, _q, body) => competitions.voteDesign(req, p.seasonId, body))
route("GET", "/v1/seasons/:seasonId/challenge", (_req, p) => competitions.challengeProgress(p.seasonId))
route("POST", "/v1/competitions/tick", async (req, _p, _q, body) => {
  const { requireGlobalSecret, requireAdmin } = await import("./auth.js")
  try { requireAdmin(req) } catch { requireGlobalSecret(req) }
  return competitions.tickCompetitions(body?.at ? Number(body.at) : undefined)
})

// ---------------------------------------------------------------------------
// Phase 6 — governance, council, disputes, world events
// ---------------------------------------------------------------------------

route("GET", "/v1/governance/constitution", () => governance.constitution())
route("POST", "/v1/governance/constitution/amend", async (req, _p, _q, body) => governance.amendConstitution(req, body))
route("GET", "/v1/governance/council", () => governance.council())
route("POST", "/v1/governance/council/seats", async (req, _p, _q, body) => governance.appointSeat(req, body))
route("POST", "/v1/governance/council/seats/remove", async (req, _p, _q, body) => governance.removeSeat(req, body))
route("GET", "/v1/governance/proposals", (_req, _p, query) => governance.listProposals(query))
route("GET", "/v1/governance/proposals/:proposalId", (_req, p) => governance.proposalDetail(p.proposalId))
route("POST", "/v1/governance/proposals", async (req, _p, _q, body) => governance.propose(req, body))
route("POST", "/v1/governance/proposals/:proposalId/vote", async (req, p, _q, body) => governance.vote(req, p.proposalId, body))
route("GET", "/v1/governance/rules", (_req, _p, query) => governance.listRules(query))
route("GET", "/v1/governance/treasury-ops", (_req, _p, query) => governance.listTreasuryOps(query))
route("POST", "/v1/governance/treasury-ops", async (req, _p, _q, body) => governance.proposeTreasuryOp(req, body))
route("POST", "/v1/governance/treasury-ops/:opId/decide", async (req, p, _q, body) => governance.decideTreasuryOp(req, p.opId, body))
route("GET", "/v1/governance/audit/:kind", (_req, p, query) => governance.auditReport(p.kind, query))
route("GET", "/v1/governance/audit", (_req, _p, query) => governance.auditHistory(query))
route("POST", "/v1/governance/tick", async (req, _p, _q, body) => {
  await schedulerAuth(req)
  return governance.tickGovernance(body?.at ? Number(body.at) : undefined)
})

route("GET", "/v1/disputes", async (req, _p, query) => disputes.listDisputes(req, query))
route("GET", "/v1/disputes/:disputeId", async (req, p, query) => disputes.disputeDetail(req, p.disputeId, query))
route("GET", "/v1/disputes/:disputeId/public", (_req, p) => disputes.publicDispute(p.disputeId))
route("POST", "/v1/disputes", async (req, _p, _q, body) => disputes.openDispute(req, body))
route("POST", "/v1/disputes/:disputeId/respond", async (req, p, _q, body) => disputes.respondDispute(req, p.disputeId, body))
route("POST", "/v1/disputes/:disputeId/appeal", async (req, p, _q, body) => disputes.appealDispute(req, p.disputeId, body))
route("POST", "/v1/disputes/:disputeId/reviewers", async (req, p, _q, body) => disputes.assignReviewer(req, p.disputeId, body))
route("POST", "/v1/disputes/:disputeId/decide", async (req, p, _q, body) => disputes.decideDispute(req, p.disputeId, body))
route("POST", "/v1/disputes/:disputeId/close", async (req, p, _q, body) => disputes.closeDispute(req, p.disputeId, body))
route("GET", "/v1/sanctions", (_req, _p, query) => disputes.listSanctions(query))
route("POST", "/v1/sanctions/:sanctionId/lift", async (req, p, _q, body) => disputes.liftSanction(req, p.sanctionId))
route("GET", "/v1/admin/disputes", async (req, _p, query) => disputes.adminListDisputes(req, query))

route("GET", "/v1/events", (_req, _p, query) => events.listEvents(query))
route("GET", "/v1/events/:eventId", (_req, p) => events.eventDetail(p.eventId))
route("POST", "/v1/events", async (req, _p, _q, body) => events.createEvent(req, body))
route("POST", "/v1/events/:eventId/participate", async (req, p, _q, body) => events.participate(req, p.eventId, body))
route("POST", "/v1/events/:eventId/activate", async (req, p, _q, body) => {
  await schedulerAuth(req)
  return events.activateEvent(p.eventId, body?.at ? Number(body.at) : undefined)
})
route("POST", "/v1/events/:eventId/settle", async (req, p, _q, body) => {
  await schedulerAuth(req)
  return events.settleEventNow(p.eventId, body?.at ? Number(body.at) : undefined)
})
route("POST", "/v1/events/:eventId/cancel", async (req, p, _q, body) => events.cancelEvent(req, p.eventId))
route("POST", "/v1/events/tick", async (req, _p, _q, body) => {
  await schedulerAuth(req)
  return events.tickEvents(body?.at ? Number(body.at) : undefined)
})

// ---------------------------------------------------------------------------
// Server
// ---------------------------------------------------------------------------

export function createApp() {
  getDb() // ensure schema exists
  return http.createServer(async (req, res) => {
    try {
      if (req.method === "OPTIONS") {
        res.writeHead(204, CORS_HEADERS)
        return res.end()
      }
      const url = new URL(req.url, "http://x")
      const query = Object.fromEntries(url.searchParams)
      let handled = false
      for (const r of routes) {
        if (r.method !== req.method) continue
        const params = match(url.pathname, r.segments)
        if (!params) continue
        handled = true
        const body = req.method === "GET" || req.method === "HEAD" ? {} : await readJson(req)
        const out = await r.handler(req, params, query, body)
        json(res, 200, out)
        return
      }
      if (!handled) return json(res, 404, { ok: false, error: "not_found" })
    } catch (err) {
      if (err instanceof HttpError) {
        return json(res, err.status, { ok: false, error: err.code, message: err.message, ...(err.extra ?? {}) })
      }
      console.error("request failed:", err)
      return json(res, 500, { ok: false, error: "internal" })
    }
  })
}

const isMain = process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href
if (isMain) {
  const port = Number(process.env.PORT ?? 8787)
  const server = createApp()
  server.listen(port, () => {
    console.log(`mayors-world-api listening on :${port}`)
    // Stale-heartbeat sweeper (also runnable via POST /internal/sweep when
    // hosted somewhere without setInterval, e.g. serverless cron).
    setInterval(() => {
      try {
        const r = registry.sweepStaleHeartbeats()
        if (r.demoted > 0) console.log(`swept ${r.demoted} stale cities to inactive`)
      } catch (err) {
        console.error("sweep failed:", err)
      }
      try {
        const t = transport.tickTransport()
        const total = Object.values(t).reduce((a, b) => a + b, 0)
        if (total > 0) console.log(`transport tick: ${JSON.stringify(t)}`)
      } catch (err) {
        console.error("transport tick failed:", err)
      }
      try {
        const d = diplomacy.tickDiplomacy()
        const dp = projects.tickProjects()
        const dt = Object.values(d).reduce((a, b) => a + b, 0) + Object.values(dp).reduce((a, b) => a + b, 0)
        if (dt > 0) console.log(`diplomacy/projects tick: ${JSON.stringify({ ...d, ...dp })}`)
      } catch (err) {
        console.error("diplomacy/projects tick failed:", err)
      }
      try {
        const c = competitions.tickCompetitions()
        const ct = (c.activated ?? 0) + (c.settled ?? 0) + (c.samples ?? 0)
        if (ct > 0 || (c.errors ?? []).length) console.log(`competitions tick: ${JSON.stringify(c)}`)
      } catch (err) {
        console.error("competitions tick failed:", err)
      }
      try {
        const g = governance.tickGovernance()
        const ev = events.tickEvents()
        const gt = (g.proposalsSettled ?? 0) + (g.sanctionsExpired ?? 0) + (ev.activated ?? 0) + (ev.settled ?? 0)
        if (gt > 0 || (g.errors ?? []).length || (ev.errors ?? []).length) {
          console.log(`governance/events tick: ${JSON.stringify({ ...g, ...ev })}`)
        }
      } catch (err) {
        console.error("governance/events tick failed:", err)
      }
    }, 15 * 60 * 1000).unref()
  })
}
