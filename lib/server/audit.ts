import type { PoolClient } from "pg"

/**
 * Audit log (Req 32.5). Rows are written with the same client as the state
 * change they describe, inside the caller's transaction, so an audit entry is
 * committed if and only if its event is.
 */

export type AuditEventType =
  | "trade_execution"
  | "trade_contract_status_change"
  | "save_migration"
  | (string & {})

export async function writeAudit(
  client: Pick<PoolClient, "query">,
  accountId: string | null,
  eventType: AuditEventType,
  details: Record<string, unknown> = {},
): Promise<void> {
  await client.query("INSERT INTO audit_log (account_id, event_type, details) VALUES ($1, $2, $3::jsonb)", [
    accountId,
    eventType,
    JSON.stringify(details),
  ])
}
