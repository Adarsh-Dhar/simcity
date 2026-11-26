import { z } from "zod"
import { checkCsrf } from "@/lib/server/auth"
import { withDatabaseGuard } from "@/lib/server/availability"
import { listClubMessages, sendClubMessage, type ChatFailure } from "@/lib/server/clubChat"
import { errorResponse, logRejection, okResponse, withAuth, withValidation, type RequestContext } from "@/lib/server/http"
import { ERROR_CODES } from "@/lib/shared/errorCodes"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const SendSchema = z.object({ text: z.string().max(5000) }).strict()

function failureResponse(ctx: RequestContext, f: ChatFailure): Response {
  logRejection(ctx.requestId, ctx.accountId, f.error)
  if (f.error === ERROR_CODES.rateLimited) {
    return errorResponse(429, f.error, undefined, { "Retry-After": String(Math.max(1, f.retryAfterSeconds ?? 1)) })
  }
  const status = f.error === ERROR_CODES.forbidden ? 403 : 400
  return errorResponse(status, f.error, f.fields)
}

/** GET /api/clubs/chat[?since=<cursor>]: own-Club history (latest 100, oldest first) or messages after the cursor. */
export const GET = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    const since = new URL(req.url).searchParams.get("since") ?? undefined
    const r = await listClubMessages(ctx.accountId, since)
    if (!r.ok) return failureResponse(ctx, r)
    return okResponse({ messages: r.messages }, { headers: { "Cache-Control": "no-store" } })
  }),
)

/** POST /api/clubs/chat: `{text}` sends a message to the caller's Club (Req 29.7-29.10, 29.17). */
export const POST = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    if (!checkCsrf(req)) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    return withValidation(SendSchema, async (_req, body) => {
      const r = await sendClubMessage(ctx.accountId, body.text)
      if (!r.ok) return failureResponse(ctx, r)
      return okResponse({ message: r.message })
    })(req, ctx)
  }),
)
