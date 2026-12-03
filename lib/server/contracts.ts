import { isContractMessageCode } from "../game/contractMessages"
import { CURRENCY, HOUR_MS, MARKET } from "../game/config"
import { storageFree } from "../game/engine"
import type { CityState } from "../game/types"
import { isStorableId } from "../game/trade"
import { ERROR_CODES, type ErrorCode } from "../shared/errorCodes"
import { writeAudit } from "./audit"
import { cityMeta, commitCity, loadCity, allCityMeta } from "./cities"
import { docGet, docSet, getRedis, tableAll, type RedisLike, type TxLike } from "./db"
import { checkReplay, hashRequest, IdempotencyMismatchError, recordApplied } from "./idempotency"
import { writeLedger } from "./ledger"
import { getAccount } from "./accounts"

/**
 * Trade_Contract lifecycle (Req 16.1-16.13, 32.5), Redis port.
 * Each contract is a doc `doc:contract:{id}`. Escrow lives in the contract:
 * `offered` is debited from the proposer at proposal time and returned on
 * cancel/decline/expiry. On accept the recipient's requested goods are
 * escrowed and both sides are credited. Concurrent acts serialize on the
 * contract doc's optimistic `rev` plus per-City commits.
 */

export const CONTRACT_MIN_EXPIRY_MS = 60_000
export const CONTRACT_MAX_ITEM_TYPES = 10
export const CONTRACT_MAX_QUANTITY = 999
export const CONTRACT_MAX_SIMOLEONS = 999_999_999
export const CONTRACT_PENDING_LIMIT = 10

export type ContractStatus = "pending" | "completed" | "cancelled" | "declined" | "expired"
export type ContractAction = "accept" | "cancel" | "decline"

export interface ContractSide {
  items: Record<string, number>
  simoleons: number
}

export interface TradeContract {
  id: string
  proposerAccountId: string
  recipientAccountId: string
  offered: ContractSide
  requested: ContractSide
  status: ContractStatus
  messageCode: string | null
  createdAt: number
  expiresAt: number
  proposerUsername: string
  recipientUsername: string
  proposerLevel: number
  recipientLevel: number
}

export type ContractFailure = { ok: false; error: ErrorCode; fields?: Record<string, string> }
export interface ContractSuccess {
  ok: true
  contract: TradeContract
  city: CityState
  cityVersion: number
  serverTime: number
}
export type ContractResult = ContractSuccess | ContractFailure

const fail = (error: ErrorCode, fields?: Record<string, string>): ContractFailure => ({ ok: false, error, fields })
const KEY_REUSE_FIELDS = { idempotencyKey: "reused_with_different_content" }

async function replayOf(
  accountId: string,
  key: string | undefined,
  requestHash: string,
  r: RedisLike,
): Promise<ContractResult | null> {
  if (!key) return null
  try {
    const found = await checkReplay(accountId, key, requestHash, r)
    return found ? (found.result as ContractResult) : null
  } catch (e) {
    if (e instanceof IdempotencyMismatchError) return fail(ERROR_CODES.invalidRequest, KEY_REUSE_FIELDS)
    throw e
  }
}

async function recordKey(accountId: string, key: string | undefined, requestHash: string, result: ContractSuccess, r: RedisLike) {
  if (key) await recordApplied(accountId, key, requestHash, result, r)
}

// ---------------------------------------------------------------------------
// Validation (Req 16.1, 16.2)
// ---------------------------------------------------------------------------

export interface ProposalInput {
  accountId: string
  recipientAccountId: string
  offered?: { items?: Record<string, number>; simoleons?: number }
  requested?: { items?: Record<string, number>; simoleons?: number }
  expiresAt: number
  messageCode?: string | null
  idempotencyKey?: string
  clock?: () => number
}

