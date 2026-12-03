import app from "./index"
import { setRedisClient } from "../../lib/server/db"
import { setSessionVerifier } from "../../lib/server/http"
import { createMemoryRedis } from "../../lib/server/memoryRedis"
import { ensureAccount } from "../../lib/server/accounts"

/**
 * Local development entry (`vite build --ssr src/server/dev.ts`).
 *
 * Outside Devvit there is no Reddit session and no Devvit Redis, so this
 * entry swaps in the in-memory Redis and a verifier that trusts an
 * `x-dev-account` header (default `dev-mayor`), seeding the Account and its
 * initial City on first use. Data is lost on restart.
 */

const DEFAULT_ACCOUNT = process.env.DEV_ACCOUNT_ID ?? "dev-mayor"

const ensured = new Set<string>()

async function ensure(accountId: string): Promise<void> {
  if (ensured.has(accountId)) return
  ensured.add(accountId)
  const r = await ensureAccount(accountId)
  if (!r.ok) ensured.delete(accountId)
}

setRedisClient(createMemoryRedis())
setSessionVerifier(async (req) => {
  const accountId = req.headers.get("x-dev-account") ?? DEFAULT_ACCOUNT
  await ensure(accountId)
  return { accountId }
})
void ensure(DEFAULT_ACCOUNT)

export default app
