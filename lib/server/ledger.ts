import type { CityState } from "../game/types"
import { getRedis, tablePut, type RedisLike, type Tx } from "./db"

/**
 * Ledger writing (Req 10.1, 9.11, 9.12). `diffCity` compares the City before
 * and after an Action and yields one entry per changed currency or item.
 * Entries are appended to a capped sorted set `ledger:{accountId}` scored by
 * server time, so the most recent entries are retained.
 */

export interface LedgerDraft {
  /** "simoleons", "cityCash", an inventory resource id, or a special item id. */
  readonly resource: string
  /** Signed, non-zero. */
  readonly delta: number
  /** Balance after the Action. */
  readonly balance: number
}

export interface LedgerEntry extends LedgerDraft {
  readonly accountId: string
  readonly cityId: string
  readonly reason: string
  readonly at: number
}

/** Maximum retained ledger entries per account. */
export const LEDGER_MAX_ENTRIES = 2000

type Tracked = Pick<CityState, "simoleons" | "cityCash" | "inventory" | "specialItems">

function snapshot(city: Tracked): Map<string, number> {
  const out = new Map<string, number>()
  out.set("simoleons", Math.round(city.simoleons ?? 0))
  out.set("cityCash", Math.round(city.cityCash ?? 0))
  for (const [k, v] of Object.entries(city.inventory ?? {})) out.set(k, Math.round(v ?? 0))
  for (const [k, v] of Object.entries(city.specialItems ?? {})) {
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

function ledgerKey(accountId: string): string {
  return `z:ledger:${accountId}`
}

/** Anything that can write sorted-set members (Redis client or Tx). */
export interface ZWriter {
  zAdd(key: string, ...members: { member: string; score: number }[]): Promise<unknown>
  zRemRangeByRank(key: string, start: number, stop: number): Promise<number>
}

/** Appends drafts as ledger entries; returns the number written. */
export async function insertLedgerEntries(
  writer: ZWriter,
  accountId: string,
  cityId: string,
  drafts: readonly LedgerDraft[],
  reason: string,
  now: number = Date.now(),
): Promise<number> {
  if (drafts.length === 0) return 0
  const key = ledgerKey(accountId)
  const members = drafts.map((d, i) => ({
    member: JSON.stringify({
      accountId,
      cityId,
      resource: d.resource,
      delta: d.delta,
      balance: d.balance,
      reason,
      at: now + i / 1000, // keep deterministic order within one Action
    } satisfies LedgerEntry),
    score: now + i / 1000,
  }))
  await writer.zAdd(key, ...members)
  const card = await writer.zRemRangeByRank(key, 0, -(LEDGER_MAX_ENTRIES + 1))
  void card
  return drafts.length
}

/** Convenience: diff and write in one call. */
export async function writeLedger(
  writer: ZWriter,
  accountId: string,
  cityId: string,
  before: Tracked,
  after: Tracked,
  reason: string,
  now: number = Date.now(),
): Promise<LedgerDraft[]> {
  const drafts = diffCity(before, after)
  await insertLedgerEntries(writer, accountId, cityId, drafts, reason, now)
  return drafts
}

/** Reads the most recent ledger entries for an account (newest first). */
export async function readLedger(accountId: string, limit = 100, r: RedisLike = getRedis()): Promise<LedgerEntry[]> {
  const key = ledgerKey(accountId)
  const card = await r.zCard(key)
  const start = Math.max(0, card - limit)
  const rows = await r.zRange(key, start, -1, { reverse: true })
  return rows.map((row) => JSON.parse(row.member) as LedgerEntry)
}
