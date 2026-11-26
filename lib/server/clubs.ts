import type { PoolClient } from "pg"
import {
  canRemoveMember,
  checkJoin,
  chooseSuccessor,
  CLUB_MAX_MEMBERS,
  isValidClubName,
  type ClubMember,
  type ClubRole,
} from "../game/clubs"
import { ERROR_CODES, type ErrorCode } from "../shared/errorCodes"
import { query, withTransaction } from "./db"
import { sanitizePlayerText } from "./http"

/** Club membership (Req 29.1-29.6, 29.11-29.15). Decisions come from lib/game/clubs.ts; this module persists them. */
export interface ClubMemberView {
  readonly accountId: string
  readonly username: string
  readonly role: ClubRole
  readonly joinedAt: string
}
export interface ClubView {
  readonly id: string
  readonly name: string
  readonly open: boolean
  readonly memberCount: number
  readonly members?: ClubMemberView[]
}
export type ClubFailure = { ok: false; error: ErrorCode; fields?: Record<string, string> }
export type ClubOutcome<T = object> = ({ ok: true } & T) | ClubFailure

const fail = (error: ErrorCode, fields?: Record<string, string>): ClubFailure => ({ ok: false, error, fields })

async function lock(client: PoolClient, key: string): Promise<void> {
  await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 29))", [key])
}

interface MemberRow {
  account_id: string
  role: ClubRole
  joined_at: Date
}
async function loadMembers(client: PoolClient, clubId: string): Promise<ClubMember[]> {
  const r = await client.query<MemberRow>("SELECT account_id, role, joined_at FROM club_members WHERE club_id = $1", [clubId])
  return r.rows.map((m) => ({ accountId: m.account_id, role: m.role, joinedAt: m.joined_at.getTime() }))
}
async function clubIdOf(client: PoolClient, accountId: string): Promise<string | null> {
  const r = await client.query<{ club_id: string }>("SELECT club_id FROM club_members WHERE account_id = $1", [accountId])
  return r.rows[0]?.club_id ?? null
}

/** Locks the Club the account currently belongs to and returns its id and the account's role, or null. */
async function lockOwnClub(client: PoolClient, accountId: string): Promise<{ clubId: string; role: ClubRole } | null> {
  const clubId = await clubIdOf(client, accountId)
  if (!clubId) return null
  await lock(client, `club:${clubId}`)
  const r = await client.query<{ role: ClubRole }>("SELECT role FROM club_members WHERE club_id = $1 AND account_id = $2", [clubId, accountId])
  return r.rows[0] ? { clubId, role: r.rows[0].role } : null
}

/** Creates a Club with the caller as owner and only member (Req 29.1-29.3). */
export async function createClub(accountId: string, rawName: string, open = true): Promise<ClubOutcome<{ club: ClubView }>> {
  if (typeof rawName !== "string" || !isValidClubName(rawName)) return fail(ERROR_CODES.invalidName, { name: "length" })
  const clean = sanitizePlayerText(rawName.trim())
  if (!clean.ok) return fail(ERROR_CODES.invalidName, { name: "invalid" })
  const name = clean.text
  return withTransaction(async (client) => {
    await lock(client, `club-account:${accountId}`)
    await lock(client, `club-name:${name.toLowerCase()}`)
    if (await clubIdOf(client, accountId)) return fail(ERROR_CODES.alreadyInClub)
    const dup = await client.query("SELECT 1 FROM clubs WHERE lower(name) = lower($1)", [name])
    if (dup.rows.length > 0) return fail(ERROR_CODES.alreadyExists, { name: "taken" })
    const c = await client.query<{ id: string }>(
      "INSERT INTO clubs (name, owner_account_id, is_open) VALUES ($1, $2, $3) RETURNING id",
      [name, accountId, open],
    )
    const id = c.rows[0].id
    await client.query("INSERT INTO club_members (club_id, account_id, role) VALUES ($1, $2, 'owner')", [id, accountId])
    return { ok: true, club: { id, name, open, memberCount: 1 } } as const
  })
}

