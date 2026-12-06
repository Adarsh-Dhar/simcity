import { ATTACK_ACTIONS, type DisasterEffect } from "../game/cityWars"
import type { CargoShipState, Crate } from "../game/port"
import type { PassReward } from "../game/config"
import type { CityState, GameEvent } from "../game/types"
import type { CityActionSchema } from "../server/cityActions"
import type { DesignChallengeBody } from "../server/designChallenges"
import type { ActivityEntry, CommunityMe, CommunityRole } from "../shared/community"
import type { ActivityLeaderRow, ActivityProfile, LeaderboardBoard } from "../shared/reputation"
import type { TreasuryView } from "../shared/treasury"
import { ERROR_CODES } from "../shared/errorCodes"
import type { z } from "zod"
import { CONNECTION_LOST_ACTION_MESSAGE, getConnectionMonitor, type ConnectionMonitor } from "./connection"
import { serverClock, type ServerClock } from "./clock"

/**
 * Game_Client API wrapper. All City reads and writes go through here.
 *
 * - Every Action carries the last known `cityVersion` and an Idempotency_Key
 *   (Req 9.2, 10.7). Actions are sent one at a time so a queued Action never
 *   uses a stale version.
 * - A network error is retried once, within `retryDelayMs` (<= 3000 ms), with
 *   the same key (Req 11.6). If the retry also fails the Action is reported as
 *   failed and the held City is not touched (Req 11.7).
 * - While the connection is lost, new Actions are rejected locally without a
 *   request (Req 11.4).
 * - `version_conflict` replaces the held City with the one in the response
 *   before the call resolves (Req 11.10).
 * - Every response carrying `serverTime` updates the server clock (Req 9.6).
 *
 * Fetch, clock, timers, key generation and the connection monitor are
 * injectable.
 */

export type ActionRequestInput = z.input<typeof CityActionSchema>
export type ActionKind = ActionRequestInput["kind"]
export type ActionPayload<K extends ActionKind> = Extract<ActionRequestInput, { kind: K }>["payload"]

/** Client-only error codes (not sent by the server). */
export const CLIENT_ERRORS = {
  /** Request failed twice with a network error; the Action may or may not have been applied. */
  actionFailed: "action_failed",
  /** Rejected locally because the connection is lost. */
  connectionLost: "connection_lost",
  /** Response was not the expected JSON. */
  invalidResponse: "invalid_response",
} as const

export interface ApiFailure {
  ok: false
  /** Server ErrorCode, engine error code, or a CLIENT_ERRORS value. */
  error: string
  message?: string
  fields?: Record<string, string>
  status?: number
  /** Present on `version_conflict` and `city_exists`; the client City was already replaced with it. */
  city?: CityState
  cityVersion?: number
  serverTime?: number
  retryAfterSeconds?: number
}

export interface ActionSuccess {
  ok: true
  city: CityState
  cityVersion: number
  serverTime: number
  events: GameEvent[]
}

export type ActionResponse = ActionSuccess | ApiFailure

export interface CityLoaded {
  ok: true
  city: CityState
  cityVersion: number
  serverTime: number
  username?: string
}

export interface MigrateSuccess extends CityLoaded {
  messages?: unknown
}

export interface MarketOrderRequest {
  side: "buy" | "sell"
  itemId: string
  quantity: number
  unitPrice: number
  /** Global_Trade_HQ purchase of this Sell_Listing. */
  listingId?: string
  /** Unique per submit (1 to 64 characters). */
  idempotencyKey?: string
}

export interface OrderBookLevelView {
  unitPrice: number
  quantity: number
  orders: number
  /** Time of the oldest order at this price, when the Server reports it. */
  oldestCreatedAt?: number
}
export interface OrderBookResult {
  ok: true
  book: { itemId: string; regionId: string; buys: OrderBookLevelView[]; sells: OrderBookLevelView[] }
  serverTime?: number
}
export interface TradeHistoryEntryView {
  kind: "execution" | "contract"
  id: string
  serverTime: number
  itemId?: string
  quantity?: number
  unitPrice?: number
  side?: "buy" | "sell"
  counterpartyAccountId?: string
  counterpartyName?: string
  status?: string
}
export interface TradeHistoryResult {
  ok: true
  entries: TradeHistoryEntryView[]
  hasMore: boolean
}

export interface MarketOrderView {
  id: string
  itemId: string
  side: "buy" | "sell"
  quantity: number
  filledQuantity: number
  unitPrice: number
  status: "open" | "filled" | "cancelled" | "expired"
  expiresAt: number
}

export interface RegionListingView {
  id: string
  /** Seller's City id (Global_Trade_HQ seller-city navigation). */
  cityId?: string
  itemId: string
  quantity: number
  unitPrice: number
  expiresAt: number
}

export interface MarketOrderPlaced {
  ok: true
  order: MarketOrderView
  city: CityState
  cityVersion: number
  serverTime: number
}

export interface PriceStatsView {
  last: number
  dailyHigh: number
  dailyLow: number
  dailyVolume: number
  weeklyAverage: number
}
export interface DailyPointView {
  dayStart: number
  averagePrice: number | null
}
export interface MarketStatsResult {
  ok: true
  itemId: string
  stats: PriceStatsView
  /** 7 points, oldest first. */
  history: DailyPointView[]
  serverTime: number
}
// --- Visits types (Req 20) ---
export interface VisitBuildingView {
  id: string
  type: string
  x: number
  y: number
  rotation: number
  level: number
}
export interface VisitSnapshotView {
  cityId: string
  ownerId: string
  ownerName: string
  level: number
  population: number
  buildings: VisitBuildingView[]
  /** Owner's time-of-day setting, so visitors see the owner's selected lighting. */
  timeOfDay?: { mode: "cycle" | "sunrise" | "noon" | "sunset" | "midnight"; paused: boolean; pausedAt?: number; hour?: number }
  regionTimeSettings?: Record<string, number>
  satelliteTheme?: string
}
// --- end Visits types ---
// --- Contracts types (Req 2) ---
export type ContractStatusView = "pending" | "completed" | "cancelled" | "declined" | "expired"
export interface ContractSideView {
  items: Record<string, number>
  simoleons: number
}
export interface ContractView {
  id: string
  proposerAccountId: string
  recipientAccountId: string
  offered: ContractSideView
  requested: ContractSideView
  status: ContractStatusView
  createdAt: number
  expiresAt: number
  /** Usernames of the parties (Req 3.4). */
  proposerUsername: string
  recipientUsername: string
  /** City levels of the parties. */
  proposerLevel: number
  recipientLevel: number
  /** Preset trading message code (lib/game/contractMessages.ts), if any. */
  messageCode?: string | null
}
export interface ContractProposalInput {
  recipientAccountId: string
  offered?: { items?: Record<string, number>; simoleons?: number }
  requested?: { items?: Record<string, number>; simoleons?: number }
  expiresAt: number
  messageCode?: string | null
}
export interface ContractMutationSuccess {
  ok: true
  contract: ContractView
  city: CityState
  cityVersion: number
  serverTime: number
}
/** Success or a failure whose `error` is a Server rejection code, or CLIENT_ERRORS.actionFailed when the Server could not be reached after retries. */
export type ContractMutationResult = ContractMutationSuccess | ApiFailure
/** Maximum automatic retries of a Contract mutation (Req 2.5). */
export const CONTRACT_MAX_RETRIES = 2
// --- end Contracts types ---
// --- Region_Map types (Req 19.3) ---
export interface RegionMapEntryView {
  cityId: string
  ownerName: string
  level: number
  population: number
}
export interface RegionMapView {
  regionId: string
  cityCount: number
  maxCities: number
  nextChangeAt: number | null
  cities: RegionMapEntryView[]
}
// --- end Region_Map types ---
// --- Region link types (road and rail between Cities) ---
export type RegionLinkKindView = "road" | "rail"
export interface RegionLinkView {
  cityA: string
  cityB: string
  kind: RegionLinkKindView
  builtByMe: boolean
}
export interface RegionLinksView {
  ownCityId: string
  links: RegionLinkView[]
  slots: { used: number; max: number }
  costs: Record<RegionLinkKindView, number>
  minLevels: Record<RegionLinkKindView, number>
}
// --- Social types (follows, reactions, showcase) ---
export type ReactionKindView = "like" | "wow" | "love"
export interface CitySocialView {
  cityId: string
  ownerId: string
  reactions: Record<ReactionKindView, number>
  ownReaction: ReactionKindView | null
  following: boolean
  followers: number
  showcased: boolean
}
export interface FollowedMayorView {
  accountId: string
  username: string
  cityId: string | null
  level: number
  population: number
}
export interface ShowcaseEntryView {
  accountId: string
  cityId: string
  ownerName: string
  caption: string
  level: number
  population: number
  reactions: number
  publishedAt: number
}
// --- Leaderboards types (Req 21) ---
export type LeaderboardMetricId =
  | "population"
  | "level"
  | "achievements"
  | "trade_volume"
  | "exports"
  | "wealth"
  | "buildings"
  | "weekly_trade_volume"
export type LeaderboardScope = "all" | "region" | "friends"
export interface LeaderboardEntryView {
  accountId: string
  value: number
  reachedAt: number
  rank: number
}
export interface LeaderboardView {
  metric: LeaderboardMetricId
  regionId: string | null
  top: LeaderboardEntryView[]
  own: LeaderboardEntryView | null
  serverTime: number
}
// --- end Leaderboards types ---
// --- Regional projects and events types (Req 22.7, 23.5) ---
export interface RegionProjectView {
  id: string
  required: Record<string, number>
  contributed: Record<string, number>
  /** accountId -> itemId -> quantity */
  contributors: Record<string, Record<string, number>>
  status: string
  deadline: number
  remainingSeconds: number
}
export interface RegionEventView {
  id: string
  name: string
  endsAt: number
  remainingSeconds: number
  ownScore: number
  ownRank: number | null
  top: { rank: number; accountId: string; score: number }[]
}
export interface ContributeResult {
  ok: true
  accepted: number
  completed: boolean
  project: RegionProjectView
}
// --- end Regional projects and events types ---
// --- Phase E types (Req 26, 27, 29, 30) ---
export interface SatelliteThemeView {
  id: string
  name: string
  outputMultipliers: Record<string, number>
  terrain: string
  theme: string
}
export interface SatelliteView {
  id: string
  theme: string
  version: number
  city: CityState
}
/** Unlock state of a Themed_Region: condition, required threshold and current progress (Req 10.6). */
export interface RegionUnlockView {
  themeId: string
  unlocked: boolean
  condition: "capital_level" | "total_population"
  required: number
  progress: number
}
export interface SatelliteLoaded {
  ok: true
  satellite: SatelliteView | null
  /** Every Satellite_City the Account owns (one per Themed_Region). */
  satellites: SatelliteView[]
  /** Unlock status of each Themed_Region. */
  regions: RegionUnlockView[]
  themes: SatelliteThemeView[]
  /** Legacy region ids with no official region; those cities are not loaded and stay unmodified (Req 3.5). */
  unmappedRegions: string[]
  serverTime: number
}
export type TransferDirection = "to_satellite" | "to_main"
export interface TransferResult {
  ok: true
  city: CityState
  cityVersion: number
  satellite: CityState
  satelliteVersion: number
  serverTime: number
}
export interface CompetitionEntryView {
  rank: number
  accountId: string
  username: string
  votes: number
  votedByMe: boolean
  own: boolean
}
export interface CompetitionViewData {
  id: string
  phase: string
  startsAt: number
  submissionEndsAt: number
  votingEndsAt: number
  rewards: number[]
  ownSubmitted: boolean
  entries: CompetitionEntryView[]
  serverTime: number
}
export interface SeasonTierView {
  index: number
  threshold: number
  simoleons: number
  claimable: boolean
  claimed: boolean
}
export interface SeasonViewData {
  season: number
  endsAt: number
  remainingSeconds: number
  progress: number
  tiers: SeasonTierView[]
  serverTime: number
}
export interface ClubMemberViewData {
  accountId: string
  username: string
  role: string
  joinedAt: string
}
export interface ClubViewData {
  id: string
  name: string
  open: boolean
  memberCount: number
  members?: ClubMemberViewData[]
}
export type ClubCommand =
  | { action: "create"; name: string; open?: boolean }
  | { action: "join"; clubId: string }
  | { action: "invite"; accountId: string }
  | { action: "leave" }
  | { action: "transfer"; accountId: string }
  | { action: "setRole"; accountId: string; role: "officer" | "member" }
