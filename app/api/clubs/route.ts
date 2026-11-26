import { z } from "zod"
import { checkCsrf } from "@/lib/server/auth"
import { withDatabaseGuard } from "@/lib/server/availability"
import {
  createClub,
  getOwnClub,
  inviteToClub,
  joinClub,
  leaveClub,
  listJoinableClubs,
  removeClubMember,
  setClubMemberRole,
  transferClubOwnership,
  type ClubFailure,
  type ClubOutcome,
} from "@/lib/server/clubs"
import { errorResponse, logRejection, okResponse, withAuth, withValidation, type RequestContext } from "@/lib/server/http"
import { ERROR_CODES } from "@/lib/shared/errorCodes"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const PostSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create"), name: z.string().max(200), open: z.boolean().optional() }).strict(),
  z.object({ action: z.literal("join"), clubId: z.uuid() }).strict(),
  z.object({ action: z.literal("invite"), accountId: z.uuid() }).strict(),
  z.object({ action: z.literal("leave") }).strict(),
  z.object({ action: z.literal("transfer"), accountId: z.uuid() }).strict(),
  z.object({ action: z.literal("setRole"), accountId: z.uuid(), role: z.enum(["officer", "member"]) }).strict(),
])
const DeleteSchema = z.object({ accountId: z.uuid() }).strict()

function failureResponse(ctx: RequestContext, f: ClubFailure): Response {
  logRejection(ctx.requestId, ctx.accountId, f.error)
  const status =
    f.error === ERROR_CODES.forbidden
      ? 403
      : f.error === ERROR_CODES.notFound
        ? 404
        : f.error === ERROR_CODES.alreadyInClub || f.error === ERROR_CODES.clubFull || f.error === ERROR_CODES.alreadyExists
          ? 409
          : 400
  return errorResponse(status, f.error, f.fields)
}

function respond(ctx: RequestContext, r: ClubOutcome<object>): Response {
  if (!r.ok) return failureResponse(ctx, r)
  const { ok: _ok, ...rest } = r
  return okResponse(rest)
}

/** GET /api/clubs: the caller's Club (with members) and Clubs it can join. */
export const GET = withDatabaseGuard(
  withAuth(async (_req, ctx) => {
    const club = await getOwnClub(ctx.accountId)
    const joinable = club ? [] : await listJoinableClubs(ctx.accountId)
    return okResponse({ club, joinable }, { headers: { "Cache-Control": "no-store" } })
  }),
)

/** POST /api/clubs: `{action: create|join|invite|leave|transfer|setRole, ...}` (Req 29.1-29.6, 29.13-29.15). */
export const POST = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    if (!checkCsrf(req)) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    return withValidation(PostSchema, async (_req, body) => {
      switch (body.action) {
        case "create":
          return respond(ctx, await createClub(ctx.accountId, body.name, body.open ?? true))
        case "join":
          return respond(ctx, await joinClub(ctx.accountId, body.clubId))
        case "invite":
          return respond(ctx, await inviteToClub(ctx.accountId, body.accountId))
        case "leave":
          return respond(ctx, await leaveClub(ctx.accountId))
        case "transfer":
          return respond(ctx, await transferClubOwnership(ctx.accountId, body.accountId))
        case "setRole":
          return respond(ctx, await setClubMemberRole(ctx.accountId, body.accountId, body.role))
      }
    })(req, ctx)
  }),
)

/** DELETE /api/clubs: `{accountId}` removes a member of lower role (Req 29.11, 29.12). */
export const DELETE = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    if (!checkCsrf(req)) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    return withValidation(DeleteSchema, async (_req, body) => respond(ctx, await removeClubMember(ctx.accountId, body.accountId)))(req, ctx)
  }),
)
