import { randomUUID } from "node:crypto"
import { CLUB_NAME_MAX, CLUB_NAME_MIN } from "../game/clubs"
import { ERROR_CODES, type ErrorCode } from "../shared/errorCodes"
import { docGet, docSet, getRedis, tableAll, tablePut, type RedisLike } from "./db"
import { getAccount } from "./accounts"

/** Clubs (Redis port): one club doc per club, membership in `tbl:club_members`. */

export interface ClubMemberView {
  accountId: string
  username: string
  role: "owner" | "officer" | "member"
  joinedAt: number
}

export interface ClubView {
  id: string
  name: string
  open: boolean
  ownerId: string
  members: ClubMemberView[]
  memberCount: number
}

export type ClubFailure = { ok: false; error: ErrorCode; fields?: Record<string, string> }
export type ClubOutcome<T = object> = ({ ok: true } & T) | ClubFailure

const CLUBS_TABLE = "clubs"
const MEMBERS_TABLE = "club_members"

interface ClubRow {
  id: string
  name: string
  open: boolean
  ownerId: string
  createdAt: number
}

interface MemberRow {
  id: string
  clubId: string
  accountId: string
  role: "owner" | "officer" | "member"
  joinedAt: number
}

async function loadClub(clubId: string, r: RedisLike = getRedis()): Promise<ClubRow | undefined> {
  return docGet<ClubRow>(CLUBS_TABLE, clubId, r)
}

async function membersOf(clubId: string, r: RedisLike = getRedis()): Promise<MemberRow[]> {
  return (await tableAll<MemberRow>(MEMBERS_TABLE, r)).filter((m) => m.clubId === clubId)
}

async function viewOf(club: ClubRow, r: RedisLike): Promise<ClubView> {
  const members = await membersOf(club.id, r)
  const views: ClubMemberView[] = []
  for (const m of members.sort((a, b) => a.joinedAt - b.joinedAt)) {
    const account = await getAccount(m.accountId, r)
    views.push({ accountId: m.accountId, username: account?.username ?? m.accountId, role: m.role, joinedAt: m.joinedAt })
  }
  return { id: club.id, name: club.name, open: club.open, ownerId: club.ownerId, members: views, memberCount: views.length }
}

const fail = (error: ClubFailure["error"], fields?: Record<string, string>): ClubFailure => ({ ok: false, error, fields })

function validName(raw: string): string | null {
  const name = raw.trim()
  return name.length >= CLUB_NAME_MIN && name.length <= CLUB_NAME_MAX ? name : null
}

export async function createClub(accountId: string, rawName: string, open = true): Promise<ClubOutcome<{ club: ClubView }>> {
  const r = getRedis()
  const name = validName(rawName)
  if (!name) return fail(ERROR_CODES.invalidRequest, { name: "invalid" })
  const existing = (await tableAll<MemberRow>(MEMBERS_TABLE, r)).find((m) => m.accountId === accountId)
  if (existing) return fail(ERROR_CODES.invalidRequest, { club: "already_in_club" })
  const club: ClubRow = { id: randomUUID(), name, open, ownerId: accountId, createdAt: Date.now() }
  const member: MemberRow = { id: `${club.id}:${accountId}`, clubId: club.id, accountId, role: "owner", joinedAt: Date.now() }
  await docSet(CLUBS_TABLE, club.id, club, r)
  await docSet(MEMBERS_TABLE, member.id, member, r)
  return { ok: true, club: await viewOf(club, r) }
}

export async function joinClub(accountId: string, clubId: string): Promise<ClubOutcome<{ club: ClubView }>> {
  const r = getRedis()
  const club = await loadClub(clubId, r)
  if (!club) return fail(ERROR_CODES.notFound)
  if (!club.open) return fail(ERROR_CODES.invalidRequest, { club: "invite_only" })
  const existing = (await tableAll<MemberRow>(MEMBERS_TABLE, r)).find((m) => m.accountId === accountId)
  if (existing) return fail(ERROR_CODES.invalidRequest, { club: "already_in_club" })
  await docSet(MEMBERS_TABLE, `${clubId}:${accountId}`, { id: `${clubId}:${accountId}`, clubId, accountId, role: "member", joinedAt: Date.now() } satisfies MemberRow, r)
  return { ok: true, club: await viewOf(club, r) }
}