/** Joins an open Club, or a closed one with an invitation, as `member` (Req 29.3, 29.5, 29.6). */
export async function joinClub(accountId: string, clubId: string): Promise<ClubOutcome<{ club: ClubView }>> {
  return withTransaction(async (client) => {
    await lock(client, `club-account:${accountId}`)
    if (await clubIdOf(client, accountId)) return fail(ERROR_CODES.alreadyInClub)
    await lock(client, `club:${clubId}`)
    const c = await client.query<{ name: string; is_open: boolean }>("SELECT name, is_open FROM clubs WHERE id = $1", [clubId])
    if (c.rows.length === 0) return fail(ERROR_CODES.notFound)
    const members = await loadMembers(client, clubId)
    const inv = await client.query("SELECT 1 FROM club_invitations WHERE club_id = $1 AND account_id = $2", [clubId, accountId])
    const err = checkJoin({ open: c.rows[0].is_open, members, invited: inv.rows.length > 0 ? [accountId] : [] }, accountId)
    if (err === "club_full") return fail(ERROR_CODES.clubFull)
    if (err === "forbidden") return fail(ERROR_CODES.forbidden)
    await client.query("INSERT INTO club_members (club_id, account_id, role) VALUES ($1, $2, 'member')", [clubId, accountId])
    await client.query("DELETE FROM club_invitations WHERE club_id = $1 AND account_id = $2", [clubId, accountId])
    return {
      ok: true,
      club: { id: clubId, name: c.rows[0].name, open: c.rows[0].is_open, memberCount: members.length + 1 },
    } as const
  })
}

/** An officer or owner invites an Account so it can join a closed Club (Req 29.5). */
export async function inviteToClub(accountId: string, targetId: string): Promise<ClubOutcome> {
  return withTransaction(async (client) => {
    const own = await lockOwnClub(client, accountId)
    if (!own || own.role === "member") return fail(ERROR_CODES.forbidden)
    const t = await client.query("SELECT 1 FROM accounts WHERE id = $1", [targetId])
    if (t.rows.length === 0) return fail(ERROR_CODES.invalidRequest, { accountId: "unknown" })
    await client.query(
      "INSERT INTO club_invitations (club_id, account_id, invited_by) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING",
      [own.clubId, targetId, accountId],
    )
    return { ok: true } as const
  })
}

async function removeRow(client: PoolClient, clubId: string, accountId: string): Promise<void> {
  const members = await loadMembers(client, clubId)
  const leaving = members.find((m) => m.accountId === accountId)
  const rest = members.filter((m) => m.accountId !== accountId)
  await client.query("DELETE FROM club_members WHERE club_id = $1 AND account_id = $2", [clubId, accountId])
  if (rest.length === 0) {
    // Req 29.15: the last member leaving deletes the Club.
    await client.query("DELETE FROM clubs WHERE id = $1", [clubId])
    return
  }
  if (leaving?.role === "owner") {
    const heir = chooseSuccessor(rest) as string
    await client.query("UPDATE club_members SET role = 'owner' WHERE club_id = $1 AND account_id = $2", [clubId, heir])
    await client.query("UPDATE clubs SET owner_account_id = $2 WHERE id = $1", [clubId, heir])
  }
}

/** The caller leaves; an owner's departure promotes the longest-serving officer, else member (Req 29.14, 29.15). */
export async function leaveClub(accountId: string): Promise<ClubOutcome> {
  return withTransaction(async (client) => {
    const own = await lockOwnClub(client, accountId)
    if (!own) return fail(ERROR_CODES.notFound)
    await removeRow(client, own.clubId, accountId)
    return { ok: true } as const
  })
}

/** Removes a member of strictly lower role (Req 29.11, 29.12). */
export async function removeClubMember(accountId: string, targetId: string): Promise<ClubOutcome> {
  return withTransaction(async (client) => {
    const own = await lockOwnClub(client, accountId)
    if (!own) return fail(ERROR_CODES.forbidden)
    const t = await client.query<{ role: ClubRole }>("SELECT role FROM club_members WHERE club_id = $1 AND account_id = $2", [
      own.clubId,
      targetId,
    ])
    if (t.rows.length === 0) return fail(ERROR_CODES.notFound)
    if (!canRemoveMember(own.role, t.rows[0].role)) return fail(ERROR_CODES.forbidden)
    await removeRow(client, own.clubId, targetId)
    return { ok: true } as const
  })
}

