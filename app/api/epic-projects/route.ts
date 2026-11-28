import { getEpicProjects } from "@/lib/server/epicProjects"
import { storeGet } from "@/lib/server/storeHttp"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"
/** GET /api/epic-projects: project catalogue and the city's progress (Req 16.11). */
export const GET = storeGet((accountId) => getEpicProjects(accountId))
