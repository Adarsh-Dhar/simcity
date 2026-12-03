import { cleanCaption, emptyReactionCounts, FOLLOW_LIMIT, isReactionKind, SHOWCASE_LIST_LIMIT, type ReactionCounts, type ReactionKind } from "../game/social"
import { ERROR_CODES } from "../shared/errorCodes"
import { allCityMeta, cityMeta } from "./cities"
import { docGet, docSet, getRedis, tableAll, type RedisLike } from "./db"
import { getAccount } from "./accounts"

/** Following mayors, reactions to cities and the city showcase (Redis port). */

type SocialError = typeof ERROR_CODES.invalidRequest | typeof ERROR_CODES.notFound | typeof ERROR_CODES.limitExceeded
type Fail = { ok: false; error: SocialError }
const fail = (error: SocialError): Fail => ({ ok: false, error })

const FOLLOWS_TABLE = "follows"
const REACTIONS_TABLE = "city_reactions"
const SHOWCASES_TABLE = "city_showcases"

interface FollowRow { id: string; follower: string; followee: string }
interface ReactionRow { id: string; cityId: string; accountId: string; kind: ReactionKind }
interface ShowcaseRow { accountId: string; caption: string; publishedAt: number }

const reactionId = (cityId: string, accountId: string) => `${cityId}:${accountId}`

async function countsFor(cityId: string, r: RedisLike): Promise<ReactionCounts> {
  const all = await tableAll<ReactionRow>(REACTIONS_TABLE, r)
  const counts = emptyReactionCounts()
  for (const row of all) if (row.cityId === cityId && isReactionKind(row.kind)) counts[row.kind]++
  return counts
}

async function ownerOfCity(cityId: string, r: RedisLike): Promise<string | null> {
  const metas = await allCityMeta(r)
  return metas.find((m) => m.id === cityId)?.accountId ?? null
}

export interface CitySocial {
  cityId: string
  ownerId: string
  reactions: ReactionCounts
  ownReaction: ReactionKind | null
  following: boolean
  followers: number
  showcased: boolean
}

export async function getCitySocial(cityId: string, viewerId: string): Promise<({ ok: true } & CitySocial) | Fail> {
  const r = getRedis()
  const ownerId = await ownerOfCity(cityId, r)
  if (!ownerId) return fail(ERROR_CODES.notFound)
  const [reactions, own, follows, showcase] = await Promise.all([
    countsFor(cityId, r),
    docGet<ReactionRow>(REACTIONS_TABLE, reactionId(cityId, viewerId), r),
    tableAll<FollowRow>(FOLLOWS_TABLE, r),
    docGet<ShowcaseRow>(SHOWCASES_TABLE, ownerId, r),
  ])
  return {
    ok: true,
    cityId,
    ownerId,
    reactions,
    ownReaction: own && isReactionKind(own.kind) ? own.kind : null,
    following: follows.some((f) => f.follower === viewerId && f.followee === ownerId),
    followers: follows.filter((f) => f.followee === ownerId).length,
    showcased: showcase !== undefined,
  }
}

/** Follow or unfollow a mayor. Idempotent. */
export async function setFollow(accountId: string, targetId: string, follow: boolean): Promise<{ ok: true; following: boolean } | Fail> {
  if (accountId === targetId) return fail(ERROR_CODES.invalidRequest)
  const r = getRedis()
  const target = await getAccount(targetId, r)
  if (!target) return fail(ERROR_CODES.notFound)
  const id = `${accountId}:${targetId}`
  const follows = await tableAll<FollowRow>(FOLLOWS_TABLE, r)
  const existing = follows.find((f) => f.id === id)
  if (!follow) {
    if (existing) await r.hDel(`tbl:${FOLLOWS_TABLE}`, [id])
    return { ok: true, following: false }
  }
  if (!existing) {
    if (follows.filter((f) => f.follower === accountId).length >= FOLLOW_LIMIT) return fail(ERROR_CODES.limitExceeded)
    await docSet(FOLLOWS_TABLE, id, { id, follower: accountId, followee: targetId } satisfies FollowRow, r)
  }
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
  const r = getRedis()
  const follows = await tableAll<FollowRow>(FOLLOWS_TABLE, r)
  const metas = await allCityMeta(r)
  const out: FollowedMayor[] = []
  for (const f of follows.filter((x) => x.follower === accountId)) {
    const account = await getAccount(f.followee, r)
    const meta = metas.find((m) => m.accountId === f.followee)
    out.push({
      accountId: f.followee,
      username: account?.username ?? f.followee,
      cityId: meta?.id ?? null,
      level: meta?.level ?? 1,
      population: meta?.population ?? 0,
    })
  }
  return out.sort((a, b) => a.username.localeCompare(b.username))
}

/** Set (or with `kind` null, remove) the caller's one reaction to a city. */
export async function setReaction(accountId: string, cityId: string, kind: ReactionKind | null): Promise<({ ok: true; reactions: ReactionCounts; ownReaction: ReactionKind | null }) | Fail> {
  const r = getRedis()
  const ownerId = await ownerOfCity(cityId, r)
  if (!ownerId) return fail(ERROR_CODES.notFound)
  if (ownerId === accountId) return fail(ERROR_CODES.invalidRequest)
  const id = reactionId(cityId, accountId)
  if (kind === null) {
    await r.del(`doc:${REACTIONS_TABLE}:${id}`)
  } else {
    await docSet(REACTIONS_TABLE, id, { id, cityId, accountId, kind } satisfies ReactionRow, r)
  }
  return { ok: true, reactions: await countsFor(cityId, r), ownReaction: kind }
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
  const r = getRedis()
  const meta = await cityMeta(accountId, r)
  if (!meta) return fail(ERROR_CODES.notFound)
  if (!publish) {
    await r.del(`doc:${SHOWCASES_TABLE}:${accountId}`)
    return { ok: true, published: false }
  }
  await docSet(SHOWCASES_TABLE, accountId, { accountId, caption: cleanCaption(caption), publishedAt: Date.now() } satisfies ShowcaseRow, r)
  return { ok: true, published: true }
}

/** Published showcases, most-reacted first. `scope` "region" is a no-op (single region). */
export async function listShowcases(accountId: string, _scope: "region" | "all"): Promise<ShowcaseEntry[]> {
  const r = getRedis()
  const showcases = await tableAll<ShowcaseRow>(SHOWCASES_TABLE, r)
  const metas = await allCityMeta(r)
  const reactions = await tableAll<ReactionRow>(REACTIONS_TABLE, r)
  const entries: ShowcaseEntry[] = []
  for (const s of showcases) {
    const meta = metas.find((m) => m.accountId === s.accountId)
    if (!meta) continue
    const account = await getAccount(s.accountId, r)
    entries.push({
      accountId: s.accountId,
      cityId: meta.id,
      ownerName: account?.username ?? s.accountId,
      caption: s.caption,
      level: meta.level,
      population: meta.population,
      reactions: reactions.filter((x) => x.cityId === meta.id).length,
      publishedAt: s.publishedAt,
    })
  }
  return entries.sort((a, b) => b.reactions - a.reactions || b.publishedAt - a.publishedAt).slice(0, SHOWCASE_LIST_LIMIT)
}
