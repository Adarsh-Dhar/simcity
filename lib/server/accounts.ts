import { createInitialCity } from "../game/engine"
import { ERROR_CODES } from "../shared/errorCodes"
import { createCity } from "./cities"
import { docGet, docSet, getRedis, type RedisLike } from "./db"
import { currentUsername } from "./auth"
import { currentRegionId } from "./regions"

/**
 * Account provisioning for the Devvit port. There is no registration: the
 * first request from a Reddit user creates their Account record and initial
 * City. `accountId` is the Reddit user id (`t2_...`).
 */

export interface AccountRecord {
  id: string
  username: string
  createdAt: number
}

const ACCOUNT_TABLE = "account"

export async function getAccount(accountId: string, r: RedisLike = getRedis()): Promise<AccountRecord | undefined> {
  return docGet<AccountRecord>(ACCOUNT_TABLE, accountId, r)
}

export async function putAccount(account: AccountRecord, r: RedisLike = getRedis()): Promise<void> {
  await docSet(ACCOUNT_TABLE, account.id, account, r)
}

export type EnsureAccountResult =
  | { ok: true; accountId: string; username: string; cityCreated: boolean }
  | { ok: false; error: typeof ERROR_CODES.notFound }

/**
 * Returns the Account for `accountId`, creating the record and the initial
 * City on first use. Idempotent: concurrent first requests converge on the
 * same City because `createCity` is atomic.
 */
export async function ensureAccount(accountId: string, username?: string | null, r: RedisLike = getRedis()): Promise<EnsureAccountResult> {
  let account = await getAccount(accountId, r)
  if (!account) {
    account = {
      id: accountId,
      username: username ?? currentUsername() ?? accountId,
      createdAt: Date.now(),
    }
    await putAccount(account, r)
  }
  const regionId = await currentRegionId(r)
  const city = await createCity(accountId, createInitialCity(`city-${accountId}`, Date.now()), {
    regionId,
    username: account.username,
    redis: r,
  })
  return { ok: true, accountId, username: account.username, cityCreated: city.ok }
}