function validateSide(
  name: "offered" | "requested",
  raw: { items?: Record<string, number>; simoleons?: number } | undefined,
): { side: ContractSide } | { fields: Record<string, string> } {
  const items: Record<string, number> = {}
  const rawItems = raw?.items ?? {}
  const ids = Object.keys(rawItems)
  if (ids.length > CONTRACT_MAX_ITEM_TYPES) return { fields: { [`${name}.items`]: "too_many_item_types" } }
  for (const id of ids) {
    const q = rawItems[id]
    if (!isStorableId(id)) return { fields: { [`${name}.items.${id}`]: "unknown_item" } }
    if (!Number.isInteger(q) || q < 1 || q > CONTRACT_MAX_QUANTITY) {
      return { fields: { [`${name}.items.${id}`]: "quantity_out_of_range" } }
    }
    items[id] = q
  }
  const simoleons = raw?.simoleons ?? 0
  if (!Number.isInteger(simoleons) || simoleons < 0 || simoleons > CONTRACT_MAX_SIMOLEONS) {
    return { fields: { [`${name}.simoleons`]: "out_of_range" } }
  }
  return { side: { items, simoleons } }
}

const sideEmpty = (s: ContractSide) => s.simoleons === 0 && Object.keys(s.items).length === 0

/** Pure validation of a proposal's bounds; returns the invalid field on failure. */
export function validateProposal(
  input: Pick<ProposalInput, "offered" | "requested" | "expiresAt">,
  now: number,
): { ok: true; offered: ContractSide; requested: ContractSide } | { ok: false; fields: Record<string, string> } {
  const o = validateSide("offered", input.offered)
  if ("fields" in o) return { ok: false, fields: o.fields }
  const r = validateSide("requested", input.requested)
  if ("fields" in r) return { ok: false, fields: r.fields }
  const e = input.expiresAt
  if (
    !Number.isFinite(e) ||
    e < now + CONTRACT_MIN_EXPIRY_MS ||
    e > now + MARKET.contractMaxHours * HOUR_MS
  ) {
    return { ok: false, fields: { expiresAt: "out_of_range" } }
  }
  if (sideEmpty(o.side) && sideEmpty(r.side)) return { ok: false, fields: { offered: "both_sides_empty" } }
  return { ok: true, offered: o.side, requested: r.side }
}

// ---------------------------------------------------------------------------
// Storage
// ---------------------------------------------------------------------------

interface ContractDoc extends TradeContract {
  rev: number
}

const TABLE = "contract"

async function allContracts(r: RedisLike = getRedis()): Promise<ContractDoc[]> {
  return tableAll<ContractDoc>(TABLE, r)
}

function toContract(d: ContractDoc): TradeContract {
  return {
    id: d.id,
    proposerAccountId: d.proposerAccountId,
    recipientAccountId: d.recipientAccountId,
    offered: { items: d.offered.items ?? {}, simoleons: d.offered.simoleons ?? 0 },
    requested: { items: d.requested.items ?? {}, simoleons: d.requested.simoleons ?? 0 },
    status: d.status,
    messageCode: d.messageCode ?? null,
    createdAt: d.createdAt,
    expiresAt: d.expiresAt,
    proposerUsername: d.proposerUsername,
    recipientUsername: d.recipientUsername,
    proposerLevel: d.proposerLevel,
    recipientLevel: d.recipientLevel,
  }
}

async function enrich(c: Omit<TradeContract, "proposerUsername" | "recipientUsername" | "proposerLevel" | "recipientLevel">, r: RedisLike): Promise<TradeContract> {
  const [pa, pb, ma, mb] = await Promise.all([
    getAccount(c.proposerAccountId, r),
    getAccount(c.recipientAccountId, r),
    cityMeta(c.proposerAccountId, r),
    cityMeta(c.recipientAccountId, r),
  ])
  return {
    ...c,
    proposerUsername: pa?.username ?? "",
    recipientUsername: pb?.username ?? "",
    proposerLevel: ma?.level ?? 1,
    recipientLevel: mb?.level ?? 1,
  }
}

// ---------------------------------------------------------------------------
// City helpers
// ---------------------------------------------------------------------------

const totalItems = (items: Record<string, number>) => Object.values(items).reduce((a, b) => a + b, 0)

/** Why `side` cannot be taken from `city`, or null. */
function shortfall(city: CityState, side: ContractSide): ErrorCode | null {
  if (city.simoleons < side.simoleons) return ERROR_CODES.insufficientFunds
  for (const [id, q] of Object.entries(side.items)) {
    if ((city.inventory[id as keyof typeof city.inventory] ?? 0) < q) return ERROR_CODES.insufficientInput
  }
  return null
}

