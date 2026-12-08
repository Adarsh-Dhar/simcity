/**
 * Types and constants shared by the Community City server and client.
 * Must stay free of server-only imports (this file is bundled into the webview).
 */

import type { CommunityRank } from "./reputation"
import type { AllowanceView } from "./treasury"

export const COMMUNITY_CITY_ID = "community"

/** Redis keys and tables shared by community.ts and reputation.ts (kept here to avoid an import cycle). */
export const COMMUNITY_KEYS = {
  playerTable: "player",
  activity: "z:activity",
  contrib: "z:contrib",
  players: "z:players",
  /** Last time each player did something (score = epoch ms). Drives allowance eligibility. */
  seen: "z:seen",
} as const

/** Tunable balance settings (the design calls these "initial settings, not permanent"). */
export const COMMUNITY_CONFIG = {
  /** Wallet every new player starts with. */
  starterWallet: 1250,
  /** Treasury the shared city starts with. */
  starterTreasury: 25_000,
  /** Work orders per player per UTC day. */
  dailyWorkOrders: 3,
  /** Activity feed entries kept. */
  activityMax: 200,
} as const

export interface CommunityStats {
  /** Non-road buildings this player has placed. */
  built: number
  /** Total wallet money this player has spent on the city. */
  spent: number
}

/** What a player may see about themselves (and, without wallet, about others). */
export interface CommunityMe {
  id: string
  username: string
  /** Name of the subreddit this installation belongs to — the community city's name. */
  subredditName: string
  /** Activity rank (Newcomer to Steward). Scales daily work orders. */
  rank: CommunityRank
  wallet: number
  /** Today's spending allowance from the community treasury. */
  allowance: AllowanceView
  workOrdersLeft: number
  workOrdersPerDay: number
  isModerator: boolean
  /** True when the server was built with ADMIN_MODE — gates admin UI like Finish now. */
  adminMode: boolean
  stats: CommunityStats
}

export interface ActivityEntry {
  id: string
  at: number
  playerId: string
  username: string
  /** The City Action kind, e.g. "placeBuilding", or "daily" for the nightly snapshot. */
  kind: string
  /** Human-readable summary, e.g. "built Cottage". */
  summary: string
  /** Wallet money spent, if any. */
  cost?: number
}

export const COMMUNITY_ERRORS = {
  actionNotAllowed: "action_not_allowed",
  notOwner: "not_owner",
  modOnly: "mod_only",
  noWorkOrders: "no_work_orders",
  insufficientWallet: "insufficient_wallet",
  allowanceExceeded: "allowance_exceeded",
  dailyBudgetExceeded: "daily_budget_exceeded",
  treasuryFloor: "treasury_floor",
  unsupportedCost: "unsupported_cost",
  busy: "community_busy",
} as const
export type CommunityErrorCode = (typeof COMMUNITY_ERRORS)[keyof typeof COMMUNITY_ERRORS]