export async function inviteToClub(accountId: string, targetId: string): Promise<ClubOutcome> {
  const r = getRedis()
  const mine = (await tableAll<MemberRow>(MEMBERS_TABLE, r)).find((m) => m.accountId === accountId)
  const club = mine ? await loadClub(mine.clubId, r) : undefined
  if (!club) return fail(ERROR_CODES.notFound)
  const member = await getAccount(targetId, r)
  if (!member) return fail(ERROR_CODES.notFound)
  const already = (await membersOf(club.id, r)).some((m) => m.accountId === targetId)
  if (!already) {
    await docSet(MEMBERS_TABLE, `${club.id}:${targetId}`, { id: `${club.id}:${targetId}`, clubId: club.id, accountId: targetId, role: "member", joinedAt: Date.now() } satisfies MemberRow, r)
  }
  return { ok: true }
}

export async function leaveClub(accountId: string): Promise<ClubOutcome> {
  const r = getRedis()
  const mine = (await tableAll<MemberRow>(MEMBERS_TABLE, r)).find((m) => m.accountId === accountId)
  if (!mine) return fail(ERROR_CODES.notFound)
  const club = await loadClub(mine.clubId, r)
  if (club?.ownerId === accountId) return fail(ERROR_CODES.invalidRequest, { club: "transfer_ownership_first" })
  await r.del(`doc:${MEMBERS_TABLE}:${mine.id}`)
  return { ok: true }
}

export async function removeClubMember(accountId: string, targetId: string): Promise<ClubOutcome> {
  const r = getRedis()
  const mine = (await tableAll<MemberRow>(MEMBERS_TABLE, r)).find((m) => m.accountId === accountId)
  const club = mine ? await loadClub(mine.clubId, r) : undefined
  if (!club || (club.ownerId !== accountId && mine?.role !== "officer")) return fail(ERROR_CODES.notFound)
  const target = (await membersOf(club.id, r)).find((m) => m.accountId === targetId)
  if (!target || target.role === "owner") return fail(ERROR_CODES.notFound)
  await r.del(`doc:${MEMBERS_TABLE}:${target.id}`)
  return { ok: true }
}

export async function transferClubOwnership(accountId: string, targetId: string): Promise<ClubOutcome> {
  const r = getRedis()
  const mine = (await tableAll<MemberRow>(MEMBERS_TABLE, r)).find((m) => m.accountId === accountId)
  const club = mine ? await loadClub(mine.clubId, r) : undefined
  if (!club || club.ownerId !== accountId) return fail(ERROR_CODES.notFound)
  const target = (await membersOf(club.id, r)).find((m) => m.accountId === targetId)
  if (!target) return fail(ERROR_CODES.notFound)
  club.ownerId = targetId
  target.role = "owner"
  mine!.role = "member"
  await docSet(CLUBS_TABLE, club.id, club, r)
  await docSet(MEMBERS_TABLE, target.id, target, r)
  await docSet(MEMBERS_TABLE, mine!.id, mine!, r)
  return { ok: true }
}

export async function setClubMemberRole(accountId: string, targetId: string, role: "officer" | "member"): Promise<ClubOutcome> {
  const r = getRedis()
  const mine = (await tableAll<MemberRow>(MEMBERS_TABLE, r)).find((m) => m.accountId === accountId)
  const club = mine ? await loadClub(mine.clubId, r) : undefined
  if (!club || club.ownerId !== accountId) return fail(ERROR_CODES.notFound)
  const target = (await membersOf(club.id, r)).find((m) => m.accountId === targetId && m.role !== "owner")
  if (!target) return fail(ERROR_CODES.notFound)
  target.role = role
  await docSet(MEMBERS_TABLE, target.id, target, r)
  return { ok: true }
}

export async function getOwnClub(accountId: string): Promise<ClubView | null> {
  const r = getRedis()
  const mine = (await tableAll<MemberRow>(MEMBERS_TABLE, r)).find((m) => m.accountId === accountId)
  if (!mine) return null
  const club = await loadClub(mine.clubId, r)
  return club ? viewOf(club, r) : null
}

export async function listJoinableClubs(accountId: string, limit = 50): Promise<ClubView[]> {
  const r = getRedis()
  const clubs = await tableAll<ClubRow>(CLUBS_TABLE, r)
  const mine = (await tableAll<MemberRow>(MEMBERS_TABLE, r)).find((m) => m.accountId === accountId)
  return (await Promise.all(clubs.filter((c) => c.open && c.id !== mine?.clubId).slice(0, limit).map((c) => viewOf(c, r))))
}