function debit(city: CityState, side: ContractSide): CityState {
  const inventory = { ...city.inventory } as Record<string, number>
  for (const [id, q] of Object.entries(side.items)) inventory[id] = (inventory[id] ?? 0) - q
  return { ...city, simoleons: city.simoleons - side.simoleons, inventory: inventory as CityState["inventory"] }
}

/** Adds the side's goods; items beyond free storage go to the return queue. */
function creditWithOverflow(city: CityState, side: ContractSide): CityState {
  let free = storageFree(city)
  const inventory = { ...city.inventory } as Record<string, number>
  const queue = { ...(city.tradeReturnQueue ?? {}) } as Record<string, number>
  for (const [id, q] of Object.entries(side.items)) {
    const fit = Math.min(q, free)
    free -= fit
    if (fit > 0) inventory[id] = (inventory[id] ?? 0) + fit
    if (q - fit > 0) queue[id] = (queue[id] ?? 0) + (q - fit)
  }
  return {
    ...city,
    simoleons: Math.min(CURRENCY.cap, city.simoleons + side.simoleons),
    inventory: inventory as CityState["inventory"],
    tradeReturnQueue: queue as CityState["tradeReturnQueue"],
  }
}

/** Adds the side's goods, all-or-nothing; null when items or Simoleons do not fit. */
function creditStrict(city: CityState, side: ContractSide): CityState | null {
  if (totalItems(side.items) > storageFree(city)) return null
  if (city.simoleons + side.simoleons > CURRENCY.cap) return null
  return creditWithOverflow(city, side)
}

/** Commits one City's state change with ledger + audit. Returns the new version. */
async function saveCity(
  accountId: string,
  storedVersion: number,
  storedState: CityState,
  cityId: string,
  next: CityState,
  reason: string,
  now: number,
  r: RedisLike,
): Promise<{ city: CityState; version: number } | null> {
  const committed = await commitCity(accountId, next, storedVersion, {
    redis: r,
    extra: async (txn) => {
      await writeLedger(txn, accountId, cityId, storedState, next, reason, now)
    },
  })
  if (!committed.ok) return null
  return { city: committed.city.state, version: committed.city.version }
}

async function audit(c: TradeContract, from: ContractStatus | null, to: ContractStatus, actor: string | null, r: RedisLike, now: number) {
  await writeAudit(r, actor ?? c.proposerAccountId, "trade_contract_status_change", {
    contractId: c.id,
    from,
    to,
    actor,
    proposer: c.proposerAccountId,
    recipient: c.recipientAccountId,
  }, now)
}

// ---------------------------------------------------------------------------
// Propose (Req 16.1-16.4, 16.11, 16.12)
// ---------------------------------------------------------------------------

