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
import { loadCity, commitCity, allCityMeta } from "./cities"
import { docGet, docSet, getRedis, tableAll, type RedisLike, type TxLike } from "./db"
import { writeLedger } from "./ledger"

/**
 * Regional_Events (Req 23), Redis port. Each event is a doc
 * `doc:event:{id}` -> {id, regionId, templateId, startsAt, endsAt, scores, rewarded, settled}.
 * Scoring runs inside the Action commit via `recordEventAction`.
 */

export const EVENT_TOP_N = 10

interface EventDoc {
  id: string
  regionId: string
  templateId: string
  startsAt: number
  endsAt: number
  scores: EventScores
  rewarded: string[]
  settled: boolean
}

const TABLE = "event"

async function allEvents(r: RedisLike = getRedis()): Promise<EventDoc[]> {
  return tableAll<EventDoc>(TABLE, r)
}

async function saveEvent(e: EventDoc, r: RedisLike): Promise<void> {
  await docSet(TABLE, e.id, e, r)
}

/** Creates the region's active event windows lazily (Req 23.1, 23.2). */
export async function ensureActiveEvents(_db: TxLike, regionId: string, now: number): Promise<void> {
  const r = getRedis()
  const existing = await allEvents(r)
  for (const t of EVENT_TEMPLATES) {
    const win = activeWindow(t, now)
    if (!win) continue
    const dup = existing.some((e) => e.templateId === t.id && e.regionId === regionId && e.startsAt === win.startsAt && !e.settled)
    if (dup) continue
    const id = `${regionId}:${t.id}:${win.startsAt}`
    await saveEvent({ id, regionId, templateId: t.id, startsAt: win.startsAt, endsAt: win.endsAt, scores: {}, rewarded: [], settled: false }, r)
  }
}

/** Scores one Action against every active event of the region (Req 23.7). Runs inside the Action commit. */
export async function recordEventAction(
  db: TxLike,
  accountId: string,
  regionId: string,
  actionKind: string,
  now: number = Date.now(),
): Promise<void> {
  if (!EVENT_TEMPLATES.some((t) => t.points[actionKind] > 0)) return
  const r = getRedis()
  const events = (await allEvents(r)).filter(
    (e) => e.regionId === regionId && !e.settled && e.startsAt <= now && e.endsAt > now,
  )
  for (const e of events) {
    const t = getTemplate(e.templateId)
    if (!t) continue
    const pts = t.points[actionKind] ?? 0
    if (pts <= 0) continue
    e.scores = addScore(e.scores, accountId, pts)
    await saveEvent(e, r)
  }
}

/** Scores an action outside the commit path (kept for callers that used the old API). */
export async function scoreAction(accountId: string, regionId: string, actionKind: string, now: number = Date.now()): Promise<void> {
  await recordEventAction(getRedis(), accountId, regionId, actionKind, now)
}

/** Settles due events: ranks scores, grants tier rewards once per account (Req 23.3-23.6). */
export async function settleDueEvents(now: number = Date.now(), filter: { regionId?: string } = {}): Promise<number> {
  const r = getRedis()
  const due = (await allEvents(r)).filter(
    (e) => !e.settled && e.endsAt <= now && (!filter.regionId || e.regionId === filter.regionId),
  )
  let settled = 0
  for (const e of due) {
    const t = getTemplate(e.templateId)
    if (!t) {
      e.settled = true
      await saveEvent(e, r)
      continue
    }
    const ranked = rankScores(e.scores)
    const plan = planRewards(t, ranked.map((x) => ({ accountId: x.accountId, score: x.value })))
    for (const reward of plan) {
      if (e.rewarded.includes(reward.accountId)) continue
      const loaded = await loadCity(reward.accountId, { redis: r })
      if (!loaded.ok) continue
      const before = loaded.city.state
      const after = { ...before, simoleons: Math.min(CURRENCY.cap, before.simoleons + reward.simoleons) }
      const committed = await commitCity(reward.accountId, after, loaded.city.version, {
        redis: r,
        extra: async (txn) => {
          await writeLedger(txn, reward.accountId, loaded.city.id, before, after, `event_reward:${e.templateId}`, now)
          await writeAudit(txn, reward.accountId, "event_reward", { eventId: e.id, simoleons: reward.simoleons }, now)
        },
      })
      if (committed.ok) e.rewarded.push(reward.accountId)
    }
    e.settled = true
    await saveEvent(e, r)
    settled++
  }
  return settled
}

export interface EventView {
  id: string
  templateId: string
  name: string
  startsAt: number
  endsAt: number
  remainingSeconds: number
  ownScore: number
  ownRank: number | null
  top: { rank: number; accountId: string; score: number }[]
}

export type EventsFailure = { ok: false; error: ErrorCode; fields?: Record<string, string> }
export type EventsResult = { ok: true; events: EventView[]; serverTime: number } | EventsFailure

/** Active events of the Account's Region (creates them lazily, settles due ones first). */
export async function listActiveEvents(accountId: string, now: number = Date.now()): Promise<EventsResult> {
  const r = getRedis()
  const metas = await allCityMeta(r)
  const meta = metas.find((m) => m.accountId === accountId)
  const regionId = meta?.regionId ?? null
  if (!regionId) return { ok: false, error: ERROR_CODES.notFound, fields: { region: "no_region" } }
  await settleDueEvents(now, { regionId })
  await ensureActiveEvents(r, regionId, now)
  const events: EventView[] = []
  for (const row of (await allEvents(r)).filter((e) => e.regionId === regionId && !e.settled && e.startsAt <= now && e.endsAt > now).sort((a, b) => a.endsAt - b.endsAt)) {
    const t = getTemplate(row.templateId)
    if (!t) continue
    const ranked = rankScores(row.scores)
    const own = ranked.find((e2) => e2.accountId === accountId)
    events.push({
      id: row.id,
      templateId: row.templateId,
      name: t.name,
      startsAt: row.startsAt,
      endsAt: row.endsAt,
      remainingSeconds: Math.max(0, Math.ceil((row.endsAt - now) / 1000)),
      ownScore: row.scores[accountId]?.points ?? 0,
      ownRank: own?.rank ?? null,
      top: ranked.slice(0, EVENT_TOP_N).map((e2) => ({ rank: e2.rank, accountId: e2.accountId, score: e2.value })),
    })
  }
  return { ok: true, events, serverTime: now }
}
