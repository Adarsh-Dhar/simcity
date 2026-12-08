// Pure UI logic for the game shell (no React, no DOM) so it can be unit-tested.
//
// Covers: Build_Menu category mapping and lock state (Req 19.1, 19.2, 7.12),
// panel exclusivity and placed-building gating (Req 19.3, 19.4), City_Cash
// speed-up button state (Req 19.6, 19.7), error toast text (Req 19.9), the
// bulldoze prompt text (Req 11.13) and level-up unlock notices (Req 14.6).

import {
  BUILDINGS,
  BUILDING_BY_ID,
  BULLDOZE_REFUND_FRACTION,
  FACTORY_RECIPES,
  ITEM_RECIPES,
  PLOTS,
  SPECIALIZATIONS,
  SPECIAL_ITEMS,
  WORSHIP_CATEGORIES,
  type SpecializationBonusType,
  type BuildingCategory,
  type BuildingDef,
  type ComplaintType,
  type NetKind,
  type SpecialItemId,
  type SpecializationDef,
} from "@/lib/game/config"
import { CURRENCY_LABELS, COMPLAINT_TYPES } from "@/lib/game/config"
import { speedupCost, timerRemainingMs, type SpeedupTimer } from "@/lib/game/engine"
import { NET_KINDS, type Coverage } from "@/lib/game/coverage"
import { festivalActive } from "@/lib/game/festival"
import { fixCategoryFor } from "@/lib/game/complaints"
import { specializationFor, isSpecializationUnlocked } from "@/lib/game/specializations"
import { GLOBAL_TRADE_HQ_ID, TRADE_DEPOT_ID } from "@/lib/game/trade"
import { unlockConditionReason } from "@/lib/game/unlocks"
import type { Building, CityState, PlacementError } from "@/lib/game/types"

// ---------------------------------------------------------------------------
// Build_Menu categories (Req 19.1)

export type BuildMenuCategoryId = "residential" | "roads" | "factories" | "commercial" | "services" | "specializations" | "storage"

export const BUILD_MENU_CATEGORIES: readonly { id: BuildMenuCategoryId; label: string }[] = [
  { id: "residential", label: "Residential" },
  { id: "roads", label: "Roads" },
  { id: "factories", label: "Factories" },
  { id: "commercial", label: "Commercial" },
  { id: "services", label: "Services" },
  { id: "specializations", label: "Specializations" },
  { id: "storage", label: "Storage" },
] as const

const CATEGORY_MAP: Record<BuildingCategory, BuildMenuCategoryId> = {
  housing: "residential",
  road: "roads",
  resource: "factories",
  industry: "factories",
  commercial: "commercial",
  utility: "services",
  service: "services",
  park: "services",
  storage: "storage",
}

/** The single Build_Menu category a building is listed under. */
export function buildMenuCategoryOf(def: Pick<BuildingDef, "id" | "category">): BuildMenuCategoryId {
  if (specializationFor(def.id)) return "specializations"
  return CATEGORY_MAP[def.category]
}

/** Buildings the Player can place, grouped by Build_Menu category in menu order. Fixed buildings (City Hall) are not listed. */
export function buildMenuGroups(
  defs: readonly BuildingDef[] = BUILDINGS,
  /** Ids of Design_Challenge reward buildings the Account has been granted (Req 14.9). */
  grantedDesigns: ReadonlySet<string> | readonly string[] = [],
  /** Clock for the Festival_Season: seasonal buildings are listed only while it is active (Req 13.1, 13.7). */
  now: number = Date.now(),
): { id: BuildMenuCategoryId; label: string; items: BuildingDef[] }[] {
  const granted = new Set(grantedDesigns)
  const placeable = defs.filter((d) => !d.fixed && !d.retired && (!d.designReward || granted.has(d.id)) && (!d.seasonal || festivalActive(now)))
  return BUILD_MENU_CATEGORIES.map(({ id, label }) => ({ id, label, items: placeable.filter((d) => buildMenuCategoryOf(d) === id) }))
}

/** Reward building ids granted so far: Blueprint designs plus claimed decorative buildings (Req 14.9). */
export function grantedDesignBuildings(body: {
  unlockedDesigns: readonly string[]
  track: readonly { claimed: boolean; kind: string; buildingId?: string }[]
}): string[] {
  const ids = new Set(body.unlockedDesigns)
  for (const t of body.track) if (t.claimed && t.kind === "decoration" && t.buildingId) ids.add(t.buildingId)
  return [...ids]
}

/** Build_Menu category that fixes a Complaint (Req 8.6). */
export function menuCategoryForComplaint(type: ComplaintType): BuildMenuCategoryId {
  const fix = COMPLAINT_TYPES[type].fixCategory
  if (fix in SPECIALIZATIONS) return "specializations"
  return CATEGORY_MAP[fix as BuildingCategory]
}

