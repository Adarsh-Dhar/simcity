import { createHash } from "node:crypto"
import { FRIEND_LIMIT, PENDING_SENT_LIMIT } from "../game/friends"
import { ERROR_CODES, type ErrorCode } from "../shared/errorCodes"
import { cityMeta, allCityMeta } from "./cities"
import { docGet, docSet, getRedis, tableAll, tablePut, type RedisLike } from "./db"
import { getAccount } from "./accounts"

/** Friends (Req 20.5-20.9). Links live in `tbl:friends` rows {id,a,b,status,since}. */

export interface FriendEntry {
  readonly accountId: string
  readonly username: string
  readonly since: string
  readonly cityId: string | null
  readonly level: number
  readonly population: number
  readonly lastActiveAt: string | null
}
export interface FriendList {
  readonly friends: FriendEntry[]
  readonly incoming: FriendEntry[]
  readonly outgoing: FriendEntry[]
}
export type FriendFailure = { ok: false; error: ErrorCode; fields?: Record<string, string> }
export type FriendOutcome = { ok: true } | FriendFailure

const fail = (error: ErrorCode, fields?: Record<string, string>): FriendFailure => ({ ok: false, error, fields })
const FRIENDS_TABLE = "friends"

interface FriendRow {
  id: string
  a: string
  b: string
  status: "pending" | "accepted"
  since: number
}

const pairId = (x: string, y: string) => [x, y].sort().join("|")

async function linksFor(accountId: string, r: RedisLike = getRedis()): Promise<FriendRow[]> {
  const all = await tableAll<FriendRow>(FRIENDS_TABLE, r)
  return all.filter((f) => f.a === accountId || f.b === accountId)
}

async function entryFor(accountId: string, r: RedisLike): Promise<FriendEntry> {
  const [account, meta] = await Promise.all([getAccount(accountId, r), cityMeta(accountId, r)])
  return {
    accountId,
    username: account?.username ?? accountId,
    since: "",
    cityId: meta?.id ?? null,
    level: meta?.level ?? 1,
    population: meta?.population ?? 0,
    lastActiveAt: meta?.lastSettledAt ?? null,
  }
}

/** True when `a` and `b` share an accepted friend link. */
export async function areFriends(a: string, b: string, r: RedisLike = getRedis()): Promise<boolean> {
  return (await linksFor(a, r)).some(
    (f) => f.status === "accepted" && ((f.a === a && f.b === b) || (f.a === b && f.b === a)),
  )
}

export async function listFriends(accountId: string): Promise<FriendList> {
  const r = getRedis()
  const rows = await linksFor(accountId, r)
  const out: FriendList = { friends: [], incoming: [], outgoing: [] }
  for (const f of rows) {
    const other = f.a === accountId ? f.b : f.a
    const e = await entryFor(other, r)
    const entry: FriendEntry = { ...e, since: new Date(f.since).toISOString() }
    if (f.status === "accepted") out.friends.push(entry)
    else (f.a === accountId ? out.outgoing : out.incoming).push(entry)
  }
  return out
}

/** Resolves a username to an Account id (case-insensitive), or null. */
export async function findAccountByUsername(username: string): Promise<string | null> {
  const r = getRedis()
  const metas = await allCityMeta(r)
  const wanted = username.trim().toLowerCase()
  for (const m of metas) {
    if ((m.username ?? "").toLowerCase() === wanted) return m.accountId
  }
  return null
}

export const SEARCH_MIN_CHARS = 2
export const SEARCH_MAX_RESULTS = 20
export interface AccountSearchResult {
  readonly accountId: string
  readonly username: string
  readonly level: number
}

/** Case-insensitive substring match on username; empty for queries under 2 characters. Excludes the caller. */
export async function searchAccounts(
  query_: string,
  limit: number = SEARCH_MAX_RESULTS,
  excludeAccountId?: string,
): Promise<AccountSearchResult[]> {
  const q = query_.trim().toLowerCase()
  if (q.length < SEARCH_MIN_CHARS) return []
  const cap = Math.max(0, Math.min(SEARCH_MAX_RESULTS, Math.floor(limit)))
  const metas = await allCityMeta()
  return metas
    .filter((m) => m.accountId !== excludeAccountId && (m.username ?? "").toLowerCase().includes(q))
    .sort((a, b) => {
      const au = (a.username ?? "").toLowerCase()
      const bu = (b.username ?? "").toLowerCase()
      return (au === q ? -1 : bu === q ? 1 : au < bu ? -1 : 1)
    })
    .slice(0, cap)
    .map((m) => ({ accountId: m.accountId, username: m.username, level: m.level }))
}

async function countBy(accountId: string, status: string, r: RedisLike): Promise<number> {
  return (await linksFor(accountId, r)).filter((f) => f.status === status && f.a === accountId).length
}

export async function sendFriendRequest(accountId: string, targetId: string): Promise<FriendOutcome> {
  if (accountId === targetId) return fail(ERROR_CODES.invalidRequest, { accountId: "self" })
  const r = getRedis()
  const target = await getAccount(targetId, r)
  if (!target) return fail(ERROR_CODES.invalidRequest, { accountId: "unknown" })
  const id = pairId(accountId, targetId)
  const existing = await docGet<FriendRow>(FRIENDS_TABLE, id, r)
  if (existing) return fail(ERROR_CODES.invalidRequest, { accountId: "duplicate" })
  const [accepted, pending] = await Promise.all([countBy(accountId, "accepted", r), countBy(accountId, "pending", r)])
  if (accepted >= FRIEND_LIMIT || pending >= PENDING_SENT_LIMIT) return fail(ERROR_CODES.limitExceeded)
  await docSet(FRIENDS_TABLE, id, { id, a: accountId, b: targetId, status: "pending", since: Date.now() } satisfies FriendRow, r)
  return { ok: true }
}

/** `accountId` accepts the pending request sent by `senderId`. */
export async function acceptFriendRequest(accountId: string, senderId: string): Promise<FriendOutcome> {
  const r = getRedis()
  const id = pairId(accountId, senderId)
  const row = await docGet<FriendRow>(FRIENDS_TABLE, id, r)
  if (!row || row.status !== "pending" || row.b !== accountId) return fail(ERROR_CODES.notFound)
  const [mine, theirs] = await Promise.all([countBy(accountId, "accepted", r), countBy(senderId, "accepted", r)])
  if (mine >= FRIEND_LIMIT || theirs >= FRIEND_LIMIT) return fail(ERROR_CODES.limitExceeded)
  row.status = "accepted"
  await docSet(FRIENDS_TABLE, id, row, r)
  return { ok: true }
}

/** Removes the link (or pending request) in both directions. */
export async function removeFriendLink(accountId: string, otherId: string): Promise<FriendOutcome> {
  const r = getRedis()
  const id = pairId(accountId, otherId)
  const row = await docGet<FriendRow>(FRIENDS_TABLE, id, r)
  if (!row) return fail(ERROR_CODES.notFound)
  await r.del(`doc:${FRIENDS_TABLE}:${id}`)
  return { ok: true }
}
