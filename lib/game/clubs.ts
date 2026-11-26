/**
 * Pure Club membership rules (Req 29.1-29.6, 29.11-29.15, 29.18).
 *
 * `applyClubOperation` is a reducer over a whole world of Clubs; the server
 * (lib/server/clubs.ts) applies the same primitives to database rows, and
 * Property 26 exercises the reducer directly.
 */

export const CLUB_NAME_MIN = 3
export const CLUB_NAME_MAX = 24
export const CLUB_MAX_MEMBERS = 30

export type ClubRole = "owner" | "officer" | "member"
export type ClubRuleError = "invalid_name" | "already_in_club" | "club_full" | "forbidden" | "not_found"

const RANK: Record<ClubRole, number> = { member: 0, officer: 1, owner: 2 }
export const clubRoleRank = (role: ClubRole): number => RANK[role]

export interface ClubMember {
  readonly accountId: string
  readonly role: ClubRole
  /** Join time in epoch ms; service length is the time since this. */
  readonly joinedAt: number
}
export interface Club {
  readonly id: string
  readonly name: string
  readonly open: boolean
  readonly members: readonly ClubMember[]
  readonly invited: readonly string[]
}
export interface ClubWorld {
  readonly clubs: readonly Club[]
}
export const EMPTY_CLUB_WORLD: ClubWorld = { clubs: [] }

/** Name length in characters (code points) after trimming, 3 to 24 (Req 29.1, 29.2). */
export function isValidClubName(name: string): boolean {
  const n = [...name.trim()].length
  return n >= CLUB_NAME_MIN && n <= CLUB_NAME_MAX
}

/** Req 29.5, 29.6. `already_in_club` is checked by the caller since it needs world context. */
export function checkJoin(club: Pick<Club, "open" | "members" | "invited">, accountId: string): "club_full" | "forbidden" | null {
  if (club.members.length >= CLUB_MAX_MEMBERS) return "club_full"
  if (!club.open && !club.invited.includes(accountId)) return "forbidden"
  return null
}

/** Req 29.11, 29.12: the remover must be an officer or owner and strictly outrank the target. */
export function canRemoveMember(actor: ClubRole, target: ClubRole): boolean {
  return actor !== "member" && RANK[actor] > RANK[target]
}

/**
 * Req 29.14: longest-serving officer, else longest-serving member (earliest
 * `joinedAt`; ties broken by accountId for determinism). Null when empty.
 */
export function chooseSuccessor(remaining: readonly ClubMember[]): string | null {
  const pick = (role: ClubRole): ClubMember | undefined =>
    remaining
      .filter((m) => m.role === role)
      .sort((a, b) => a.joinedAt - b.joinedAt || (a.accountId < b.accountId ? -1 : 1))[0]
  return (pick("officer") ?? pick("member"))?.accountId ?? null
}

export type ClubOperation =
  | { type: "create"; accountId: string; clubId: string; name: string; now: number; open?: boolean }
  | { type: "join"; accountId: string; clubId: string; now: number }
  | { type: "invite"; accountId: string; clubId: string; target: string }
  | { type: "leave"; accountId: string }
  | { type: "remove"; accountId: string; target: string }
  | { type: "transfer"; accountId: string; target: string }
  | { type: "promote"; accountId: string; target: string }
  | { type: "demote"; accountId: string; target: string }

export type ClubResult = { ok: true; world: ClubWorld } | { ok: false; error: ClubRuleError }

export const clubOf = (world: ClubWorld, accountId: string): Club | undefined =>
  world.clubs.find((c) => c.members.some((m) => m.accountId === accountId))

const roleIn = (club: Club, accountId: string): ClubRole | undefined => club.members.find((m) => m.accountId === accountId)?.role
const replace = (world: ClubWorld, club: Club): ClubWorld => ({ clubs: world.clubs.map((c) => (c.id === club.id ? club : c)) })
const fail = (error: ClubRuleError): ClubResult => ({ ok: false, error })