// ---------------------------------------------------------------------------
// Build item cost and lock state (Req 19.2)

export interface BuildItemState {
  /** Simoleon cost. */
  cost: number
  locked: boolean
  /** Why the item is locked (level or Population threshold); undefined when unlocked. */
  lockReason?: string
  unlockLevel: number
  /** Population threshold when the lock comes from a Specialization. */
  requiredPopulation?: number
  affordable: boolean
}

export function buildItemState(
  city: Pick<CityState, "level" | "population" | "simoleons" | "buildings" | "airport" | "satelliteTheme">,
  def: BuildingDef,
): BuildItemState {
  const cost = def.cost.coins ?? 0
  const found = specializationFor(def.id)
  const reasons: string[] = []
  let requiredPopulation: number | undefined
  if (found && !isSpecializationUnlocked(city.population, found.spec)) {
    requiredPopulation = found.spec.unlockPopulation
    reasons.push(`Population ${found.spec.unlockPopulation} (now ${Math.floor(city.population)})`)
  }
  if (city.level < def.unlockLevel) reasons.push(`Level ${def.unlockLevel}`)
  if (def.unlockCondition) {
    const unmet = unlockConditionReason(undefined, city as CityState, def.unlockCondition)
    if (unmet) reasons.push(unmet)
  }
  return {
    cost,
    locked: reasons.length > 0,
    lockReason: reasons.length ? `Unlocks at ${reasons.join(" and ")}` : undefined,
    unlockLevel: def.unlockLevel,
    requiredPopulation,
    affordable: city.simoleons >= cost,
  }
}

// ---------------------------------------------------------------------------
// Specialization groups (Req 7.12)

export interface SpecializationGroupState {
  spec: SpecializationDef
  locked: boolean
  /** Population needed to unlock the group. */
  threshold: number
  /** Current Population, shown while locked. */
  population: number
  items: BuildingDef[]
  /** Owned buildings of this Specialization (Req 11.6). */
  owned: number
  /** Summed bonus of owned, completed buildings, per bonus type (Req 11.6). */
  totalBonus: Partial<Record<SpecializationBonusType, number>>
  /** Worship sub-categories (Req 11.2); empty for other Specializations. */
  subGroups: { id: string; name: string; icon?: string; items: BuildingDef[] }[]
}

const BONUS_LABEL: Record<SpecializationBonusType, string> = {
  happiness: "happiness",
  taxMultiplier: "income",
  populationCapacity: "capacity",
}

/** Readable total-bonus text, e.g. "+6 happiness, +0.04 income". */
export function formatTotalBonus(total: Partial<Record<SpecializationBonusType, number>>): string {
  const parts = (Object.keys(total) as SpecializationBonusType[])
    .filter((k) => (total[k] ?? 0) !== 0)
    .map((k) => `+${Math.round((total[k] ?? 0) * 100) / 100} ${BONUS_LABEL[k]}`)
  return parts.length ? parts.join(", ") : "none yet"
}

/** One-line bonus and radius text for a Specialization building. */
export function specializationBuildingInfo(buildingId: string): string | null {
  const found = specializationFor(buildingId)
  if (!found) return null
  const { def } = found
  const bonus = `+${def.bonusValue} ${BONUS_LABEL[def.bonusType]}`
  return def.radius > 0 ? `${bonus} · radius ${def.radius}` : bonus
}

export function specializationGroups(
  city: Pick<CityState, "population"> & { buildings?: readonly Pick<Building, "type" | "status">[] },
): SpecializationGroupState[] {
  return Object.values(SPECIALIZATIONS).map((spec) => {
    const items = spec.buildings.filter((b) => !b.retired).map((b) => BUILDING_BY_ID.get(b.id)).filter((d): d is BuildingDef => d !== undefined)
    const ownedBuildings = (city.buildings ?? []).filter((b) => spec.buildings.some((d) => d.id === b.type))
    const totalBonus: Partial<Record<SpecializationBonusType, number>> = {}
    for (const b of ownedBuildings) {
      if (b.status !== "active") continue
      const def = spec.buildings.find((d) => d.id === b.type)
      if (def) totalBonus[def.bonusType] = (totalBonus[def.bonusType] ?? 0) + def.bonusValue
    }
    const subGroups =
      spec.id === "worship"
        ? WORSHIP_CATEGORIES.map((c) => ({
            id: c.id,
            name: c.name,
            icon: c.icon,
            items: items.filter((d) => spec.buildings.find((s) => s.id === d.id)?.worshipCategory === c.id),
          }))
        : []
    return {
      spec,
      locked: !isSpecializationUnlocked(city.population, spec),
      threshold: spec.unlockPopulation,
      population: Math.floor(city.population),
      items,
      owned: ownedBuildings.length,
      totalBonus,
      subGroups,
    }
  })
}

