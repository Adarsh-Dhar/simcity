import { isContractMessageCode } from "../game/contractMessages"
import type { PoolClient } from "pg"
import { CURRENCY, HOUR_MS, MARKET } from "../game/config"
import { storageFree } from "../game/engine"
import type { CityState } from "../game/types"
import { isStorableId } from "../game/trade"
import { ERROR_CODES, type ErrorCode } from "../shared/errorCodes"
import { writeAudit } from "./audit"
import { loadCity, updateCity, type StoredCity } from "./cities"
import { query, withTransaction } from "./db"
import { checkReplay, hashRequest, IdempotencyMismatchError, recordApplied } from "./idempotency"
import { writeLedger } from "./ledger"

/**
 * Trade_Contract lifecycle (Req 16.1-16.13, 32.5).
 *
 * Escrow lives in the contract row: `offered` is the proposer's escrow from
 * the moment of proposal. On accept the recipient's requested goods are
 * escrowed and delivered in the same transaction. Every operation locks the
 * contract row (`FOR UPDATE`) first, re-reads its status, then locks Cities in
 * ascending Account id order, so exactly one of accept, cancel, decline and
 * expiry applies and the others see a non-pending contract (Req 16.9).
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
  createdAt: number
  /** Usernames of the two parties (Req 3.4). */
  proposerUsername: string
  recipientUsername: string
  /** City levels of the two parties. */
  proposerLevel: number
  recipientLevel: number
  expiresAt: number
  /** Preset trading message code, or null (see lib/game/contractMessages.ts). */
  messageCode: string | null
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

/**
 * Replay check on the transaction client. Returns the stored first result for an
 * identical replay, a failure when the key was used with different content, or
 * null for a new (or absent) key.
 */
async function replayOf(
  client: PoolClient,
  accountId: string,
  key: string | undefined,
  requestHash: string,
): Promise<ContractResult | null> {
  if (!key) return null
  try {
    const found = await checkReplay(accountId, key, requestHash, client)
    return found ? (found.result as ContractResult) : null
  } catch (e) {
    if (e instanceof IdempotencyMismatchError) return fail(ERROR_CODES.invalidRequest, KEY_REUSE_FIELDS)
    throw e
  }
}

async function recordKey(client: PoolClient, accountId: string, key: string | undefined, requestHash: string, result: ContractSuccess) {
  if (key) await recordApplied(accountId, key, requestHash, result, client)
}

const ts = (n: string) => `to_timestamp(${n}::float8 / 1000.0)`

// ---------------------------------------------------------------------------
// Validation (Req 16.1, 16.2)
// ---------------------------------------------------------------------------

