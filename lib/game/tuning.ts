/**
 * Central tunable design values. Every number here is an invented design
 * choice, not derived from rules. See docs/tuning.md for meaning and defaults.
 *
 * This module is a leaf: it must not import from config.ts or any other game
 * module (config.ts imports it), so it stays free of circular imports.
 */

// ---- regions (Req 10.3-10.5) ----
/** Capital_City level that unlocks founding in the first Themed_Region (Req 10.3). */
export const FIRST_REGION_CAPITAL_LEVEL = 25

/** Total Population across the Account's Cities needed to found each region (Req 10.4, 10.5). */
export const REGION_POPULATION_MILESTONES = {
  industrial: 0,
  forest: 15000,
  tech: 40000,
  desert: 80000,
  island: 150000,
  tundra: 300000,
} as const

// ---- Port (Req 13) ----
export const PORT = {
  minCrates: 6,
  maxCrates: 12,
  /** How long a ship waits at the Port before departing. */
  shipDurationMs: 4 * 60 * 60 * 1000,
  baseMaxQty: 3,
  levelsPerQty: 10,
  maxQtyCap: 12,
  /** Crate reward = reference value of its items times this multiplier. */
  rewardMultiplier: 1.5,
  /** Ship bonus = sum of crate rewards times this fraction (full load only). */
  bonusFraction: 0.25,
  /** Wait between a ship departing and the next one arriving. */
  arrivalWaitMs: 60 * 60 * 1000,
  /** City_Cash cost to skip the wait: base plus a per-minute rate on the remaining wait. */
  skipBaseCost: 1,
  skipCostPerHour: 1,
} as const

// ---- Streetcars (Req 20) ----
/** Streetcar tuning (buildit-parity-completion Req 20). */
export const STREETCARS = {
  stopBuildingId: "streetcar_stop",
  trackBuildingId: "streetcar_track",
  /** Multiplier on the road demand of a Residential_Zone served by a Streetcar (Req 20.3). */
  demandReductionFactor: 0.7,
  /** Max distance in tiles from a zone to its nearest Streetcar_Stop for the stop to serve it. */
  serviceRadius: 12,
  /** Tiles travelled per second by a Streetcar. */
  speedTilesPerSecond: 1.5,
} as const

// ---- Mayor's Pass (Req 15, 17.2) ----
export const MAYORS_PASS = {
  /** Tiers on each track (Req 15.1). */
  tiers: 30,
  /** Length of one season. */
  seasonMs: 30 * 24 * 60 * 60 * 1000,
  /** In-game price of each track in City_Cash; all purchases are simulated (Req 17.2). */
  price: { premium: 100, premium_plus: 250 } as const,
} as const

/** Threshold for tier t is BASE * t + STEP * t * (t - 1). */
export const MAYORS_PASS_THRESHOLD_BASE = 100
export const MAYORS_PASS_THRESHOLD_STEP = 10

// ---- City Wars (mayors-network-online Req 6-9, 30) ----
export const CITY_WARS_CONFIG = {
  /** Matched Clubs' member counts differ by at most this many (30.1). */
  maxMemberDifference: 5,
  roundDurationMs: 24 * 3_600_000,
  /** Matchmaking runs once per window of this length (Server_Time aligned); at most 15 minutes (6.4). */
  matchmakingPeriodMs: 900_000,
  /** Fewest members a Club needs to enter matchmaking (6.5). */
  minMembers: 2,
  participationReward: 200,
  winnerReward: 500,
  /** Retries after the first failed grant (30.8). */
  maxRetries: 3,
  retryIntervalMs: 10_000,
  /** Share of an incoming Attack_Action's points removed while the target has defence active (7.8). */
  defenceReductionPercent: 50,
  /** Simoleons to repair one point of building damage (7.9). */
  repairCostPerDamagePoint: 10,
  /** Highest damage a building can hold. */
  maxBuildingDamage: 100,
  /** Monster_Trouble (9.1, 9.3, 9.4). */
  monsterHealth: 1_000,
  /** The monster damages a random participating City this often while alive (9.3). */
  monsterAttackIntervalMs: 600_000,
  /** Strikes applied per sweep at most, so a long gap cannot flatten a City. */
  monsterMaxStrikesPerSweep: 3,
  monsterStrikeDamage: 15,
  /** Simoleons shared among contributors in proportion to damage dealt when the monster is defeated (9.4). */
  monsterVictoryPool: 1_000,
} as const

// ---------------------------------------------------------------------------
// Combat definitions (Req 7, 8)
// ---------------------------------------------------------------------------
export interface CombatCost {
  readonly simoleons?: number
  readonly cityCash?: number
}

export interface AttackActionDef {
  readonly id: string
  readonly name: string
  /** "attack" damages a rival City; "defence" shields the actor's own City. */
  readonly kind: "attack" | "defence"
  readonly cost: CombatCost
  readonly points: number
  /** Same Attack_Action by the same Player is rejected until this elapses (7.5). */
  readonly cooldownMs: number
  /** Buildings damaged per attack (attack only). */
  readonly hits: number
  /** Damage added to each hit building (attack only). */
  readonly damage: number
  /** How long a defence action stays active (defence only). */
  readonly durationMs: number
  /** Damage dealt to the Monster_Trouble monster when used against it (defence only, 9.2). */
  readonly monsterDamage?: number
}

export const ATTACK_ACTIONS: Readonly<Record<string, AttackActionDef>> = {
  graffiti: { id: "graffiti", name: "Graffiti", kind: "attack", cost: { simoleons: 200 }, points: 10, cooldownMs: 60_000, hits: 1, damage: 10, durationMs: 0 },
  wrecking_crew: { id: "wrecking_crew", name: "Wrecking Crew", kind: "attack", cost: { simoleons: 1_000 }, points: 40, cooldownMs: 300_000, hits: 2, damage: 25, durationMs: 0 },
  air_strike: { id: "air_strike", name: "Air Strike", kind: "attack", cost: { cityCash: 3 }, points: 120, cooldownMs: 900_000, hits: 3, damage: 40, durationMs: 0 },
  shield_wall: { id: "shield_wall", name: "Shield Wall", kind: "defence", cost: { simoleons: 500 }, points: 15, cooldownMs: 600_000, hits: 0, damage: 0, durationMs: 3_600_000, monsterDamage: 100 },
}

export interface DisasterCardDef {
  readonly id: string
  readonly name: string
  readonly points: number
  readonly durationMs: number
  /** Multiplier on the target's production while active (0..1). */
  readonly productionMultiplier: number
  /** Multiplier on the target's income while active (0..1). */
  readonly incomeMultiplier: number
}

export const DISASTER_CARDS: Readonly<Record<string, DisasterCardDef>> = {
  blackout: { id: "blackout", name: "Blackout", points: 50, durationMs: 3_600_000, productionMultiplier: 0.5, incomeMultiplier: 1 },
  recession: { id: "recession", name: "Recession", points: 50, durationMs: 3_600_000, productionMultiplier: 1, incomeMultiplier: 0.5 },
  earthquake: { id: "earthquake", name: "Earthquake", points: 100, durationMs: 7_200_000, productionMultiplier: 0.5, incomeMultiplier: 0.5 },
}