// ---------------------------------------------------------------------------
// Panels (Req 19.3, 19.4)

export type PanelId = "inventory" | "trade_depot" | "global_trade_hq" | "achievements" | "events"

export const PANEL_IDS: readonly PanelId[] = ["inventory", "trade_depot", "global_trade_hq", "achievements", "events"] as const

export const PANEL_LABEL: Record<PanelId, string> = {
  inventory: "Inventory",
  trade_depot: "Trade Depot",
  global_trade_hq: "Global Trade HQ",
  achievements: "Achievements",
  events: "Events",
}

const PANEL_REQUIRES: Partial<Record<PanelId, string>> = {
  trade_depot: TRADE_DEPOT_ID,
  global_trade_hq: GLOBAL_TRADE_HQ_ID,
}

/** Building type that must be placed before a panel can open, if any. */
export function panelRequiredBuilding(panel: PanelId): string | undefined {
  return PANEL_REQUIRES[panel]
}

/** First placed building of the type a gated panel needs (completed ones preferred). */
export function findPanelBuilding(city: Pick<CityState, "buildings">, panel: PanelId) {
  const type = PANEL_REQUIRES[panel]
  if (!type) return undefined
  const placed = city.buildings.filter((b) => b.type === type)
  return placed.find((b) => b.status === "active") ?? placed[0]
}

export interface PanelToggleResult {
  /** The panel open afterwards (at most one of the five). */
  open: PanelId | null
  /** Set when a gated panel was refused. */
  message?: string
}

/**
 * Activating a panel control opens that panel and closes any other; activating
 * the open panel's control closes it. A Trade_Depot or Global_Trade_HQ panel
 * stays closed, with a message naming the building, unless one is placed.
 */
export function togglePanel(open: PanelId | null, requested: PanelId, city: Pick<CityState, "buildings">): PanelToggleResult {
  if (open === requested) return { open: null }
  const required = PANEL_REQUIRES[requested]
  if (required && !city.buildings.some((b) => b.type === required)) {
    const name = BUILDING_BY_ID.get(required)?.name ?? required
    return { open, message: `Place a ${name} first to open the ${PANEL_LABEL[requested]} panel.` }
  }
  return { open: requested }
}

// ---------------------------------------------------------------------------
// City_Cash speed-up (Req 19.6, 19.7)

export interface SpeedupButtonState {
  cost: number
  /** True when City_Cash is below the cost or no timer is running. */
  disabled: boolean
  label: string
}

export function speedupButtonState(cityCash: number, remainingMs: number): SpeedupButtonState {
  const cost = speedupCost(remainingMs)
  const disabled = remainingMs <= 0 || cityCash < cost
  return { cost, disabled, label: `Speed up · ${cost} ${CURRENCY_LABELS.cityCash}` }
}

// ---------------------------------------------------------------------------
// Error toast text (Req 19.9, 14.7)

const REASON_LABEL: Record<PlacementError["code"], string> = {
  out_of_bounds: "Out of bounds",
  occupied: "Tile occupied",
  locked: "Locked",
  unaffordable: "Can't afford",
  no_road: "No road connection",
  under_construction: "Under construction",
  no_power: "No power",
  no_water: "No water",
  invalid_recipe: "Invalid recipe",
  slots_full: "No free slot",
  insufficient_input: "Missing materials",
  storage_full: "Storage full",
  not_found: "Not found",
  already_settled: "Already done",
  limit_reached: "Limit reached",
  invalid_state: "Not possible right now",
  expired: "Expired",
  insufficient_funds: "Not enough Simoleons",
  no_rail: "No rail connection",
  task_unavailable: "Task unavailable",
  coverage_required: "Coverage required",
  season_ended: "Season ended",
  max_level: "Max level reached",
  not_reached: "Not reached yet",
  already_claimed: "Already claimed",
  rule_violation: "Not allowed",
}

export function itemLabel(id: string): string {
  return id in SPECIAL_ITEMS ? SPECIAL_ITEMS[id as SpecialItemId].name : id.replace(/_/g, " ")
}

/** Message naming the failure reason and the missing requirement. */
export function errorToastMessage(error: PlacementError): string {
  const missing: string[] = []
  for (const [id, q] of Object.entries(error.missing ?? {})) if (q) missing.push(`${q} × ${itemLabel(id)}`)
  for (const [id, q] of Object.entries(error.missingInputs ?? {})) if (q) missing.push(`${q} × ${itemLabel(id)}`)
  const base = `${REASON_LABEL[error.code] ?? "Action failed"}: ${error.message}`
  return missing.length ? `${base} Missing ${missing.join(", ")}.` : base
}