export async function proposeContract(input: ProposalInput): Promise<ContractResult> {
  const now = (input.clock ?? Date.now)()
  const { accountId, recipientAccountId } = input
  const valid = validateProposal(input, now)
  if (!valid.ok) return fail(ERROR_CODES.invalidRequest, valid.fields)
  const messageCode = input.messageCode ?? null
  if (messageCode !== null && !isContractMessageCode(messageCode)) return fail(ERROR_CODES.invalidRequest, { messageCode: "unknown_message" })
  if (recipientAccountId === accountId) return fail(ERROR_CODES.selfTrade, { recipientAccountId: "self" })

  const r = getRedis()
  const own = await loadCity(accountId, { redis: r })
  if (!own.ok) return fail(ERROR_CODES.notFound)
  const requestHash = hashRequest({
    op: "propose",
    recipientAccountId,
    offered: valid.offered,
    requested: valid.requested,
    expiresAt: input.expiresAt,
    messageCode,
  })
  const replay = await replayOf(accountId, input.idempotencyKey, requestHash, r)
  if (replay) return replay

  const recipientMeta = await cityMeta(recipientAccountId, r)
  const recipientAccount = await getAccount(recipientAccountId, r)
  if (!recipientAccount) return fail(ERROR_CODES.notFound, { recipientAccountId: "not_found" })
  // Friend-or-same-region gate.
  const friends = await tableAll<{ a: string; b: string; status: string }>("friends", r)
  const isFriend = friends.some(
    (f) => f.status === "accepted" && ((f.a === accountId && f.b === recipientAccountId) || (f.a === recipientAccountId && f.b === accountId)),
  )
  const sameRegion = own.city.regionId != null && recipientMeta?.regionId === own.city.regionId
  if (!isFriend && !sameRegion) return fail(ERROR_CODES.forbidden, { recipientAccountId: "not_friend_or_region_member" })

  const pending = (await allContracts(r)).filter((c) => c.proposerAccountId === accountId && c.status === "pending").length
  if (pending >= CONTRACT_PENDING_LIMIT) return fail(ERROR_CODES.limitExceeded, { limit: String(CONTRACT_PENDING_LIMIT) })

  const lacking = shortfall(own.city.state, valid.offered)
  if (lacking) return fail(lacking)

  const id = `ctr:${Date.now()}:${Math.random().toString(36).slice(2, 10)}`
  const doc: ContractDoc = {
    id,
    proposerAccountId: accountId,
    recipientAccountId,
    offered: valid.offered,
    requested: valid.requested,
    status: "pending",
    messageCode,
    createdAt: now,
    expiresAt: input.expiresAt,
    proposerUsername: "",
    recipientUsername: "",
    proposerLevel: own.city.state.level,
    recipientLevel: recipientMeta?.level ?? 1,
    rev: 0,
  }
  const written = await saveCity(accountId, own.city.version, own.city.state, own.city.id, debit(own.city.state, valid.offered), "contract_propose", now, r)
  if (!written) return fail(ERROR_CODES.versionConflict)
  await docSet(TABLE, id, doc, r)
  const contract = await enrich(toContract(doc), r)
  await audit(contract, null, "pending", accountId, r, now)
  const result: ContractSuccess = { ok: true, contract, city: written.city, cityVersion: written.version, serverTime: now }
  await recordKey(accountId, input.idempotencyKey, requestHash, result, r)
  return result
}

// ---------------------------------------------------------------------------
// Terminal transitions that only return Escrow (Req 16.7, 16.8)
// ---------------------------------------------------------------------------

async function returnEscrowAndClose(c: TradeContract, to: "cancelled" | "declined" | "expired", actor: string | null, reason: string, now: number, r: RedisLike): Promise<{ city: CityState; version: number } | null> {
  const stored = await loadCity(c.proposerAccountId, { redis: r })
  if (!stored.ok) return null
  const written = await saveCity(c.proposerAccountId, stored.city.version, stored.city.state, stored.city.id, creditWithOverflow(stored.city.state, c.offered), reason, now, r)
  if (!written) return null
  const doc = await docGet<ContractDoc>(TABLE, c.id, r)
  if (doc && doc.status === "pending") {
    doc.status = to
    doc.rev += 1
    await docSet(TABLE, c.id, doc, r)
  }
  await audit(c, "pending", to, actor, r, now)
  return written
}

/** Expires every due pending contract and returns Escrow; run at least every 60 s (Req 16.8). */
export async function expireDueContracts(now: number = Date.now(), filter: { accountId?: string } = {}): Promise<number> {
  const r = getRedis()
  const due = (await allContracts(r))
    .filter((c) => c.status === "pending" && c.expiresAt <= now && (!filter.accountId || c.proposerAccountId === filter.accountId || c.recipientAccountId === filter.accountId))
    .sort((a, b) => a.expiresAt - b.expiresAt)
    .slice(0, 500)
  let n = 0
  for (const c of due) {
    try {
      const res = await returnEscrowAndClose(toContract(c), "expired", null, "contract_expire", now, r)
      if (res) n++
    } catch (err) {
      console.warn(`contract expiry failed for ${c.id}:`, err instanceof Error ? err.message : err)
    }
  }
  return n
}

// ---------------------------------------------------------------------------
// Accept / cancel / decline (Req 16.5-16.7, 16.9, 16.10)
// ---------------------------------------------------------------------------

