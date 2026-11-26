import { z } from "zod"
import { withCsrf } from "@/lib/server/auth"
import { checkRegistrationInput, registerAccount } from "@/lib/server/accounts"
import { withDatabaseGuard } from "@/lib/server/availability"
import { errorResponse, logRejection, okResponse, withRateLimit, withValidation } from "@/lib/server/http"
import { ERROR_CODES } from "@/lib/shared/errorCodes"

export const runtime = "nodejs"

// Shape only; the field rules and their error codes are applied in order by
// `checkRegistrationInput` (Req 5.10).
const bodySchema = z.object({ username: z.string(), email: z.string(), password: z.string() })

const handler = withValidation(bodySchema, async (_req, body, ctx) => {
  const check = checkRegistrationInput(body)
  if (!check.ok) {
    logRejection(ctx.requestId, null, check.error)
    return errorResponse(400, check.error)
  }
  const result = await registerAccount(body.username, body.email, body.password)
  if (!result.ok) {
    logRejection(ctx.requestId, null, result.error)
    if (result.error === "registration_failed") {
      return errorResponse(500, ERROR_CODES.invalidRequest, { _body: "registration_failed" })
    }
    return errorResponse(409, result.error)
  }
  return okResponse({ accountId: result.accountId, username: result.username }, { status: 201 })
})

export const POST = withDatabaseGuard(withCsrf(withRateLimit(handler)))