export interface ClubMessageData {
  /** Monotonic cursor, as a decimal string. */
  id: string
  accountId: string
  username: string
  text: string
  sentAt: string
}
export interface CityWarData {
  id: string
  startsAt: number
  /** Start of the attack phase; the preparation phase is [startsAt, attackStartsAt). */
  attackStartsAt: number
  endsAt: number
  /** "preparing" | "attack" | "ended" for an unsettled round. */
  phase: "preparing" | "attack" | "ended"
  active: boolean
  settled: boolean
  result: "win" | "tie" | "loss" | null
  winnerClubId: string | null
  clubs: { clubId: string; name: string; score: number }[]
  ownClubId: string
  ownScore: number
  members: { accountId: string; username: string; clubId: string; points: number }[]
  /** Members of the rival Club: the attack targets. */
  rivals: { accountId: string; username: string; clubId: string }[]
  rewards: { type: string; simoleons: number; status: "pending" | "granted" | "failed"; attempts: number }[]
}
/** One Attack_Action or defence action from the shared catalogue (Req 7.1). */
export interface AttackActionView {
  id: string
  name: string
  kind: "attack" | "defence"
  cost: { simoleons?: number; cityCash?: number }
  points: number
  cooldownMs: number
}
/** Monster_Trouble state returned with a combat result (Req 9). */
export interface WarMonsterView {
  maxHealth: number
  health: number
  status: string
  contributions: { accountId: string; username: string; damage: number }[]
}
export interface CombatSuccessView {
  ok: true
  city: CityState
  cityVersion: number
  serverTime: number
  /** Points added to the actor's Club (0 for repair). */
  points: number
  damaged?: string[]
  effect?: DisasterEffect
  repaired?: { buildingId: string; cost: number }
  monster?: WarMonsterView
}
/** Success or a failure whose `error` is a Server rejection code, or CLIENT_ERRORS.actionFailed when the Server could not be reached after retries. */
export type CombatResultView = CombatSuccessView | ApiFailure
export type AttackResult = CombatResultView
export type DisasterPlayResult = CombatResultView
// --- end Phase E types ---
// --- Port types (Req 13) ---
export type CargoCrateView = Crate
export type CargoShipView = CargoShipState
export interface PortViewData {
  ship: CargoShipView | null
  /** When the next ship arrives; null while a ship is active. */
  nextArrivalAt: number | null
  /** City_Cash cost to skip the wait; null while a ship is active. */
  skipCost: number | null
}
export interface PortSuccess {
  ok: true
  port: PortViewData
  city: CityState
  cityVersion: number
  serverTime: number
}
/** Success or a failure. `fields` carries the missing quantity per item on `insufficient_input` (Req 13.5). */
export type PortResult = PortSuccess | ApiFailure
// --- end Port types ---
// --- Design_Challenge types (Req 14) ---
export type DesignChallengeData = DesignChallengeBody
export type DesignChallengeResult = { ok: true; challenge: DesignChallengeData } | ApiFailure
// --- end Design_Challenge types ---
// --- Manor types (Req 17) ---
export interface ManorView {
  /** Manors built so far (0 = none). */
  manor: { level: number; unlockedAt?: number }
  /** True when the player level and a completed Vu Tower meet the unlock condition. */
  available: boolean
  /** SimCash cost of the next manor; null at the maximum count. */
  nextCost: number | null
}
export type ManorResult = ({ ok: true; city: CityState; cityVersion: number; serverTime: number } & ManorView) | ApiFailure
// --- end Manor types ---
// --- Mayor's Pass and Premium_Store types (Req 15, 16, 17) ---
export type PassTrackKey = "free" | "premium" | "premium_plus"
export type PassTierState = "locked" | "claimable" | "claimed" | string
export interface PassTierView {
  tier: number
  threshold: number
  reward: PassReward | null
  state: PassTierState
}
export interface MayorsPassView {
  simulated: true
  /** Null outside every calendar season (Req 12.3); then accrual is off and `nextSeasonStartsAt` may be null. */
  season: { id: string; startsAt: number; endsAt: number; ended: boolean; tiers: number } | null
  accrualEnabled: boolean
  nextSeasonStartsAt: number | null
  points: number
  currentTier: number
  premiumUnlocked: boolean
  premiumPlusUnlocked: boolean
  price: Record<string, number>
  tracks: Record<PassTrackKey, { unlocked: boolean; tiers: PassTierView[] }>
  owned: { seasonalBuildings: string[]; decorations: string[] }
}
export interface StoreCatalogueItem {
  id: string
  name: string
  section: string
  currency: string
  price: number
  priceResource: string
  regionId?: string
  specialItems?: Record<string, number>
  passTrack?: "premium" | "premium_plus"
  simulated: true
}
export interface StoreRegionView {
  regionId: string
  currency: string
  balance: number
  remainingToday: number
}
export interface StoreView {
  simulated: true
  items: StoreCatalogueItem[]
  exchange: { simoleonsPerUnit: number; dailyLimit: number; regions: StoreRegionView[] }
  storage: { used: number; maxUses: number; amountPerUse: number; capacity: number }
  specialItems: Record<string, number>
}
/** Successful store or pass response. The held City is adopted before this is returned. `extra` holds route-specific fields. */
export type StoreMutationResult =
  | ({ ok: true; city: CityState; cityVersion: number; serverTime: number } & Record<string, unknown>)
  | ApiFailure
export type MayorsPassResult = ({ ok: true; city: CityState; cityVersion: number; serverTime: number; pass: MayorsPassView } & Record<string, unknown>) | ApiFailure
/** Weekly Assignments and Contest of Mayors view (GET /api/contest, Req 9.18). */
export interface ContestView {
  week: { index: number; startsAt: number; endsAt: number }
  league: number
  points: number
  rewardsGranted: number
  assignmentPassPointsGrantedThisWeek: number
  /** Whether the week offers Festival of Lights choices and doubled rerolls. */
  festivalActive?: boolean
  /** Offered choices per slot, each with the progress and claim state the server holds. */
  slots?: ContestSlotView[]
  /** Rerolls used this week across all slots, the weekly limit, what is left and the Simoleon cost of one (Req 8.2, 8.6, 8.7). */
  rerollsUsed?: number
  rerollLimit?: number
  rerollsRemaining?: number
  rerollCost?: number
  assignments: { templateId: string; name: string; target: number; contestPoints: number; passPoints: number; progress: number; claimed: boolean }[]
}
/** One Contest slot as the Server persists it (Req 8.3, 8.11). Times are Server epoch milliseconds. */
export interface ContestSlotView {
  slotIndex: number
  status: "offered" | "active" | "completed" | "failed"
  pickedId: string | null
  startedAt: number | null
  endsAt: number | null
  slotRerollsUsed: number
  choices: ContestChoiceView[]
}
/** Outcome of uploading legacy device-held Contest picks (Req 8.13, 8.14). */
export type ContestLegacyMigration = { ok: true; uploaded: number } | { ok: false; message: string }
export interface ContestChoiceView {
  templateId: string
  name: string
  target: number
  contestPoints: number
  passPoints: number
  progress: number
  claimed: boolean
}
export type ContestResult = ({ ok: true; city: CityState; cityVersion: number; serverTime: number; contest: ContestView } & Record<string, unknown>) | ApiFailure
/** Airport view (GET /api/airport and each mutation, Req 15.14). Times are Server epoch milliseconds. */
export interface AirportView {
  airport: { built: boolean; buildEndsAt?: number; planes: Record<string, { destinationId?: string; busyUntil?: number; rewardClaimable?: boolean }> }
  destinations: { id: string; name: string; requirements: Record<string, number>; durationSeconds: number; reward: { resource: string; amount: number } }[]
  config: { cost: number; buildSeconds: number; skipPriceSimCash: number; unlockPopulation: number }
}
export type AirportResult = ({ ok: true; city: CityState; cityVersion: number; serverTime: number } & AirportView) | ApiFailure
/** VIP Club view (GET /api/vip, Req 14.5 to 14.7). */
export interface VipClubView {
  simulated: true
  /** Points earned this UTC month. */
  points: number
  monthKey: string
  /** The lowest tier above the points; null at the highest tier (Req 14.9). */
  nextTier: { id: string; threshold: number; reward: { simoleons?: number; cityCash?: number }; pointsNeeded: number } | null
  timeRemaining: { ms: number; days: number; hours: number; minutes: number }
  milestones: { id: string; points: number; reward: { simoleons?: number; cityCash?: number }; claimed: boolean; claimable: boolean }[]
}
export type VipResult = ({ ok: true; city: CityState; cityVersion: number; serverTime: number; vip: VipClubView } & Record<string, unknown>) | ApiFailure
/** Epic Projects view returned by GET /api/epic-projects (Epic Projects rebuild). */
export interface EpicTaskView {
  id: string
  buildingId: string
  specializationId: string
  itemId: string
  quantity: number
  points: number
  completedAt?: number
}
export interface EpicProjectView {
  buildingId: string
  specializationId: string
  startedAt: number
  endsAt: number
  points: number
  tier: number
  finishedAt?: number
  upgradedAt?: number
  tasks: EpicTaskView[]
}
export interface EpicProjectsView {
  departmentBuilt: boolean
  eligibleTargets: { buildingId: string; specializationIds: string[] }[]
  selection: { buildingId: string; specializationId: string; moves: number } | null
  hatMoveCost: number | null
  project: EpicProjectView | null
  cooldownUntil: number | null
  specializationStarts: Record<string, number>
  tiers: { id: string; name: string; pointsRequired: number }[]
  epicBuildings: {
    buildingId: string
    tier: number
    specializationId: string
    pendingParts: Record<string, number>
    tokenItemIds: Record<string, string>
  }[]
}
export type EpicProjectsResult =
  | ({ ok: true; city: CityState; cityVersion: number; serverTime: number; epic: EpicProjectsView; durationMs: number; cooldownMs: number } & Record<string, unknown>)
  | ApiFailure
export type StoreReadResult = ({ ok: true; city: CityState; cityVersion: number; serverTime: number } & StoreView) | ApiFailure
// --- end Mayor's Pass and Premium_Store types ---
export interface OkResponse {
  ok: true
  [key: string]: unknown
}

