import { ERROR_CODES, type ErrorCode } from "../shared/errorCodes"
import { query } from "./db"
import { sanitizePlayerText } from "./http"
import { checkAndIncrement } from "./rateLimit"

/** Club_Chat (Req 29.7-29.10, 29.16, 29.17). Delivery is by polling `listClubMessages` with a `since` cursor. */
export const CHAT_MAX_LENGTH = 280
export const CHAT_HISTORY_LIMIT = 100
export const CHAT_RATE = { limit: 10, windowSeconds: 10 } as const

export interface ClubMessageView {
  /** Monotonic cursor, as a decimal string. */
  readonly id: string
  readonly accountId: string
  readonly username: string
  /** Escaped player text. */
  readonly text: string
  readonly sentAt: string
}
export type ChatFailure = { ok: false; error: ErrorCode; fields?: Record<string, string>; retryAfterSeconds?: number }
export type ChatOutcome<T = object> = ({ ok: true } & T) | ChatFailure

const fail = (error: ErrorCode, extra: Partial<ChatFailure> = {}): ChatFailure => ({ ok: false, error, ...extra })

interface MessageRow {
  id: string
  account_id: string
  username: string
  body: string
  created_at: Date
}
const toView = (r: MessageRow): ClubMessageView => ({
  id: r.id,
  accountId: r.account_id,
  username: r.username,
  text: r.body,
  sentAt: r.created_at.toISOString(),
})

async function clubIdOf(accountId: string): Promise<string | null> {
  const r = await query<{ club_id: string }>("SELECT club_id FROM club_members WHERE account_id = $1", [accountId])
  return r.rows[0]?.club_id ?? null
}

/** Stores a message from a Club member (1 to 280 characters, escaped). */
export async function sendClubMessage(accountId: string, rawText: unknown): Promise<ChatOutcome<{ message: ClubMessageView }>> {
  if (typeof rawText !== "string" || rawText.length < 1 || rawText.length > CHAT_MAX_LENGTH) {
    return fail(ERROR_CODES.invalidMessage, { fields: { text: "length" } })
  }
  const clean = sanitizePlayerText(rawText)
  if (!clean.ok) return fail(ERROR_CODES.invalidMessage, { fields: { text: "invalid" } })
  const clubId = await clubIdOf(accountId)
  if (!clubId) return fail(ERROR_CODES.forbidden)
  const rl = await checkAndIncrement(`chat:${accountId}`, CHAT_RATE.limit, CHAT_RATE.windowSeconds)
  if (!rl.allowed) return fail(ERROR_CODES.rateLimited, { retryAfterSeconds: rl.retryAfterSeconds })
  // The membership check is part of the insert so a concurrent leave cannot slip a message in.
  const r = await query<MessageRow>(
    `WITH ins AS (
       INSERT INTO club_messages (club_id, account_id, body)
       SELECT m.club_id, m.account_id, $2 FROM club_members m WHERE m.account_id = $1 AND m.club_id = $3
       RETURNING id::text AS id, account_id, body, created_at
     )
     SELECT ins.id, ins.account_id, a.username, ins.body, ins.created_at FROM ins JOIN accounts a ON a.id = ins.account_id`,
    [accountId, clean.text, clubId],
  )
  if (r.rows.length === 0) return fail(ERROR_CODES.forbidden)
  return { ok: true, message: toView(r.rows[0]) }
}

/**
 * Messages of the caller's own Club, oldest first. Without `since`, the latest 100.
 * With `since`, up to 100 messages newer than that cursor (none are skipped).
 */
export async function listClubMessages(accountId: string, since?: string): Promise<ChatOutcome<{ messages: ClubMessageView[] }>> {
  if (since !== undefined && !/^\d{1,18}$/.test(since)) return fail(ERROR_CODES.invalidRequest, { fields: { since: "invalid" } })
  const clubId = await clubIdOf(accountId)
  if (!clubId) return fail(ERROR_CODES.forbidden)
  const cols = `m.id::text AS id, m.account_id, a.username, m.body, m.created_at`
  const r =
    since === undefined
      ? await query<MessageRow>(
          `SELECT * FROM (SELECT ${cols}, m.id AS n FROM club_messages m JOIN accounts a ON a.id = m.account_id
             WHERE m.club_id = $1 ORDER BY m.id DESC LIMIT $2) t ORDER BY n ASC`,
          [clubId, CHAT_HISTORY_LIMIT],
        )
      : await query<MessageRow>(
          `SELECT ${cols} FROM club_messages m JOIN accounts a ON a.id = m.account_id
            WHERE m.club_id = $1 AND m.id > $2::bigint ORDER BY m.id ASC LIMIT $3`,
          [clubId, since, CHAT_HISTORY_LIMIT],
        )
  return { ok: true, messages: r.rows.map(toView) }
}
