import type { PoolClient } from "pg"
import { FRIEND_LIMIT, PENDING_SENT_LIMIT } from "../game/friends"
import { ERROR_CODES, type ErrorCode } from "../shared/errorCodes"
import { query, withTransaction } from "./db"

/** Friends (Req 20.5-20.9). Pending requests are read by the recipient via polling GET /api/friends. */
export interface FriendEntry {
  readonly accountId: string
  readonly username: string
  readonly since: string
}
export interface FriendList {
  readonly friends: FriendEntry[]
  readonly incoming: FriendEntry[]
  readonly outgoing: FriendEntry[]
}
export type FriendFailure = { ok: false; error: ErrorCode; fields?: Record<string, string> }
export type FriendOutcome = { ok: true } | FriendFailure

const fail = (error: ErrorCode, fields?: Record<string, string>): FriendFailure => ({ ok: false, error, fields })

export async function listFriends(accountId: string): Promise<FriendList> {
  const rows = await query<{ other: string; username: string; status: string; outgoing: boolean; created_at: Date }>(
    `SELECT CASE WHEN f.account_id = $1 THEN f.friend_account_id ELSE f.account_id END AS other,
            a.username, f.status, (f.account_id = $1) AS outgoing, f.created_at
       FROM friends f
       JOIN accounts a ON a.id = CASE WHEN f.account_id = $1 THEN f.friend_account_id ELSE f.account_id END
      WHERE (f.account_id = $1) OR (f.friend_account_id = $1 AND f.status = 'pending')
      ORDER BY f.created_at, a.username`,
    [accountId],
  )
  const out: FriendList = { friends: [], incoming: [], outgoing: [] }
  for (const r of rows.rows) {
    const e = { accountId: r.other, username: r.username, since: r.created_at.toISOString() }
    if (r.status === "accepted") out.friends.push(e)
    else (r.outgoing ? out.outgoing : out.incoming).push(e)
  }
  return out
}

async function lockAccounts(client: PoolClient, ids: string[]): Promise<void> {
  // Sorted to avoid deadlocks between concurrent operations on the same pair.
  for (const id of [...ids].sort()) await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 16))", [id])
}

/** Resolves a username to an Account id (case-insensitive), or null. */
export async function findAccountByUsername(username: string): Promise<string | null> {
  const r = await query<{ id: string }>("SELECT id FROM accounts WHERE lower(username) = lower($1)", [username])
  return r.rows[0]?.id ?? null
}

async function count(client: PoolClient, accountId: string, status: string): Promise<number> {
  const r = await client.query<{ n: number }>(
    "SELECT count(*)::int AS n FROM friends WHERE account_id = $1 AND status = $2",
    [accountId, status],
  )
  return r.rows[0].n
}

export async function sendFriendRequest(accountId: string, targetId: string): Promise<FriendOutcome> {
  if (accountId === targetId) return fail(ERROR_CODES.invalidRequest, { accountId: "self" })
  return withTransaction(async (client) => {
    await lockAccounts(client, [accountId, targetId])
    const exists = await client.query("SELECT 1 FROM accounts WHERE id = $1", [targetId])
    if (exists.rows.length === 0) return fail(ERROR_CODES.invalidRequest, { accountId: "unknown" })
    const dup = await client.query(
      `SELECT 1 FROM friends WHERE (account_id = $1 AND friend_account_id = $2) OR (account_id = $2 AND friend_account_id = $1)`,
      [accountId, targetId],
    )
    if (dup.rows.length > 0) return fail(ERROR_CODES.invalidRequest, { accountId: "duplicate" })
    if ((await count(client, accountId, "accepted")) >= FRIEND_LIMIT || (await count(client, accountId, "pending")) >= PENDING_SENT_LIMIT) {
      return fail(ERROR_CODES.limitExceeded)
    }
    await client.query("INSERT INTO friends (account_id, friend_account_id, status) VALUES ($1, $2, 'pending')", [accountId, targetId])
    return { ok: true } as const
  })
}

/** `accountId` accepts the pending request sent by `senderId`. */
export async function acceptFriendRequest(accountId: string, senderId: string): Promise<FriendOutcome> {
  return withTransaction(async (client) => {
    await lockAccounts(client, [accountId, senderId])
    const p = await client.query(
      "SELECT 1 FROM friends WHERE account_id = $1 AND friend_account_id = $2 AND status = 'pending'",
      [senderId, accountId],
    )
    if (p.rows.length === 0) return fail(ERROR_CODES.notFound)
    if ((await count(client, accountId, "accepted")) >= FRIEND_LIMIT || (await count(client, senderId, "accepted")) >= FRIEND_LIMIT) {
      return fail(ERROR_CODES.limitExceeded)
    }
    await client.query("UPDATE friends SET status = 'accepted' WHERE account_id = $1 AND friend_account_id = $2", [senderId, accountId])
    await client.query(
      "INSERT INTO friends (account_id, friend_account_id, status) VALUES ($1, $2, 'accepted') ON CONFLICT (account_id, friend_account_id) DO UPDATE SET status = 'accepted'",
      [accountId, senderId],
    )
    return { ok: true } as const
  })
}

/** Removes the link (or pending request) in both directions. */
export async function removeFriendLink(accountId: string, otherId: string): Promise<FriendOutcome> {
  return withTransaction(async (client) => {
    await lockAccounts(client, [accountId, otherId])
    const r = await client.query(
      "DELETE FROM friends WHERE (account_id = $1 AND friend_account_id = $2) OR (account_id = $2 AND friend_account_id = $1)",
      [accountId, otherId],
    )
    if ((r.rowCount ?? 0) === 0) return fail(ERROR_CODES.notFound)
    return { ok: true } as const
  })
}
