"use client"

import { useCallback, useEffect, useState } from "react"
import { api } from "@/lib/client/api"
import type {
  GlobalInvitationView,
  GlobalProjectDetailResult,
  GlobalProjectTemplatesResult,
  GlobalProjectsResult,
  GlobalRelationPairResult,
  GlobalRelationsResult,
  GlobalReputationBoardResult,
  GlobalTreatiesResult,
  GlobalTreatyDetailResult,
  GlobalTreatyView,
  GlobalViolationsResult,
} from "@/lib/client/api"

const fmt = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 0 })
const short = (id: string) => (id.length > 14 ? `${id.slice(0, 12)}…` : id)

/**
 * Mayor's World Phase 4 — diplomacy & international projects.
 * Treaties, relationships, invitations/missions, violations, reputation and
 * the multi-city project board. All state lives in the shared service.
 */

export function WorldDiplomacy() {
  const [rel, setRel] = useState<GlobalRelationsResult | null>(null)
  const [treaties, setTreaties] = useState<GlobalTreatiesResult | null>(null)
  const [invitations, setInvitations] = useState<GlobalInvitationView[] | null>(null)
  const [violations, setViolations] = useState<GlobalViolationsResult | null>(null)
  const [repBoard, setRepBoard] = useState<GlobalReputationBoardResult | null>(null)
  const [detail, setDetail] = useState<GlobalTreatyDetailResult | null>(null)
  const [pair, setPair] = useState<GlobalRelationPairResult | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [toCityId, setToCityId] = useState("")
  const [kind, setKind] = useState("trade")
  const [feeDisc, setFeeDisc] = useState("0")

  const load = useCallback(async () => {
    const [r, t, i, v, b] = await Promise.all([
      api.getGlobalRelations(),
      api.getGlobalTreaties(),
      api.getGlobalInvitations({ direction: "received", status: "pending" }),
      api.getGlobalViolations(),
      api.getGlobalReputationBoard(10),
    ])
    if (r.ok) setRel(r)
    if (t.ok) setTreaties(t)
    if (i.ok) setInvitations(i.invitations)
    if (v.ok) setViolations(v)
    if (b.ok) setRepBoard(b)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const fail = (e: string) =>
    setMsg(e === "unauthenticated" ? "Log in to manage diplomacy." : e === "not_found" ? "Not found." : "Request failed.")

  const act = async (fn: () => Promise<{ ok: boolean; error?: string }>) => {
    setBusy(true)
    setMsg(null)
    const r = await fn()
    setBusy(false)
    if (r.ok) {
      setMsg("Done.")
      void load()
    } else fail(r.error ?? "error")
  }

  const propose = () =>
    act(async () => {
      const disc = Number(feeDisc) || 0
      const r = await api.proposeGlobalTreaty({
        toCityId: toCityId.trim(),
        kind: kind as never,
        benefits: disc > 0 ? { tradeFeeDiscountBps: Math.min(5000, disc) } : {},
      })
      return r.ok ? { ok: true } : { ok: false, error: r.error }
    })

  const openTreaties = (treaties?.treaties ?? []).filter((t) => !["expired", "cancelled", "rejected"].includes(t.status))
  const pendingInv = invitations ?? []

  return (
    <div className="mn-card" data-testid="world-diplomacy">
      <h3 className="mn-card-title">Diplomacy</h3>
      <p className="mn-muted">Versioned treaties between cities. Both endpoints must approve the same version; benefits are bounded and server-validated.</p>
      {msg ? <p role="status">{msg}</p> : null}

      {rel && rel.relationships.length > 0 && (
        <div>
          <h4 className="mn-card-title">Relationships</h4>
          {rel.relationships.map((r) => (
            <div className="mn-row" key={r.cityId}>
              <span><b>{r.level.replace(/_/g, " ")}</b> · {short(r.cityId)} · {r.treaties.length} treaty{r.treaties.length === 1 ? "" : "s"}</span>
            </div>
          ))}
        </div>
      )}

      {pendingInv.length > 0 && (
        <div>
          <h4 className="mn-card-title">Pending invitations</h4>
          {pendingInv.map((i) => (
            <div className="mn-row" key={i.invitationId}>
              <span><b>{i.kind}</b> from {short(i.fromCity)}{i.message ? ` — ${i.message}` : ""}</span>
              <button className="mn-btn small primary" disabled={busy} onClick={() => void act(() => api.respondGlobalInvitation(i.invitationId, true))}>Accept</button>
              <button className="mn-btn small" disabled={busy} onClick={() => void act(() => api.respondGlobalInvitation(i.invitationId, false))}>Decline</button>
            </div>
          ))}
        </div>
      )}

      <div>
        <h4 className="mn-card-title">Treaties ({openTreaties.length})</h4>
        {openTreaties.length === 0 && <p className="mn-muted">No open treaties.</p>}
        {openTreaties.slice(0, 12).map((t) => (
          <TreatyRow key={t.treatyId} t={t} busy={busy} onAct={act} onDetail={async (id) => {
            const d = await api.getGlobalTreaty(id)
            if (d.ok) setDetail(d)
          }} />
        ))}
      </div>

      <div className="mn-row">
        <input aria-label="Counterparty city id" placeholder="City id (cty_…)" value={toCityId} onChange={(e) => setToCityId(e.target.value)} />
        <select aria-label="Treaty kind" value={kind} onChange={(e) => setKind(e.target.value)}>
          {["friendship", "trade", "transport", "economic_alliance", "exclusive_trade", "defence", "research"].map((k) => <option key={k} value={k}>{k.replace(/_/g, " ")}</option>)}
        </select>
        <input aria-label="Trade fee discount bps" placeholder="Fee discount bps" value={feeDisc} onChange={(e) => setFeeDisc(e.target.value)} />
        <button className="mn-btn small primary" disabled={busy || !toCityId.trim()} onClick={() => void propose()}>Propose treaty</button>
      </div>

      {detail && (
        <div>
          <h4 className="mn-card-title">Treaty detail</h4>
          <p className="mn-muted">
            {detail.treaty.kind} · v{detail.treaty.version} · {detail.treaty.status}
            {detail.treaty.expiresAt ? ` · expires ${new Date(detail.treaty.expiresAt).toLocaleDateString()}` : ""}
          </p>
          <p className="mn-muted">Approvals: {detail.treaty.approvals.map((a) => `${short(a.cityId)}:${a.decision}`).join(", ") || "none"}</p>
          <button className="mn-btn small" onClick={() => setDetail(null)}>Close</button>
        </div>
      )}

      {violations && violations.violations.length > 0 && (
        <div>
          <h4 className="mn-card-title">Violations</h4>
          {violations.violations.slice(0, 8).map((v) => (
            <div className="mn-row" key={v.violationId}>
              <span><b>{v.status}</b> {v.category} · {short(v.reportedCity)}<small className="mn-muted"> — {v.description.slice(0, 60)}</small></span>
              {["substantiated", "dismissed"].includes(v.status) && (
                <button className="mn-btn small" disabled={busy} onClick={() => void act(() => api.appealGlobalViolation(v.violationId))}>Appeal</button>
              )}
            </div>
          ))}
        </div>
      )}

      {repBoard && repBoard.board.length > 0 && (
        <div>
          <h4 className="mn-card-title">Reputation</h4>
          {repBoard.board.slice(0, 8).map((r) => (
            <div className="mn-row" key={r.cityId}>
              <span>#{r.rank} {short(r.cityId)} — <b>{r.score}</b></span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function TreatyRow({ t, busy, onAct, onDetail }: { t: GlobalTreatyView; busy: boolean; onAct: (fn: () => Promise<{ ok: boolean; error?: string }>) => Promise<void>; onDetail: (id: string) => void }) {
  const approved = new Set(t.approvals.filter((a) => a.decision === "approve").map((a) => a.cityId))
  const needsMe = !approved.has(t.cityA) || !approved.has(t.cityB)
  return (
    <div className="mn-row" data-testid={`global-treaty-${t.treatyId}`}>
      <span>
        <b>{t.kind.replace(/_/g, " ")}</b> v{t.version} · {t.status}
        <small className="mn-muted"> · {short(t.cityA)} ↔ {short(t.cityB)} · {fmt(Object.values(t.benefits).reduce((a, b) => a + b, 0)) || "no"} benefit bps</small>
      </span>
      <button className="mn-btn small" onClick={() => void onDetail(t.treatyId)}>Detail</button>
      {["sent", "negotiating", "awaiting_community_approval"].includes(t.status) && needsMe && (
        <>
          <button className="mn-btn small primary" disabled={busy} onClick={() => void onAct(() => api.decideGlobalTreaty(t.treatyId, "approve", t.version))}>Approve</button>
          <button className="mn-btn small" disabled={busy} onClick={() => void onAct(() => api.decideGlobalTreaty(t.treatyId, "reject", t.version))}>Reject</button>
        </>
      )}
      {t.status === "awaiting_community_approval" && needsMe && (
        <button className="mn-btn small primary" disabled={busy} onClick={() => void onAct(() => api.communityApproveGlobalTreaty(t.treatyId, t.version))}>Community OK</button>
      )}
      {t.status === "active" && (
        <button className="mn-btn small" disabled={busy} onClick={() => void onAct(() => api.cancelGlobalTreaty(t.treatyId))}>Cancel</button>
      )}
      {["sent", "negotiating", "awaiting_community_approval"].includes(t.status) && t.proposerCity && (
        <button className="mn-btn small" disabled={busy} onClick={() => void onAct(() => api.withdrawGlobalTreaty(t.treatyId))}>Withdraw</button>
      )}
    </div>
  )
}

export function WorldProjects() {
  const [templates, setTemplates] = useState<GlobalProjectTemplatesResult | null>(null)
  const [projects, setProjects] = useState<GlobalProjectsResult | null>(null)
  const [detail, setDetail] = useState<GlobalProjectDetailResult | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [title, setTitle] = useState("")
  const [templateId, setTemplateId] = useState("")
  const [targetCc, setTargetCc] = useState("")
  const [participants, setParticipants] = useState("")
  const [ccAmount, setCcAmount] = useState("")

  const load = useCallback(async () => {
    const [tp, pj] = await Promise.all([api.getGlobalProjectTemplates(), api.getGlobalProjects()])
    if (tp.ok) setTemplates(tp)
    if (pj.ok) setProjects(pj)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const fail = (e: string) => setMsg(e === "unauthenticated" ? "Log in to fund projects." : "Request failed.")
  const act = async (fn: () => Promise<{ ok: boolean; error?: string }>) => {
    setBusy(true)
    setMsg(null)
    const r = await fn()
    setBusy(false)
    if (r.ok) {
      setMsg("Done.")
      void load()
      if (detail) {
        const d = await api.getGlobalProject(detail.project.projectId)
        if (d.ok) setDetail(d)
      }
    } else fail(r.error ?? "error")
  }

  const propose = () =>
    act(async () => {
      const r = await api.proposeGlobalProject({
        title: title.trim() || undefined,
        templateId: templateId || undefined,
        targetCc: targetCc ? Number(targetCc) : undefined,
        participants: participants.split(",").map((s) => s.trim()).filter(Boolean),
      } as never)
      return r.ok ? { ok: true } : { ok: false, error: r.error }
    })

  const open = (projects?.projects ?? []).filter((p) => !["completed", "failed", "cancelled"].includes(p.status))

  return (
    <div className="mn-card" data-testid="world-projects">
      <h3 className="mn-card-title">International projects</h3>
      <p className="mn-muted">Multi-city CC funding with milestones, deadlines and one-time completion rewards.</p>
      {msg ? <p role="status">{msg}</p> : null}

      <div>
        <h4 className="mn-card-title">Project board ({open.length})</h4>
        {open.length === 0 && <p className="mn-muted">No open projects.</p>}
        {open.slice(0, 10).map((p) => (
          <div className="mn-row" key={p.projectId} data-testid={`global-project-${p.projectId}`}>
            <span>
              <b>{p.title}</b> · {p.status} · {p.progressPct}%
              <small className="mn-muted"> · {fmt(p.fundedCc)}/{fmt(p.targetCc)} CC · {short(p.proposerCity)}</small>
            </span>
            <button className="mn-btn small" onClick={async () => {
              const d = await api.getGlobalProject(p.projectId)
              if (d.ok) setDetail(d)
            }}>Open</button>
          </div>
        ))}
      </div>

      {detail && (
        <div>
          <h4 className="mn-card-title">{detail.project.title}</h4>
          <p className="mn-muted">
            {detail.project.status} · {fmt(detail.project.fundedCc)}/{fmt(detail.project.targetCc)} CC · reward {fmt(detail.project.rewardCc)} CC
            {detail.project.fundingDeadline ? ` · funding deadline ${new Date(detail.project.fundingDeadline).toLocaleDateString()}` : ""}
          </p>
          <div className="mn-row">
            <input aria-label="CC amount" placeholder="CC amount" value={ccAmount} onChange={(e) => setCcAmount(e.target.value)} />
            <button className="mn-btn small primary" disabled={busy || !ccAmount} onClick={() => void act(() => api.contributeGlobalProject(detail.project.projectId, { kind: "cc", amount: Number(ccAmount) }))}>Fund</button>
            {detail.project.status === "proposed" && detail.project.participants.some((p) => p.role === "participant") && (
              <button className="mn-btn small primary" disabled={busy} onClick={() => void act(() => api.respondGlobalProject(detail.project.projectId, "approve"))}>Approve</button>
            )}
            {detail.project.proposerCity && ["proposed", "approved", "funding"].includes(detail.project.status) && (
              <button className="mn-btn small" disabled={busy} onClick={() => void act(() => api.cancelGlobalProject(detail.project.projectId))}>Cancel</button>
            )}
          </div>
          {detail.materialDeliveries.filter((d) => d.state !== "delivered" && d.state !== "failed").map((d) => (
            <div className="mn-row" key={d.deliveryId}>
              <span>{d.quantity}× {d.itemId} from {short(d.fromCity)} · {d.state}</span>
              <button className="mn-btn small" disabled={busy} onClick={() => void act(() => api.ackGlobalMaterial(detail.project.projectId, d.deliveryId, "delivered"))}>Ack</button>
            </div>
          ))}
          <button className="mn-btn small" onClick={() => setDetail(null)}>Close</button>
        </div>
      )}

      <div className="mn-row">
        <select aria-label="Template" value={templateId} onChange={(e) => { setTemplateId(e.target.value); const t = templates?.templates.find((x) => x.templateId === e.target.value); if (t) setTargetCc(String(t.targetCc)) }}>
          <option value="">Custom</option>
          {(templates?.templates ?? []).map((t) => <option key={t.templateId} value={t.templateId}>{t.label}</option>)}
        </select>
        <input aria-label="Project title" placeholder="Title" value={title} onChange={(e) => setTitle(e.target.value)} />
        <input aria-label="Target CC" placeholder="Target CC" value={targetCc} onChange={(e) => setTargetCc(e.target.value)} />
        <input aria-label="Participants" placeholder="Participants (city ids, comma-sep)" value={participants} onChange={(e) => setParticipants(e.target.value)} />
        <button className="mn-btn small primary" disabled={busy || (!title.trim() && !templateId)} onClick={() => void propose()}>Propose</button>
      </div>
    </div>
  )
}