/** The owner hands ownership to another member and becomes officer (Req 29.13). */
export async function transferClubOwnership(accountId: string, targetId: string): Promise<ClubOutcome> {
  return withTransaction(async (client) => {
    const own = await lockOwnClub(client, accountId)
    if (!own || own.role !== "owner") return fail(ERROR_CODES.forbidden)
    if (targetId === accountId) return fail(ERROR_CODES.invalidRequest, { accountId: "self" })
    const t = await client.query("SELECT 1 FROM club_members WHERE club_id = $1 AND account_id = $2", [own.clubId, targetId])
    if (t.rows.length === 0) return fail(ERROR_CODES.notFound)
    await client.query("UPDATE club_members SET role = 'officer' WHERE club_id = $1 AND account_id = $2", [own.clubId, accountId])
    await client.query("UPDATE club_members SET role = 'owner' WHERE club_id = $1 AND account_id = $2", [own.clubId, targetId])
    await client.query("UPDATE clubs SET owner_account_id = $2 WHERE id = $1", [own.clubId, targetId])
    return { ok: true } as const
  })
}

/** The owner sets a member's role to officer or member (Req 29.4). */
export async function setClubMemberRole(accountId: string, targetId: string, role: "officer" | "member"): Promise<ClubOutcome> {
  return withTransaction(async (client) => {
    const own = await lockOwnClub(client, accountId)
    if (!own || own.role !== "owner") return fail(ERROR_CODES.forbidden)
    if (targetId === accountId) return fail(ERROR_CODES.invalidRequest, { accountId: "self" })
    const r = await client.query("UPDATE club_members SET role = $3 WHERE club_id = $1 AND account_id = $2", [own.clubId, targetId, role])
    if ((r.rowCount ?? 0) === 0) return fail(ERROR_CODES.notFound)
    return { ok: true } as const
  })
}

/** The caller's Club with its members, or null. */
export async function getOwnClub(accountId: string): Promise<ClubView | null> {
  const c = await query<{ id: string; name: string; is_open: boolean }>(
    `SELECT c.id, c.name, c.is_open FROM clubs c JOIN club_members m ON m.club_id = c.id WHERE m.account_id = $1`,
    [accountId],
  )
  if (c.rows.length === 0) return null
  const m = await query<{ account_id: string; username: string; role: ClubRole; joined_at: Date }>(
    `SELECT m.account_id, a.username, m.role, m.joined_at FROM club_members m JOIN accounts a ON a.id = m.account_id
      WHERE m.club_id = $1
      ORDER BY CASE m.role WHEN 'owner' THEN 0 WHEN 'officer' THEN 1 ELSE 2 END, m.joined_at, m.account_id`,
    [c.rows[0].id],
  )
  return {
    id: c.rows[0].id,
    name: c.rows[0].name,
    open: c.rows[0].is_open,
    memberCount: m.rows.length,
    members: m.rows.map((r) => ({ accountId: r.account_id, username: r.username, role: r.role, joinedAt: r.joined_at.toISOString() })),
  }
}

/** Open Clubs with room, plus Clubs the account is invited to, for the join list. */
export async function listJoinableClubs(accountId: string, limit = 50): Promise<ClubView[]> {
  const r = await query<{ id: string; name: string; is_open: boolean; n: number }>(
    `SELECT c.id, c.name, c.is_open, (SELECT count(*)::int FROM club_members m WHERE m.club_id = c.id) AS n
       FROM clubs c
      WHERE (c.is_open OR EXISTS (SELECT 1 FROM club_invitations i WHERE i.club_id = c.id AND i.account_id = $1))
        AND (SELECT count(*) FROM club_members m WHERE m.club_id = c.id) < $2
      ORDER BY c.created_at, c.id LIMIT $3`,
    [accountId, CLUB_MAX_MEMBERS, limit],
  )
  return r.rows.map((x) => ({ id: x.id, name: x.name, open: x.is_open, memberCount: x.n }))
}
