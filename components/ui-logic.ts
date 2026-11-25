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
  type BuildingCategory,
  type BuildingDef,
  type ComplaintType,
  type NetKind,
  type SpecialItemId,
  type SpecializationDef,
} from "@/lib/game/config"
import { COMPLAINT_TYPES } from "@/lib/game/config"
import { speedupCost, timerRemainingMs, type SpeedupTimer } from "@/lib/game/engine"
import { NET_KINDS, type Coverage } from "@/lib/game/coverage"
import { fixCategoryFor } from "@/lib/game/complaints"
import { specializationFor, isSpecializationUnlocked } from "@/lib/game/specializations"
import { GLOBAL_TRADE_HQ_ID, TRADE_DEPOT_ID } from "@/lib/game/trade"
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
export function buildMenuGroups(defs: readonly BuildingDef[] = BUILDINGS): { id: BuildMenuCategoryId; label: string; items: BuildingDef[] }[] {
  const placeable = defs.filter((d) => !d.fixed)
  return BUILD_MENU_CATEGORIES.map(({ id, label }) => ({ id, label, items: placeable.filter((d) => buildMenuCategoryOf(d) === id) }))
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

export function buildItemState(city: Pick<CityState, "level" | "population" | "simoleons">, def: BuildingDef): BuildItemState {
  const cost = def.cost.coins ?? 0
  const found = specializationFor(def.id)
  const reasons: string[] = []
  let requiredPopulation: number | undefined
  if (found && !isSpecializationUnlocked(city.population, found.spec)) {
    requiredPopulation = found.spec.unlockPopulation
    reasons.push(`Population ${found.spec.unlockPopulation} (now ${Math.floor(city.population)})`)
  }
  if (city.level < def.unlockLevel) reasons.push(`Level ${def.unlockLevel}`)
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
}

export function specializationGroups(city: Pick<CityState, "population">): SpecializationGroupState[] {
  return Object.values(SPECIALIZATIONS).map((spec) => ({
    spec,
    locked: !isSpecializationUnlocked(city.population, spec),
    threshold: spec.unlockPopulation,
    population: Math.floor(city.population),
    items: spec.buildings.map((b) => BUILDING_BY_ID.get(b.id)).filter((d): d is BuildingDef => d !== undefined),
  }))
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
  return { cost, disabled, label: `Speed up · ${cost} City Cash` }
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
}

function itemLabel(id: string): string {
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
}

/** Active Building_Plan stage with Materials required and delivered (Req 19.5). */
export function planStageView(b: Pick<Building, "plan">): PlanStageView | null {
  const plan = b.plan
  const stage = plan?.stages[plan.stage - 1]
  if (!plan || !stage) return null
  const rows = Object.entries(stage.materials)
    .filter(([, required]) => (required ?? 0) > 0)
    .map(([material, required]) => ({ material, required: required ?? 0, delivered: Math.min(required ?? 0, stage.delivered[material as keyof typeof stage.delivered] ?? 0) }))
  return { stage: plan.stage, stageCount: plan.stages.length, rows, started: stage.startedAt !== null }
}

export type NetworkPillState = "served" | "unserved" | "not_needed"

export interface NetworkPill {
  kind: NetKind
  state: NetworkPillState
}

/** One pill per service network (all nine) for a building (Req 6.7, 6.8). */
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