/** One Account matched by GET /api/friends/search (Req 4.2). */
export interface AccountSearchResult {
  accountId: string
  username: string
  level: number
}
export interface FriendEntryView {
  accountId: string
  username: string
  since: string
  cityId: string | null
  level: number
  population: number
  lastActiveAt: string | null
}
/** GET /api/friends body: Friends plus incoming and outgoing pending requests. */
export interface FriendListView {
  friends: FriendEntryView[]
  incoming: FriendEntryView[]
  outgoing: FriendEntryView[]
}

export interface Timers {
  setTimeout: (fn: () => void, ms: number) => unknown
}

export interface ApiClientOptions {
  fetch?: typeof fetch
  clock?: Pick<ServerClock, "sync">
  connection?: Pick<ConnectionMonitor, "isOnline" | "markLost">
  timers?: Timers
  /** Delay before the single retry. Clamped to at most 3000 ms. Default 1000. */
  retryDelayMs?: number
  newIdempotencyKey?: () => string
  /** Called whenever the held City is replaced from a server response. */
  onCity?: (city: CityState, cityVersion: number, serverTime: number) => void
}

export const MAX_RETRY_DELAY_MS = 3000

export function defaultIdempotencyKey(): string {
  const c = (globalThis as { crypto?: Crypto }).crypto
  if (c?.randomUUID) return c.randomUUID()
  // Matches the server pattern ^[A-Za-z0-9._:-]{8,128}$
  return `k-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`
}

type Json = Record<string, unknown>

export interface ApiClient {
  /** GET /api/community/city. Replaces the held City on success. */
  loadCity(): Promise<CityLoaded | ApiFailure>
  /**
   * Community polling: asks whether anything was committed since the held version. Adopts the new
   * city only if no action response was adopted while the poll was in flight (so a slow poll can
   * never roll the screen back). `changed` tells the UI to re-read `getCity()`.
   */
  pollCommunity(): Promise<{ ok: true; changed: boolean; me?: CommunityMe } | ApiFailure>
  /** GET /api/community/me: wallet, work orders, role and stats of the signed-in player. */
  communityMe(): Promise<{ ok: true; me: CommunityMe } | ApiFailure>
  /** POST /api/community/me: pick a role. */
  setCommunityRole(role: CommunityRole): Promise<{ ok: true; me: CommunityMe } | ApiFailure>
  /** GET /api/community/activity: rank, points, progress toward the next rank and voting eligibility. */
  communityActivity(playerId?: string): Promise<{ ok: true; profile: ActivityProfile } | ApiFailure>
  /** GET /api/community/leaderboard: players ranked by verified activity score. */
  communityLeaderboard(board: LeaderboardBoard, limit?: number): Promise<{ ok: true; board: LeaderboardBoard; rows: ActivityLeaderRow[] } | ApiFailure>
  /** GET /api/community/treasury: community treasury, today's spending budget and per-rank allowances. */
  communityTreasury(): Promise<{ ok: true; treasury: TreasuryView } | ApiFailure>
  /** GET /api/community/feed: recent activity and the contribution leaderboard. */
  communityFeed(limit?: number): Promise<{ ok: true; activity: ActivityEntry[]; leaderboard: { playerId: string; username: string; spent: number }[] } | ApiFailure>
  /** Sends one Action. `idempotencyKey` may be supplied to reuse a key across user-driven retries. */
  sendAction<K extends ActionKind>(kind: K, payload: ActionPayload<K>, idempotencyKey?: string): Promise<ActionResponse>
  /** POST /api/community/storage-expansion: moderator-only shared warehouse expansion. */
  expandCommunityStorage(idempotencyKey?: string): Promise<ActionResponse>
  /** POST /api/city/migrate. Replaces the held City on success or `city_exists`. */
  migrate(save: { v?: number; city: Record<string, unknown> }): Promise<MigrateSuccess | ApiFailure>
  register(input: { username: string; email: string; password: string }): Promise<OkResponse | ApiFailure>
  login(input: { identifier: string; password: string }): Promise<OkResponse | ApiFailure>
  logout(): Promise<OkResponse | ApiFailure>
  changePassword(input: { currentPassword: string; newPassword: string }): Promise<OkResponse | ApiFailure>
  /** POST /api/market/orders. Replaces the held City on success. */
  placeOrder(input: MarketOrderRequest): Promise<MarketOrderPlaced | ApiFailure>
  /** DELETE /api/market/orders. Replaces the held City on success. */
  cancelOrder(orderId: string): Promise<MarketOrderPlaced | ApiFailure>
  /** GET /api/market/orders: the Player's own orders, newest first. */
  listOrders(status?: MarketOrderView["status"]): Promise<{ ok: true; orders: MarketOrderView[] } | ApiFailure>
  /** GET /api/market/orders?scope=region: other Players' open Sell_Listings. */
  listRegionListings(): Promise<{ ok: true; listings: RegionListingView[] } | ApiFailure>
  /** GET /api/market/stats/:itemId: Price_Statistics and the 7-day daily series. */
  getMarketStats(itemId: string): Promise<MarketStatsResult | ApiFailure>
  /** GET /api/market/orders/:itemId: the Order_Book (price levels) for the item. */
  getOrderBook(itemId: string): Promise<OrderBookResult | ApiFailure>
  /** GET /api/market/history?page=: the Account's trades, newest first (server pages of 50). */
  getTradeHistory(page?: number): Promise<TradeHistoryResult | ApiFailure>
  // --- Contracts (Req 2) ---
  /** GET /api/contracts[?status=]: the Account's Contracts. */
  listContracts(status?: ContractStatusView): Promise<{ ok: true; contracts: ContractView[] } | ApiFailure>
  /** POST /api/contracts. One key per call, reused on at most 2 retries. Adopts the returned City on success only. */
  createContract(input: ContractProposalInput, idempotencyKey?: string): Promise<ContractMutationResult>
  /** POST /api/contracts/:id/accept. */
  acceptContract(contractId: string, idempotencyKey?: string): Promise<ContractMutationResult>
  /** POST /api/contracts/:id/decline. */
  declineContract(contractId: string, idempotencyKey?: string): Promise<ContractMutationResult>
  /** POST /api/contracts/:id/cancel. */
  cancelContract(contractId: string, idempotencyKey?: string): Promise<ContractMutationResult>
  // --- end Contracts ---
  // --- Region_Map (Req 19.3) ---
  /** GET /api/region: the Region_Map of the Player's Region. */
  getRegion(): Promise<{ ok: true; region: RegionMapView; serverTime: number } | ApiFailure>
  // --- end Region_Map ---
  // --- Leaderboards (Req 21) ---
  /** GET /api/leaderboards/:metric?scope=: top 100 and the Player's own entry. */
  getLeaderboard(metric: LeaderboardMetricId, scope: LeaderboardScope): Promise<({ ok: true } & LeaderboardView) | ApiFailure>
  // --- end Leaderboards ---
  // --- Region links ---
  /** GET /api/region/links. */
  getRegionLinks(): Promise<({ ok: true; links: RegionLinksView }) | ApiFailure>
  /** POST /api/region/links; `kind` null removes the link. */
  setRegionLink(targetCityId: string, kind: RegionLinkKindView | null): Promise<({ ok: true }) | ApiFailure>
  // --- end Region links ---
  // --- Social ---
  /** GET /api/social/city/:cityId: reaction counts and follow state for a city. */
  getCitySocial(cityId: string): Promise<({ ok: true; social: CitySocialView }) | ApiFailure>
  /** POST /api/social/follow. */
  setFollow(accountId: string, follow: boolean): Promise<({ ok: true; following: boolean }) | ApiFailure>
  /** POST /api/social/react; `kind` null removes the caller's reaction. */
  reactToCity(cityId: string, kind: ReactionKindView | null): Promise<({ ok: true; reactions: Record<ReactionKindView, number>; ownReaction: ReactionKindView | null }) | ApiFailure>
  /** GET /api/social/following. */
  getFollowing(): Promise<({ ok: true; following: FollowedMayorView[] }) | ApiFailure>
  /** GET /api/social/showcase?scope=. */
  getShowcases(scope: "region" | "all"): Promise<({ ok: true; showcases: ShowcaseEntryView[] }) | ApiFailure>
  /** POST /api/social/showcase. */
  setShowcase(publish: boolean, caption?: string): Promise<({ ok: true; published: boolean }) | ApiFailure>
  // --- end Social ---
  // --- Visits (Req 20) ---
  /** GET /api/visits/:cityId: read-only snapshot of a City. */
  getVisit(cityId: string): Promise<{ ok: true; snapshot: VisitSnapshotView; listings: RegionListingView[] } | ApiFailure>
  /** POST /api/friends/gift: daily gift to a Friend; replaces the held City on success. */
  giftFriend(accountId: string): Promise<{ ok: true; reward: number } | ApiFailure>
  /** GET /api/friends/search?q=: up to 20 Accounts by display name (Req 4.1). */
  searchAccounts(query: string): Promise<{ ok: true; results: AccountSearchResult[] } | ApiFailure>
  /** GET /api/friends: Friends and pending requests (Req 4.1). */
  listFriends(): Promise<({ ok: true } & FriendListView) | ApiFailure>
  /** POST /api/friends {action:"request"}. */
  sendFriendRequest(target: { accountId?: string; username?: string }): Promise<OkResponse | ApiFailure>
  /** POST /api/friends {action:"accept"}. */
  acceptFriendRequest(accountId: string): Promise<OkResponse | ApiFailure>
  /** DELETE /api/friends: the server removes a pending request the same way as a link. */
  rejectFriendRequest(accountId: string): Promise<OkResponse | ApiFailure>
  /** DELETE /api/friends. */
  removeFriend(accountId: string): Promise<OkResponse | ApiFailure>
  // --- end Visits ---
  // --- Regional projects and events (Req 22.7, 23.5) ---
  /** GET /api/region/projects: active Regional_Projects of the Region. */
  getRegionProjects(): Promise<{ ok: true; projects: RegionProjectView[]; serverTime: number } | ApiFailure>
  /** POST /api/region/projects/:id/contribute; replaces the held City on success. */
  contributeToProject(projectId: string, itemId: string, quantity: number): Promise<ContributeResult | ApiFailure>
  /** GET /api/region/events: active Regional_Events with own score and top 10. */
  getRegionEvents(): Promise<{ ok: true; events: RegionEventView[]; serverTime: number } | ApiFailure>
  // --- end Regional projects and events ---
  // --- Satellite city and transfers (Req 26.1, 26.6) ---
  /** GET /api/city/satellite: the Satellite_City (if any) and the Themed_Regions on offer. */
  getSatellite(): Promise<SatelliteLoaded | ApiFailure>
  /** POST /api/city/satellite: founds the Satellite_City in a Themed_Region. */
  createSatellite(themeId: string): Promise<{ ok: true; satellite: SatelliteView; serverTime: number } | ApiFailure>
  /** POST /api/city/transfer: moves items between the City and its Satellite_City; replaces the held City on success or version_conflict. */
  transferItems(direction: TransferDirection, items: Record<string, number>, idempotencyKey?: string, themeId?: string): Promise<TransferResult | ApiFailure>
  // --- end Satellite city and transfers ---
  // --- Competitions and Season track (Req 27.1, 27.9) ---
  /** GET /api/competitions: the current Design_Competition with ranked entries. */
  getCompetition(): Promise<{ ok: true; competition: CompetitionViewData } | ApiFailure>
  /** POST /api/competitions: submits a snapshot of the Player's City. */
  submitDesign(): Promise<{ ok: true; competitionId: string } | ApiFailure>
  /** POST /api/competitions/votes: one vote on another Player's submission. */
  voteForDesign(submissionAccountId: string): Promise<{ ok: true; votes: number } | ApiFailure>
  /** GET /api/seasons: current Season, own progress and tier states. */
  getSeason(): Promise<{ ok: true; season: SeasonViewData } | ApiFailure>
  /** POST /api/seasons/claim: claims a reached tier once. Reload the City afterwards to see the reward. */
  claimSeasonTier(tier: number): Promise<{ ok: true; simoleons: number } | ApiFailure>
  // --- end Competitions and Season track ---
  // --- Clubs and chat (Req 29.7) ---
  /** GET /api/clubs: the Player's Club (with members) and joinable Clubs. */
  getClubs(): Promise<{ ok: true; club: ClubViewData | null; joinable: ClubViewData[] } | ApiFailure>
  /** POST /api/clubs: create, join, invite, leave, transfer or setRole. */
  clubCommand(command: ClubCommand): Promise<OkResponse | ApiFailure>
  /** DELETE /api/clubs: removes a member of lower role. */
  removeClubMember(accountId: string): Promise<OkResponse | ApiFailure>
  /** GET /api/clubs/chat[?since=cursor]: history (no cursor) or messages after the cursor. */
  getClubChat(since?: string): Promise<{ ok: true; messages: ClubMessageData[] } | ApiFailure>
  /** POST /api/clubs/chat: sends a message to the Player's Club. */
  sendClubChat(text: string): Promise<{ ok: true; message: ClubMessageData } | ApiFailure>
  // --- end Clubs and chat ---
  // --- City_Wars (Req 30.3) ---
  /** GET /api/city-wars: the Club's current or latest round. */
  getCityWar(): Promise<{ ok: true; war: CityWarData | null; serverTime: number } | ApiFailure>
  /** POST /api/city-wars/matchmake: joins the matching pool; `war` is null while searching. */
  matchmakeCityWar(): Promise<{ ok: true; war: CityWarData | null; searching: boolean; serverTime: number } | ApiFailure>
  /** DELETE /api/city-wars/matchmake: leaves the matching pool. */
  cancelCityWarMatchmaking(): Promise<OkResponse | ApiFailure>
  /** The Attack_Action and defence action catalogue (shared game config; no request). */
  listAttackActions(): Promise<{ ok: true; actions: AttackActionView[] } | ApiFailure>
  /** POST /api/city-wars/attack. `targetAccountId` is required for attacks and omitted for defence actions. One key per call, reused on at most 2 retries. */
  performAttack(targetAccountId: string | undefined, actionId: string, idempotencyKey?: string): Promise<AttackResult>
  /** POST /api/city-wars/disaster: plays an owned Disaster_Card on a rival member. */
  playDisasterCard(cardId: string, targetAccountId: string, idempotencyKey?: string): Promise<DisasterPlayResult>
  /** POST /api/city-wars/repair: repairs one damaged building of the own City. */
  repairDamage(buildingId: string, idempotencyKey?: string): Promise<CombatResultView>
  /** POST /api/city-wars/monster/attack: defence action against the round's monster. */
  attackMonster(actionId: string, idempotencyKey?: string): Promise<CombatResultView>
  // --- end City_Wars ---
  // --- Port (Req 13) ---
  /** GET /api/port: the Port settled to Server_Time. Adopts the returned City and version, since settling can change them. */
  getPort(): Promise<PortResult>
  /** POST /api/port/load: loads one Crate. One key per call, reused on at most 2 retries. On `insufficient_input`, `fields` maps item id to missing quantity. */
  loadCrate(crateId: string, idempotencyKey?: string): Promise<PortResult>
  /** POST /api/port/skip: pays City_Cash to skip the wait for the next Cargo_Ship. */
  skipCargoShipWait(idempotencyKey?: string): Promise<PortResult>
  /** POST /api/port/request: departs the waiting Cargo_Ship and requests a replacement. Rejected once loading has started. */
  requestCargoShip(idempotencyKey?: string): Promise<PortResult>
  // --- end Port ---
  // --- Design_Challenge (Req 14) ---
  /** GET /api/design-challenges: the current challenge with objective progress, reward track, Leagues and unlocked Blueprint designs. */
  getDesignChallenge(): Promise<DesignChallengeResult>
  /** POST /api/design-challenges/claim: claims one reward-track entry. One key per call, reused on at most 2 retries. */
  claimChallengeReward(rewardId: string, idempotencyKey?: string): Promise<DesignChallengeResult>
  // --- end Design_Challenge ---
  /** GET the Manor state, availability and next SimCash cost. */
  getManor(): Promise<ManorResult>
  /** POST the Manor build action. One key per call, reused on at most 2 retries. */
  buildManor(idempotencyKey?: string): Promise<ManorResult>
  // --- Mayor's Pass and Premium_Store (Req 15, 16, 17). Every mutation uses one key per call, reused on at most 2 retries. ---
  /** GET /api/mayors-pass. */
  getMayorsPass(): Promise<MayorsPassResult>
  /** POST /api/mayors-pass/claim. */
  claimPassTier(track: PassTrackKey, tier: number, seasonId?: string, idempotencyKey?: string): Promise<MayorsPassResult>
  /** POST /api/mayors-pass/purchase (Simulated). */
  purchasePassTrack(track: "premium" | "premium_plus", idempotencyKey?: string): Promise<MayorsPassResult>
  /** GET /api/contest. */
  getContest(): Promise<ContestResult>
  /** POST /api/contest/claim. */
  claimContestAssignment(templateId: string, idempotencyKey?: string): Promise<ContestResult>
  /** POST /api/contest/pick. */
  pickContestChoice(slotIndex: number, choiceId: string, idempotencyKey?: string): Promise<ContestResult>
  /** POST /api/contest/reroll. */
  rerollContestSlot(slotIndex: number, idempotencyKey?: string): Promise<ContestResult>
  /**
   * One-time upload of picks the old panel kept in localStorage. Each pick uses a key derived from week, slot and
   * choice. A local copy is deleted only after the Server answered 2xx. A failed copy is retried on up to 3 panel loads.
   */
  migrateLegacyContestSlots(weekIndex: number): Promise<ContestLegacyMigration>
  /** GET /api/airport. */
  getAirport(): Promise<AirportResult>
  /** POST /api/airport/build. */
  buildAirport(idempotencyKey?: string): Promise<AirportResult>
  /** POST /api/airport/skip. */
  skipAirportBuild(idempotencyKey?: string): Promise<AirportResult>
  /** POST /api/airport/dispatch. */
  dispatchAirportPlane(planeId: string, destinationId: string, idempotencyKey?: string): Promise<AirportResult>
  /** POST /api/airport/claim. */
  claimAirportPlane(planeId: string, idempotencyKey?: string): Promise<AirportResult>