// ---------------------------------------------------------------------------
// Bulldoze prompt (Req 11.13)

export function bulldozeRefund(def: Pick<BuildingDef, "cost">): number {
  return Math.floor(BULLDOZE_REFUND_FRACTION * (def.cost.coins ?? 0))
}

export function bulldozePromptText(def: Pick<BuildingDef, "name" | "cost">): string {
  return `Bulldoze ${def.name}? You will get back ${bulldozeRefund(def)} Simoleons.`
}

// ---------------------------------------------------------------------------
// Level-up unlock notice (Req 14.6)

/** Names of every building, recipe, Plot and Specialization building unlocked exactly at `level`. */
export function unlockNamesForLevel(level: number): string[] {
  const names: string[] = BUILDINGS.filter((b) => !b.fixed && b.unlockLevel === level).map((b) => b.name)
  for (const f of Object.values(FACTORY_RECIPES)) {
    for (const r of f.recipes) if (r.unlockLevel === level) names.push(`${f.name}: ${r.id.replace(/_/g, " ")}`)
  }
  for (const c of Object.values(ITEM_RECIPES)) {
    for (const r of c.recipes) if (r.unlockLevel === level) names.push(`${c.name}: ${r.id.replace(/^craft_/, "").replace(/_/g, " ")}`)
  }
  for (const p of PLOTS) if (!p.startsUnlocked && p.unlockLevel === level) names.push(`Plot ${p.gx + 1},${p.gy + 1}`)
  return names
}

// ---------------------------------------------------------------------------
// Building info panel (Req 19.5, 19.6, 6.7, 6.8, 8.5, 9.4)

export type BuildingStateKind = "under_construction" | "complete" | "abandoned"

export interface BuildingStateInfo {
  kind: BuildingStateKind
  label: string
  /** False when the building is not connected to the road network (`connected: false`). */
  connected: boolean
}

export function buildingStateInfo(b: Pick<Building, "status" | "abandoned" | "connected">): BuildingStateInfo {
  if (b.abandoned) return { kind: "abandoned", label: "Abandoned", connected: b.connected }
  if (b.status === "under_construction") return { kind: "under_construction", label: "Under construction", connected: b.connected }
  return { kind: "complete", label: "Complete", connected: b.connected }
}

export interface InfoTimer {
  key: string
  label: string
  timer: SpeedupTimer
  remainingMs: number
}

/** Running timers on a building: construction/upgrade, active plan stage, and running jobs. */
export function activeTimers(b: Building, now: number): InfoTimer[] {
  const out: InfoTimer[] = []
  const building = timerRemainingMs(b, { kind: "building" }, now)
  if (building !== null) out.push({ key: "building", label: b.pendingLevel !== undefined ? "Upgrade" : "Construction", timer: { kind: "building" }, remainingMs: building })
  const plan = timerRemainingMs(b, { kind: "plan" }, now)
  if (plan !== null && b.plan) out.push({ key: "plan", label: `Plan stage ${b.plan.stage}/${b.plan.stages.length}`, timer: { kind: "plan" }, remainingMs: plan })
  b.jobs.forEach((job, i) => {
    const left = timerRemainingMs(b, { kind: "job", jobId: job.id }, now)
    if (left !== null) out.push({ key: `job:${job.id}`, label: `Job ${i + 1}`, timer: { kind: "job", jobId: job.id }, remainingMs: left })
  })
  return out
}

export interface PlanStageRow {
  material: string
  required: number
  delivered: number
}

export interface PlanStageView {
  stage: number
  stageCount: number
  rows: PlanStageRow[]
  /** True once every material is delivered and the stage timer started. */
  started: boolean
  /** True when every required material is delivered — the stage can be started. */
  ready: boolean
  durationSeconds: number
}

/** Active Building_Plan stage with Materials required and delivered (Req 19.5). */
export function planStageView(b: Pick<Building, "plan">): PlanStageView | null {
  const plan = b.plan
  const stage = plan?.stages[plan.stage - 1]
  if (!plan || !stage) return null
  const rows = Object.entries(stage.materials)
    .filter(([, required]) => (required ?? 0) > 0)
    .map(([material, required]) => ({ material, required: required ?? 0, delivered: Math.min(required ?? 0, stage.delivered[material as keyof typeof stage.delivered] ?? 0) }))
  return {
    stage: plan.stage,
    stageCount: plan.stages.length,
    rows,
    started: stage.startedAt !== null,
    ready: rows.every((r) => r.delivered >= r.required),
    durationSeconds: stage.durationSeconds,
  }
}

