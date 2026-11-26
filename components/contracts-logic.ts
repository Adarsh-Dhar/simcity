/** Pure helpers for the Contracts panel (Req 3). No React, no I/O. */
import type { ContractSideView, ContractStatusView, ContractView } from "@/lib/client/api"

export const CONTRACT_EXPIRY_OPTIONS = [
  { label: "1 hour", ms: 3_600_000 },
  { label: "6 hours", ms: 6 * 3_600_000 },
  { label: "24 hours", ms: 24 * 3_600_000 },
  { label: "72 hours", ms: 72 * 3_600_000 },
] as const
export const CONTRACT_EXPIRY_MS: readonly number[] = CONTRACT_EXPIRY_OPTIONS.map((o) => o.ms)

export interface ProposalInput {
  recipientAccountId: string
  offered: ContractSideView
  requested: ContractSideView
  /** Chosen expiry duration in ms; must be one of CONTRACT_EXPIRY_MS. */
  expiryMs: number | null
}
export interface Holdings {
  simoleons: number
  inventory: Record<string, number | undefined>
}
export interface Shortfall {
  /** "simoleons" or an item id. */
  id: string
  have: number
  need: number
  missing: number
}
export interface ProposalCheck {
  ok: boolean
  /** Field-level problems (Req 3.2). */
  errors: { recipient?: string; offered?: string; requested?: string; expiry?: string }
  /** Offered amounts the Player cannot cover (Req 3.3). */
  shortfalls: Shortfall[]
}

const positive = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n > 0

/** True when a side has at least one item or a currency amount. */
export function sideHasContent(side: ContractSideView): boolean {
  return side.simoleons > 0 || Object.values(side.items).some(positive)
}

/** Offered items and currency the holdings cannot cover. */
export function offeredShortfalls(offered: ContractSideView, holdings: Holdings): Shortfall[] {
  const out: Shortfall[] = []
  if (offered.simoleons > holdings.simoleons) {
    out.push({ id: "simoleons", have: holdings.simoleons, need: offered.simoleons, missing: offered.simoleons - holdings.simoleons })
  }
  for (const [id, need] of Object.entries(offered.items)) {
    const have = holdings.inventory[id] ?? 0
    if (need > have) out.push({ id, have, need, missing: need - have })
  }
  return out
}

/** Submit gate for the create form: ok only when every required field is present and the offered side is covered. */
export function validateProposal(input: ProposalInput, holdings: Holdings): ProposalCheck {
  const errors: ProposalCheck["errors"] = {}
  if (!input.recipientAccountId.trim()) errors.recipient = "Choose a recipient."
  if (!sideHasContent(input.offered)) errors.offered = "Offer at least one item or an amount of simoleons."
  if (!sideHasContent(input.requested)) errors.requested = "Request at least one item or an amount of simoleons."
  if (input.expiryMs === null || !CONTRACT_EXPIRY_MS.includes(input.expiryMs)) errors.expiry = "Choose 1, 6, 24 or 72 hours."
  const shortfalls = offeredShortfalls(input.offered, holdings)
  return { ok: Object.keys(errors).length === 0 && shortfalls.length === 0, errors, shortfalls }
}

export function describeShortfall(s: Shortfall): string {
  return s.id === "simoleons"
    ? `Short ${s.missing.toLocaleString("en-US")} simoleons (have ${s.have.toLocaleString("en-US")}, need ${s.need.toLocaleString("en-US")})`
    : `Short ${s.missing.toLocaleString("en-US")} ${s.id.replace(/_/g, " ")} (have ${s.have.toLocaleString("en-US")}, need ${s.need.toLocaleString("en-US")})`
}

/** City ids are `city-<accountId>`. */
export function ownAccountIdFromCity(cityId: string): string {
  return cityId.startsWith("city-") ? cityId.slice(5) : cityId
}

/** Pending Contracts past their expiry are shown as expired even before the Server sweeps them (Req 3.9). */
export function effectiveStatus(c: ContractView, now: number): ContractStatusView {
  return c.status === "pending" && c.expiresAt <= now ? "expired" : c.status
}

/** Accept/decline/cancel controls exist only on live pending Contracts. */
export function canAct(c: ContractView, now: number): boolean {
  return effectiveStatus(c, now) === "pending"
}

export interface ContractTabs {
  incoming: ContractView[]
  outgoing: ContractView[]
  history: ContractView[]
}
/** Pending Contracts go to Incoming/Outgoing by role; every other status goes to History (Req 3.1, 3.7). */
export function splitContracts(contracts: readonly ContractView[], ownAccountId: string, now: number): ContractTabs {
  const tabs: ContractTabs = { incoming: [], outgoing: [], history: [] }
  for (const c of contracts) {
    if (!canAct(c, now)) tabs.history.push(c)
    else if (c.recipientAccountId === ownAccountId) tabs.incoming.push(c)
    else if (c.proposerAccountId === ownAccountId) tabs.outgoing.push(c)
  }
  return tabs
}

export function formatRemaining(expiresAt: number, now: number): string {
  const s = Math.max(0, Math.floor((expiresAt - now) / 1000))
  if (s >= 86_400) return `${Math.floor(s / 86_400)}d ${Math.floor((s % 86_400) / 3600)}h`
  if (s >= 3600) return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`
  if (s >= 60) return `${Math.floor(s / 60)}m ${s % 60}s`
  return `${s}s`
}

export function describeSide(side: ContractSideView): string {
  const parts = Object.entries(side.items)
    .filter(([, q]) => q > 0)
    .map(([id, q]) => `${q.toLocaleString("en-US")} ${id.replace(/_/g, " ")}`)
  if (side.simoleons > 0) parts.push(`${side.simoleons.toLocaleString("en-US")} simoleons`)
  return parts.length ? parts.join(", ") : "nothing"
}

/** Message after a rejected action; a stale action names the Contract's current status (Req 3.10). */
export function rejectionMessage(
  failure: { error: string; message?: string; fields?: Record<string, string> },
  current?: ContractStatusView,
): string {
  if (failure.fields?.contract === "not_pending" || current) {
    return current ? `This contract is already ${current}.` : "This contract is no longer pending."
  }
  return failure.message ?? `The request was rejected (${failure.error}).`
}
