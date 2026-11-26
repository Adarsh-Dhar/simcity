import type { PoolClient } from "pg"
import { CURRENCY } from "../game/config"
import {
  activeWindow,
  addScore,
  EVENT_TEMPLATES,
  getTemplate,
  planRewards,
  rankScores,
  type EventScores,
} from "../game/regionEvents"
import { ERROR_CODES, type ErrorCode } from "../shared/errorCodes"
import { writeAudit } from "./audit"
import { loadCity, updateCity } from "./cities"
import { query, withTransaction } from "./db"
import { writeLedger } from "./ledger"

/**
 * Regional_Events (Req 23). Scoring runs inside the transaction that accepts
 * the Action (`recordEventAction`), so the score is updated well within 2 s.
 * An Action is scored only if its Server_Time is before the event's end time
 * and the event has not been settled (23.7). `settleDueEvents` ranks scores
 * above zero (Req 21.5 rule), grants tier rewards and records each rewarded
 * Account in `rewarded_accounts`, all in one transaction under the event row
 * lock, so repeated, concurrent or restarted processing grants each Account
 * at most once (23.3, 23.4, 23.6). The sweep runs every few seconds, far
 * inside the 60 s limit.
 *
 * Lock order: event row, then City rows in ascending account id.
 */
export const EVENT_TOP_N = 10

const ts = (n: string) => `to_timestamp(${n}::float8 / 1000.0)`
const ms = (col: string, alias: string) => `round(extract(epoch FROM ${col}) * 1000)::text AS ${alias}`

interface EventRow {
  id: string
  region_id: string
  template_id: string
  starts_ms: string
  ends_ms: string
  scores: EventScores
  rewarded_accounts: string[]
  settled: boolean
}
const COLUMNS = `id, region_id, template_id, ${ms("starts_at", "starts_ms")}, ${ms("ends_at", "ends_ms")},
  scores, rewarded_accounts, (settled_at IS NOT NULL) AS settled`

type Db = Pick<PoolClient, "query">

/** Creates the rows for every template window active at `now` in the Region (idempotent). */
export async function ensureActiveEvents(db: Db, regionId: string, now: number): Promise<void> {
  for (const t of EVENT_TEMPLATES) {
    const w = activeWindow(t, now)
    if (!w) continue
    await db.query(
      `INSERT INTO region_events (region_id, template_id, starts_at, ends_at)
       VALUES ($1, $2, ${ts("$3")}, ${ts("$4")}) ON CONFLICT (region_id, template_id, starts_at) DO NOTHING`,
      [regionId, t.id, w.startsAt, w.endsAt],
    )
  }
}

/**
 * Adds the template points for an accepted Action to the participant's score in
 * every active event of the Region. Call with the transaction client of the
 * Action, passing the Server_Time at which the Action was accepted. Actions at
 * or after an event's end leave its scores unchanged (Req 23.7).
 */
export async function recordEventAction(
  db: Db,
  accountId: string,
  regionId: string,
  actionKind: string,
  now: number = Date.now(),
): Promise<void> {
  if (!EVENT_TEMPLATES.some((t) => t.points[actionKind] > 0)) return
  await ensureActiveEvents(db, regionId, now)
  for (const t of EVENT_TEMPLATES) {
    const w = activeWindow(t, now)
    if (!w || !(t.points[actionKind] > 0)) continue
    const res = await db.query(
      `SELECT ${COLUMNS} FROM region_events
        WHERE region_id = $1 AND template_id = $2 AND starts_at = ${ts("$3")} FOR UPDATE`,
      [regionId, t.id, w.startsAt],
    )
    const row = res.rows[0] as EventRow | undefined
    if (!row || row.settled) continue
    const next = addScore(row.scores, t, w, accountId, actionKind, now)
    if (next === row.scores) continue
    await db.query("UPDATE region_events SET scores = $2::jsonb WHERE id = $1", [row.id, JSON.stringify(next)])
  }
}

/** Standalone variant of `recordEventAction` that opens its own transaction. */
export async function scoreAction(accountId: string, regionId: string, actionKind: string, now: number = Date.now()): Promise<void> {
  await withTransaction((client) => recordEventAction(client, accountId, regionId, actionKind, now))
}

/**
 * Settles every ended, unsettled event: rewards each ranked participant once.
 * Returns the number of events settled. Safe to call repeatedly and concurrently.
 */
