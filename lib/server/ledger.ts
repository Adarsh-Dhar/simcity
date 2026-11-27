import type { CityState } from "../game/types"
import type { Queryable } from "./idempotency"
import { recordVipSpend } from "./vipClub"

/**
 * Ledger writing (Req 10.1, 9.11, 9.12). `diffCity` compares the City before
 * and after an Action and yields one entry per changed currency or item.
 * `insertLedgerEntries` writes them with the transaction client so they commit
 * or roll back together with the City update. The table is append-only: this
 * module only ever INSERTs.
 */

export interface LedgerDraft {
  /** "simoleons", "cityCash", an inventory resource id, or a special item id. */
  readonly resource: string
  /** Signed, non-zero. */
  readonly delta: number
  /** Balance after the Action. */
  readonly balance: number
}

type Tracked = Pick<CityState, "simoleons" | "cityCash" | "inventory" | "specialItems">

function snapshot(city: Tracked): Map<string, number> {
  const out = new Map<string, number>()
  out.set("simoleons", Math.round(city.simoleons ?? 0))
  out.set("cityCash", Math.round(city.cityCash ?? 0))
  for (const [k, v] of Object.entries(city.inventory ?? {})) out.set(k, Math.round(v ?? 0))
  for (const [k, v] of Object.entries(city.specialItems ?? {})) {
    // Special items share the namespace with inventory ids; no known collisions.
    out.set(k, Math.round(v ?? 0))
  }
  return out
}

/** One entry per currency or item whose (integer) quantity changed. Order is deterministic. */
export function diffCity(before: Tracked, after: Tracked): LedgerDraft[] {
  const b = snapshot(before)
  const a = snapshot(after)
  const keys = [...new Set([...b.keys(), ...a.keys()])].sort()
  const drafts: LedgerDraft[] = []
  for (const resource of keys) {
    const prev = b.get(resource) ?? 0
    const next = a.get(resource) ?? 0
    if (next !== prev) drafts.push({ resource, delta: next - prev, balance: next })
  }
  return drafts
}

/** Inserts the drafts as one multi-row statement, in order, contiguously. Returns rows written. */
export async function insertLedgerEntries(
  db: Queryable,
  accountId: string,
  cityId: string,
  drafts: readonly LedgerDraft[],
  reason: string,
): Promise<number> {
  if (drafts.length === 0) return 0
  const params: unknown[] = [accountId, cityId, reason]
  const rows = drafts.map((d, i) => {
    params.push(d.resource, d.delta, d.balance)
    const o = 4 + i * 3
    return `($1, $2, $${o}, $${o + 1}, $${o + 2}, $3)`
  })
  await db.query(
    `INSERT INTO ledger_entries (account_id, city_id, resource, delta, balance, reason) VALUES ${rows.join(", ")}`,
    params,
  )
  return drafts.length
}

/** Convenience: diff and write in one call. */
export async function writeLedger(
  db: Queryable,
  accountId: string,
  cityId: string,
  before: Tracked,
  after: Tracked,
  reason: string,
): Promise<LedgerDraft[]> {
  const drafts = diffCity(before, after)
  await insertLedgerEntries(db, accountId, cityId, drafts, reason)
  // VIP Club: City Cash spent earns VIP points in the same transaction (gap-closure Req 14.6).
  const cash = drafts.find((d) => d.resource === "cityCash")
  if (cash && cash.delta < 0) await recordVipSpend(db, accountId, -cash.delta)
  return drafts
}