export async function actOnContract(input: {
  accountId: string
  contractId: string
  action: ContractAction
  idempotencyKey?: string
  clock?: () => number
}): Promise<ContractResult> {
  const now = (input.clock ?? Date.now)()
  const { accountId, contractId, action } = input
  const r = getRedis()
  const doc = await docGet<ContractDoc>(TABLE, contractId, r)
  if (!doc) return fail(ERROR_CODES.notFound)
  const c = toContract(doc)
  const requestHash = hashRequest({ op: "act", contractId, action })
  const replay = await replayOf(accountId, input.idempotencyKey, requestHash, r)
  if (replay) return replay
  const allowed = action === "cancel" ? c.proposerAccountId === accountId : c.recipientAccountId === accountId
  if (c.proposerAccountId !== accountId && c.recipientAccountId !== accountId) return fail(ERROR_CODES.notFound)
  if (!allowed) return fail(ERROR_CODES.forbidden, { contract: action === "cancel" ? "not_proposer" : "not_recipient" })
  if (c.status !== "pending") return fail(ERROR_CODES.invalidRequest, { contract: "not_pending" })

  if (c.expiresAt <= now) {
    await returnEscrowAndClose(c, "expired", null, "contract_expire", now, r)
    return fail(ERROR_CODES.invalidRequest, { contract: "expired" })
  }

  if (action !== "accept") {
    const to = action === "cancel" ? "cancelled" : "declined"
    const written = await returnEscrowAndClose(c, to, accountId, action === "cancel" ? "contract_cancel" : "contract_decline", now, r)
    if (!written) return fail(ERROR_CODES.versionConflict)
    const result: ContractSuccess = { ok: true, contract: { ...c, status: to }, city: written.city, cityVersion: written.version, serverTime: now }
    await recordKey(accountId, input.idempotencyKey, requestHash, result, r)
    return result
  }

  // Accept: debit recipient's requested, credit both sides. Two City commits.
  const proposer = await loadCity(c.proposerAccountId, { redis: r })
  const recipient = await loadCity(c.recipientAccountId, { redis: r })
  if (!proposer.ok || !recipient.ok) return fail(ERROR_CODES.notFound)

  const lacking = shortfall(recipient.city.state, c.requested)
  if (lacking) return fail(lacking, { recipient: "lacks_requested" })
  const recipientAfterDebit = debit(recipient.city.state, c.requested)
  const recipientAfter = creditStrict(recipientAfterDebit, c.offered)
  if (!recipientAfter) return fail(ERROR_CODES.storageFull, { recipient: "no_space" })
  const proposerAfter = creditStrict(proposer.city.state, c.requested)
  if (!proposerAfter) return fail(ERROR_CODES.storageFull, { proposer: "no_space" })

  // Recipient first (they pay the requested side), then proposer.
  const recWritten = await saveCity(c.recipientAccountId, recipient.city.version, recipient.city.state, recipient.city.id, recipientAfter, "contract_accept", now, r)
  if (!recWritten) return fail(ERROR_CODES.versionConflict)
  const proWritten = await saveCity(c.proposerAccountId, proposer.city.version, proposer.city.state, proposer.city.id, proposerAfter, "contract_accept", now, r)
  if (!proWritten) {
    // Roll back the recipient credit by re-debiting — best-effort compensation.
    const rec2 = await loadCity(c.recipientAccountId, { redis: r })
    if (rec2.ok) {
      await saveCity(c.recipientAccountId, rec2.city.version, rec2.city.state, rec2.city.id, debit(rec2.city.state, c.requested), "contract_accept_rollback", now, r)
    }
    return fail(ERROR_CODES.versionConflict)
  }
  doc.status = "completed"
  doc.rev += 1
  await docSet(TABLE, contractId, doc, r)
  await audit({ ...c, status: "completed" }, "pending", "completed", accountId, r, now)
  const result: ContractSuccess = { ok: true, contract: { ...c, status: "completed" }, city: recWritten.city, cityVersion: recWritten.version, serverTime: now }
  await recordKey(accountId, input.idempotencyKey, requestHash, result, r)
  return result
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

/** The Account's contracts (as proposer or recipient), newest first. Due contracts are expired first. */
export async function listContracts(
  accountId: string,
  opts: { status?: ContractStatus; clock?: () => number } = {},
): Promise<TradeContract[]> {
  const now = (opts.clock ?? Date.now)()
  const r = getRedis()
  await expireDueContracts(now, { accountId })
  const docs = (await allContracts(r))
    .filter((c) => (c.proposerAccountId === accountId || c.recipientAccountId === accountId) && (!opts.status || c.status === opts.status))
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 200)
  return Promise.all(docs.map((d) => enrich(toContract(d), r)))
}