/**
 * Where a storable material/item can be obtained: the craft recipe or
 * raw-material factory job with the lowest city-level gate that produces it,
 * else the marketplace. Shown when a Building Plan delivery is short on stock.
 */
export function materialSourceHint(material: string): string {
  const candidates: { kind: "craft" | "produce"; name: string; unlockLevel: number }[] = []
  for (const def of Object.values(ITEM_RECIPES)) {
    if (def.retired) continue
    for (const r of def.recipes) {
      const outputs: string[] = r.outputs ? Object.keys(r.outputs) : [r.output]
      if (outputs.includes(material)) candidates.push({ kind: "craft", name: def.name, unlockLevel: r.unlockLevel })
    }
  }
  for (const def of Object.values(FACTORY_RECIPES)) {
    if (BUILDING_BY_ID.get(def.buildingId)?.retired) continue
    for (const r of def.recipes) {
      if ((r.output as string) === material) candidates.push({ kind: "produce", name: def.name, unlockLevel: r.unlockLevel })
    }
  }
  const best = candidates.sort((a, b) => a.unlockLevel - b.unlockLevel)[0]
  if (best) {
    return best.kind === "craft"
      ? `Craft at ${best.name} (city L${best.unlockLevel})`
      : `Produce at ${best.name} (city L${best.unlockLevel})`
  }
  return "Buy it on the Marketplace (Global Trade HQ)"
}

export type NetworkPillState = "served" | "unserved" | "not_needed"

export interface NetworkPill {
  kind: NetKind
  state: NetworkPillState
}

/** One pill per service network (all ten) for a building (Req 6.7, 6.8). */
export function networkPills(cov: Coverage, buildingId: string): NetworkPill[] {
  return NET_KINDS.map((kind) => ({
    kind,
    state: cov.served[kind].has(buildingId) ? "served" : cov.unserved[kind].includes(buildingId) ? "unserved" : "not_needed",
  }))
}

export interface ComplaintRow {
  id: string
  type: ComplaintType
  message: string
  /** Build_Menu category that fixes it. */
  menuCategory: BuildMenuCategoryId
  menuLabel: string
  fixCategory: string
}

/** All active Complaints of a zone, oldest first, with the category that fixes each (Req 8.5, 9.4). */
export function complaintRows(b: Pick<Building, "complaints">): ComplaintRow[] {
  return [...(b.complaints ?? [])]
    .sort((a, c) => a.createdAt - c.createdAt)
    .map((c) => {
      const menuCategory = menuCategoryForComplaint(c.type)
      return {
        id: c.id,
        type: c.type,
        message: COMPLAINT_TYPES[c.type].message,
        menuCategory,
        menuLabel: BUILD_MENU_CATEGORIES.find((m) => m.id === menuCategory)?.label ?? "",
        fixCategory: String(fixCategoryFor(c.type)),
      }
    })
}

// ---------------------------------------------------------------------------
// Marketplace order form (Req 15.2, 15.3)

export const ORDER_FORM_LIMITS = { minQuantity: 1, maxQuantity: 999, minPrice: 1, maxPrice: 999_999 } as const

export type OrderFormCheck = { ok: true } | { ok: false; field: "item" | "quantity" | "price" | "funds"; message: string }

/**
 * Client-side check of a Trade_Depot order before it is sent. The server
 * checks the same limits again; this only avoids a round trip and gives the
 * reason in plain words. `held` is the units in Inventory (sell) and
 * `simoleons` the balance (buy).
 */
export function checkOrderForm(input: { side: "buy" | "sell"; itemId: string; quantity: number; unitPrice: number; held: number; simoleons: number }): OrderFormCheck {
  const L = ORDER_FORM_LIMITS
  if (!input.itemId) return { ok: false, field: "item", message: "Choose an item." }
  if (!Number.isInteger(input.quantity) || input.quantity < L.minQuantity || input.quantity > L.maxQuantity) {
    return { ok: false, field: "quantity", message: `Quantity must be a whole number from ${L.minQuantity} to ${L.maxQuantity}.` }
  }
  if (!Number.isInteger(input.unitPrice) || input.unitPrice < L.minPrice || input.unitPrice > L.maxPrice) {
    return { ok: false, field: "price", message: `Price must be a whole number from ${L.minPrice} to ${L.maxPrice.toLocaleString("en-US")} per unit.` }
  }
  if (input.side === "sell" && input.quantity > input.held) {
    return { ok: false, field: "funds", message: `You only have ${input.held} of that item.` }
  }
  if (input.side === "buy" && input.quantity * input.unitPrice > input.simoleons) {
    return { ok: false, field: "funds", message: "Not enough Simoleons to cover this order." }
  }
  return { ok: true }
}

