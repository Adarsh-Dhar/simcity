import type { CityState } from "../game/types"
import { getRedis, type RedisLike } from "./db"

/**
 * Legacy simulated-trade conversion. On the Devvit port there is no legacy
 * data — every City is created fresh — so this is a no-op kept for the
 * `/api/city` pipeline.
 */

export interface LegacyConversion {
  converted: number
  listingsRemoved: number
}

export async function convertLegacyTradeIn(_client: unknown, _accountId: string, _now: number): Promise<LegacyConversion> {
  return { converted: 0, listingsRemoved: 0 }
}

export async function convertLegacyTrade(accountId: string, _clock: () => number = Date.now, r: RedisLike = getRedis()): Promise<LegacyConversion> {
  void accountId
  void r
  return { converted: 0, listingsRemoved: 0 }
}

export type { CityState }
