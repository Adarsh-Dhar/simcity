/**
 * Central tunable design values. Every number here is an invented design
 * choice, not derived from rules. See docs/tuning.md for meaning and defaults.
 *
 * This module is a leaf: it must not import from config.ts or any other game
 * module (config.ts imports it), so it stays free of circular imports. The one
 * exception is `cityWars.catalogue.ts`, itself a leaf data module.
 */

import { CITY_WARS_CARD_ROSTER } from "./cityWars.catalogue"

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
  /** Shipment slots per ship. Source: Cargo Ship Dock guide, 3 slots (see docs/parity-sources.md). */
  minCrates: 3,
  maxCrates: 3,
  /** How long a ship waits at the Port before departing. Sourced: the Cargo Ship Dock ship stays 18 hours (https://simcity-buildit.fandom.com/wiki/Cargo_Ship_Dock, retrieved 2026-11-28). */
  shipDurationMs: 18 * 60 * 60 * 1000,
  /** Quantity per slot is 1 to 4. Source: same guide. */
  baseMaxQty: 4,
  levelsPerQty: 1_000_000,
  maxQtyCap: 4,
  /** Crate reward = reference value of its items times this multiplier. */
  rewardMultiplier: 1.5, // UNSOURCED
  bonusFraction: 0,
  /** Golden Keys granted for a full shipment. UNSOURCED amount. */
  goldenKeyBonus: 1,
  /** Wait between a ship departing and the next one arriving. Sourced: a new ship arrives 6 hours later (Cargo_Ship_Dock, retrieved 2026-11-28). */
  arrivalWaitMs: 6 * 60 * 60 * 1000,
  /**
   * City_Cash cost to skip the wait: base plus a per-hour rate on the remaining wait. Sourced: speeding up the next
   * ship costs 10 SimCash and does not change with the time left (Cargo_Ship_Dock, retrieved 2026-11-28).
   */
  skipBaseCost: 10,
  skipCostPerHour: 0,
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

// Hot_Spot upgrade costs, bonus curve, max level and placement rule live in `hotspots.catalogue.ts`.

// ---- Trains (buildit-parity-gap-closure M2, Req 5-6) ----
/** Train tuning; every number is an unsourced placeholder (see docs/parity-sources.md). */
export const TRAINS = {
  trackBuildingId: "train_track",
  stationBuildingId: "train_station",
  /** Tiles travelled per second by a Train. */
  speedTilesPerSecond: 3,
  /** Seconds a Train waits at each station. */
  dwellSeconds: 20,
  /** Max Trains per Rail_Line. */
  maxTrains: 6,
} as const

// ---- Vu Tower (buildit-parity-gap-closure M3, Req 7) ----
/** Vu Tower tuning; every number except unlockPopulation and cost is an unsourced placeholder (see docs/parity-sources.md). */
export const VU_TOWER = {
  buildingId: "vu_tower",
  /** Population needed before the tower can be placed. */
  unlockPopulation: 90_000,
  /** Simoleons to build the tower. */
  cost: 40_000,
  /** Maximum tower level (sourced). Disasters, cooldowns and upgrade costs live in `vu.catalogue.ts`. */
  maxLevel: 18,
} as const

// ---- Contest of Mayors (buildit-parity-gap-closure M5, Req 9) ----
/** Contest tuning; all values are unsourced placeholders (see docs/parity-sources.md). */
export const CONTEST = {
  assignmentsPerWeek: 5,
  weeklyPassPointCap: 1_000_000,
  leagueCount: 6,
} as const

// Architect_Shop slot count, rotation interval and offer pool live in `architect.catalogue.ts`.

// ---- Mayor's Pass (Req 15, 17.2) ----
export const MAYORS_PASS = {
  /** Tiers on each track (Req 15.1). */
  tiers: 48,
  /** In-game price of each track in City_Cash; all purchases are simulated (Req 17.2). */
  price: { premium: 100, premium_plus: 250 } as const,
  /**
   * Temporary storage granted on buying Premium_Plus. `amount` 40 is sourced (https://simcity-buildit.fandom.com/wiki/Mayor's_Pass,
   * retrieved 2026-11-28); the wiki says the boost lasts for the season, and `durationMs` stays an unsourced placeholder.
   */
  premiumPlusStorageBoost: { amount: 40, durationMs: 7 * 24 * 60 * 60 * 1000 },
} as const


// ---- City Wars (mayors-network-online Req 6-9, 30) ----
export const CITY_WARS_CONFIG = {
  /** Matched Clubs' member counts differ by at most this many (30.1). */
  maxMemberDifference: 5,
  /** Sourced Club Wars phases: a 12 h preparation phase, then a 36 h attack phase (EA Answers FAQ, Club Wars wiki). */
  preparationMs: 12 * 3_600_000,
  attackMs: 36 * 3_600_000,
  /** After a war ends a Club waits this long before it can enter another (EA Help cool-down). */
  cooldownMs: 46 * 3_600_000,
  /** Round span = preparation + attack; scoring and combat run only during the attack phase. */
  roundDurationMs: 48 * 3_600_000,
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
  /** True while the card's effect is a placeholder pending in-game captures. */
  readonly approximate?: boolean
}

/**
 * Combat Disaster Cards: all 24 reported City Wars cards from
 * CITY_WARS_CARD_ROSTER. Per-card energy costs, War Supply needs, damage and
 * durations are unmeasured, so every card keeps the same generic placeholder
 * effect flagged `approximate` until captures establish the real values.
 */
export const DISASTER_CARDS: Readonly<Record<string, DisasterCardDef>> = Object.fromEntries(
  CITY_WARS_CARD_ROSTER.map((c) => [
    c.id,
    {
      id: c.id,
      name: c.name,
      points: 50,
      durationMs: 3_600_000,
      productionMultiplier: 0.5,
      incomeMultiplier: 0.5,
      approximate: true,
    } satisfies DisasterCardDef,
  ]),
)