const MARKET_ERROR_TEXT: Record<string, string> = {
  listing_unavailable: "That listing is no longer available.",
  price_out_of_band: "That price is outside the allowed range for this item.",
  self_trade: "This order would trade with one of your own orders.",
  trade_depot_required: "Build a Trade Depot to use the Marketplace.",
  slots_full: "Every order slot is in use.",
  open_order_limit_reached: "You have reached the open order limit.",
  item_not_tradable: "That item cannot be traded.",
  rate_limited: "Too many order changes. Try again in a few minutes.",
  not_found: "No Region or order was found.",
  connection_lost: "Connection lost. Try again when you are back online.",
  action_failed: "The server could not be reached.",
  version_conflict: "Your city changed elsewhere and was reloaded. Try again.",
}
const MARKET_FIELD_TEXT: Record<string, string> = {
  insufficient_inventory: "You do not have enough of that item.",
  insufficient_simoleons: "Not enough Simoleons to cover this order.",
  out_of_range: "Quantity must be a whole number from 1 to 999.",
  must_be_positive: "Price must be at least 1.",
  out_of_band: "That price is outside the allowed range for this item.",
}

/** Text for a rejected Marketplace request: the field reason when present, else the error code. */
export function marketErrorMessage(failure: { error: string; message?: string; fields?: Record<string, string> }): string {
  for (const v of Object.values(failure.fields ?? {})) if (MARKET_FIELD_TEXT[v]) return MARKET_FIELD_TEXT[v]
  return MARKET_ERROR_TEXT[failure.error] ?? failure.message ?? "The order was rejected."
}

/** The Game_Client shows an error when Price_Statistics take longer than this (Req 17.7). */
export const STATS_TIMEOUT_MS = 5000
export const STATS_UNAVAILABLE_MESSAGE = "Price statistics are unavailable right now."

export type StatsOutcome<T> = { ok: true; data: T } | { ok: false; message: string }

/**
 * Runs `load`; resolves with an error outcome when it fails, throws, or does
 * not settle within `timeoutMs` (Req 17.7). A late result is ignored.
 */
export function loadWithTimeout<T>(
  load: () => Promise<{ ok: true } & T | { ok: false }>,
  timeoutMs: number = STATS_TIMEOUT_MS,
  timers: { setTimeout: (fn: () => void, ms: number) => unknown; clearTimeout: (h: unknown) => void } = {
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
  },
): Promise<StatsOutcome<{ ok: true } & T>> {
  return new Promise((resolve) => {
    let done = false
    const finish = (o: StatsOutcome<{ ok: true } & T>) => {
      if (done) return
      done = true
      timers.clearTimeout(handle)
      resolve(o)
    }
    const handle = timers.setTimeout(() => finish({ ok: false, message: STATS_UNAVAILABLE_MESSAGE }), timeoutMs)
    let p: Promise<{ ok: true } & T | { ok: false }>
    try {
      p = load()
    } catch {
      finish({ ok: false, message: STATS_UNAVAILABLE_MESSAGE })
      return
    }
    p.then(
      (r) => finish(r.ok ? { ok: true, data: r as { ok: true } & T } : { ok: false, message: STATS_UNAVAILABLE_MESSAGE }),
      () => finish({ ok: false, message: STATS_UNAVAILABLE_MESSAGE }),
    )
  })
}

/** Seven chart points for the price history; days without executions have `value: null` (Req 17.6). */
export function historyChartPoints(history: readonly { averagePrice: number | null }[]): { value: number | null; label: string; height: number }[] {
  const days = history.slice(-7)
  const max = Math.max(0, ...days.map((d) => d.averagePrice ?? 0))
  return days.map((d) => ({
    value: d.averagePrice,
    label: d.averagePrice === null ? "–" : (Math.round(d.averagePrice * 100) / 100).toString(),
    height: d.averagePrice === null || max <= 0 ? 0 : Math.max(4, Math.round((d.averagePrice / max) * 100)),
  }))
}

// ---------------------------------------------------------------------------
// Region_Map panel (Req 19.3, 19.4)

/** The Region_Map must be shown within this time (Req 19.3). */
export const REGION_LOAD_TIMEOUT_MS = 2000
export const REGION_UNAVAILABLE_MESSAGE = "The region map could not be loaded."

export interface RegionMapRow {
  cityId: string
  ownerName: string
  level: number
  /** Always an integer. */
  population: number
}

export type RegionLoadOutcome =
  | { ok: true; rows: RegionMapRow[] }
  | { ok: false; message: string }

