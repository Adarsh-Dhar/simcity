"use client"

import { useCallback, useEffect, useState } from "react"
import { api } from "@/lib/client/api"
import type {
  GlobalAuditHistoryResult,
  GlobalAuditReportResult,
  GlobalCouncilResult,
  GlobalDisputeDetailResult,
  GlobalDisputesResult,
  GlobalEventDetailResult,
  GlobalEventsResult,
  GlobalGovProposalDetailResult,
  GlobalGovProposalsResult,
  GlobalGovRulesResult,
  GlobalSanctionsResult,
  GlobalWorldEvent,
} from "@/lib/client/api"

const fmt = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 0 })
const short = (id: string) => (id.length > 14 ? `${id.slice(0, 12)}…` : id)
const ts = (ms: number | null | undefined) => (ms ? new Date(ms).toLocaleString() : "—")
const DAY = 24 * 3600 * 1000

/**
 * Mayor's World Phase 6 — council, disputes & world events.
 * One city one vote; proposals carry quorum + threshold; rules are
 * effective-dated and never retroactive; sanctions are proportionate,
 * time-bounded and appealable; events are deterministic, bounded and
 * revert cleanly. All enforcement lives in the shared service.
 */
export function WorldGovernance() {
  const [council, setCouncil] = useState<GlobalCouncilResult | null>(null)
  const [proposals, setProposals] = useState<GlobalGovProposalsResult | null>(null)
  const [proposal, setProposal] = useState<GlobalGovProposalDetailResult | null>(null)
  const [rules, setRules] = useState<GlobalGovRulesResult | null>(null)
  const [disputes, setDisputes] = useState<GlobalDisputesResult | null>(null)
  const [dispute, setDispute] = useState<GlobalDisputeDetailResult | null>(null)
  const [sanctions, setSanctions] = useState<GlobalSanctionsResult | null>(null)
  const [auditHistory, setAuditHistory] = useState<GlobalAuditHistoryResult | null>(null)
  const [auditReport, setAuditReport] = useState<GlobalAuditReportResult | null>(null)
  const [events, setEvents] = useState<GlobalEventsResult | null>(null)
  const [event, setEvent] = useState<GlobalEventDetailResult | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [propTitle, setPropTitle] = useState("")
  const [dispSummary, setDispSummary] = useState("")
  const [dispAgainst, setDispAgainst] = useState("")
  const [respBody, setRespBody] = useState("")
  const [appealBody, setAppealBody] = useState("")
  const [contrib, setContrib] = useState("")

  const load = useCallback(async () => {
    const [c, p, r, d, s, e, a] = await Promise.all([
      api.getGlobalCouncil(),
      api.getGlobalGovProposals(),
      api.getGlobalGovRules(),
      api.getGlobalMyDisputes(),
      api.getGlobalSanctions({ status: "active" }),
      api.getGlobalEvents(),
      api.getGlobalAuditHistory(),
    ])
    if (c.ok) setCouncil(c)
    if (p.ok) setProposals(p)
    if (r.ok) setRules(r)
    if (d.ok) setDisputes(d)
    if (s.ok) setSanctions(s)
    if (e.ok) setEvents(e)
    if (a.ok) setAuditHistory(a)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const act = async (fn: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) => {
    setBusy(true)
    setMsg(null)
    const r = await fn()
    setBusy(false)
    if (r.ok) {
      setMsg("Done.")
      void load()
      after?.()
    } else setMsg(r.error === "unauthenticated" ? "Log in to participate." : `Failed: ${r.error ?? "error"}`)
  }

  const openProposal = async (id: string) => {
    const d = await api.getGlobalGovProposal(id)
    if (d.ok) setProposal(d)
  }
  const openDisputeDetail = async (id: string) => {
    const d = await api.getGlobalDispute(id)
    if (d.ok) setDispute(d)
  }
  const openEvent = async (id: string) => {
    const d = await api.getGlobalEvent(id)
    if (d.ok) setEvent(d)
  }

  const openProps = (proposals?.proposals ?? []).filter((p) => p.status === "voting" && p.closesAt > Date.now())
  const pastProps = (proposals?.proposals ?? []).filter((p) => p.status !== "voting").slice(0, 8)
  const liveEvents = (events?.events ?? []).filter((e) => e.live || e.status === "scheduled")
  const pastEvents = (events?.events ?? []).filter((e) => e.status === "settled" || e.status === "cancelled").slice(0, 6)

  return (
    <div className="mn-card" data-testid="world-governance">
      <h3 className="mn-card-title">World council &amp; events</h3>
      <p className="mn-muted">
        One city, one vote. Rules are effective-dated and never retroactive. Sanctions are time-bounded and appealable.
      </p>
      {msg ? <p role="status">{msg}</p> : null}

      {/* Council */}
      <div>
        <h4 className="mn-card-title">Council ({council?.seats.length ?? 0} seated · {council?.eligibleCount ?? 0} eligible)</h4>
        {(council?.seats ?? []).map((s) => (
          <div className="mn-row" key={s.cityId}>
            <span>{s.name ?? short(s.cityId)} · {s.role}{s.verified ? " · verified" : ""}</span>
          </div>
        ))}
        {(council?.seats.length ?? 0) === 0 && <p className="mn-muted">No seated cities yet.</p>}
      </div>

      {/* Proposals */}
      <div>
        <h4 className="mn-card-title">Proposals ({openProps.length} open)</h4>
        {openProps.length === 0 && <p className="mn-muted">No open proposals.</p>}
        {openProps.map((p) => (
          <div className="mn-row" key={p.proposalId} data-testid={`govprop-${p.proposalId}`}>
            <span><b>{p.title}</b> · {p.kind} · yes {p.yesVotes} / no {p.noVotes} · quorum {p.quorum} · closes {ts(p.closesAt)}</span>
            <button className="mn-btn small" onClick={() => void openProposal(p.proposalId)}>Open</button>
          </div>
        ))}
        {pastProps.length > 0 && (
          <details>
            <summary className="mn-muted">Recent proposals</summary>
            {pastProps.map((p) => (
              <div className="mn-row" key={p.proposalId}>
                <span>{p.title} · {p.status}</span>
                <button className="mn-btn small" onClick={() => void openProposal(p.proposalId)}>View</button>
              </div>
            ))}
          </details>
        )}
        <div className="mn-row">
          <input aria-label="Proposal title" placeholder="New proposal title" value={propTitle} onChange={(e) => setPropTitle(e.target.value)} />
          <button
            className="mn-btn small primary"
            disabled={busy || !propTitle.trim()}
            onClick={() => void act(async () => {
              const r = await api.proposeGlobalGov({ kind: "rule_change", title: propTitle.trim(), closesAt: Date.now() + 7 * DAY })
              setPropTitle("")
              return r.ok ? { ok: true } : { ok: false, error: r.error }
            })}
          >
            Propose
          </button>
        </div>
        {proposal && (
          <div data-testid="govprop-detail">
            <h4 className="mn-card-title">{proposal.proposal.title} <small className="mn-muted">{proposal.proposal.status}</small></h4>
            <p className="mn-muted">yes {proposal.proposal.yesVotes} · no {proposal.proposal.noVotes} · abstain {proposal.proposal.abstainVotes} · quorum {proposal.proposal.quorum} · threshold {proposal.proposal.thresholdBps / 100}%</p>
            {proposal.votes.slice(0, 12).map((v) => (
              <div className="mn-row" key={v.cityId}><span>{short(v.cityId)} — {v.vote}</span></div>
            ))}
            {proposal.proposal.status === "voting" && (
              <div className="mn-row">
                {(["yes", "no", "abstain"] as const).map((v) => (
                  <button key={v} className="mn-btn small" disabled={busy} onClick={() => void act(() => api.voteGlobalGov(proposal.proposal.proposalId, v))}>{v}</button>
                ))}
              </div>
            )}
            <button className="mn-btn small" onClick={() => setProposal(null)}>Close</button>
          </div>
        )}
      </div>

      {/* Enacted rules */}
      {(rules?.rules.length ?? 0) > 0 && (
        <div>
          <h4 className="mn-card-title">Enacted rules</h4>
          {rules!.rules.filter((r) => r.status === "active").slice(0, 10).map((r) => (
            <div className="mn-row" key={r.ruleId}>
              <span><b>{r.domain}.{r.key}</b> v{r.version} = {JSON.stringify(r.value)} · effective {ts(r.effectiveAt)}</span>
            </div>
          ))}
        </div>
      )}

      {/* World events */}
      <div>
        <h4 className="mn-card-title">World events ({liveEvents.length} upcoming/live)</h4>
        {liveEvents.length === 0 && <p className="mn-muted">No scheduled events.</p>}
        {liveEvents.map((e: GlobalWorldEvent) => (
          <div className="mn-row" key={e.eventId} data-testid={`event-${e.eventId}`}>
            <span><b>{e.title}</b> · {e.template} · {e.status}{e.live ? " · LIVE" : ""} · {ts(e.startsAt)}→{ts(e.endsAt)}{e.rewardPoolCc > 0 ? ` · ${fmt(e.rewardPoolCc)} CC` : ""}</span>
            <button className="mn-btn small" onClick={() => void openEvent(e.eventId)}>Open</button>
          </div>
        ))}
        {pastEvents.length > 0 && (
          <details>
            <summary className="mn-muted">Past events</summary>
            {pastEvents.map((e) => (
              <div className="mn-row" key={e.eventId}>
                <span>{e.title} · {e.status}</span>
                <button className="mn-btn small" onClick={() => void openEvent(e.eventId)}>View</button>
              </div>
            ))}
          </details>
        )}
        {event && (
          <div data-testid="event-detail">
            <h4 className="mn-card-title">{event.event.title} <small className="mn-muted">{event.event.status}</small></h4>
            <p className="mn-muted">{event.event.description ?? event.event.template} · pool {fmt(event.event.rewardPoolCc)} CC</p>
            {event.participants.length > 0 && (
              <div>
                <p className="mn-muted"><b>Participants ({event.participants.length})</b></p>
                {event.participants.slice(0, 10).map((p) => (
                  <div className="mn-row" key={p.cityId}><span>{short(p.cityId)} — {fmt(p.contributionCc)} CC contributed</span></div>
                ))}
              </div>
            )}
            {event.event.status === "active" && (event.event.template === "research_campaign" || event.event.template === "festival") && (
              <div className="mn-row">
                <input aria-label="Contribution CC" placeholder={event.event.template === "research_campaign" ? "CC contribution" : "Join (optional CC)"} value={contrib} onChange={(e) => setContrib(e.target.value)} />
                <button
                  className="mn-btn small primary"
                  disabled={busy}
                  onClick={() => void act(async () => {
                    const r = await api.participateGlobalEvent(event.event.eventId, { amountCc: contrib ? Number(contrib) : 0 })
                    setContrib("")
                    return r.ok ? { ok: true } : { ok: false, error: r.error }
                  }, () => void openEvent(event.event.eventId))}
                >
                  Participate
                </button>
              </div>
            )}
            {event.rewards.length > 0 && (
              <div>
                <p className="mn-muted"><b>Rewards</b></p>
                {event.rewards.map((r, i) => (
                  <div className="mn-row" key={i}><span>{short(r.cityId)} — {fmt(r.amountCc)} CC</span></div>
                ))}
              </div>
            )}
            <button className="mn-btn small" onClick={() => setEvent(null)}>Close</button>
          </div>
        )}
      </div>

      {/* Disputes */}
      <div>
        <h4 className="mn-card-title">Disputes ({disputes?.disputes.length ?? 0})</h4>
        {(disputes?.disputes ?? []).slice(0, 8).map((d) => (
          <div className="mn-row" key={d.disputeId} data-testid={`dispute-${d.disputeId}`}>
            <span><b>{d.kind}</b> · {d.status} · vs {d.againstCity ? short(d.againstCity) : "—"} · {ts(d.createdAt)}</span>
            <button className="mn-btn small" onClick={() => void openDisputeDetail(d.disputeId)}>Open</button>
          </div>
        ))}
        {(disputes?.disputes.length ?? 0) === 0 && <p className="mn-muted">No disputes involving this city.</p>}
        <div className="mn-row">
          <input aria-label="Dispute summary" placeholder="Open a dispute (summary)…" value={dispSummary} onChange={(e) => setDispSummary(e.target.value)} />
          <input aria-label="Against city id" placeholder="City ID (optional)" value={dispAgainst} onChange={(e) => setDispAgainst(e.target.value)} />
          <button
            className="mn-btn small"
            disabled={busy || !dispSummary.trim()}
            onClick={() => void act(async () => {
              const r = await api.openGlobalDispute({ kind: "other", summary: dispSummary.trim(), againstCityId: dispAgainst.trim() || undefined })
              setDispSummary(""); setDispAgainst("")
              return r.ok ? { ok: true } : { ok: false, error: r.error }
            })}
          >
            Open dispute
          </button>
        </div>
        {dispute && (
          <div data-testid="dispute-detail">
            <h4 className="mn-card-title">Dispute <small className="mn-muted">{dispute.dispute.status}</small></h4>
            <p className="mn-muted">{dispute.dispute.summary}</p>
            {dispute.events.map((e, i) => (
              <div className="mn-row" key={i}><span><b>{e.actorRole ?? e.actorCity ?? "?"}</b>: {e.body ?? e.kind}</span></div>
            ))}
            {dispute.dispute.status === "open" && (
              <div className="mn-row">
                <input aria-label="Response" placeholder="Respond…" value={respBody} onChange={(e) => setRespBody(e.target.value)} />
                <button className="mn-btn small" disabled={busy} onClick={() => void act(() => api.respondGlobalDispute(dispute.dispute.disputeId, { body: respBody }), () => void openDisputeDetail(dispute.dispute.disputeId))}>Respond</button>
              </div>
            )}
            {dispute.dispute.status === "decided" && (
              <div className="mn-row">
                <input aria-label="Appeal" placeholder="Appeal grounds…" value={appealBody} onChange={(e) => setAppealBody(e.target.value)} />
                <button className="mn-btn small" disabled={busy} onClick={() => void act(() => api.appealGlobalDispute(dispute.dispute.disputeId, { body: appealBody }), () => void openDisputeDetail(dispute.dispute.disputeId))}>Appeal</button>
              </div>
            )}
            <button className="mn-btn small" onClick={() => setDispute(null)}>Close</button>
          </div>
        )}
      </div>

      {/* Transparency / audits */}
      <div>
        <h4 className="mn-card-title">Transparency reports</h4>
        <p className="mn-muted">Generated reports reconciled against ledgers and source records.</p>
        <div className="mn-row">
          {(["cc_supply", "treasury", "trade", "infrastructure", "diplomacy_projects", "governance", "disputes_events"] as const).map((k) => (
            <button
              key={k}
              className="mn-btn small"
              onClick={() => void (async () => {
                const r = await api.getGlobalAuditReport(k)
                if (r.ok) setAuditReport(r)
              })()}
            >
              {k.replace(/_/g, " ")}
            </button>
          ))}
        </div>
        {auditReport && (
          <div data-testid="audit-report">
            <p className="mn-muted">
              <b>{auditReport.kind}</b> · {ts(auditReport.periodStart)} → {ts(auditReport.periodEnd)} ·{" "}
              {auditReport.reconciled ? "reconciled ✓" : "RECONCILIATION MISMATCH"}
            </p>
            <pre className="mn-muted" style={{ whiteSpace: "pre-wrap", fontSize: "0.8em", maxHeight: 220, overflow: "auto" }}>
              {JSON.stringify(auditReport.report, null, 2).slice(0, 4000)}
            </pre>
            <button className="mn-btn small" onClick={() => setAuditReport(null)}>Close</button>
          </div>
        )}
        {(auditHistory?.reports.length ?? 0) > 0 && (
          <details>
            <summary className="mn-muted">Report history ({auditHistory!.reports.length})</summary>
            {auditHistory!.reports.slice(0, 10).map((r) => (
              <div className="mn-row" key={r.id}>
                <span>{r.kind} · {ts(r.generatedAt)} · {r.reconciled ? "ok" : "MISMATCH"}</span>
              </div>
            ))}
          </details>
        )}
      </div>

      {/* Sanctions */}
      {(sanctions?.sanctions.length ?? 0) > 0 && (
        <div>
          <h4 className="mn-card-title">Active sanctions</h4>
          {sanctions!.sanctions.map((s) => (
            <div className="mn-row" key={s.sanctionId}>
              <span>{short(s.cityId)} — {s.kind} · {s.reasonCode} · until {ts(s.endsAt)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
