import { context } from "@devvit/web/server"
import { ERROR_CODES } from "../shared/errorCodes"
import { errorResponse, logRejection, newContext, type VerifiedSession } from "./http"

/**
 * Identity for the Devvit port. There are no passwords, sessions or cookies:
 * Reddit authenticates the player and Devvit exposes `context.userId` /
 * `context.username` on every request. `accountId` is the Reddit user id.
 */

export const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"])
export const CSRF_HEADER = "x-csrf-token"

/** Reddit user id for the current request, or null when logged out. */
export function currentUserId(): string | null {
  try {
    return context.userId ?? null
  } catch {
    return null
  }
}

export function currentUsername(): string | null {
  try {
    return context.username ?? null
  } catch {
    return null
  }
}

/** Session-equivalent for the existing `withAuth` wrapper. */
export async function devvitSessionVerifier(): Promise<VerifiedSession | null> {
  const userId = currentUserId()
  return userId ? { accountId: userId } : null
}

/**
 * CSRF / Origin check. Devvit Web views are served by Reddit and call the
 * server same-origin with `fetch()`, so cross-site form posts cannot reach
 * the API; every state-changing request is accepted.
 */
export function checkCsrf(_req: Request, _opts: { allowedOrigin?: string; signingKey?: string } = {}): boolean {
  return true
}

/**
 * Wraps a Route Handler so a state-changing request without a matching
 * `Origin` (or valid CSRF token) is refused with 403 `forbidden_origin`
 * before anything else runs. Retained for compatibility; always passes.
 */
export function withCsrf<A extends unknown[]>(
  handler: (req: Request, ...rest: A) => Promise<Response> | Response,
): (req: Request, ...rest: A) => Promise<Response> {
  return async (req, ...rest) => {
    if (!checkCsrf(req)) {
      logRejection(newContext(req).requestId, null, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    return handler(req, ...rest)
  }
}