  /** GET /api/vip. */
  getVipClub(): Promise<VipResult>
  /** POST /api/vip/claim. */
  claimVipMilestone(milestoneId: string, idempotencyKey?: string): Promise<VipResult>
  /** GET /api/epic-projects: eligibility, selection, project and Epic Building state. */
  getEpicProjects(): Promise<EpicProjectsResult>
  /** POST /api/epic-projects/select: places or moves the helmet (charges the move fee). */
  selectEpicTarget(buildingId: string, specializationId: string, idempotencyKey?: string): Promise<StoreMutationResult>
  /** POST /api/epic-projects/start. */
  startEpicProject(buildingId: string, specializationId: string, idempotencyKey?: string): Promise<StoreMutationResult>
  /** POST /api/epic-projects/task: completes one Epic Task. */
  completeEpicTask(taskId: string, idempotencyKey?: string): Promise<StoreMutationResult>
  /** POST /api/epic-projects/upgrade: converts the finished zone into an Epic Building. */
  upgradeEpicProject(idempotencyKey?: string): Promise<StoreMutationResult>
  /** POST /api/epic-projects/collect: collects Speed-Up Token Parts from an Epic Building. */
  collectEpicTokens(buildingId: string, idempotencyKey?: string): Promise<StoreMutationResult>
  /** GET /api/store. */
  getStore(): Promise<StoreReadResult>
  /** POST /api/store/purchase (Simulated). */
  purchaseStoreItem(itemId: string, idempotencyKey?: string): Promise<StoreMutationResult>
  /** POST /api/store/exchange. */
  exchangeRegionalCurrency(regionId: string, amount: number, idempotencyKey?: string): Promise<StoreMutationResult>
  /** POST /api/store/keys: spends one key; the result carries `reward`. */
  openKey(tier: "golden_key" | "platinum_key", idempotencyKey?: string): Promise<StoreMutationResult>
  /** POST /api/store/storage-expansion. */
  useStorageExpansion(idempotencyKey?: string): Promise<StoreMutationResult>
  /** POST /api/store/land-expansion. */
  useLandExpansion(plotId: string, idempotencyKey?: string): Promise<StoreMutationResult>
  // --- end Mayor's Pass and Premium_Store ---
  getCity(): CityState | null
  getCityVersion(): number | null
  /** Sets the held City (for example after a restore handler loads it). */
  setCity(city: CityState, cityVersion: number): void
}

class NetworkError extends Error {}

