import { getRedis, type RedisLike, type ZMember } from "./db"

/**
 * Audit log (Req 32.5). Entries are appended to a capped sorted set
 * `audit:{accountId}` (or `audit:_global`) scored by server time, so an audit
 * entry commits if and only if its event does (same transaction writer).
 */

export type AuditEventType =
  | "trade_execution"
  | "trade_contract_status_change"
  | "save_migration"
  | (string & {})

/** Maximum retained audit entries per scope. */
export const AUDIT_MAX_ENTRIES = 1000

function auditKey(accountId: string | null): string {
  return `z:audit:${accountId ?? "_global"}`
}

export interface AuditWriter {
  zAdd(key: string, ...members: ZMember[]): Promise<unknown>
  zRemRangeByRank(key: string, start: number, stop: number): Promise<number>
}

export async function writeAudit(
  writer: AuditWriter,
  accountId: string | null,
  eventType: AuditEventType,
  details: Record<string, unknown> = {},
  now: number = Date.now(),
): Promise<void> {
  const key = auditKey(accountId)
  await writer.zAdd(key, {
    member: JSON.stringify({ accountId, eventType, details, at: now }),
    score: now,
  })
  await writer.zRemRangeByRank(key, 0, -(AUDIT_MAX_ENTRIES + 1))
}

export async function readAudit(accountId: string | null, limit = 100, r: RedisLike = getRedis()) {
  const key = auditKey(accountId)
  const card = await r.zCard(key)
  const rows = await r.zRange(key, Math.max(0, card - limit), -1, { reverse: true })
  return rows.map((row) => JSON.parse(row.member) as { accountId: string | null; eventType: string; details: Record<string, unknown>; at: number })
}
