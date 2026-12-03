import { docGet, docSet, getRedis, type RedisLike } from "./db"

/**
 * Design_Challenge track claims storage (Redis). One document per account:
 * `doc:designclaims:{accountId}` -> { [rewardId]: claimedAtMs }.
 */

const TABLE = "designclaims"

type Claims = Record<string, number>

export async function listDesignClaims(accountId: string, r: RedisLike = getRedis()): Promise<{ rewardId: string; claimedAt: number }[]> {
  const claims = (await docGet<Claims>(TABLE, accountId, r)) ?? {}
  return Object.entries(claims)
    .map(([rewardId, claimedAt]) => ({ rewardId, claimedAt }))
    .sort((a, b) => a.claimedAt - b.claimedAt || a.rewardId.localeCompare(b.rewardId))
}

export async function hasDesignClaim(accountId: string, rewardId: string, r: RedisLike = getRedis()): Promise<boolean> {
  const claims = (await docGet<Claims>(TABLE, accountId, r)) ?? {}
  return rewardId in claims
}

export async function addDesignClaim(accountId: string, rewardId: string, at: number = Date.now(), r: RedisLike = getRedis()): Promise<void> {
  const claims = { ...((await docGet<Claims>(TABLE, accountId, r)) ?? {}) }
  if (!(rewardId in claims)) {
    claims[rewardId] = at
    await docSet(TABLE, accountId, claims, r)
  }
}

/** Reward ids in claim order (used by the action pipeline). */
export async function claimedRewardIds(accountId: string, r: RedisLike = getRedis()): Promise<string[]> {
  return (await listDesignClaims(accountId, r)).map((c) => c.rewardId)
}
