import { z } from "zod"
import { isDemoIdentifier, isProduction } from "@/lib/server/accounts"
import { loginWithPassword, readSessionToken, sessionCookie, withCsrf } from "@/lib/server/auth"
import { withDatabaseGuard } from "@/lib/server/availability"
import { errorResponse, logRejection, okResponse, withRateLimit, withValidation } from "@/lib/server/http"
import { ERROR_CODES } from "@/lib/shared/errorCodes"

export const runtime = "nodejs"

// `identifier` is a username or an email address; `username` is accepted as an alias.
const bodySchema = z
  .object({
    identifier: z.string().min(1).max(254).optional(),
    username: z.string().min(1).max(254).optional(),
    password: z.string().max(1024),
  })
  .refine((b) => b.identifier !== undefined || b.username !== undefined, { message: "required", path: ["identifier"] })

const handler = withValidation(bodySchema, async (req, body, ctx) => {
  const identifier = (body.identifier ?? body.username) as string
  // Production never signs in as demo_account (Req 4.6): no Session, no data change.
  if (isProduction() && isDemoIdentifier(identifier)) {
    logRejection(ctx.requestId, null, ERROR_CODES.invalidCredentials)
    return errorResponse(401, ERROR_CODES.invalidCredentials)
  }
  const result = await loginWithPassword(identifier, body.password, readSessionToken(req))
  if (!result.ok) {
    logRejection(ctx.requestId, null, result.error)
    if (result.error === ERROR_CODES.rateLimited) {
      return errorResponse(429, result.error, undefined, { "Retry-After": String(result.retryAfterSeconds ?? 900) })
    }
    return errorResponse(401, result.error)
  }
  ctx.accountId = result.accountId
  return okResponse({ accountId: result.accountId }, { headers: { "Set-Cookie": sessionCookie(result.token) } })
})

export const POST = withDatabaseGuard(withCsrf(withRateLimit(handler)))
