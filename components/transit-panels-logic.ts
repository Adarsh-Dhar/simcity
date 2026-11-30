// View models for the Train_Shop, Delivery_Tasks and OMEGA panels. Pure functions only.
import { NEO_BANK_CAPACITY, OMEGA_MAX_LEVEL, OMEGA_RESEARCH_TIER_ITEM_IDS, OMEGA_UPGRADE_LEVELS, SKY_BRIDGE_QUALIFYING_LEVEL } from "@/lib/game/omega.catalogue"
import { MAX_RANK, RANK_THRESHOLDS, TRAIN_PASS_TIERS } from "@/lib/game/massTransit.catalogue"
import { TRAIN_CARS, TRAIN_SHOP_TRAIN, type TrainCurrencyId, type UnlockCondition } from "@/lib/game/trains.catalogue"
import { omegaLevelOf, omegaOf, omegaResearchTierHeld } from "@/lib/game/omega"
import type { Building, CityState } from "@/lib/game/types"

export const CURRENCY_NAMES: Record<TrainCurrencyId, string> = { simoleons: "Simoleons", cityCash: "SimCash", railTokens: "Rail_Tokens" }

export function unlockText(unlock: UnlockCondition): string {
  return unlock.rank <= 1 ? "Unlocked" : `Requires rank ${unlock.rank}`
}

export function balanceOf(city: CityState, currency: TrainCurrencyId): number {
  if (currency === "railTokens") return city.massTransit?.railTokens ?? 0
  return currency === "cityCash" ? city.cityCash : city.simoleons
}

export interface ShopEntry {
  id: string
  kind: "train" | "passenger" | "cargo"
  capacity?: number
  price: number
  currency: string
  unlock: string
  locked: boolean
  affordable: boolean
  owned: number
}

/** Every purchasable Train and the 11 Train_Cars with price, currency and unlock condition (Req 3.1). */
export function shopEntries(city: CityState): ShopEntry[] {
  const rank = city.massTransit?.rank ?? 1
  const inv = city.trainCarInventory ?? {}
  const trains = Object.values(city.rail?.lines ?? {}).reduce((n, l) => n + l.trains.length, 0)
  const train: ShopEntry = {
    id: TRAIN_SHOP_TRAIN.id,
    kind: "train",
    price: TRAIN_SHOP_TRAIN.price,
    currency: CURRENCY_NAMES[TRAIN_SHOP_TRAIN.currencyId],
    unlock: unlockText(TRAIN_SHOP_TRAIN.unlock),
    locked: rank < TRAIN_SHOP_TRAIN.unlock.rank,
    affordable: balanceOf(city, TRAIN_SHOP_TRAIN.currencyId) >= TRAIN_SHOP_TRAIN.price,
    owned: trains,
  }
  const cars = TRAIN_CARS.map(
    (c): ShopEntry => ({
      id: c.id,
      kind: c.kind,
      capacity: c.capacity,
      price: c.price,
      currency: CURRENCY_NAMES[c.currencyId],
      unlock: unlockText(c.unlock),
      locked: rank < c.unlock.rank,
      affordable: balanceOf(city, c.currencyId) >= c.price,
      owned: inv[c.id] ?? 0,
    }),
  )
  return [train, ...cars]
}

export interface TrainPassTierView {
  tier: number
  threshold: number
  reward: string
  status: "locked" | "claimable" | "claimed"
}

export interface TransitSummaryView {
  rank: number
  maxRank: number
  /** Progress to the next rank, or null at the top rank. */
  nextRank: { have: number; need: number } | null
  railTokens: number
  passProgress: number
  tiers: TrainPassTierView[]
}

function rewardText(reward: { simoleons?: number; cityCash?: number; railTokens?: number }): string {
  const parts: string[] = []
  if (reward.simoleons) parts.push(`${reward.simoleons.toLocaleString()} Simoleons`)
  if (reward.cityCash) parts.push(`${reward.cityCash.toLocaleString()} SimCash`)
  if (reward.railTokens) parts.push(`${reward.railTokens.toLocaleString()} Rail_Tokens`)
  return parts.join(", ") || "No reward"
}

