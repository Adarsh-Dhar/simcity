import { cleanCaption, emptyReactionCounts, FOLLOW_LIMIT, isReactionKind, SHOWCASE_LIST_LIMIT, type ReactionCounts, type ReactionKind } from "../game/social"
import { ERROR_CODES } from "../shared/errorCodes"
import { query } from "./db"

/** Following mayors, reactions to cities and the city showcase. Every write is validated on the server. */

type SocialError = typeof ERROR_CODES.invalidRequest | typeof ERROR_CODES.notFound | typeof ERROR_CODES.limitExceeded
type Fail = { ok: false; error: SocialError }
const fail = (error: SocialError): Fail => ({ ok: false, error })

export interface CitySocial {
  cityId: string
  ownerId: string
  reactions: ReactionCounts
  /** The viewer's own reaction, or null. */
  ownReaction: ReactionKind | null
  following: boolean
  followers: number
  showcased: boolean
}

async function countsFor(cityId: string): Promise<ReactionCounts> {
  const res = await query<{ kind: string; n: number }>("SELECT kind, count(*)::int AS n FROM city_reactions WHERE city_id = $1 GROUP BY kind", [cityId])
  const counts = emptyReactionCounts()
  for (const r of res.rows) if (isReactionKind(r.kind)) counts[r.kind] = r.n
  return counts
}

export async function getCitySocial(cityId: string, viewerId: string): Promise<({ ok: true } & CitySocial) | Fail> {
  const city = await query<{ account_id: string }>("SELECT account_id FROM cities WHERE id = $1", [cityId])
  const ownerId = city.rows[0]?.account_id
  if (!ownerId) return fail(ERROR_CODES.notFound)
  const [reactions, own, follow, followers, showcase] = await Promise.all([
    countsFor(cityId),
    query<{ kind: string }>("SELECT kind FROM city_reactions WHERE city_id = $1 AND account_id = $2", [cityId, viewerId]),
    query("SELECT 1 FROM follows WHERE follower_account_id = $1 AND followee_account_id = $2", [viewerId, ownerId]),
    query<{ n: number }>("SELECT count(*)::int AS n FROM follows WHERE followee_account_id = $1", [ownerId]),
    query("SELECT 1 FROM city_showcases WHERE account_id = $1", [ownerId]),
  ])
  const ownKind = own.rows[0]?.kind
  return {
    ok: true,
    cityId,
    ownerId,
    reactions,
    ownReaction: isReactionKind(ownKind) ? ownKind : null,
    following: follow.rows.length > 0,
    followers: followers.rows[0]?.n ?? 0,
    showcased: showcase.rows.length > 0,
  }
}

/** Follow or unfollow a mayor. Idempotent: repeating a request changes nothing. */
export async function setFollow(accountId: string, targetId: string, follow: boolean): Promise<{ ok: true; following: boolean } | Fail> {
  if (accountId === targetId) return fail(ERROR_CODES.invalidRequest)
  const exists = await query("SELECT 1 FROM accounts WHERE id = $1", [targetId])
  if (exists.rows.length === 0) return fail(ERROR_CODES.notFound)
  if (!follow) {
    await query("DELETE FROM follows WHERE follower_account_id = $1 AND followee_account_id = $2", [accountId, targetId])
    return { ok: true, following: false }
  }
  const count = await query<{ n: number }>("SELECT count(*)::int AS n FROM follows WHERE follower_account_id = $1", [accountId])
  const already = await query("SELECT 1 FROM follows WHERE follower_account_id = $1 AND followee_account_id = $2", [accountId, targetId])
  if (already.rows.length === 0 && (count.rows[0]?.n ?? 0) >= FOLLOW_LIMIT) return fail(ERROR_CODES.limitExceeded)
  await query(
    "INSERT INTO follows (follower_account_id, followee_account_id) VALUES ($1, $2) ON CONFLICT DO NOTHING",
    [accountId, targetId],
  )
  return { ok: true, following: true }
}

export interface FollowedMayor {
  accountId: string
  username: string
  cityId: string | null
  level: number
  population: number
}