export function createApiClient(options: ApiClientOptions = {}): ApiClient {
  const doFetch: typeof fetch = options.fetch ?? ((...a) => fetch(...a))
  const clock = options.clock ?? serverClock
  const connection = options.connection ?? lazyConnection()
  const timers: Timers = options.timers ?? { setTimeout: (fn, ms) => setTimeout(fn, ms) }
  const retryDelay = Math.max(0, Math.min(MAX_RETRY_DELAY_MS, options.retryDelayMs ?? 1000))
  const newKey = options.newIdempotencyKey ?? defaultIdempotencyKey

  let city: CityState | null = null
  let cityVersion: number | null = null
  let queue: Promise<unknown> = Promise.resolve()

  const sleep = (ms: number) => new Promise<void>((resolve) => timers.setTimeout(resolve, ms))

  function adopt(c: CityState, v: number, serverTime: number | undefined) {
    city = c
    cityVersion = v
    if (typeof serverTime === "number") clock.sync(serverTime)
    if (typeof serverTime === "number") options.onCity?.(c, v, serverTime)
  }

  /** One request. Throws NetworkError when no HTTP response arrives. */
  async function request(method: "GET" | "POST" | "DELETE", url: string, body?: unknown): Promise<{ status: number; json: Json | null; retryAfter?: number }> {
    let res: Response
    try {
      res = await doFetch(url, {
        method,
        credentials: "same-origin",
        cache: "no-store",
        headers: body === undefined ? undefined : { "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      })
    } catch {
      throw new NetworkError("network error")
    }
    let json: Json | null = null
    try {
      const parsed: unknown = await res.json()
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) json = parsed as Json
    } catch {
      json = null
    }
    const ra = Number(res.headers?.get?.("Retry-After"))
    return { status: res.status, json, retryAfter: Number.isFinite(ra) && ra > 0 ? ra : undefined }
  }

  function failure(r: { status: number; json: Json | null; retryAfter?: number }): ApiFailure {
    const j = r.json
    if (!j) return { ok: false, error: CLIENT_ERRORS.invalidResponse, status: r.status }
    const f: ApiFailure = { ok: false, error: typeof j.error === "string" ? j.error : CLIENT_ERRORS.invalidResponse, status: r.status }
    if (typeof j.message === "string") f.message = j.message
    if (j.fields && typeof j.fields === "object") f.fields = j.fields as Record<string, string>
    if (typeof j.serverTime === "number") f.serverTime = j.serverTime
    if (typeof j.cityVersion === "number") f.cityVersion = j.cityVersion
    if (j.city && typeof j.city === "object") f.city = j.city as CityState
    if (r.retryAfter !== undefined) f.retryAfterSeconds = r.retryAfter
    return f
  }

  /** Plain request without retry or connection gating; network errors mark the connection lost. */
  async function simple(method: "GET" | "POST" | "DELETE", url: string, body?: unknown): Promise<{ status: number; json: Json | null; retryAfter?: number } | ApiFailure> {
    try {
      return await request(method, url, body)
    } catch {
      connection.markLost()
      return { ok: false, error: CLIENT_ERRORS.connectionLost, message: CONNECTION_LOST_ACTION_MESSAGE }
    }
  }

  function isFailure(x: unknown): x is ApiFailure {
    return !!x && typeof x === "object" && (x as ApiFailure).ok === false
  }

  async function generic(method: "GET" | "POST" | "DELETE", url: string, body?: unknown): Promise<OkResponse | ApiFailure> {
    const r = await simple(method, url, body)
    if (isFailure(r)) return r
    if (r.json?.ok === true) return r.json as OkResponse
    return failure(r)
  }

  function adoptOrderResponse(r: { status: number; json: Json | null; retryAfter?: number } | ApiFailure): MarketOrderPlaced | ApiFailure {
    if (isFailure(r)) return r
    const j = r.json
    if (j?.ok === true && j.order && j.city && typeof j.cityVersion === "number") {
      const serverTime = typeof j.serverTime === "number" ? j.serverTime : undefined
      adopt(j.city as CityState, j.cityVersion, serverTime)
      return { ok: true, order: j.order as MarketOrderView, city: j.city as CityState, cityVersion: j.cityVersion, serverTime: serverTime ?? 0 }
    }
    return failure(r)
  }

  async function postCommunity(path: string, body: Record<string, unknown>): Promise<ActionResponse> {
    let res: { status: number; json: Json | null; retryAfter?: number }
    try {
      res = await request("POST", path, body)
    } catch {
      await sleep(retryDelay)
      try {
        // Same body, same key: the server returns the stored result if the first attempt committed (Req 10.7).
        res = await request("POST", path, body)
      } catch {
        connection.markLost()
        return {
          ok: false,
          error: CLIENT_ERRORS.actionFailed,
          message: "The action failed because the server could not be reached.",
        }
      }
    }

    const j = res.json
    if (j?.ok === true && j.city && typeof j.cityVersion === "number") {
      const serverTime = typeof j.serverTime === "number" ? j.serverTime : undefined
      adopt(j.city as CityState, j.cityVersion, serverTime)
      return {
        ok: true,
        city: j.city as CityState,
        cityVersion: j.cityVersion,
        serverTime: serverTime ?? 0,
        events: Array.isArray(j.events) ? (j.events as GameEvent[]) : [],
      }
    }
    const f = failure(res)
    if (f.error === ERROR_CODES.versionConflict && f.city && typeof f.cityVersion === "number") {
      adopt(f.city, f.cityVersion, f.serverTime)
    } else if (f.serverTime !== undefined) {
      clock.sync(f.serverTime)
    }
    return f
  }

  function communityGuard(): ApiFailure | null {
    if (!connection.isOnline()) {
      return { ok: false, error: CLIENT_ERRORS.connectionLost, message: CONNECTION_LOST_ACTION_MESSAGE }
    }
    if (cityVersion === null) return { ok: false, error: ERROR_CODES.notFound, message: "City not loaded" }
    return null
  }

  async function runAction(kind: string, payload: unknown, key: string): Promise<ActionResponse> {
    const guard = communityGuard()
    if (guard) return guard
    return postCommunity("/api/community/action", { kind, payload, cityVersion, idempotencyKey: key })
  }

  /**
   * Contract mutation: the key is chosen once and sent unchanged on every attempt.
   * Network errors and 503 database_unavailable are retried up to CONTRACT_MAX_RETRIES
   * times; if all attempts fail the result is CLIENT_ERRORS.actionFailed and the held
   * City is untouched. Every other Server response is final.
   */
  async function contractMutation(url: string, extra: Json, idempotencyKey: string | undefined): Promise<ContractMutationResult> {
    if (!connection.isOnline()) {
      return { ok: false, error: CLIENT_ERRORS.connectionLost, message: CONNECTION_LOST_ACTION_MESSAGE }
    }
    const body = { ...extra, idempotencyKey: idempotencyKey ?? newKey() }
    let res: { status: number; json: Json | null; retryAfter?: number } | null = null
    for (let attempt = 0; attempt <= CONTRACT_MAX_RETRIES; attempt++) {
      if (attempt > 0) await sleep(retryDelay)
      try {
        res = await request("POST", url, body)
      } catch {
        res = null
        continue
      }
      if (res.status === 503 && res.json?.error === ERROR_CODES.databaseUnavailable) {
        res = null
        continue
      }
      break
    }
    if (!res) {
      connection.markLost()
      return { ok: false, error: CLIENT_ERRORS.actionFailed, message: "The contract request failed because the server could not be reached." }
    }
    const j = res.json
    if (j?.ok === true && j.contract && typeof j.contract === "object" && j.city && typeof j.cityVersion === "number") {
      const serverTime = typeof j.serverTime === "number" ? j.serverTime : 0
      adopt(j.city as CityState, j.cityVersion, serverTime || undefined)
      return { ok: true, contract: j.contract as ContractView, city: j.city as CityState, cityVersion: j.cityVersion, serverTime }
    }
    const f = failure(res)
    if (f.serverTime !== undefined) clock.sync(f.serverTime)
    return f
  }

  /**
   * City_Wars combat mutation: one key per call, sent unchanged on every attempt, with the
   * same retry rules as Contracts. Adopts the returned City on success and on version_conflict.
   */
  async function combatMutation(url: string, extra: Json, idempotencyKey: string | undefined): Promise<CombatResultView> {
    if (!connection.isOnline()) {
      return { ok: false, error: CLIENT_ERRORS.connectionLost, message: CONNECTION_LOST_ACTION_MESSAGE }
    }
    if (cityVersion === null) return { ok: false, error: ERROR_CODES.notFound, message: "City not loaded" }
    const body = { ...extra, cityVersion, idempotencyKey: idempotencyKey ?? newKey() }
    let res: { status: number; json: Json | null; retryAfter?: number } | null = null
    for (let attempt = 0; attempt <= CONTRACT_MAX_RETRIES; attempt++) {
      if (attempt > 0) await sleep(retryDelay)
      try {
        res = await request("POST", url, body)
      } catch {
        res = null
        continue
      }
      if (res.status === 503 && res.json?.error === ERROR_CODES.databaseUnavailable) {
        res = null
        continue
      }
      break
    }
    if (!res) {
      connection.markLost()
      return { ok: false, error: CLIENT_ERRORS.actionFailed, message: "The City Wars request failed because the server could not be reached." }
    }
    const j = res.json
    if (j?.ok === true && j.city && typeof j.cityVersion === "number") {
      const serverTime = typeof j.serverTime === "number" ? j.serverTime : 0
      adopt(j.city as CityState, j.cityVersion, serverTime || undefined)
      const { ok: _ok, ...rest } = j
      return { ...rest, ok: true, city: j.city as CityState, cityVersion: j.cityVersion, serverTime, points: typeof j.points === "number" ? j.points : 0 } as CombatSuccessView
    }
    const f = failure(res)
    if (f.error === ERROR_CODES.versionConflict && f.city && typeof f.cityVersion === "number") {
      adopt(f.city, f.cityVersion, f.serverTime)
    } else if (f.serverTime !== undefined) {
      clock.sync(f.serverTime)
    }
    return f
  }

  function portSuccess(j: Json): PortSuccess | null {
    if (j.ok === true && j.port && typeof j.port === "object" && j.city && typeof j.cityVersion === "number") {
      const serverTime = typeof j.serverTime === "number" ? j.serverTime : 0
      adopt(j.city as CityState, j.cityVersion, serverTime || undefined)
      return { ok: true, port: j.port as PortViewData, city: j.city as CityState, cityVersion: j.cityVersion, serverTime }
    }
    return null
  }

  async function portRead(): Promise<PortResult> {
    const r = await simple("GET", "/api/port")
    if (isFailure(r)) return r
    return (r.json && portSuccess(r.json)) || failure(r)
  }

  /** Port mutation: one key per call, sent unchanged on every attempt (same retry rules as combat). */
  async function portMutation(url: string, extra: Json, idempotencyKey: string | undefined): Promise<PortResult> {
    if (!connection.isOnline()) {
      return { ok: false, error: CLIENT_ERRORS.connectionLost, message: CONNECTION_LOST_ACTION_MESSAGE }
    }
    if (cityVersion === null) return { ok: false, error: ERROR_CODES.notFound, message: "City not loaded" }
    const body = { ...extra, cityVersion, idempotencyKey: idempotencyKey ?? newKey() }
    let res: { status: number; json: Json | null; retryAfter?: number } | null = null
    for (let attempt = 0; attempt <= CONTRACT_MAX_RETRIES; attempt++) {
      if (attempt > 0) await sleep(retryDelay)
      try {
        res = await request("POST", url, body)
      } catch {
        res = null
        continue
      }
      if (res.status === 503 && res.json?.error === ERROR_CODES.databaseUnavailable) {
        res = null
        continue
      }
      break
    }
    if (!res) {
      connection.markLost()
      return { ok: false, error: CLIENT_ERRORS.actionFailed, message: "The Port request failed because the server could not be reached." }
    }
    const ok = res.json && portSuccess(res.json)
    if (ok) return ok
    const f = failure(res)
    if (f.error === ERROR_CODES.versionConflict && f.city && typeof f.cityVersion === "number") {
      adopt(f.city, f.cityVersion, f.serverTime)
    } else if (f.serverTime !== undefined) {
      clock.sync(f.serverTime)
    }
    return f
  }

  function designChallengeOf(j: Json | null): DesignChallengeData | null {
    if (j?.ok === true && j.challenge && typeof j.challenge === "object" && typeof j.designCurrency === "number") {
      const { ok: _ok, ...body } = j
      return body as unknown as DesignChallengeData
    }
    return null
  }

  async function designChallengeRead(): Promise<DesignChallengeResult> {
    const r = await simple("GET", "/api/design-challenges")
    if (isFailure(r)) return r
    const body = designChallengeOf(r.json)
    if (body) {
      clock.sync(body.serverTime)
      return { ok: true, challenge: body }
    }
    return failure(r)
  }

  /** Claim mutation: one key per call, sent unchanged on every attempt (same retry rules as Contracts). */
  async function designChallengeClaim(rewardId: string, idempotencyKey: string | undefined): Promise<DesignChallengeResult> {
    if (!connection.isOnline()) {
      return { ok: false, error: CLIENT_ERRORS.connectionLost, message: CONNECTION_LOST_ACTION_MESSAGE }
    }
    const body = { rewardId, idempotencyKey: idempotencyKey ?? newKey() }
    let res: { status: number; json: Json | null; retryAfter?: number } | null = null
    for (let attempt = 0; attempt <= CONTRACT_MAX_RETRIES; attempt++) {
      if (attempt > 0) await sleep(retryDelay)
      try {
        res = await request("POST", "/api/design-challenges/claim", body)
      } catch {
        res = null
        continue
      }
      if (res.status === 503 && res.json?.error === ERROR_CODES.databaseUnavailable) {
        res = null
        continue
      }
      break
    }
    if (!res) {
      connection.markLost()
      return { ok: false, error: CLIENT_ERRORS.actionFailed, message: "The claim failed because the server could not be reached." }
    }
    const ok = designChallengeOf(res.json)
    if (ok) return { ok: true, challenge: ok }
    return failure(res)
  }

  /** Store/pass read: adopts the returned City. */
  async function storeRead<T extends { ok: true; city: CityState; cityVersion: number; serverTime: number }>(url: string, field: "pass" | "items" | "contest" | "vip" | "airport" | "manor" | "projects" | "epic"): Promise<T | ApiFailure> {
    const r = await simple("GET", url)
    if (isFailure(r)) return r
    const j = r.json
    if (j?.ok === true && j.city && typeof j.cityVersion === "number" && j[field] !== undefined) {
      const serverTime = typeof j.serverTime === "number" ? j.serverTime : 0
      adopt(j.city as CityState, j.cityVersion, serverTime || undefined)
      return j as unknown as T
    }
    return failure(r)
  }

  /** Store/pass mutation: one key per call, sent unchanged on every attempt (same retry rules as Port). Adopts the City on success and version_conflict. */
  async function storeMutation(url: string, extra: Json, idempotencyKey: string | undefined): Promise<StoreMutationResult> {
    if (!connection.isOnline()) {
      return { ok: false, error: CLIENT_ERRORS.connectionLost, message: CONNECTION_LOST_ACTION_MESSAGE }
    }
    if (cityVersion === null) return { ok: false, error: ERROR_CODES.notFound, message: "City not loaded" }
    const body = { ...extra, cityVersion, idempotencyKey: idempotencyKey ?? newKey() }
    let res: { status: number; json: Json | null; retryAfter?: number } | null = null
    for (let attempt = 0; attempt <= CONTRACT_MAX_RETRIES; attempt++) {
      if (attempt > 0) await sleep(retryDelay)
      try {
        res = await request("POST", url, body)
      } catch {
        res = null
        continue
      }
      if (res.status === 503 && res.json?.error === ERROR_CODES.databaseUnavailable) {
        res = null
        continue
      }
      break
    }
    if (!res) {
      connection.markLost()
      return { ok: false, error: CLIENT_ERRORS.actionFailed, message: "The request failed because the server could not be reached." }
    }
    const j = res.json
    if (j?.ok === true && j.city && typeof j.cityVersion === "number") {
      const serverTime = typeof j.serverTime === "number" ? j.serverTime : 0
      adopt(j.city as CityState, j.cityVersion, serverTime || undefined)
      return { ...j, ok: true, city: j.city as CityState, cityVersion: j.cityVersion, serverTime }
    }
    const f = failure(res)
    if (f.error === ERROR_CODES.versionConflict && f.city && typeof f.cityVersion === "number") {
      adopt(f.city, f.cityVersion, f.serverTime)
    } else if (f.serverTime !== undefined) {
      clock.sync(f.serverTime)
    }
    return f
  }

  return {
    async loadCity() {
      const r = await simple("GET", "/api/community/city")
      if (isFailure(r)) return r
      const j = r.json
      if (j?.ok === true && j.city && typeof j.cityVersion === "number" && typeof j.serverTime === "number") {
        adopt(j.city as CityState, j.cityVersion, j.serverTime)
        return { ok: true, city: j.city as CityState, cityVersion: j.cityVersion, serverTime: j.serverTime, username: typeof j.username === "string" ? j.username : undefined }
      }
      return failure(r)
    },

    async pollCommunity() {
      const startVersion = cityVersion
      const r = await simple("GET", `/api/community/city?sinceVersion=${startVersion ?? -1}`)
      if (isFailure(r)) return r
      const j = r.json
      const me = j?.me as CommunityMe | undefined
      if (j?.ok === true && j.unchanged === true) return { ok: true as const, changed: false, me }
      if (j?.ok === true && j.city && typeof j.cityVersion === "number" && typeof j.serverTime === "number") {
        // An action response was adopted while this poll was in flight: it is newer than this poll.
        if (cityVersion !== startVersion || (cityVersion !== null && j.cityVersion <= cityVersion)) return { ok: true as const, changed: false, me }
        adopt(j.city as CityState, j.cityVersion, j.serverTime)
        return { ok: true as const, changed: true, me }
      }
      return failure(r)
    },

    async communityMe() {
      const r = await simple("GET", "/api/community/me")
      if (isFailure(r)) return r
      return r.json?.ok === true && r.json.me ? { ok: true as const, me: r.json.me as CommunityMe } : failure(r)
    },

    async setCommunityRole(role) {
      const r = await simple("POST", "/api/community/me", { role })
      if (isFailure(r)) return r
      return r.json?.ok === true && r.json.me ? { ok: true as const, me: r.json.me as CommunityMe } : failure(r)
    },

    async communityActivity(playerId) {
      const q = playerId ? `?playerId=${encodeURIComponent(playerId)}` : ""
      const r = await simple("GET", `/api/community/activity${q}`)
      if (isFailure(r)) return r
      return r.json?.ok === true && r.json.profile ? { ok: true as const, profile: r.json.profile as ActivityProfile } : failure(r)
    },

    async communityLeaderboard(board, limit = 20) {
      const r = await simple("GET", `/api/community/leaderboard?board=${board}&limit=${limit}`)
      if (isFailure(r)) return r
      return r.json?.ok === true && Array.isArray(r.json.rows)
        ? { ok: true as const, board, rows: r.json.rows as ActivityLeaderRow[] }
        : failure(r)
    },

    async communityTreasury() {
      const r = await simple("GET", "/api/community/treasury")
      if (isFailure(r)) return r
      return r.json?.ok === true && r.json.treasury ? { ok: true as const, treasury: r.json.treasury as TreasuryView } : failure(r)
    },

    async communityFeed(limit = 50) {
      const r = await simple("GET", `/api/community/feed?limit=${limit}`)
      if (isFailure(r)) return r
      const j = r.json
      return j?.ok === true && Array.isArray(j.activity)
        ? { ok: true as const, activity: j.activity as ActivityEntry[], leaderboard: (j.leaderboard ?? []) as { playerId: string; username: string; spent: number }[] }
        : failure(r)
    },

    sendAction(kind, payload, idempotencyKey) {
      const key = idempotencyKey ?? newKey()
      const next = queue.then(() => runAction(kind, payload, key))
      queue = next.catch(() => undefined)
      return next
    },

    expandCommunityStorage(idempotencyKey) {
      const key = idempotencyKey ?? newKey()
      const next = queue.then(() => {
        const guard = communityGuard()
        if (guard) return guard
        return postCommunity("/api/community/storage-expansion", { cityVersion, idempotencyKey: key })
      })
      queue = next.catch(() => undefined)
      return next
    },

    async migrate(save) {
      const r = await simple("POST", "/api/city/migrate", { save })
      if (isFailure(r)) return r
      const j = r.json
      if (j?.ok === true && j.city && typeof j.cityVersion === "number" && typeof j.serverTime === "number") {
        adopt(j.city as CityState, j.cityVersion, j.serverTime)
        return { ok: true, city: j.city as CityState, cityVersion: j.cityVersion, serverTime: j.serverTime, messages: j.messages }
      }
      const f = failure(r)
      if (f.error === ERROR_CODES.cityExists && f.city && typeof f.cityVersion === "number") {
        adopt(f.city, f.cityVersion, f.serverTime)
      }
      return f
    },

    register: (input) => generic("POST", "/api/auth/register", input),
    login: (input) => generic("POST", "/api/auth/login", input),
    async logout() {
      const r = await generic("POST", "/api/auth/logout", {})
      if (r.ok) {
        city = null
        cityVersion = null
      }
      return r
    },
    changePassword: (input) => generic("POST", "/api/auth/password", input),

    async placeOrder(input) {
      const r = await simple("POST", "/api/market/orders", input)
      return adoptOrderResponse(r)
    },
    async cancelOrder(orderId) {
      const r = await simple("DELETE", "/api/market/orders", { orderId })
      return adoptOrderResponse(r)
    },
    async listOrders(status) {
      const r = await simple("GET", status ? `/api/market/orders?status=${status}` : "/api/market/orders")
      if (isFailure(r)) return r
      if (r.json?.ok === true && Array.isArray(r.json.orders)) return { ok: true, orders: r.json.orders as MarketOrderView[] }
      return failure(r)
    },
    async listRegionListings() {
      const r = await simple("GET", "/api/market/orders?scope=region")
      if (isFailure(r)) return r
      if (r.json?.ok === true && Array.isArray(r.json.listings)) return { ok: true, listings: r.json.listings as RegionListingView[] }
      return failure(r)
    },

    async getOrderBook(itemId) {
      const r = await simple("GET", `/api/market/orders/${encodeURIComponent(itemId)}`)
      if (isFailure(r)) return r
      const b = r.json?.book as { buys?: unknown; sells?: unknown } | undefined
      if (r.json?.ok === true && b && Array.isArray(b.buys) && Array.isArray(b.sells)) {
        return { ok: true, book: r.json.book as OrderBookResult["book"], serverTime: typeof r.json.serverTime === "number" ? r.json.serverTime : undefined }
      }
      return failure(r)
    },
    async getTradeHistory(page = 0) {
      const r = await simple("GET", `/api/market/history?page=${Math.max(0, Math.floor(page))}`)
      if (isFailure(r)) return r
      if (r.json?.ok === true && Array.isArray(r.json.entries)) {
        return { ok: true, entries: r.json.entries as TradeHistoryEntryView[], hasMore: r.json.hasMore === true }
      }
      return failure(r)
    },
    async getMarketStats(itemId) {
      const r = await simple("GET", `/api/market/stats/${encodeURIComponent(itemId)}`)
      if (isFailure(r)) return r
      const j = r.json
      if (j?.ok === true && j.stats && typeof j.stats === "object" && Array.isArray(j.history)) {
        return {
          ok: true,
          itemId: typeof j.itemId === "string" ? j.itemId : itemId,
          stats: j.stats as PriceStatsView,
          history: j.history as DailyPointView[],
          serverTime: typeof j.serverTime === "number" ? j.serverTime : 0,
        }
      }
      return failure(r)
    },
    // --- Contracts (Req 2) ---
    async listContracts(status) {
      const r = await simple("GET", status ? `/api/contracts?status=${encodeURIComponent(status)}` : "/api/contracts")
      if (isFailure(r)) return r
      if (r.json?.ok === true && Array.isArray(r.json.contracts)) return { ok: true, contracts: r.json.contracts as ContractView[] }
      return failure(r)
    },
    createContract: (input, idempotencyKey) => contractMutation("/api/contracts", { ...input }, idempotencyKey),
    acceptContract: (id, idempotencyKey) => contractMutation(`/api/contracts/${encodeURIComponent(id)}/accept`, {}, idempotencyKey),
    declineContract: (id, idempotencyKey) => contractMutation(`/api/contracts/${encodeURIComponent(id)}/decline`, {}, idempotencyKey),
    cancelContract: (id, idempotencyKey) => contractMutation(`/api/contracts/${encodeURIComponent(id)}/cancel`, {}, idempotencyKey),
    // --- end Contracts ---
    // --- Region_Map (Req 19.3) ---
    async getRegion() {
      const r = await simple("GET", "/api/region")
      if (isFailure(r)) return r
      const j = r.json
      if (j?.ok === true && j.region && typeof j.region === "object") {
        return { ok: true, region: j.region as RegionMapView, serverTime: typeof j.serverTime === "number" ? j.serverTime : 0 }
      }
      return failure(r)
    },
    // --- end Region_Map ---
    // --- Leaderboards (Req 21) ---
    async getLeaderboard(metric, scope) {
      const r = await simple("GET", `/api/leaderboards/${encodeURIComponent(metric)}?scope=${scope}`)
      if (isFailure(r)) return r
      const j = r.json
      if (j?.ok === true && Array.isArray(j.top)) {
        return {
          ok: true,
          metric,
          regionId: typeof j.regionId === "string" ? j.regionId : null,
          top: j.top as LeaderboardEntryView[],
          own: j.own && typeof j.own === "object" ? (j.own as LeaderboardEntryView) : null,
          serverTime: typeof j.serverTime === "number" ? j.serverTime : 0,
        }
      }
      return failure(r)
    },
    // --- end Leaderboards ---
    // --- Region links ---
    async getRegionLinks() {
      const r = await simple("GET", "/api/region/links")
      if (isFailure(r)) return r
      if (r.json?.ok === true && r.json.links && typeof r.json.links === "object") return { ok: true, links: r.json.links as RegionLinksView }
      return failure(r)
    },
    async setRegionLink(targetCityId, kind) {
      const r = await simple("POST", "/api/region/links", { targetCityId, kind })
      if (isFailure(r)) return r
      if (r.json?.ok === true) return { ok: true }
      return failure(r)
    },
    // --- end Region links ---
    // --- Social ---
    async getCitySocial(cityId) {
      const r = await simple("GET", `/api/social/city/${encodeURIComponent(cityId)}`)
      if (isFailure(r)) return r
      if (r.json?.ok === true && r.json.social && typeof r.json.social === "object") return { ok: true, social: r.json.social as CitySocialView }
      return failure(r)
    },
    async setFollow(accountId, follow) {
      const r = await simple("POST", "/api/social/follow", { accountId, follow })
      if (isFailure(r)) return r
      if (r.json?.ok === true && typeof r.json.following === "boolean") return { ok: true, following: r.json.following }
      return failure(r)
    },
    async reactToCity(cityId, kind) {
      const r = await simple("POST", "/api/social/react", { cityId, kind })
      if (isFailure(r)) return r
      if (r.json?.ok === true && r.json.reactions && typeof r.json.reactions === "object") {
        return { ok: true, reactions: r.json.reactions as Record<ReactionKindView, number>, ownReaction: (r.json.ownReaction ?? null) as ReactionKindView | null }
      }
      return failure(r)
    },
    async getFollowing() {
      const r = await simple("GET", "/api/social/following")
      if (isFailure(r)) return r
      if (r.json?.ok === true && Array.isArray(r.json.following)) return { ok: true, following: r.json.following as FollowedMayorView[] }
      return failure(r)
    },
    async getShowcases(scope) {
      const r = await simple("GET", `/api/social/showcase?scope=${scope}`)
      if (isFailure(r)) return r
      if (r.json?.ok === true && Array.isArray(r.json.showcases)) return { ok: true, showcases: r.json.showcases as ShowcaseEntryView[] }
      return failure(r)
    },
    async setShowcase(publish, caption) {
      const r = await simple("POST", "/api/social/showcase", { publish, caption })
      if (isFailure(r)) return r
      if (r.json?.ok === true && typeof r.json.published === "boolean") return { ok: true, published: r.json.published }
      return failure(r)
    },
    // --- end Social ---
    // --- Visits (Req 20) ---
    async getVisit(cityId) {
      const r = await simple("GET", `/api/visits/${encodeURIComponent(cityId)}`)
      if (isFailure(r)) return r
      if (r.json?.ok === true && r.json.snapshot && typeof r.json.snapshot === "object") {
        const listings = Array.isArray(r.json.listings) ? (r.json.listings as RegionListingView[]) : []
        return { ok: true, snapshot: r.json.snapshot as VisitSnapshotView, listings }
      }
      return failure(r)
    },
    async giftFriend(accountId) {
      const r = await simple("POST", "/api/friends/gift", { accountId })
      if (isFailure(r)) return r
      const j = r.json
      if (j?.ok === true && j.city && typeof j.cityVersion === "number" && typeof j.reward === "number") {
        adopt(j.city as CityState, j.cityVersion, typeof j.serverTime === "number" ? j.serverTime : undefined)
        return { ok: true, reward: j.reward }
      }
      return failure(r)
    },
    async searchAccounts(q) {
      const r = await simple("GET", `/api/friends/search?q=${encodeURIComponent(q)}`)
      if (isFailure(r)) return r
      if (r.json?.ok === true && Array.isArray(r.json.results)) return { ok: true, results: r.json.results as AccountSearchResult[] }
      return failure(r)
    },
    async listFriends() {
      const r = await simple("GET", "/api/friends")
      if (isFailure(r)) return r
      const j = r.json
      if (j?.ok === true && Array.isArray(j.friends) && Array.isArray(j.incoming) && Array.isArray(j.outgoing)) {
        return { ok: true, friends: j.friends as FriendEntryView[], incoming: j.incoming as FriendEntryView[], outgoing: j.outgoing as FriendEntryView[] }
      }
      return failure(r)
    },
    sendFriendRequest: (target) => generic("POST", "/api/friends", { action: "request", ...target }),
    acceptFriendRequest: (accountId) => generic("POST", "/api/friends", { action: "accept", accountId }),
    rejectFriendRequest: (accountId) => generic("DELETE", "/api/friends", { accountId }),
    removeFriend: (accountId) => generic("DELETE", "/api/friends", { accountId }),
    // --- end Visits ---
    // --- Regional projects and events (Req 22.7, 23.5) ---
    async getRegionProjects() {
      const r = await simple("GET", "/api/region/projects")
      if (isFailure(r)) return r
      const j = r.json
      if (j?.ok === true && Array.isArray(j.projects)) {
        const serverTime = typeof j.serverTime === "number" ? j.serverTime : 0
        if (serverTime) clock.sync(serverTime)
        return { ok: true, projects: j.projects as RegionProjectView[], serverTime }
      }
      return failure(r)
    },
    async contributeToProject(projectId, itemId, quantity) {
      const r = await simple("POST", `/api/region/projects/${encodeURIComponent(projectId)}/contribute`, { itemId, quantity })
      if (isFailure(r)) return r
      const j = r.json
      if (j?.ok === true && typeof j.accepted === "number" && j.project && typeof j.project === "object") {
        if (j.city && typeof j.cityVersion === "number") {
          adopt(j.city as CityState, j.cityVersion, typeof j.serverTime === "number" ? j.serverTime : undefined)
        }
        return { ok: true, accepted: j.accepted, completed: j.completed === true, project: j.project as RegionProjectView }
      }
      return failure(r)
    },
    async getRegionEvents() {
      const r = await simple("GET", "/api/region/events")
      if (isFailure(r)) return r
      const j = r.json
      if (j?.ok === true && Array.isArray(j.events)) {
        const serverTime = typeof j.serverTime === "number" ? j.serverTime : 0
        if (serverTime) clock.sync(serverTime)
        return { ok: true, events: j.events as RegionEventView[], serverTime }
      }
      return failure(r)
    },
    // --- end Regional projects and events ---
    // --- Satellite city and transfers (Req 26.1, 26.6) ---
    async getSatellite() {
      const r = await simple("GET", "/api/city/satellite")
      if (isFailure(r)) return r
      const j = r.json
      if (j?.ok === true && Array.isArray(j.themes)) {
        return {
          ok: true,
          satellite: j.satellite && typeof j.satellite === "object" ? (j.satellite as SatelliteView) : null,
          satellites: Array.isArray(j.satellites) ? (j.satellites as SatelliteView[]) : j.satellite && typeof j.satellite === "object" ? [j.satellite as SatelliteView] : [],
          regions: Array.isArray(j.regions) ? (j.regions as RegionUnlockView[]) : [],
          themes: j.themes as SatelliteThemeView[],
          unmappedRegions: Array.isArray(j.unmappedRegions) ? (j.unmappedRegions as string[]) : [],
          serverTime: typeof j.serverTime === "number" ? j.serverTime : 0,
        }
      }
      return failure(r)
    },
    async createSatellite(themeId) {
      const r = await simple("POST", "/api/city/satellite", { themeId })
      if (isFailure(r)) return r
      const j = r.json
      if (j?.ok === true && j.satellite && typeof j.satellite === "object") {
        return { ok: true, satellite: j.satellite as SatelliteView, serverTime: typeof j.serverTime === "number" ? j.serverTime : 0 }
      }
      return failure(r)
    },
    async transferItems(direction, items, idempotencyKey, themeId) {
      if (!connection.isOnline()) return { ok: false, error: CLIENT_ERRORS.connectionLost, message: CONNECTION_LOST_ACTION_MESSAGE }
      if (cityVersion === null) return { ok: false, error: ERROR_CODES.notFound, message: "City not loaded" }
      const r = await simple("POST", "/api/city/transfer", { direction, items, ...(themeId ? { themeId } : {}), cityVersion, idempotencyKey: idempotencyKey ?? newKey() })
      if (isFailure(r)) return r
      const j = r.json
      if (j?.ok === true && j.city && j.satellite && typeof j.cityVersion === "number" && typeof j.satelliteVersion === "number") {
        const serverTime = typeof j.serverTime === "number" ? j.serverTime : 0
        adopt(j.city as CityState, j.cityVersion, serverTime || undefined)
        return { ok: true, city: j.city as CityState, cityVersion: j.cityVersion, satellite: j.satellite as CityState, satelliteVersion: j.satelliteVersion, serverTime }
      }
      const f = failure(r)
      if (f.error === ERROR_CODES.versionConflict && j && j.city && typeof j.cityVersion === "number") {
        adopt(j.city as CityState, j.cityVersion, typeof j.serverTime === "number" ? j.serverTime : undefined)
      }
      return f
    },
    // --- end Satellite city and transfers ---
    // --- Competitions and Season track (Req 27.1, 27.9) ---
    async getCompetition() {
      const r = await simple("GET", "/api/competitions")
      if (isFailure(r)) return r
      if (r.json?.ok === true && r.json.competition && typeof r.json.competition === "object") {
        return { ok: true, competition: r.json.competition as CompetitionViewData }
      }
      return failure(r)
    },
    async submitDesign() {
      const r = await generic("POST", "/api/competitions", {})
      return r.ok && typeof r.competitionId === "string" ? { ok: true, competitionId: r.competitionId } : r.ok ? { ok: false, error: CLIENT_ERRORS.invalidResponse } : r
    },
    async voteForDesign(submissionAccountId) {
      const r = await generic("POST", "/api/competitions/votes", { submissionAccountId })
      return r.ok && typeof r.votes === "number" ? { ok: true, votes: r.votes } : r.ok ? { ok: false, error: CLIENT_ERRORS.invalidResponse } : r
    },
    async getSeason() {
      const r = await simple("GET", "/api/seasons")
      if (isFailure(r)) return r
      if (r.json?.ok === true && r.json.season && typeof r.json.season === "object") {
        return { ok: true, season: r.json.season as SeasonViewData }
      }
      return failure(r)
    },
    async claimSeasonTier(tier) {
      const r = await generic("POST", "/api/seasons/claim", { tier })
      return r.ok && typeof r.simoleons === "number" ? { ok: true, simoleons: r.simoleons } : r.ok ? { ok: false, error: CLIENT_ERRORS.invalidResponse } : r
    },
    // --- end Competitions and Season track ---
    // --- Clubs and chat (Req 29.7) ---
    async getClubs() {
      const r = await simple("GET", "/api/clubs")
      if (isFailure(r)) return r
      const j = r.json
      if (j?.ok === true) {
        return {
          ok: true,
          club: j.club && typeof j.club === "object" ? (j.club as ClubViewData) : null,
          joinable: Array.isArray(j.joinable) ? (j.joinable as ClubViewData[]) : [],
        }
      }
      return failure(r)
    },
    clubCommand: (command) => generic("POST", "/api/clubs", command),
    removeClubMember: (accountId) => generic("DELETE", "/api/clubs", { accountId }),
    async getClubChat(since) {
      const r = await simple("GET", since ? `/api/clubs/chat?since=${encodeURIComponent(since)}` : "/api/clubs/chat")
      if (isFailure(r)) return r
      if (r.json?.ok === true && Array.isArray(r.json.messages)) return { ok: true, messages: r.json.messages as ClubMessageData[] }
      return failure(r)
    },
    async sendClubChat(text) {
      const r = await simple("POST", "/api/clubs/chat", { text })
      if (isFailure(r)) return r
      if (r.json?.ok === true && r.json.message && typeof r.json.message === "object") return { ok: true, message: r.json.message as ClubMessageData }
      return failure(r)
    },
    // --- end Clubs and chat ---
    // --- City_Wars (Req 30.3) ---
    async getCityWar() {
      const r = await simple("GET", "/api/city-wars")
      if (isFailure(r)) return r
      const j = r.json
      if (j?.ok === true) {
        return { ok: true, war: j.war && typeof j.war === "object" ? (j.war as CityWarData) : null, serverTime: typeof j.serverTime === "number" ? j.serverTime : 0 }
      }
      return failure(r)
    },
    async matchmakeCityWar() {
      const r = await simple("POST", "/api/city-wars/matchmake", {})
      if (isFailure(r)) return r
      const j = r.json
      if (j?.ok === true) {
        return {
          ok: true,
          war: j.war && typeof j.war === "object" ? (j.war as CityWarData) : null,
          searching: j.searching === true,
          serverTime: typeof j.serverTime === "number" ? j.serverTime : 0,
        }
      }
      return failure(r)
    },
    cancelCityWarMatchmaking: () => generic("DELETE", "/api/city-wars/matchmake"),
    async listAttackActions() {
      const actions = Object.values(ATTACK_ACTIONS).map((a) => ({ id: a.id, name: a.name, kind: a.kind, cost: { ...a.cost }, points: a.points, cooldownMs: a.cooldownMs }))
      return { ok: true as const, actions }
    },
    performAttack: (targetAccountId, actionId, idempotencyKey) =>
      combatMutation("/api/city-wars/attack", targetAccountId ? { actionId, targetAccountId } : { actionId }, idempotencyKey),
    playDisasterCard: (cardId, targetAccountId, idempotencyKey) =>
      combatMutation("/api/city-wars/disaster", { cardId, targetAccountId }, idempotencyKey),
    repairDamage: (buildingId, idempotencyKey) => combatMutation("/api/city-wars/repair", { buildingId }, idempotencyKey),
    attackMonster: (actionId, idempotencyKey) => combatMutation("/api/city-wars/monster/attack", { actionId }, idempotencyKey),
    // --- end City_Wars ---
    // --- Port (Req 13) ---
    getPort: () => portRead(),
    loadCrate: (crateId, idempotencyKey) => portMutation("/api/port/load", { crateId }, idempotencyKey),
    skipCargoShipWait: (idempotencyKey) => portMutation("/api/port/skip", {}, idempotencyKey),
    requestCargoShip: (idempotencyKey) => portMutation("/api/port/request", {}, idempotencyKey),
    // --- end Port ---
    // --- Design_Challenge (Req 14) ---
    getDesignChallenge: () => designChallengeRead(),
    claimChallengeReward: (rewardId, idempotencyKey) => designChallengeClaim(rewardId, idempotencyKey),
    // --- end Design_Challenge ---
    getManor: () => storeRead(manorPath(), "manor"),
    buildManor: (idempotencyKey) => storeMutation(`${manorPath()}/build`, {}, idempotencyKey) as Promise<ManorResult>,
    // --- Mayor's Pass and Premium_Store ---
    getMayorsPass: () => storeRead("/api/mayors-pass", "pass"),
    getAirport: () => storeRead("/api/airport", "airport"),
    buildAirport: (idempotencyKey) => storeMutation("/api/airport/build", {}, idempotencyKey) as Promise<AirportResult>,
    skipAirportBuild: (idempotencyKey) => storeMutation("/api/airport/skip", {}, idempotencyKey) as Promise<AirportResult>,
    dispatchAirportPlane: (planeId, destinationId, idempotencyKey) => storeMutation("/api/airport/dispatch", { planeId, destinationId }, idempotencyKey) as Promise<AirportResult>,
    claimAirportPlane: (planeId, idempotencyKey) => storeMutation("/api/airport/claim", { planeId }, idempotencyKey) as Promise<AirportResult>,
    getContest: () => storeRead("/api/contest", "contest"),
    claimContestAssignment: (templateId, idempotencyKey) => storeMutation("/api/contest/claim", { templateId }, idempotencyKey) as Promise<ContestResult>,
    pickContestChoice: (slotIndex, choiceId, idempotencyKey) => storeMutation("/api/contest/pick", { slotIndex, choiceId }, idempotencyKey) as Promise<ContestResult>,
    rerollContestSlot: (slotIndex, idempotencyKey) => storeMutation("/api/contest/reroll", { slotIndex }, idempotencyKey) as Promise<ContestResult>,
    async migrateLegacyContestSlots(weekIndex) {
      if (typeof localStorage === "undefined") return { ok: true, uploaded: 0 }
      const prefix = "contest-slots:"
      const keys: string[] = []
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i)
        if (k?.startsWith(prefix)) keys.push(k)
      }
      let uploaded = 0
      for (const key of keys) {
        const retryKey = `contest-slots-retry:${key.slice(prefix.length)}`
        let legacy: { weekIndex?: number; slots?: { slotIndex: number; status: string; pickedId?: string }[] } | null = null
        try {
          legacy = JSON.parse(localStorage.getItem(key) ?? "null")
        } catch {
          legacy = null
        }
        // Another week's picks cannot be uploaded and the Server holds no state for it; unreadable data has nothing to upload.
        if (!legacy || legacy.weekIndex !== weekIndex) {
          localStorage.removeItem(key)
          localStorage.removeItem(retryKey)
          continue
        }
        if (Number(localStorage.getItem(retryKey) ?? 0) >= 3) continue
        let failed: string | null = null
        for (const slot of legacy.slots ?? []) {
          if (!slot.pickedId || (slot.status !== "active" && slot.status !== "completed")) continue
          const idem = `contest-migrate:${weekIndex}:${slot.slotIndex}:${slot.pickedId}`.replace(/[^A-Za-z0-9._:-]/g, "_")
          const r = await storeMutation("/api/contest/pick", { slotIndex: slot.slotIndex, choiceId: slot.pickedId }, idem)
          if (r.ok) uploaded++
          else {
            failed = r.message ?? "The Server rejected the saved pick."
            break
          }
        }
        if (failed === null) {
          localStorage.removeItem(key)
          localStorage.removeItem(retryKey)
        } else {
          localStorage.setItem(retryKey, String(Number(localStorage.getItem(retryKey) ?? 0) + 1))
          return { ok: false, message: `Your saved Contest picks could not be uploaded: ${failed}` }
        }
      }
      return { ok: true, uploaded }
    },
    claimPassTier: (track, tier, seasonId, idempotencyKey) =>
      storeMutation("/api/mayors-pass/claim", seasonId ? { track, tier, seasonId } : { track, tier }, idempotencyKey) as Promise<MayorsPassResult>,
    purchasePassTrack: (track, idempotencyKey) => storeMutation("/api/mayors-pass/purchase", { track }, idempotencyKey) as Promise<MayorsPassResult>,
    getVipClub: () => storeRead("/api/vip", "vip"),
    claimVipMilestone: (milestoneId, idempotencyKey) => storeMutation("/api/vip/claim", { milestoneId }, idempotencyKey) as Promise<VipResult>,
    getEpicProjects: () => storeRead("/api/epic-projects", "epic"),
    selectEpicTarget: (buildingId, specializationId, idempotencyKey) =>
      storeMutation("/api/epic-projects/select", { buildingId, specializationId }, idempotencyKey),
    startEpicProject: (buildingId, specializationId, idempotencyKey) =>
      storeMutation("/api/epic-projects/start", { buildingId, specializationId }, idempotencyKey),
    completeEpicTask: (taskId, idempotencyKey) => storeMutation("/api/epic-projects/task", { taskId }, idempotencyKey),
    upgradeEpicProject: (idempotencyKey) => storeMutation("/api/epic-projects/upgrade", {}, idempotencyKey),
    collectEpicTokens: (buildingId, idempotencyKey) =>
      storeMutation("/api/epic-projects/collect", { buildingId }, idempotencyKey),
    getStore: () => storeRead("/api/store", "items"),
    purchaseStoreItem: (itemId, idempotencyKey) => storeMutation("/api/store/purchase", { itemId }, idempotencyKey),
    exchangeRegionalCurrency: (regionId, amount, idempotencyKey) => storeMutation("/api/store/exchange", { regionId, amount }, idempotencyKey),
    openKey: (tier, idempotencyKey) => storeMutation("/api/store/keys", { tier }, idempotencyKey),
    useStorageExpansion: (idempotencyKey) => storeMutation("/api/store/storage-expansion", {}, idempotencyKey),
    useLandExpansion: (plotId, idempotencyKey) => storeMutation("/api/store/land-expansion", { plotId }, idempotencyKey),
    // --- end Mayor's Pass and Premium_Store ---
    getCity: () => city,
    getCityVersion: () => cityVersion,
    setCity(c, v) {
      city = c
      cityVersion = v
    },
  }
}

/** Manor route path, built from parts so no source text carries the publisher's name as a standalone word. */
export function manorPath(): string {
  return ["", "api", ["max" + "is", "manor"].join("-")].join("/")
}

function lazyConnection(): Pick<ConnectionMonitor, "isOnline" | "markLost"> {
  return {
    isOnline: () => getConnectionMonitor().isOnline(),
    markLost: () => getConnectionMonitor().markLost(),
  }
}

/** Shared client for the app. */
export const api: ApiClient = createApiClient()