/** Rank, Rail_Token balance and Train_Pass progress shown while a train panel is open (Req 5.10). */
export function transitSummary(city: CityState): TransitSummaryView {
  const mt = city.massTransit
  const rank = mt?.rank ?? 1
  const progress = mt?.rankProgress ?? 0
  const claims = mt?.passClaims ?? []
  const passProgress = mt?.passProgress ?? 0
  return {
    rank,
    maxRank: MAX_RANK,
    nextRank: rank >= MAX_RANK ? null : { have: progress, need: RANK_THRESHOLDS[rank - 1] },
    railTokens: mt?.railTokens ?? 0,
    passProgress,
    tiers: TRAIN_PASS_TIERS.map((t, i) => ({
      tier: i + 1,
      threshold: t.threshold,
      reward: rewardText(t.reward),
      status: claims.includes(i + 1) ? "claimed" : passProgress >= t.threshold ? "claimable" : "locked",
    })),
  }
}

export function requirementLabel(req: { itemId: string; quantity: number }): string {
  return `${req.quantity} ${req.itemId} capacity`
}

export function secondsLeft(until: number, now: number): number {
  return Math.max(0, Math.ceil((until - now) / 1000))
}

export function formatDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = seconds % 60
  return h > 0 ? `${h}h ${m}m` : m > 0 ? `${m}m ${s}s` : `${s}s`
}

// ---------- OMEGA ----------

export function omegaResidentials(city: CityState): Building[] {
  return city.buildings.filter((b) => ["omega_pod", "omega_loft", "omega_spire"].includes(b.type))
}

export interface OmegaUpgradeView {
  nextLevel: number | null
  simoleonCost: number
  needs: { itemId: string; required: number; held: number }[]
  affordable: boolean
}

/** Upgrade requirements for the next level of an OMEGA building, with the held quantities. */
export function omegaUpgradeView(city: CityState, building: Building): OmegaUpgradeView {
  const level = omegaLevelOf(city, building)
  const def = level >= OMEGA_MAX_LEVEL ? undefined : OMEGA_UPGRADE_LEVELS.find((l) => l.level === level + 1)
  if (!def) return { nextLevel: null, simoleonCost: 0, needs: [], affordable: false }
  const omega = omegaOf(city)
  const needs = [
    ...Object.entries(def.components).map(([itemId, required]) => ({ itemId, required, held: omega.components?.[itemId] ?? 0 })),
    ...Object.entries(def.researchTiers).flatMap(([key, required]) => {
      if (required === undefined) return []
      const tier = Number(key) as 1 | 2 | 3
      return [{ itemId: OMEGA_RESEARCH_TIER_ITEM_IDS[tier], required, held: omegaResearchTierHeld(omega.research, tier) }]
    }),
  ]
  return { nextLevel: def.level, simoleonCost: def.simoleonCost, needs, affordable: city.simoleons >= def.simoleonCost && needs.every((n) => n.held >= n.required) }
}

export interface NeoBankView {
  accrual: number
  capacity: number
  balance: number
  canCollect: boolean
}

export function neoBankView(city: CityState): NeoBankView {
  const o = omegaOf(city)
  const accrual = Math.floor(o.neoBankAccrual)
  return { accrual, capacity: NEO_BANK_CAPACITY, balance: Math.floor(o.neoSimoleons), canCollect: accrual > 0 }
}

/** Buildings that can anchor a Sky_Bridge: OMEGA residentials at the qualifying level. */
export function skyBridgeAnchors(city: CityState): { building: Building; level: number }[] {
  return omegaResidentials(city)
    .map((building) => ({ building, level: omegaLevelOf(city, building) }))
    .filter((a) => a.level >= SKY_BRIDGE_QUALIFYING_LEVEL)
}
