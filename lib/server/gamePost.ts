import { context, reddit } from "@devvit/web/server"
import { docGet, docSet, getRedis, type RedisLike } from "./db"

/**
 * The permanent game post. Exactly one per installation: the post id is stored in Redis and a
 * counter acts as a lock, so a double-clicked menu item or a re-fired install trigger can't
 * create duplicates.
 */

const TABLE = "meta"
const ID = "gamePost"
const LOCK_KEY = "key:gamepost:lock"

export interface GamePostRecord {
  postId: string
  createdAt: number
}

export const GAME_POST_TITLE = "🏙️ Build Our City — Play Together"

export async function getGamePost(r: RedisLike = getRedis()): Promise<GamePostRecord | undefined> {
  return docGet<GamePostRecord>(TABLE, ID, r)
}

export type EnsureGamePostResult =
  | { created: true; postId: string }
  | { created: false; postId: string }
  | { created: false; postId: null; reason: "in_progress" | "no_subreddit" }

/** Creates (and pins) the game post if none exists. Safe to call repeatedly and concurrently. */
export async function ensureGamePost(r: RedisLike = getRedis()): Promise<EnsureGamePostResult> {
  const existing = await getGamePost(r)
  if (existing) return { created: false, postId: existing.postId }

  const subredditName = context.subredditName
  if (!subredditName) return { created: false, postId: null, reason: "no_subreddit" }

  // First caller gets 1 and proceeds; everyone else sees "in progress".
  if ((await r.incrBy(LOCK_KEY, 1)) !== 1) return { created: false, postId: null, reason: "in_progress" }
  try {
    const post = await reddit.submitCustomPost({
      subredditName,
      title: GAME_POST_TITLE,
      entry: "default",
      textFallback: { text: "Every member helps build one shared city. Open this post in the Reddit app or on new Reddit to play." },
    })
    await docSet(TABLE, ID, { postId: post.id, createdAt: Date.now() } satisfies GamePostRecord, r)
    try {
      await post.sticky()
    } catch (e) {
      console.warn("Could not pin the game post (needs moderator permission):", e)
    }
    return { created: true, postId: post.id }
  } catch (e) {
    await r.del(LOCK_KEY) // allow a retry after a failure
    throw e
  }
}