/** Validates every entry; returns null when any entry is malformed so no partial list is ever shown. */
export function regionRows(region: unknown): RegionMapRow[] | null {
  const cities = (region as { cities?: unknown } | null)?.cities
  if (!Array.isArray(cities)) return null
  const rows: RegionMapRow[] = []
  for (const c of cities) {
    const e = c as Partial<RegionMapRow> | null
    if (!e || typeof e.cityId !== "string" || typeof e.ownerName !== "string") return null
    if (typeof e.level !== "number" || !Number.isFinite(e.level)) return null
    if (typeof e.population !== "number" || !Number.isFinite(e.population)) return null
    rows.push({ cityId: e.cityId, ownerName: e.ownerName, level: Math.floor(e.level), population: Math.floor(e.population) })
  }
  return rows
}

/**
 * Loads the Region_Map. Resolves with an error outcome (and no rows) when the
 * request fails, throws, returns malformed data, or takes longer than
 * `timeoutMs`. A late result is ignored.
 */
export function loadRegionMap(
  load: () => Promise<{ ok: true; region: unknown } | { ok: false }>,
  timeoutMs: number = REGION_LOAD_TIMEOUT_MS,
  timers: { setTimeout: (fn: () => void, ms: number) => unknown; clearTimeout: (h: unknown) => void } = {
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
  },
): Promise<RegionLoadOutcome> {
  return new Promise((resolve) => {
    let done = false
    const fail = (): RegionLoadOutcome => ({ ok: false, message: REGION_UNAVAILABLE_MESSAGE })
    const finish = (o: RegionLoadOutcome) => {
      if (done) return
      done = true
      timers.clearTimeout(handle)
      resolve(o)
    }
    const handle = timers.setTimeout(() => finish(fail()), timeoutMs)
    let p: Promise<{ ok: true; region: unknown } | { ok: false }>
    try {
      p = load()
    } catch {
      finish(fail())
      return
    }
    p.then(
      (r) => {
        const rows = r.ok ? regionRows(r.region) : null
        finish(rows ? { ok: true, rows } : fail())
      },
      () => finish(fail()),
    )
  })
}

// --- Rankings panel (Req 21.2, 21.3, 21.4, 21.7) ---

export const RANKINGS_METRICS = [
  { id: "population", label: "Population" },
  { id: "level", label: "Level" },
  { id: "achievements", label: "Achievements" },
  { id: "trade_volume", label: "Trade volume" },
  { id: "exports", label: "Exports" },
  { id: "wealth", label: "Wealth (Simoleons)" },
  { id: "buildings", label: "Buildings" },
  { id: "weekly_trade_volume", label: "Trade volume (this week)" },
] as const
export type RankingsMetric = (typeof RANKINGS_METRICS)[number]["id"]
export const RANKINGS_SCOPES = [
  { id: "region", label: "My region" },
  { id: "all", label: "All regions" },
  { id: "friends", label: "Friends" },
] as const
export type RankingsScope = (typeof RANKINGS_SCOPES)[number]["id"]
export const RANKINGS_TOP_N = 100
export const RANKINGS_UNAVAILABLE_MESSAGE = "The leaderboard could not be loaded."

export interface RankingsRow {
  accountId: string
  rank: number
  value: number
}
export interface RankingsData {
  metric: RankingsMetric
  scope: RankingsScope
  top: RankingsRow[]
  own: RankingsRow | null
}

function rankingsRow(e: unknown): RankingsRow | null {
  const r = e as { accountId?: unknown; rank?: unknown; value?: unknown } | null
  if (!r || typeof r.accountId !== "string" || !Number.isInteger(r.rank) || (r.rank as number) < 1 || typeof r.value !== "number" || !Number.isFinite(r.value)) return null
  return { accountId: r.accountId, rank: r.rank as number, value: r.value }
}

/** Validates a leaderboard response; null when malformed. Shows at most the top 100, ordered by rank (Req 21.2, 21.4). */
export function parseRankings(metric: RankingsMetric, scope: RankingsScope, raw: { top?: unknown; own?: unknown } | null | undefined): RankingsData | null {
  if (!raw || !Array.isArray(raw.top)) return null
  const top: RankingsRow[] = []
  for (const e of raw.top) {
    const row = rankingsRow(e)
    if (!row) return null
    top.push(row)
  }
  let own: RankingsRow | null = null
  if (raw.own != null) {
    own = rankingsRow(raw.own)
    if (!own) return null
  }
  top.sort((a, b) => a.rank - b.rank)
  return { metric, scope, top: top.slice(0, RANKINGS_TOP_N), own }
}

export interface RankingsView {
  rows: (RankingsRow & { isOwn: boolean })[]
  /** The Player's own entry, set only when it is not among the listed rows (Req 21.3). */
  separateOwn: RankingsRow | null
}

export function rankingsView(data: RankingsData): RankingsView {
  const ownId = data.own?.accountId
  const rows = data.top.map((r) => ({ ...r, isOwn: r.accountId === ownId }))
  const separateOwn = data.own && !rows.some((r) => r.isOwn) ? data.own : null
  return { rows, separateOwn }
}

