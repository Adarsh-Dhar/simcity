import { z } from "zod"
import { passwordSchema } from "@/lib/server/accounts"
import { hashPassword, hashSessionToken, passwordAlgo, readSessionToken, verifyPassword, withCsrf } from "@/lib/server/auth"
import { withDatabaseGuard } from "@/lib/server/availability"
import { withTransaction } from "@/lib/server/db"
import { errorResponse, logRejection, okResponse, withAuth, withValidation } from "@/lib/server/http"
import { ERROR_CODES } from "@/lib/shared/errorCodes"

export const runtime = "nodejs"

const bodySchema = z.object({ currentPassword: z.string().max(1024), newPassword: z.string() })

const validated = withValidation(bodySchema, async (req, body, ctx) => {
  if (!passwordSchema.safeParse(body.newPassword).success) {
    logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.invalidPassword)
    return errorResponse(400, ERROR_CODES.invalidPassword)
  }
  const token = readSessionToken(req)
  const newHash = await hashPassword(body.newPassword)
  const changed = await withTransaction(async (client) => {
    const row = await client.query<{ password_hash: string }>(
      "SELECT password_hash FROM accounts WHERE id = $1 FOR UPDATE",
      [ctx.accountId],
    )
    const current = row.rows[0]
    if (!current || !(await verifyPassword(body.currentPassword, current.password_hash))) return false
    await client.query("UPDATE accounts SET password_hash = $1, password_algo = $2 WHERE id = $3", [
      newHash,
      passwordAlgo(newHash),
      ctx.accountId,
    ])
    // Keep only the Session that made this request (Req 6.7).
    await client.query("DELETE FROM sessions WHERE account_id = $1 AND token_hash <> $2", [
      ctx.accountId,
      token ? hashSessionToken(token) : "",
    ])
    return true
  })
  if (!changed) {
    logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.invalidCredentials)
    return errorResponse(401, ERROR_CODES.invalidCredentials)
  }
  return okResponse({})
})

export const POST = withDatabaseGuard(withCsrf(withAuth((req, ctx) => validated(req, ctx))))