export interface ProposalInput {
  accountId: string
  recipientAccountId: string
  offered?: { items?: Record<string, number>; simoleons?: number }
  requested?: { items?: Record<string, number>; simoleons?: number }
  expiresAt: number
  /** Optional preset message code; anything outside the preset list is rejected. */
  messageCode?: string | null
  /** Optional Idempotency_Key (Req 2.2, 2.6, 2.7, 3.11). */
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
// Rows
// ---------------------------------------------------------------------------

const COLUMNS = `id, proposer_account_id, recipient_account_id, offered, requested, status, message_code,
  floor(extract(epoch FROM created_at) * 1000)::text AS created_ms,
  floor(extract(epoch FROM expires_at) * 1000)::text AS expires_ms,
  (SELECT a.username FROM accounts a WHERE a.id = proposer_account_id) AS proposer_username,
  (SELECT a.username FROM accounts a WHERE a.id = recipient_account_id) AS recipient_username,
  (SELECT floor(COALESCE((c.state->>'level')::numeric, 1))::int FROM cities c WHERE c.account_id = proposer_account_id) AS proposer_level,
  (SELECT floor(COALESCE((c.state->>'level')::numeric, 1))::int FROM cities c WHERE c.account_id = recipient_account_id) AS recipient_level`

interface Row {
  id: string
  proposer_account_id: string
  recipient_account_id: string
  offered: ContractSide | null
  requested: ContractSide | null
  status: ContractStatus
  message_code: string | null
  created_ms: string
  expires_ms: string
  proposer_username: string | null
  recipient_username: string | null
  proposer_level: number | null
  recipient_level: number | null
}

/** jsonb sides may be missing keys (e.g. '{}' rows written outside proposeContract); normalise to ContractSide. */
function toSide(raw: ContractSide | null | undefined): ContractSide {
  return { items: raw?.items ?? {}, simoleons: raw?.simoleons ?? 0 }
}

function toContract(r: Row): TradeContract {
  return {
    id: r.id,
    proposerAccountId: r.proposer_account_id,
    recipientAccountId: r.recipient_account_id,
    offered: toSide(r.offered),
    requested: toSide(r.requested),
    status: r.status,
    messageCode: r.message_code ?? null,
    createdAt: Number(r.created_ms),
    expiresAt: Number(r.expires_ms),
    proposerUsername: r.proposer_username ?? "",
    recipientUsername: r.recipient_username ?? "",
    proposerLevel: r.proposer_level ?? 1,
    recipientLevel: r.recipient_level ?? 1,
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

/** Adds the side's goods; items beyond free storage go to the return queue (as the Marketplace does). */
function creditWithOverflow(city: CityState, side: ContractSide): CityState {
  let free = storageFree(city)
  const inventory = { ...city.inventory } as Record<string, number>
  const queue = { ...(city.tradeReturnQueue ?? {}) }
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
    tradeReturnQueue: queue,
  }
}

/** Adds the side's goods, all-or-nothing; null when items or Simoleons do not fit. */
function creditStrict(city: CityState, side: ContractSide): CityState | null {
  if (totalItems(side.items) > storageFree(city)) return null
  if (city.simoleons + side.simoleons > CURRENCY.cap) return null
  return creditWithOverflow(city, side)
}

async function lockCity(client: PoolClient, accountId: string): Promise<StoredCity> {
  const loaded = await loadCity(accountId, { db: client, forUpdate: true })
  if (!loaded.ok) throw new Error(`city unavailable for account ${accountId}: ${loaded.error}`)
  return loaded.city
}

async function saveCity(
  client: PoolClient,
  accountId: string,
  stored: StoredCity,
  next: CityState,
  reason: string,
): Promise<{ city: CityState; version: number }> {
  const updated = await updateCity(accountId, next, stored.version, { db: client })
  if (!updated.ok) throw new Error(`city update rejected: ${updated.error}`)
  await writeLedger(client, accountId, stored.id, stored.state, next, reason)
  return { city: updated.city.state, version: updated.city.version }
}

async function audit(client: PoolClient, c: TradeContract, from: ContractStatus | null, to: ContractStatus, actor: string | null) {
  await writeAudit(client, actor ?? c.proposerAccountId, "trade_contract_status_change", {
    contractId: c.id,
    from,
    to,
    actor,
    proposer: c.proposerAccountId,
    recipient: c.recipientAccountId,
  })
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

  return withTransaction(async (client): Promise<ContractResult> => {
    // Own City lock serialises this Account's proposals (limit check, Escrow).
    const own = await lockCity(client, accountId)
    const requestHash = hashRequest({
      op: "propose",
      recipientAccountId,
      offered: valid.offered,
      requested: valid.requested,
      expiresAt: input.expiresAt,
      messageCode,
    })
    const replay = await replayOf(client, accountId, input.idempotencyKey, requestHash)
    if (replay) return replay
    const rec = await client.query<{ region_id: string | null }>(
      "SELECT region_id FROM cities WHERE account_id = $1",
      [recipientAccountId],
    )
    const exists = await client.query("SELECT 1 FROM accounts WHERE id = $1", [recipientAccountId])
    if (exists.rows.length === 0) return fail(ERROR_CODES.notFound, { recipientAccountId: "not_found" })
    const friend = await client.query(
      `SELECT 1 FROM friends WHERE status = 'accepted'
         AND ((account_id = $1 AND friend_account_id = $2) OR (account_id = $2 AND friend_account_id = $1))`,
      [accountId, recipientAccountId],
    )
    const sameRegion = own.regionId != null && rec.rows[0]?.region_id === own.regionId
    if (friend.rows.length === 0 && !sameRegion) return fail(ERROR_CODES.forbidden, { recipientAccountId: "not_friend_or_region_member" })

    const pending = await client.query<{ n: number }>(
      "SELECT count(*)::int AS n FROM trade_contracts WHERE proposer_account_id = $1 AND status = 'pending'",
      [accountId],
    )
    if (pending.rows[0].n >= CONTRACT_PENDING_LIMIT) return fail(ERROR_CODES.limitExceeded, { limit: String(CONTRACT_PENDING_LIMIT) })

    const lacking = shortfall(own.state, valid.offered)
    if (lacking) return fail(lacking)

    const ins = await client.query<Row>(
      `INSERT INTO trade_contracts (proposer_account_id, recipient_account_id, offered, requested, status, created_at, expires_at, message_code)
       VALUES ($1, $2, $3::jsonb, $4::jsonb, 'pending', ${ts("$5")}, ${ts("$6")}, $7)
       RETURNING ${COLUMNS}`,
      [accountId, recipientAccountId, JSON.stringify(valid.offered), JSON.stringify(valid.requested), now, input.expiresAt, messageCode],
    )
    const contract = toContract(ins.rows[0])
    const written = await saveCity(client, accountId, own, debit(own.state, valid.offered), "contract_propose")
    await audit(client, contract, null, "pending", accountId)
    const result: ContractSuccess = { ok: true, contract, city: written.city, cityVersion: written.version, serverTime: now }
    await recordKey(client, accountId, input.idempotencyKey, requestHash, result)
    return result
  })
}

// ---------------------------------------------------------------------------
// Terminal transitions that only return Escrow (Req 16.7, 16.8)
// ---------------------------------------------------------------------------

/** Caller holds the contract row lock and the contract is pending. */
async function returnEscrowAndClose(
  client: PoolClient,
  c: TradeContract,
  to: "cancelled" | "declined" | "expired",
  actor: string | null,
  reason: string,
): Promise<{ city: CityState; version: number }> {
  const stored = await lockCity(client, c.proposerAccountId)
  const written = await saveCity(client, c.proposerAccountId, stored, creditWithOverflow(stored.state, c.offered), reason)
  await client.query("UPDATE trade_contracts SET status = $2 WHERE id = $1 AND status = 'pending'", [c.id, to])
  await audit(client, c, "pending", to, actor)
  return written
}

async function lockContract(client: PoolClient, id: string): Promise<TradeContract | null> {
  const res = await client.query<Row>(`SELECT ${COLUMNS} FROM trade_contracts WHERE id = $1 FOR UPDATE`, [id])
  return res.rows[0] ? toContract(res.rows[0]) : null
}

/** Expires every due pending contract and returns Escrow; run at least every 60 s (Req 16.8). */
export async function expireDueContracts(now: number = Date.now(), filter: { accountId?: string } = {}): Promise<number> {
  const due = await query<{ id: string }>(
    `SELECT id FROM trade_contracts
      WHERE status = 'pending' AND expires_at <= ${ts("$1")}
        AND ($2::uuid IS NULL OR proposer_account_id = $2 OR recipient_account_id = $2)
      ORDER BY expires_at, id LIMIT 500`,
    [now, filter.accountId ?? null],
  )
  let n = 0
  for (const { id } of due.rows) {
    try {
      n += await withTransaction(async (client) => {
        const c = await lockContract(client, id)
        if (!c || c.status !== "pending" || c.expiresAt > now) return 0
        await returnEscrowAndClose(client, c, "expired", null, "contract_expire")
        return 1
      })
    } catch (err) {
      // One bad contract must not block the rest of the sweep.
      console.warn(`contract expiry failed for ${id}:`, err instanceof Error ? err.message : err)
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
  /** Optional Idempotency_Key (Req 2.2, 2.6, 2.7, 3.11). */
  idempotencyKey?: string
  clock?: () => number
}): Promise<ContractResult> {
  const now = (input.clock ?? Date.now)()
  const { accountId, contractId, action } = input
  return withTransaction(async (client): Promise<ContractResult> => {
    const c = await lockContract(client, contractId)
    if (!c) return fail(ERROR_CODES.notFound)
    // Before the status check: a replay of a committed accept/cancel/decline sees a non-pending contract.
    const requestHash = hashRequest({ op: "act", contractId, action })
    const replay = await replayOf(client, accountId, input.idempotencyKey, requestHash)
    if (replay) return replay
    const allowed = action === "cancel" ? c.proposerAccountId === accountId : c.recipientAccountId === accountId
    if (c.proposerAccountId !== accountId && c.recipientAccountId !== accountId) return fail(ERROR_CODES.notFound)
    if (!allowed) return fail(ERROR_CODES.forbidden, { contract: action === "cancel" ? "not_proposer" : "not_recipient" })
    if (c.status !== "pending") return fail(ERROR_CODES.invalidRequest, { contract: "not_pending" })

    if (c.expiresAt <= now) {
      // Past expiry: the expiry wins; accept is rejected, the Escrow is returned.
      await returnEscrowAndClose(client, c, "expired", null, "contract_expire")
      return fail(ERROR_CODES.invalidRequest, { contract: "expired" })
    }

    if (action !== "accept") {
      const to = action === "cancel" ? "cancelled" : "declined"
      const written = await returnEscrowAndClose(client, c, to, accountId, action === "cancel" ? "contract_cancel" : "contract_decline")
      const result: ContractSuccess = { ok: true, contract: { ...c, status: to }, city: written.city, cityVersion: written.version, serverTime: now }
      await recordKey(client, accountId, input.idempotencyKey, requestHash, result)
      return result
    }

    // Accept: lock both Cities in ascending Account id order.
    const ids = [c.proposerAccountId, c.recipientAccountId].sort()
    const locked = new Map<string, StoredCity>()
    for (const id of ids) locked.set(id, await lockCity(client, id))
    const proposer = locked.get(c.proposerAccountId)!
    const recipient = locked.get(c.recipientAccountId)!

    const lacking = shortfall(recipient.state, c.requested)
    if (lacking) return fail(lacking, { recipient: "lacks_requested" })
    const recipientAfter = creditStrict(debit(recipient.state, c.requested), c.offered)
    if (!recipientAfter) return fail(ERROR_CODES.storageFull, { recipient: "no_space" })
    const proposerAfter = creditStrict(proposer.state, c.requested)
    if (!proposerAfter) return fail(ERROR_CODES.storageFull, { proposer: "no_space" })

    await saveCity(client, c.proposerAccountId, proposer, proposerAfter, "contract_accept")
    const own = await saveCity(client, c.recipientAccountId, recipient, recipientAfter, "contract_accept")
    await client.query("UPDATE trade_contracts SET status = 'completed' WHERE id = $1 AND status = 'pending'", [c.id])
    await audit(client, c, "pending", "completed", accountId)
    const result: ContractSuccess = { ok: true, contract: { ...c, status: "completed" }, city: own.city, cityVersion: own.version, serverTime: now }
    await recordKey(client, accountId, input.idempotencyKey, requestHash, result)
    return result
  })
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
  await expireDueContracts(now, { accountId })
  const res = await query<Row>(
    `SELECT ${COLUMNS} FROM trade_contracts
      WHERE (proposer_account_id = $1 OR recipient_account_id = $1) AND ($2::text IS NULL OR status = $2)
      ORDER BY created_at DESC, id LIMIT 200`,
    [accountId, opts.status ?? null],
  )
  return res.rows.map(toContract)
}
