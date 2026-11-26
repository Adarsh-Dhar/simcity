import { z } from "zod"
import { checkCsrf } from "@/lib/server/auth"
import { withDatabaseGuard } from "@/lib/server/availability"
import { errorResponse, logRejection, okResponse, withAuth, withValidation, type RequestContext } from "@/lib/server/http"
import {
  acceptFriendRequest,
  findAccountByUsername,
  listFriends,
  removeFriendLink,
  sendFriendRequest,
  type FriendFailure,
} from "@/lib/server/friends"
import { ERROR_CODES } from "@/lib/shared/errorCodes"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const PostSchema = z
  .object({
    action: z.enum(["request", "accept"]),
    accountId: z.uuid().optional(),
    username: z.string().min(1).max(64).optional(),
  })
  .strict()
const DeleteSchema = z.object({ accountId: z.uuid() }).strict()

function failureResponse(ctx: RequestContext, f: FriendFailure): Response {
  logRejection(ctx.requestId, ctx.accountId, f.error)
  const status = f.error === ERROR_CODES.notFound ? 404 : 400
  return errorResponse(status, f.error, f.fields)
}

/** GET /api/friends: Friends plus incoming and outgoing pending requests (poll for notifications, Req 20.5). */
export const GET = withDatabaseGuard(
  withAuth(async (_req, ctx) => {
    const list = await listFriends(ctx.accountId)
    return okResponse(list, { headers: { "Cache-Control": "no-store" } })
  }),
)

/** POST /api/friends: `{action:"request"|"accept", accountId | username}` (Req 20.5, 20.6, 20.8, 20.9). */
export const POST = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    if (!checkCsrf(req)) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    return withValidation(PostSchema, async (_req, body) => {
      if ((body.accountId === undefined) === (body.username === undefined)) {
        logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.invalidRequest)
        return errorResponse(400, ERROR_CODES.invalidRequest, { accountId: "required" })
      }
      const targetId = body.accountId ?? (await findAccountByUsername(body.username as string))
      if (!targetId) {
        logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.invalidRequest)
        return errorResponse(400, ERROR_CODES.invalidRequest, { username: "unknown" })
      }
      const r =
        body.action === "request"
          ? await sendFriendRequest(ctx.accountId, targetId)
          : await acceptFriendRequest(ctx.accountId, targetId)
      if (!r.ok) return failureResponse(ctx, r)
      return okResponse({})
    })(req, ctx)
  }),
)

/** DELETE /api/friends: `{accountId}` removes the link in both directions (Req 20.7). */
export const DELETE = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    if (!checkCsrf(req)) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    return withValidation(DeleteSchema, async (_req, body) => {
      const r = await removeFriendLink(ctx.accountId, body.accountId)
      if (!r.ok) return failureResponse(ctx, r)
      return okResponse({})
    })(req, ctx)
  }),
)
