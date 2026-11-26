import { rankEntries, type RankedEntry } from "./leaderboard"

/**
 * Regional_Event templates and pure logic (Req 23). Events recur on a fixed
 * cycle anchored at EVENT_EPOCH_MS, so the start and end of the event window
 * containing a Server_Time depend only on the template and that time (23.1).
 * All times are whole seconds in ms.
 */
export const EVENT_EPOCH_MS = 1_700_000_000_000 - (1_700_000_000_000 % 1000)

export interface RewardTier {
  /** Highest rank (inclusive) that earns this tier. Tiers are checked in ascending order. */
  maxRank: number
  simoleons: number
}

export interface EventTemplate {
  id: string
  name: string
  /** Cycle length; a new event window starts every `periodMs`. */
  periodMs: number
  /** Length of each event window, at most `periodMs`. */
  durationMs: number
  /** Points per qualifying Action kind. Kinds not listed do not qualify. */
  points: Readonly<Record<string, number>>
  /** Ascending by maxRank. Every ranked participant (score > 0) beyond the last tier earns `participation`. */
  tiers: readonly RewardTier[]
  participation: number
}

const HOUR = 3_600_000

export const EVENT_TEMPLATES: readonly EventTemplate[] = [
  {
    id: "builders_rush",
    name: "Builders' Rush",
    periodMs: 24 * HOUR,
    durationMs: 6 * HOUR,
    points: { placeBuilding: 10, upgradeBuilding: 15, expandPlot: 25 },
    tiers: [
      { maxRank: 1, simoleons: 1000 },
      { maxRank: 3, simoleons: 500 },
      { maxRank: 10, simoleons: 200 },
    ],
    participation: 50,
  },
  {
    id: "production_sprint",
    name: "Production Sprint",
    periodMs: 12 * HOUR,
    durationMs: 3 * HOUR,
    points: { startProductionJob: 5, startFactoryJob: 8, startCraftJob: 8, collectBuildingOutput: 3 },
    tiers: [
      { maxRank: 1, simoleons: 600 },
      { maxRank: 3, simoleons: 300 },
      { maxRank: 10, simoleons: 120 },
    ],
    participation: 30,
  },
]

export function getTemplate(id: string): EventTemplate | undefined {
  return EVENT_TEMPLATES.find((t) => t.id === id)
}

export interface EventWindow {
  startsAt: number
  endsAt: number
}

/**
 * The most recent event window of `template` that has started at `serverTime`
 * (it may already have ended). Deterministic: same inputs, same output.
 */
export function eventWindow(template: EventTemplate, serverTime: number): EventWindow {
  const t = Math.floor(serverTime / 1000) * 1000
  const index = Math.floor((t - EVENT_EPOCH_MS) / template.periodMs)
  const startsAt = EVENT_EPOCH_MS + index * template.periodMs
  return { startsAt, endsAt: startsAt + template.durationMs }
}

/** The window containing `serverTime`, or null when the template is between windows. */
export function activeWindow(template: EventTemplate, serverTime: number): EventWindow | null {
  const w = eventWindow(template, serverTime)
  return serverTime >= w.startsAt && serverTime < w.endsAt ? w : null
}

/** Points the template awards for an Action kind (0 when it does not qualify). */
export function pointsFor(template: EventTemplate, actionKind: string): number {
  const p = Object.prototype.hasOwnProperty.call(template.points, actionKind) ? template.points[actionKind] : 0
  return Number.isFinite(p) && p > 0 ? p : 0
}

export interface EventScore {
  points: number
  /** Time (ms) the score first reached `points`. */
  reachedAt: number
}
export type EventScores = Record<string, EventScore>

/**
 * Adds an Action's points to a participant's score. An Action at or after
 * `endsAt` (or before `startsAt`), or one that earns no points, leaves the
 * scores unchanged (Req 23.7). Returns the same object in that case.
 */
export function addScore(
  scores: EventScores,
  template: EventTemplate,
  window: EventWindow,
  accountId: string,
  actionKind: string,
  actionTime: number,
): EventScores {
  if (actionTime < window.startsAt || actionTime >= window.endsAt) return scores
  const pts = pointsFor(template, actionKind)
  if (pts === 0) return scores
  const prev = scores[accountId]?.points ?? 0
  return { ...scores, [accountId]: { points: prev + pts, reachedAt: actionTime } }
}

/** Ranks participants with score > 0 by the Req 21.5 rule; zero scores are excluded (Req 23.4). */
export function rankScores(scores: EventScores): RankedEntry[] {
  return rankEntries(
    Object.entries(scores)
      .filter(([, s]) => s.points > 0)
      .map(([accountId, s]) => ({ accountId, value: s.points, reachedAt: s.reachedAt })),
  )
}

/** Simoleons for a rank under the template's tiers. */
export function rewardForRank(template: EventTemplate, rank: number): number {
  for (const tier of template.tiers) if (rank <= tier.maxRank) return tier.simoleons
  return template.participation
}

/**
 * Rewards owed by an ended event: one entry per ranked participant that is not
 * already in `alreadyRewarded` (Req 23.3, 23.4, 23.6).
 */
export function planRewards(
  template: EventTemplate,
  scores: EventScores,
  alreadyRewarded: readonly string[],
): { accountId: string; rank: number; simoleons: number }[] {
  const done = new Set(alreadyRewarded)
  return rankScores(scores)
    .filter((e) => !done.has(e.accountId))
    .map((e) => ({ accountId: e.accountId, rank: e.rank, simoleons: rewardForRank(template, e.rank) }))
    .filter((r) => r.simoleons > 0)
}