export async function listFollowing(accountId: string): Promise<FollowedMayor[]> {
  const res = await query<{ account_id: string; username: string; city_id: string | null; level: string | null; population: string | null }>(
    `SELECT f.followee_account_id AS account_id, a.username, c.id AS city_id,
            c.state->>'level' AS level, c.state->>'population' AS population
       FROM follows f
       JOIN accounts a ON a.id = f.followee_account_id
       LEFT JOIN cities c ON c.account_id = f.followee_account_id
      WHERE f.follower_account_id = $1
      ORDER BY a.username_lower`,
    [accountId],
  )
  return res.rows.map((r) => ({
    accountId: r.account_id,
    username: r.username,
    cityId: r.city_id,
    level: Math.floor(Number(r.level ?? 1)),
    population: Math.floor(Number(r.population ?? 0)),
  }))
}

/** Set (or with `kind` null, remove) the caller's one reaction to a city. Own city cannot be reacted to. */
export async function setReaction(accountId: string, cityId: string, kind: ReactionKind | null): Promise<({ ok: true; reactions: ReactionCounts; ownReaction: ReactionKind | null }) | Fail> {
  const city = await query<{ account_id: string }>("SELECT account_id FROM cities WHERE id = $1", [cityId])
  const ownerId = city.rows[0]?.account_id
  if (!ownerId) return fail(ERROR_CODES.notFound)
  if (ownerId === accountId) return fail(ERROR_CODES.invalidRequest)
  if (kind === null) {
    await query("DELETE FROM city_reactions WHERE city_id = $1 AND account_id = $2", [cityId, accountId])
  } else {
    await query(
      `INSERT INTO city_reactions (city_id, account_id, kind) VALUES ($1, $2, $3)
       ON CONFLICT (city_id, account_id) DO UPDATE SET kind = EXCLUDED.kind, created_at = now()`,
      [cityId, accountId, kind],
    )
  }
  return { ok: true, reactions: await countsFor(cityId), ownReaction: kind }
}

export interface ShowcaseEntry {
  accountId: string
  cityId: string
  ownerName: string
  caption: string
  level: number
  population: number
  reactions: number
  publishedAt: number
}

export async function setShowcase(accountId: string, publish: boolean, caption: string): Promise<{ ok: true; published: boolean } | Fail> {
  const city = await query("SELECT 1 FROM cities WHERE account_id = $1", [accountId])
  if (city.rows.length === 0) return fail(ERROR_CODES.notFound)
  if (!publish) {
    await query("DELETE FROM city_showcases WHERE account_id = $1", [accountId])
    return { ok: true, published: false }
  }
  await query(
    `INSERT INTO city_showcases (account_id, caption) VALUES ($1, $2)
     ON CONFLICT (account_id) DO UPDATE SET caption = EXCLUDED.caption, published_at = now()`,
    [accountId, cleanCaption(caption)],
  )
  return { ok: true, published: true }
}

/** Published showcases, most-reacted first. `scope` "region" limits the list to the caller's Region. */
export async function listShowcases(accountId: string, scope: "region" | "all"): Promise<ShowcaseEntry[]> {
  const res = await query<{
    account_id: string
    city_id: string
    username: string
    caption: string
    level: string | null
    population: string | null
    reactions: number
    ms: string
  }>(
    `SELECT s.account_id, c.id AS city_id, a.username, s.caption,
            c.state->>'level' AS level, c.state->>'population' AS population,
            (SELECT count(*)::int FROM city_reactions r WHERE r.city_id = c.id) AS reactions,
            floor(extract(epoch FROM s.published_at) * 1000)::text AS ms
       FROM city_showcases s
       JOIN cities c ON c.account_id = s.account_id
       JOIN accounts a ON a.id = s.account_id
      WHERE $1 = 'all' OR c.region_id = (SELECT region_id FROM cities WHERE account_id = $2)
      ORDER BY reactions DESC, s.published_at DESC, s.account_id
      LIMIT $3`,
    [scope, accountId, SHOWCASE_LIST_LIMIT],
  )
  return res.rows.map((r) => ({
    accountId: r.account_id,
    cityId: r.city_id,
    ownerName: r.username,
    caption: r.caption,
    level: Math.floor(Number(r.level ?? 1)),
    population: Math.floor(Number(r.population ?? 0)),
    reactions: r.reactions,
    publishedAt: Number(r.ms),
  }))
}