export interface RankingsState {
  /** Last successfully loaded Leaderboard, kept across failures (Req 21.7). */
  data: RankingsData | null
  error: string | null
}

export function applyRankingsResult(prev: RankingsState, result: { ok: true; data: RankingsData } | { ok: false }): RankingsState {
  if (result.ok) return { data: result.data, error: null }
  return { data: prev.data, error: RANKINGS_UNAVAILABLE_MESSAGE }
}

/** Short display name for a Player known only by Account id. */
export function rankingsPlayerLabel(accountId: string): string {
  return `Mayor ${accountId.replace(/-/g, "").slice(0, 6)}`
}

// --- Region projects and events (Req 22.7, 23.5, 23.8) ---

/** Projects and events refresh at least this often (Req 22.7, 23.5). */
export const REGION_REFRESH_MS = 5000
/** The event list shows at most this many ranked participants (Req 23.5). */
export const EVENT_TOP_SIZE = 10

export interface ProjectItemRow {
  itemId: string
  contributed: number
  required: number
}
export interface ProjectContributorRow {
  accountId: string
  label: string
  total: number
}
export interface ProjectRowView {
  id: string
  items: ProjectItemRow[]
  contributors: ProjectContributorRow[]
  /** Whole seconds until the deadline, never negative. */
  secondsLeft: number
}

/** Shapes one Regional_Project for display: per-item progress, contributors (largest first) and seconds left (Req 22.7). */
export function projectRowView(
  p: { id: string; required: Record<string, number>; contributed: Record<string, number>; contributors: Record<string, Record<string, number>>; deadline: number },
  serverNow: number,
): ProjectRowView {
  const items = Object.keys(p.required)
    .sort()
    .map((itemId) => ({ itemId, contributed: p.contributed[itemId] ?? 0, required: p.required[itemId] }))
  const contributors = Object.entries(p.contributors ?? {})
    .map(([accountId, byItem]) => ({
      accountId,
      label: rankingsPlayerLabel(accountId),
      total: Object.values(byItem).reduce((s, n) => s + n, 0),
    }))
    .sort((a, b) => b.total - a.total || (a.accountId < b.accountId ? -1 : 1))
  return { id: p.id, items, contributors, secondsLeft: Math.max(0, Math.ceil((p.deadline - serverNow) / 1000)) }
}

export type ContributeCheck = { ok: true; quantity: number } | { ok: false; message: string }

/** Client-side check of the contribute form; the server stays authoritative (Req 22.3, 22.4). */
export function checkContributeForm(
  row: Pick<ProjectRowView, "items">,
  input: { itemId: string; quantity: number; held: number },
): ContributeCheck {
  const item = row.items.find((i) => i.itemId === input.itemId)
  if (!item) return { ok: false, message: "Choose an item the project needs." }
  if (!Number.isInteger(input.quantity) || input.quantity < 1) return { ok: false, message: "Enter a whole quantity of 1 or more." }
  if (input.held < input.quantity) return { ok: false, message: "You do not have enough of that item." }
  if (item.contributed >= item.required) return { ok: false, message: "That item is already fully supplied." }
  return { ok: true, quantity: input.quantity }
}

export const CONTRIBUTE_ERROR_TEXT: Record<string, string> = {
  insufficient_input: "You do not have enough of that item.",
  invalid_request: "The contribution is not valid for this project.",
  not_found: "That project is no longer available.",
  project_inactive: "That project is no longer active.",
}

export function contributeErrorMessage(failure: { error: string; message?: string }): string {
  return CONTRIBUTE_ERROR_TEXT[failure.error] ?? failure.message ?? "The contribution was rejected."
}

export interface EventRowView {
  id: string
  name: string
  /** Whole seconds until the end time, never negative. */
  secondsLeft: number
  ownScore: number
  /** Up to 10 entries with a score above zero, best first (Req 23.8). */
  top: { rank: number; accountId: string; label: string; score: number }[]
}

/** Shapes one Regional_Event for display (Req 23.5, 23.8). */
export function eventRowView(
  e: { id: string; name: string; endsAt: number; ownScore: number; top: { rank: number; accountId: string; score: number }[] },
  serverNow: number,
): EventRowView {
  const top = e.top
    .filter((t) => t.score > 0)
    .sort((a, b) => a.rank - b.rank)
    .slice(0, EVENT_TOP_SIZE)
    .map((t) => ({ ...t, label: rankingsPlayerLabel(t.accountId) }))
  return { id: e.id, name: e.name, secondsLeft: Math.max(0, Math.ceil((e.endsAt - serverNow) / 1000)), ownScore: e.ownScore, top }
}
// --- end Region projects and events ---
