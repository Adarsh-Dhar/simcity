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
  forest: 0,
  desert: 15_000,
  industrial: 250_000,
  tundra: 1_000_000,
  island: 10_000_000,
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

/** Regional_Currency cost to raise a Hot_Spot from level n to n + 1 (index n - 1); unsourced placeholder (Req 10.8). */
export const HOT_SPOT_UPGRADE_COSTS = [100, 250, 600, 1500] as const

// ---- Trains (buildit-parity-gap-closure M2, Req 5-6) ----
/** Train tuning; every number is an unsourced placeholder (see docs/parity-sources.md). */
export const TRAINS = {
  trackBuildingId: "train_track",
  stationBuildingId: "train_station",
  /** Tiles travelled per second by a Train. */
  speedTilesPerSecond: 3,
  /** Seconds a Train waits at each station. */
  dwellSeconds: 20,
  /** Passengers generated per 1,000 residents per hour. */
  passengersPerThousandResidentsPerHour: 40,
  /** Max waiting passengers per station. */
  stationCapacity: 200,
  /** Passenger capacity per Train level; index 0 = level 1. Level 6 holds the level-5 value. */
  capacityByLevel: [20, 30, 45, 65, 90] as const,
  /** Rail_Currency earned per passenger carried. */
  railCurrencyPerPassenger: 1,
  /** Simoleons to buy a Train. */
  buyCost: 5000,
  /** Rail_Currency cost to reach level 2..5. */
  upgradeCostByLevel: [200, 600, 1500, 4000] as const,
  maxLevel: 6,
  /** Max Trains per Rail_Line. */
  maxTrains: 6,
  /** Cap on simulated round trips per settle call. */
  tripsPerSettle: 500,
} as const

// ---- Vu Tower (buildit-parity-gap-closure M3, Req 7) ----
/** Vu Tower tuning; every number except unlockPopulation and cost is an unsourced placeholder (see docs/parity-sources.md). */
export const VU_TOWER = {
  buildingId: "vu_tower",
  /** Population needed before the tower can be placed. */
  unlockPopulation: 90_000,
  /** Simoleons to build the tower. */
  cost: 40_000,
  maxLevel: 5,
  /** Minimum time between launches. */
  cooldownMs: 3_600_000,
  /** Vu_Points to reach level 2..5; index 0 = level 1 -> 2. */
  upgradeCostByLevel: [100, 300, 700, 1500] as const,
  disasters: {
    vu_blackout: { requiredLevel: 1, items: { vu_circuit: 1 }, radius: 4, basePoints: 20, pointsPerBuilding: 2 },
    vu_tremor: { requiredLevel: 2, items: { vu_coil: 1, vu_circuit: 1 }, radius: 5, basePoints: 40, pointsPerBuilding: 3 },
    vu_meltdown: { requiredLevel: 3, items: { vu_lens: 1, vu_coil: 1 }, radius: 6, basePoints: 70, pointsPerBuilding: 4 },
  },
} as const

// ---- Contest of Mayors (buildit-parity-gap-closure M5, Req 9) ----
/** Contest tuning; all values are unsourced placeholders (see docs/parity-sources.md). */
export const CONTEST = {
  assignmentsPerWeek: 5,
  weeklyPassPointCap: 500,
  leagueCount: 6,
  promotionFraction: 0.2,
} as const

// ---- Architect's Shop (buildit-parity-gap-closure M8, Req 14.1 to 14.4) ----
/** Rotating shop tuning; unsourced placeholders (see docs/parity-sources.md). */
export const ARCHITECT_SHOP = { slots: 4, rotationMs: 24 * 3_600_000 } as const

// ---- VIP Club (buildit-parity-gap-closure M8, Req 14.5 to 14.7) ----
/** VIP points earned per City Cash spent; an unsourced placeholder (see docs/parity-sources.md). */
export const VIP_RATE = 10

// ---- Mayor's Pass (Req 15, 17.2) ----
export const MAYORS_PASS = {
  /** Tiers on each track (Req 15.1). */
  tiers: 30,
  /** Length of one season. */
  seasonMs: 30 * 24 * 60 * 60 * 1000,
  /** In-game price of each track in City_Cash; all purchases are simulated (Req 17.2). */
  price: { premium: 100, premium_plus: 250 } as const,
  /** Temporary storage granted on buying Premium_Plus (unsourced placeholder, gap-closure Req 12.4). */
  premiumPlusStorageBoost: { amount: 100, durationMs: 7 * 24 * 60 * 60 * 1000 },
} as const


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

