// Pure friend-link logic (Req 20.5-20.9, 20.12). Mirrors the `friends` table:
// one directed row per request, plus a reverse row once accepted.
export const FRIEND_LIMIT = 100
export const PENDING_SENT_LIMIT = 50

export interface FriendEdge {
  readonly from: string
  readonly to: string
}
export interface FriendLinks {
  /** Directed accepted rows. Symmetric by construction. */
  readonly accepted: readonly FriendEdge[]
  /** Directed pending requests (from = sender). */
  readonly pending: readonly FriendEdge[]
}
export type FriendFailure = "invalid_request" | "limit_exceeded" | "not_found"
export type FriendResult = { ok: true; links: FriendLinks } | { ok: false; error: FriendFailure }

export const EMPTY_FRIEND_LINKS: FriendLinks = { accepted: [], pending: [] }

const same = (e: FriendEdge, a: string, b: string): boolean => e.from === a && e.to === b

export function areFriends(links: FriendLinks, a: string, b: string): boolean {
  return links.accepted.some((e) => same(e, a, b))
}
export function friendCount(links: FriendLinks, a: string): number {
  return links.accepted.filter((e) => e.from === a).length
}
export function pendingSentCount(links: FriendLinks, a: string): number {
  return links.pending.filter((e) => e.from === a).length
}

/** `exists` says whether the target Account exists. */
export function requestFriend(links: FriendLinks, from: string, to: string, exists = true): FriendResult {
  if (from === to || !exists) return { ok: false, error: "invalid_request" }
  if (
    areFriends(links, from, to) ||
    links.pending.some((e) => same(e, from, to) || same(e, to, from))
  ) {
    return { ok: false, error: "invalid_request" }
  }
  if (friendCount(links, from) >= FRIEND_LIMIT || pendingSentCount(links, from) >= PENDING_SENT_LIMIT) {
    return { ok: false, error: "limit_exceeded" }
  }
  return { ok: true, links: { ...links, pending: [...links.pending, { from, to }] } }
}

/** `recipient` accepts the request sent by `sender`. */
export function acceptFriend(links: FriendLinks, recipient: string, sender: string): FriendResult {
  if (!links.pending.some((e) => same(e, sender, recipient))) return { ok: false, error: "not_found" }
  if (friendCount(links, recipient) >= FRIEND_LIMIT || friendCount(links, sender) >= FRIEND_LIMIT) {
    return { ok: false, error: "limit_exceeded" }
  }
  return {
    ok: true,
    links: {
      pending: links.pending.filter((e) => !same(e, sender, recipient)),
      accepted: [...links.accepted, { from: sender, to: recipient }, { from: recipient, to: sender }],
    },
  }
}

/** Removes the link (and any pending request) in both directions. */
export function removeFriend(links: FriendLinks, a: string, b: string): FriendResult {
  const keep = (e: FriendEdge) => !(same(e, a, b) || same(e, b, a))
  const accepted = links.accepted.filter(keep)
  const pending = links.pending.filter(keep)
  if (accepted.length === links.accepted.length && pending.length === links.pending.length) {
    return { ok: false, error: "not_found" }
  }
  return { ok: true, links: { accepted, pending } }
}

/** Simoleons credited to both the visitor and the host by the daily gift action (Req 20.10). */
export const GIFT_REWARD_SIMOLEONS = 100
/** The UTC day (YYYY-MM-DD) containing `now`; a gift resets at 00:00:00 UTC (Req 20.10, 20.11). */
export function utcDay(now: number): string {
  return new Date(now).toISOString().slice(0, 10)
}