/** Removes a member and applies owner succession and empty-club deletion (Req 29.14, 29.15). */
function withoutMember(world: ClubWorld, club: Club, accountId: string): ClubWorld {
  const leaving = club.members.find((m) => m.accountId === accountId)
  const rest = club.members.filter((m) => m.accountId !== accountId)
  if (rest.length === 0) return { clubs: world.clubs.filter((c) => c.id !== club.id) }
  let members = rest
  if (leaving?.role === "owner") {
    const heir = chooseSuccessor(rest)
    members = rest.map((m) => (m.accountId === heir ? { ...m, role: "owner" as const } : m))
  }
  return replace(world, { ...club, members })
}

export function applyClubOperation(world: ClubWorld, op: ClubOperation): ClubResult {
  switch (op.type) {
    case "create": {
      if (clubOf(world, op.accountId)) return fail("already_in_club")
      if (!isValidClubName(op.name)) return fail("invalid_name")
      const name = op.name.trim()
      const club: Club = {
        id: op.clubId,
        name,
        open: op.open ?? true,
        members: [{ accountId: op.accountId, role: "owner", joinedAt: op.now }],
        invited: [],
      }
      return { ok: true, world: { clubs: [...world.clubs, club] } }
    }
    case "join": {
      if (clubOf(world, op.accountId)) return fail("already_in_club")
      const club = world.clubs.find((c) => c.id === op.clubId)
      if (!club) return fail("not_found")
      const err = checkJoin(club, op.accountId)
      if (err) return fail(err)
      const joined: Club = {
        ...club,
        members: [...club.members, { accountId: op.accountId, role: "member", joinedAt: op.now }],
        invited: club.invited.filter((a) => a !== op.accountId),
      }
      return { ok: true, world: replace(world, joined) }
    }
    case "invite": {
      const club = world.clubs.find((c) => c.id === op.clubId)
      if (!club) return fail("not_found")
      const role = roleIn(club, op.accountId)
      if (!role || role === "member") return fail("forbidden")
      if (club.invited.includes(op.target)) return { ok: true, world }
      return { ok: true, world: replace(world, { ...club, invited: [...club.invited, op.target] }) }
    }
    case "leave": {
      const club = clubOf(world, op.accountId)
      if (!club) return fail("not_found")
      return { ok: true, world: withoutMember(world, club, op.accountId) }
    }
    case "remove": {
      const club = clubOf(world, op.accountId)
      if (!club) return fail("forbidden")
      const actor = roleIn(club, op.accountId) as ClubRole
      const target = roleIn(club, op.target)
      if (!target) return fail("not_found")
      if (!canRemoveMember(actor, target)) return fail("forbidden")
      return { ok: true, world: withoutMember(world, club, op.target) }
    }
    case "transfer": {
      const club = clubOf(world, op.accountId)
      if (!club || roleIn(club, op.accountId) !== "owner") return fail("forbidden")
      if (op.target === op.accountId || !roleIn(club, op.target)) return fail("not_found")
      const members = club.members.map((m) =>
        m.accountId === op.target ? { ...m, role: "owner" as const } : m.accountId === op.accountId ? { ...m, role: "officer" as const } : m,
      )
      return { ok: true, world: replace(world, { ...club, members }) }
    }
    case "promote":
    case "demote": {
      const club = clubOf(world, op.accountId)
      if (!club || roleIn(club, op.accountId) !== "owner") return fail("forbidden")
      const target = roleIn(club, op.target)
      if (!target || target === "owner") return fail("not_found")
      const next: ClubRole = op.type === "promote" ? "officer" : "member"
      const members = club.members.map((m) => (m.accountId === op.target ? { ...m, role: next } : m))
      return { ok: true, world: replace(world, { ...club, members }) }
    }
  }
}

/** Req 29.18 invariants: at most one Club per Player, exactly one owner per Club, at most 30 members. */
export function clubInvariantsHold(world: ClubWorld): boolean {
  const seen = new Set<string>()
  for (const club of world.clubs) {
    if (club.members.length === 0 || club.members.length > CLUB_MAX_MEMBERS) return false
    if (club.members.filter((m) => m.role === "owner").length !== 1) return false
    for (const m of club.members) {
      if (seen.has(m.accountId)) return false
      seen.add(m.accountId)
    }
  }
  return true
}
