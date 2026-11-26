import { clearSessionCookie, deleteSession, readSessionToken, withCsrf } from "@/lib/server/auth"
import { withDatabaseGuard } from "@/lib/server/availability"
import { okResponse, withAuth } from "@/lib/server/http"

export const runtime = "nodejs"

export const POST = withDatabaseGuard(
  withCsrf(
    withAuth(async (req) => {
      const token = readSessionToken(req)
      if (token) await deleteSession(token)
      return okResponse({}, { headers: { "Set-Cookie": clearSessionCookie() } })
    }),
  ),
)