export async function settleDueEvents(now: number = Date.now(), filter: { regionId?: string } = {}): Promise<number> {
  const due = await query<{ id: string }>(
    `SELECT id FROM region_events
      WHERE settled_at IS NULL AND ends_at <= ${ts("$1")} AND ($2::uuid IS NULL OR region_id = $2)
      ORDER BY ends_at, id`,
    [now, filter.regionId ?? null],
  )
  let n = 0
  for (const { id } of due.rows) {
    n += await withTransaction(async (client) => {
      const res = await client.query(`SELECT ${COLUMNS} FROM region_events WHERE id = $1 FOR UPDATE`, [id])
      const row = res.rows[0] as EventRow | undefined
      if (!row || row.settled || Number(row.ends_ms) > now) return 0
      const template = getTemplate(row.template_id)
      const rewarded = [...row.rewarded_accounts]
      const granted: Record<string, number> = {}
      if (template) {
        const plan = planRewards(template, row.scores, rewarded).sort((a, b) => (a.accountId < b.accountId ? -1 : 1))
        for (const r of plan) {
          const loaded = await loadCity(r.accountId, { db: client, forUpdate: true })
          if (!loaded.ok) continue // the Account no longer has a City: nothing to credit
          const before = loaded.city.state
          const after = { ...before, simoleons: Math.min(CURRENCY.cap, before.simoleons + r.simoleons) }
          const updated = await updateCity(r.accountId, after, loaded.city.version, { db: client })
          if (!updated.ok) throw new Error(`city update rejected: ${updated.error}`)
          await writeLedger(client, r.accountId, loaded.city.id, before, after, "region_event_reward")
          await writeAudit(client, r.accountId, "region_event_reward", {
            eventId: id,
            templateId: row.template_id,
            rank: r.rank,
            simoleons: r.simoleons,
          })
          rewarded.push(r.accountId)
          granted[r.accountId] = r.simoleons
        }
      }
      await client.query(
        "UPDATE region_events SET rewarded_accounts = $2::jsonb, settled_at = to_timestamp($3::float8 / 1000.0) WHERE id = $1",
        [id, JSON.stringify(rewarded), now],
      )
      await writeAudit(client, null, "region_event_settled", { eventId: id, templateId: row.template_id, granted })
      return 1
    })
  }
  return n
}

// ---------------------------------------------------------------------------
// Read (Req 23.5 data)
// ---------------------------------------------------------------------------
export interface EventView {
  id: string
  templateId: string
  name: string
  startsAt: number
  endsAt: number
  /** Whole seconds until the end time. */
  remainingSeconds: number
  ownScore: number
  ownRank: number | null
  /** Up to 10 participants with a score above zero. */
  top: { rank: number; accountId: string; score: number }[]
}
export type EventsFailure = { ok: false; error: ErrorCode; fields?: Record<string, string> }
export type EventsResult = { ok: true; events: EventView[]; serverTime: number } | EventsFailure

/** Active events of the Account's Region (creates them lazily, settles due ones first). */
export async function listActiveEvents(accountId: string, now: number = Date.now()): Promise<EventsResult> {
  const peek = await query<{ region_id: string | null }>("SELECT region_id FROM cities WHERE account_id = $1", [accountId])
  const regionId = peek.rows[0]?.region_id
  if (!regionId) return { ok: false, error: ERROR_CODES.notFound, fields: { region: "no_region" } }
  await settleDueEvents(now, { regionId })
  await withTransaction((client) => ensureActiveEvents(client, regionId, now))
  const res = await query<EventRow>(
    `SELECT ${COLUMNS} FROM region_events
      WHERE region_id = $1 AND settled_at IS NULL AND starts_at <= ${ts("$2")} AND ends_at > ${ts("$2")}
      ORDER BY ends_at, id`,
    [regionId, now],
  )
  const events: EventView[] = []
  for (const row of res.rows) {
    const t = getTemplate(row.template_id)
    if (!t) continue
    const ranked = rankScores(row.scores)
    const own = ranked.find((e) => e.accountId === accountId)
    events.push({
      id: row.id,
      templateId: row.template_id,
      name: t.name,
      startsAt: Number(row.starts_ms),
      endsAt: Number(row.ends_ms),
      remainingSeconds: Math.max(0, Math.ceil((Number(row.ends_ms) - now) / 1000)),
      ownScore: row.scores[accountId]?.points ?? 0,
      ownRank: own?.rank ?? null,
      top: ranked.slice(0, EVENT_TOP_N).map((e) => ({ rank: e.rank, accountId: e.accountId, score: e.value })),
    })
  }
  return { ok: true, events, serverTime: now }
}
