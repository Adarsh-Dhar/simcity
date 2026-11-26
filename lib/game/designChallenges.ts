// Design_Challenge rules (buildit-parity-completion Req 14).
// Pure functions only. A challenge has 3 to 8 objectives; completing an objective
// grants its Design_Currency exactly once; the reward track is an all-or-nothing
// spend of Design_Currency; Leagues are ordered and settled by an exact
// top/bottom 20 percent partition. All names and content are original.

export const DESIGN_CHALLENGE = {
  minObjectives: 3,
  maxObjectives: 8,
  durationMs: 7 * 24 * 60 * 60 * 1000,
  /** Fraction of participants promoted and demoted at settlement. */
  movementFraction: 0.2,
} as const

export type ObjectiveMetric =
  | "buildings_placed"
  | "decor_placed"
  | "roads_laid"
  | "happiness_reached"
  | "population_reached"
  | "items_crafted"
  | "upgrades_done"
  | "services_built"

export interface ObjectiveDef {
  id: string
  name: string
  metric: ObjectiveMetric
  target: number
  designCurrencyReward: number
}

/** Original objective pool. A challenge draws 3 to 8 of these. */
export const OBJECTIVE_POOL: readonly ObjectiveDef[] = [
  { id: "lantern_lane", name: "Lantern Lane: lay 20 road tiles", metric: "roads_laid", target: 20, designCurrencyReward: 10 },
  { id: "pocket_gardens", name: "Pocket Gardens: place 5 decorations", metric: "decor_placed", target: 5, designCurrencyReward: 15 },
  { id: "skyline_sketch", name: "Skyline Sketch: place 12 buildings", metric: "buildings_placed", target: 12, designCurrencyReward: 20 },
  { id: "bright_blocks", name: "Bright Blocks: reach 70 happiness", metric: "happiness_reached", target: 70, designCurrencyReward: 25 },
  { id: "bustling_quarter", name: "Bustling Quarter: reach 500 population", metric: "population_reached", target: 500, designCurrencyReward: 25 },
  { id: "workshop_flair", name: "Workshop Flair: craft 15 items", metric: "items_crafted", target: 15, designCurrencyReward: 15 },
  { id: "fresh_facades", name: "Fresh Facades: upgrade 4 buildings", metric: "upgrades_done", target: 4, designCurrencyReward: 20 },
  { id: "caring_corners", name: "Caring Corners: build 3 service buildings", metric: "services_built", target: 3, designCurrencyReward: 20 },
  { id: "terrace_tidy", name: "Terrace Tidy: place 10 decorations", metric: "decor_placed", target: 10, designCurrencyReward: 30 },
  { id: "grand_grid", name: "Grand Grid: lay 60 road tiles", metric: "roads_laid", target: 60, designCurrencyReward: 30 },
] as const

export interface DesignChallenge {
  id: string
  startsAt: number
  endsAt: number
  objectives: ObjectiveDef[]
}

// ---------------------------------------------------------------------------
// deterministic scheduling

function hashString(text: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Schedules a challenge with a start and end time and 3 to 8 distinct objectives. */
export function scheduleChallenge(
  id: string,
  startsAt: number,
  durationMs: number = DESIGN_CHALLENGE.durationMs,
): DesignChallenge {
  const rand = mulberry32(hashString(id))
  const span = DESIGN_CHALLENGE.maxObjectives - DESIGN_CHALLENGE.minObjectives + 1
  const count = Math.min(
    OBJECTIVE_POOL.length,
    DESIGN_CHALLENGE.minObjectives + Math.floor(rand() * span),
  )
  const pool = [...OBJECTIVE_POOL]
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[pool[i], pool[j]] = [pool[j], pool[i]]
  }
  return {
    id,
    startsAt,
    endsAt: startsAt + Math.max(1, durationMs),
    objectives: pool.slice(0, count),
  }
}

export function isChallengeActive(challenge: DesignChallenge, now: number): boolean {
  return now >= challenge.startsAt && now < challenge.endsAt
}

