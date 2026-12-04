import { ERROR_CODES, type ErrorCode } from "../shared/errorCodes"
import { checkAndIncrement } from "./rateLimit"
import { docGet, docSet, getRedis, tableAll, type RedisLike } from "./db"
import { getOwnClub } from "./clubs"
import { getAccount } from "./accounts"

/** Club chat (Redis port): messages in `tbl:club_chat` rows, capped history. */

export const CHAT_MAX_LENGTH = 280
export const CHAT_HISTORY_LIMIT = 100
export const CHAT_RATE = { limit: 10, windowSeconds: 10 } as const

export interface ClubMessageView {
  id: string
  accountId: string
  username: string
  text: string
  at: number
}

export type ChatFailure = { ok: false; error: ErrorCode; fields?: Record<string, string>; retryAfterSeconds?: number }
export type ChatOutcome<T = object> = ({ ok: true } & T) | ChatFailure

interface ChatRow {
  id: string
  clubId: string
  accountId: string
  text: string
  at: number
}

const CHAT_TABLE = "club_chat"

function cleanText(raw: unknown): string | null {
  if (typeof raw !== "string") return null
  const text = raw.trim()
  if (text.length === 0 || text.length > CHAT_MAX_LENGTH) return null
  return text
}

export async function sendClubMessage(accountId: string, rawText: unknown): Promise<ChatOutcome<{ message: ClubMessageView }>> {
  const r: RedisLike = getRedis()
  const club = await getOwnClub(accountId)
  if (!club) return { ok: false, error: ERROR_CODES.notFound }
  const text = cleanText(rawText)
  if (text === null) return { ok: false, error: ERROR_CODES.invalidRequest, fields: { text: "invalid" } }
  const rate = await checkAndIncrement(`chat:${accountId}`, CHAT_RATE.limit, CHAT_RATE.windowSeconds, r)
  if (!rate.allowed) return { ok: false, error: ERROR_CODES.rateLimited, retryAfterSeconds: rate.retryAfterSeconds }
  const account = await getAccount(accountId, r)
  const row: ChatRow = { id: `${Date.now()}:${Math.random().toString(36).slice(2, 8)}`, clubId: club.id, accountId, text, at: Date.now() }
  await docSet(CHAT_TABLE, row.id, row, r)
  const all = (await tableAll<ChatRow>(CHAT_TABLE, r)).filter((m) => m.clubId === club.id)
  if (all.length > CHAT_HISTORY_LIMIT * 2) {
    const stale = all.sort((a, b) => a.at - b.at).slice(0, all.length - CHAT_HISTORY_LIMIT * 2)
    for (const s of stale) await r.del(`doc:${CHAT_TABLE}:${s.id}`)
  }
  return { ok: true, message: { id: row.id, accountId, username: account?.username ?? accountId, text, at: row.at } }
}

export async function listClubMessages(accountId: string, since?: string): Promise<ChatOutcome<{ messages: ClubMessageView[] }>> {
  const club = await getOwnClub(accountId)
  if (!club) return { ok: false, error: ERROR_CODES.notFound }
  const r = getRedis()
  const sinceMs = since ? Number(since) : 0
  const rows = (await tableAll<ChatRow>(CHAT_TABLE, r))
    .filter((m) => m.clubId === club.id && m.at > (Number.isFinite(sinceMs) ? sinceMs : 0))
    .sort((a, b) => a.at - b.at)
    .slice(-CHAT_HISTORY_LIMIT)
  const messages: ClubMessageView[] = []
  for (const m of rows) {
    const account = await getAccount(m.accountId, r)
    messages.push({ id: m.id, accountId: m.accountId, username: account?.username ?? m.accountId, text: m.text, at: m.at })
  }
  return { ok: true, messages }
}
