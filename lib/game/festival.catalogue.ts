// Festival of Lights catalogue (buildit-mechanics-parity-rebuild Req 13). Every constant has a row in docs/parity-sources.md.
// This file holds data only and must not import values from ./config (config.ts imports the festival buildings).

import type { BuildingDef, Cost } from "./config"

/** Festival_Season window as UTC timestamps (Req 13.6). Start is the 24 November 2026 update; the end is unsourced. */
export const FESTIVAL_SEASON = {
  startUtc: Date.UTC(2026, 10, 24, 0, 0, 0),
  endUtc: Date.UTC(2026, 11, 15, 0, 0, 0),
} as const

/** Remaining-time display refresh interval in ms (Req 13.6: at least once per second). */
export const FESTIVAL_COUNTDOWN_REFRESH_MS = 1000

/**
 * Festival_Token expiry rule (Req 13.8). The wiki page on seasonal currency says it expires when its season ends,
 * so the balance after the season is `keepFraction` of the balance, which is 0.
 */
export const FESTIVAL_TOKEN_EXPIRY = { keepFraction: 0 } as const

export const SERENITY_SHORE_ID = "serenity_shore"
export const SMALL_CANAL_ID = "small_canal"

/** Original names replace the former gap-closure placeholders (logged in docs/parity-changes.md). */
export const FESTIVAL_RENAMED_BUILDINGS: readonly { oldId: string; oldName: string; newId: string; newName: string }[] = [
  { oldId: "lantern_pier", oldName: "Lantern Pier", newId: SERENITY_SHORE_ID, newName: "Serenity Shore" },
  { oldId: "glimmer_canal", oldName: "Glimmer Canal", newId: SMALL_CANAL_ID, newName: "Small Canal" },
]

/** Highest level of an upgradeable festival building. */
export const FESTIVAL_MAX_LEVEL = 3

export interface FestivalUpgradeStep {
  /** Level the building has after this upgrade. */
  readonly toLevel: number
  readonly tokens: number
  readonly materials: Cost
  /** Appearance defined for the new level (Req 13.3). */
  readonly appearance: string
}

/** Per-level upgrade costs of the two upgradeable buildings (unsourced). Index 0 upgrades level 1 to 2. */
export const FESTIVAL_UPGRADES: Readonly<Record<string, readonly FestivalUpgradeStep[]>> = {
  [SERENITY_SHORE_ID]: [
    { toLevel: 2, tokens: 30, materials: { planks: 20, stone: 20 }, appearance: "shore_lanterns" },
    { toLevel: 3, tokens: 60, materials: { planks: 40, bricks: 30 }, appearance: "shore_floating_lanterns" },
  ],
  [SMALL_CANAL_ID]: [
    { toLevel: 2, tokens: 20, materials: { stone: 15 }, appearance: "canal_lit_banks" },
    { toLevel: 3, tokens: 40, materials: { stone: 30, bricks: 15 }, appearance: "canal_glow_bridge" },
  ],
}

/** Appearance shown at level 1. */
export const FESTIVAL_BASE_APPEARANCE: Readonly<Record<string, string>> = {
  [SERENITY_SHORE_ID]: "shore_plain",
  [SMALL_CANAL_ID]: "canal_plain",
}

export interface FestivalRewardTier {
  readonly tier: number
  /** Cumulative Festival_Tokens earned needed to claim. */
  readonly threshold: number
  readonly reward: { readonly simoleons?: number; readonly cityCash?: number }
}

/** Reward tiers by cumulative Festival_Tokens earned (unsourced). */
export const FESTIVAL_REWARD_TIERS: readonly FestivalRewardTier[] = [
  { tier: 1, threshold: 25, reward: { simoleons: 2000 } },
  { tier: 2, threshold: 75, reward: { simoleons: 5000 } },
  { tier: 3, threshold: 150, reward: { cityCash: 10 } },
  { tier: 4, threshold: 300, reward: { cityCash: 25 } },
]

/** Seasonal buildings. Serenity_Shore and Small_Canal are upgradeable; the light buildings are decorations. */
export const FESTIVAL_SEASONAL_BUILDINGS: readonly BuildingDef[] = [
  { id: SERENITY_SHORE_ID, name: "Serenity Shore", category: "park", width: 4, height: 2, cost: { coins: 4000, planks: 30 }, buildSeconds: 1200, unlockLevel: 10, seasonal: true },
  { id: SMALL_CANAL_ID, name: "Small Canal", category: "park", width: 2, height: 2, cost: { coins: 500, stone: 10 }, buildSeconds: 60, unlockLevel: 10, seasonal: true },
  { id: "lantern_garden", name: "Lantern Garden", category: "park", width: 2, height: 2, cost: { coins: 1500 }, buildSeconds: 300, unlockLevel: 10, seasonal: true },
  { id: "aurora_pavilion", name: "Aurora Pavilion", category: "park", width: 4, height: 4, cost: { coins: 5000 }, buildSeconds: 1500, unlockLevel: 12, seasonal: true },
  { id: "beacon_arch", name: "Beacon Arch", category: "park", width: 2, height: 2, cost: { coins: 2500 }, buildSeconds: 600, unlockLevel: 11, seasonal: true },
]