// ---------------------------------------------------------------------------
// objective progress and one-time Design_Currency grants

export interface ObjectiveProgress {
  progress: number
  completedAt?: number
}

export interface ChallengePlayerState {
  designCurrency: number
  objectives: Record<string, ObjectiveProgress>
  claimedRewards: string[]
}

export function emptyPlayerState(): ChallengePlayerState {
  return { designCurrency: 0, objectives: {}, claimedRewards: [] }
}

export type ChallengeError =
  | { code: "unknown_objective"; message: string }
  | { code: "not_active"; message: string }
  | { code: "unknown_reward"; message: string }
  | { code: "already_claimed"; message: string }
  | { code: "insufficient_currency"; message: string; missing: number }

export type ProgressResult = {
  state: ChallengePlayerState
  /** Design_Currency granted by this call; 0 unless the objective just completed. */
  granted: number
  completed: boolean
}

/**
 * Sets progress for an objective (monotonic: never decreases). Design_Currency is
 * granted only on the transition from incomplete to complete.
 */
export function recordObjectiveProgress(
  challenge: DesignChallenge,
  state: ChallengePlayerState,
  objectiveId: string,
  value: number,
  now: number,
): ProgressResult | ChallengeError {
  const def = challenge.objectives.find((o) => o.id === objectiveId)
  if (!def) return { code: "unknown_objective", message: "Unknown objective." }
  if (!isChallengeActive(challenge, now)) return { code: "not_active", message: "This challenge is not active." }
  const prev = state.objectives[objectiveId] ?? { progress: 0 }
  if (prev.completedAt !== undefined) return { state, granted: 0, completed: true }
  const progress = Math.min(def.target, Math.max(prev.progress, Math.floor(Number.isFinite(value) ? value : 0)))
  const done = progress >= def.target
  const next: ChallengePlayerState = {
    ...state,
    designCurrency: state.designCurrency + (done ? def.designCurrencyReward : 0),
    objectives: {
      ...state.objectives,
      [objectiveId]: done ? { progress, completedAt: now } : { progress },
    },
  }
  return { state: next, granted: done ? def.designCurrencyReward : 0, completed: done }
}

// ---------------------------------------------------------------------------
// reward track

export type TrackReward =
  | { id: string; name: string; cost: number; kind: "blueprint"; designId: string }
  | { id: string; name: string; cost: number; kind: "decoration"; buildingId: string }

/** Original reward track: Blueprints unlock designs, decorations are placeable buildings. */
export const REWARD_TRACK: readonly TrackReward[] = [
  { id: "track_bp_lantern_arch", name: "Blueprint: Lantern Arch", cost: 30, kind: "blueprint", designId: "bp_lantern_arch" },
  { id: "track_deco_mosaic_bench", name: "Mosaic Bench", cost: 40, kind: "decoration", buildingId: "deco_mosaic_bench" },
  { id: "track_bp_terrace_garden", name: "Blueprint: Terrace Garden", cost: 60, kind: "blueprint", designId: "bp_terrace_garden" },
  { id: "track_deco_wind_chimes", name: "Wind Chime Post", cost: 80, kind: "decoration", buildingId: "deco_wind_chimes" },
  { id: "track_bp_glass_pavilion", name: "Blueprint: Glass Pavilion", cost: 120, kind: "blueprint", designId: "bp_glass_pavilion" },
  { id: "track_deco_koi_pond", name: "Koi Pond", cost: 160, kind: "decoration", buildingId: "deco_koi_pond" },
] as const

export type ClaimResult = {
  state: ChallengePlayerState
  reward: TrackReward
}

/** All-or-nothing: deducts exactly the cost and records the claim, or changes nothing. */
export function claimTrackReward(
  state: ChallengePlayerState,
  rewardId: string,
): ClaimResult | ChallengeError {
  const reward = REWARD_TRACK.find((r) => r.id === rewardId)
  if (!reward) return { code: "unknown_reward", message: "Unknown reward." }
  if (state.claimedRewards.includes(rewardId)) return { code: "already_claimed", message: "Reward already claimed." }
  if (state.designCurrency < reward.cost) {
    return {
      code: "insufficient_currency",
      message: "Not enough Design Currency.",
      missing: reward.cost - state.designCurrency,
    }
  }
  return {
    reward,
    state: {
      ...state,
      designCurrency: state.designCurrency - reward.cost,
      claimedRewards: [...state.claimedRewards, rewardId],
    },
  }
}

/** Blueprint designs unlocked by the claimed rewards (feeds the Build_Menu unlock set). */
export function unlockedBlueprintDesigns(claimedRewards: readonly string[]): string[] {
  const out: string[] = []
  for (const r of REWARD_TRACK) {
    if (r.kind === "blueprint" && claimedRewards.includes(r.id)) out.push(r.designId)
  }
  return out
}

/** Placeable designReward building ids (deco_*, bp_*) granted by the claimed rewards (Req 14.5, 14.6). */
export function grantedRewardBuildings(claimedRewards: readonly string[]): Set<string> {
  const out = new Set<string>()
  for (const r of REWARD_TRACK) {
    if (claimedRewards.includes(r.id)) out.add(r.kind === "blueprint" ? r.designId : r.buildingId)
  }
  return out
}
export function isChallengeError(value: unknown): value is ChallengeError {
  return typeof value === "object" && value !== null && "code" in value
}

// ---------------------------------------------------------------------------
// leagues

export type LeagueId = "bronze" | "silver" | "gold" | "platinum" | "diamond" | "master"

/** Ordered lowest to highest. */
export const LEAGUES: readonly { id: LeagueId; name: string; rewardDesignCurrency: number }[] = [
  { id: "bronze", name: "Bronze Drafters", rewardDesignCurrency: 5 },
  { id: "silver", name: "Silver Sketchers", rewardDesignCurrency: 10 },
  { id: "gold", name: "Gold Planners", rewardDesignCurrency: 20 },
  { id: "platinum", name: "Platinum Architects", rewardDesignCurrency: 35 },
  { id: "diamond", name: "Diamond Visionaries", rewardDesignCurrency: 55 },
  { id: "master", name: "Master Designers", rewardDesignCurrency: 80 },
] as const

export function leagueIndex(id: LeagueId): number {
  return LEAGUES.findIndex((l) => l.id === id)
}

export interface LeagueParticipant {
  accountId: string
  score: number
}

export interface LeagueSettlement {
  /** Participants ranked best first (score desc, accountId asc on ties). */
  ranking: string[]
  /** Exactly the top floor(n * 20%) participants. */
  promoted: string[]
  /** Exactly the bottom floor(n * 20%) participants. */
  demoted: string[]
}

export function rankParticipants(participants: readonly LeagueParticipant[]): string[] {
  return [...participants]
    .sort((a, b) => b.score - a.score || (a.accountId < b.accountId ? -1 : a.accountId > b.accountId ? 1 : 0))
    .map((p) => p.accountId)
}

/** Exact top/bottom 20% partition; the two sets never overlap. */
export function settleLeague(participants: readonly LeagueParticipant[]): LeagueSettlement {
  const ranking = rankParticipants(participants)
  const n = ranking.length
  const k = Math.floor(n * DESIGN_CHALLENGE.movementFraction)
  return {
    ranking,
    promoted: ranking.slice(0, k),
    demoted: n - k >= k ? ranking.slice(n - k) : [],
  }
}

/** League after settlement: promoted move up one, demoted down one, clamped to the ladder. */
export function nextLeague(current: LeagueId, outcome: "promoted" | "demoted" | "stay"): LeagueId {
  const idx = leagueIndex(current)
  const shift = outcome === "promoted" ? 1 : outcome === "demoted" ? -1 : 0
  return LEAGUES[Math.max(0, Math.min(LEAGUES.length - 1, idx + shift))].id
}

export function leagueReward(league: LeagueId): number {
  return LEAGUES[leagueIndex(league)]?.rewardDesignCurrency ?? 0
}
