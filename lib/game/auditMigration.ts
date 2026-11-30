// Migration steps for the values changed by buildit-parity-audit-remediation tasks 11.2-11.5 (task 11.6).
//
// Both steps are pure and guarded by their own marker; they never touch currency balances, buildings, items or
// stored quantities (Req 2.7, 2.8).
// A failure in one item leaves that item as it was and the step continues (Req 5.5).
import { BUILDING_BY_ID, HOUSING_CAPACITY, HOUSING_UPGRADES } from "./config"
import { OMEGA_RESEARCH_RECIPES } from "./omega.catalogue"
import { PRESET_HOURS, TIME_SETTING_MAX } from "./lighting"
import {
  residentialDefinition,
  residentialDefinitionForType,
  residentialStageCapacity,
  RESIDENTIAL_DEFINITIONS,
} from "./residential.catalogue"
import type { Building, BuildingPlan, CityState, MigrationFailure, OmegaSlot } from "./types"

/** Research duration (seconds) of OMEGA II before task 11.2 changed it to 3 h. */
export const PREVIOUS_OMEGA_II_RESEARCH_SECONDS = 14_400

export interface OmegaResearchMigrationEntry {
  /** Slot id that was converted, or failed. */
  slotId: string
  buildingId: string
  outcome: "converted" | "failed"
  previousEndsAt: number
  newEndsAt?: number
  reason?: string
}

/**
 * Re-times in-flight OMEGA II research slots to the sourced 3 h duration (Req 5.4). A slot is converted only when its
 * stored duration is exactly the previous 4 h value — a duration only the old OMEGA II recipe produced — so slots
 * started under the new value are never touched. Research outputs are now random named items, so the slot's
 * `outputId` no longer identifies its recipe; the stored duration does. The new
 * end time is `startedAt + new duration`; a slot that is already past it finishes on the next settle. Slot ids,
 * buildings, outputs, `blocked` flags, stored components/research items and ControlNet state are copied unchanged, so
 * stock above the storage capacity stays and additions stay blocked by the existing capacity check (Req 5.6).
 * A slot with non-finite times is left as it is, reported as `failed`, and the remaining slots still migrate.
 */
export function migrateOmegaResearch(
  city: CityState,
  now: number = Date.now(),
): { city: CityState; entries: OmegaResearchMigrationEntry[] } {
  if (city.omegaResearchMigratedAt !== undefined) return { city, entries: [] }
  const slots = city.omega?.slots
  if (!slots || slots.length === 0) return { city, entries: [] }
  const recipe = OMEGA_RESEARCH_RECIPES.omega_material_2
  if (!recipe || recipe.durationSeconds === PREVIOUS_OMEGA_II_RESEARCH_SECONDS) return { city, entries: [] }
  const entries: OmegaResearchMigrationEntry[] = []
  const next = slots.map((s): OmegaSlot => {
    if (s.kind !== "research") return s
    if (!Number.isFinite(s.startedAt) || !Number.isFinite(s.endsAt)) {
      entries.push({ slotId: s.id, buildingId: s.buildingId, outcome: "failed", previousEndsAt: s.endsAt, reason: "Slot times are not finite." })
      return s
    }
    if (s.endsAt - s.startedAt !== PREVIOUS_OMEGA_II_RESEARCH_SECONDS * 1000) return s
    const newEndsAt = s.startedAt + recipe.durationSeconds * 1000
    entries.push({ slotId: s.id, buildingId: s.buildingId, outcome: "converted", previousEndsAt: s.endsAt, newEndsAt })
    return { ...s, endsAt: newEndsAt }
  })
  if (!entries.some((e) => e.outcome === "converted")) return { city, entries }
  return { city: { ...city, omega: { ...city.omega!, slots: next }, omegaResearchMigratedAt: now }, entries }
}

export interface TimeOfDayMigrationEntry {
  regionId: string
  previousHour: number | null
  newHour: number
}

/** Nearest preset hour to `hour`; a non-finite value uses noon, the same fallback `lightingAtHour` applies. */
export function nearestPresetHour(hour: number): number {
  const target = Number.isFinite(hour) ? Math.min(TIME_SETTING_MAX, Math.max(0, hour)) : PRESET_HOURS.noon
  let best = PRESET_HOURS.noon
  for (const h of Object.values(PRESET_HOURS)) if (Math.abs(h - target) < Math.abs(best - target)) best = h
  return best
}

/**
 * Clamps each invalid stored Time_Setting (not a finite number in 0..23.99) to the nearest preset hour (Req 12.3, 12.4).
 * Valid settings are not changed. Guarded by `timeOfDayMigratedAt`, set only when a setting was clamped.
 */
export function migrateTimeOfDay(
  city: CityState,
  now: number = Date.now(),
): { city: CityState; entries: TimeOfDayMigrationEntry[] } {
  if (city.timeOfDayMigratedAt !== undefined || !city.regionTimeSettings) return { city, entries: [] }
  const entries: TimeOfDayMigrationEntry[] = []
  const next: Record<string, number> = {}
  for (const [regionId, hour] of Object.entries(city.regionTimeSettings)) {
    const valid = typeof hour === "number" && Number.isFinite(hour) && hour >= 0 && hour <= TIME_SETTING_MAX
    if (valid) {
      next[regionId] = hour
      continue
    }
    const newHour = nearestPresetHour(typeof hour === "number" ? hour : Number.NaN)
    next[regionId] = newHour
    entries.push({ regionId, previousHour: typeof hour === "number" && Number.isFinite(hour) ? hour : null, newHour })
  }
  if (entries.length === 0) return { city, entries }
  return { city: { ...city, regionTimeSettings: next, timeOfDayMigratedAt: now }, entries }
}

// ---- Manual production default ------------------------------------------------------------------------------

export interface ManualProductionMigrationEntry {
  buildingId: string
  buildingType: string
}

/**
 * Switches every recipe building stored with `autoRun: true` to manual production. Buildings placed while
 * factories defaulted to auto-run carry the flag explicitly, so the new manual-by-default rule is applied to
 * existing saves exactly once. Guarded by `manualProductionMigratedAt`, which is set on the first run even
 * when no building needed switching, so a player who enables auto-run afterwards keeps it.
 */
export function migrateManualProduction(
  city: CityState,
  now: number = Date.now(),
): { city: CityState; entries: ManualProductionMigrationEntry[] } {
  if (city.manualProductionMigratedAt !== undefined) return { city, entries: [] }
  const entries: ManualProductionMigrationEntry[] = []
  const buildings = city.buildings.map((b) => {
    if (b.autoRun !== true || !BUILDING_BY_ID.get(b.type)?.recipe) return b
    entries.push({ buildingId: b.id, buildingType: b.type })
    return { ...b, autoRun: false }
  })
  return { city: { ...city, buildings, manualProductionMigratedAt: now }, entries }
}

// ---- Residential zone catalogue (Milestone 2) ---------------------------------------------------------

export interface ResidentialMigrationEntry {
  buildingId: string
  previousType: string
  residentialId: string
  outcome: "converted" | "failed"
  reason?: string
}

/** Legacy placeable housing ids replaced by the residential catalogue. */
const LEGACY_HOUSING_IDS = new Set(["cottage", "small_house", "townhouse", "apartment_block", "highrise"])

function legacyHousingCapacity(b: Building): number {
  const base = HOUSING_CAPACITY[b.type] ?? 1
  return base * Math.pow(HOUSING_UPGRADES.capacityMultiplierPerLevel, (b.level ?? 1) - 1)
}

/** Stage index whose capacity first reaches `people` (0 when none does). */
function stageForCapacity(defId: string, people: number): number {
  const stages = residentialDefinition(defId)!.stages
  for (let i = 0; i < stages.length; i++) if (stages[i].populationCapacity >= people) return i
  return stages.length - 1
}

/**
 * Converts saved housing buildings to the per-definition residential catalogue
 * (Milestone 2). Zone buildings keep their completed stages, residents and
 * delivered materials; legacy houses become `residential_zone` zones at the
 * stage matching their former capacity. Guarded by `residentialZonesMigratedAt`.
 */
export function migrateResidentialZones(
  city: CityState,
  now: number = Date.now(),
): { city: CityState; entries: ResidentialMigrationEntry[] } {
  if (city.residentialZonesMigratedAt !== undefined) return { city, entries: [] }
  const entries: ResidentialMigrationEntry[] = []
  const buildings = city.buildings.map((b): Building => {
    const def = BUILDING_BY_ID.get(b.type)
    if (!def || def.category !== "housing") return b
    const isZone = b.plan !== undefined || b.tier !== undefined || b.residents !== undefined
    const known = residentialDefinitionForType(b.type)
    if (!isZone && !LEGACY_HOUSING_IDS.has(b.type)) return b
    const defId = known?.id ?? (isZone ? (residentialDefinition(b.tier ?? "") ? b.tier! : "residential_zone") : "residential_zone")
    const zoneDef = residentialDefinition(defId) ?? RESIDENTIAL_DEFINITIONS.residential_zone
    const lastIndex = zoneDef.stages.length - 1

    // Stamp absolute stage indexes on plan stages that predate them. Plans
    // that already carry stageIndex are left untouched.
    let plan: BuildingPlan | undefined = b.plan
    if (plan && plan.stages.some((s) => s.stageIndex === undefined)) {
      const offset = Math.max(0, Math.min(lastIndex, Math.floor(b.evolutionStage ?? 0)))
      plan = {
        ...plan,
        tier: defId,
        stages: plan.stages.map((s, i) => ({
          ...s,
          stageIndex: Math.min(lastIndex, offset + i),
        })),
      }
    }

    const { pendingLevel: _pl, ...rest } = b
    const preserved = isZone ? (b.residents ?? 0) : legacyHousingCapacity(b)
    const stageIndex = isZone
      ? Math.max(0, Math.min(lastIndex, Math.floor(b.evolutionStage ?? 0)))
      : stageForCapacity(defId, preserved)
    const residents = Math.min(preserved, residentialStageCapacity(defId, stageIndex))
    const next: Building = {
      ...rest,
      type: defId,
      tier: defId,
      evolutionStage: stageIndex,
      residents,
      ...(plan ? { plan } : {}),
      ...(b.pendingLevel !== undefined ? { pendingLevel: undefined } : {}),
    }
    if (next.type !== b.type || next.tier !== b.tier) {
      entries.push({ buildingId: b.id, previousType: b.type, residentialId: defId, outcome: "converted" })
    }
    return next
  })
  return { city: { ...city, buildings, residentialZonesMigratedAt: now }, entries }
}

// ---- Mayor's Pass point rescale (task 15.2) -------------------------------------------------------------
// Pass points live only on the server (`mayors_pass_progress.points` and `.weekly_points`, and
// `contest_weekly_pass_points.points_granted`); `CityState` holds no Pass fields, so there is no city marker and no
// `runMigrationChain` step. Migration `0127_pass_point_scale.sql` applies this same rule in SQL, and its DB test
// checks the SQL against `scalePassPoints` below.

/** Factor task 15.1 applied to the unsourced Pass point inputs (assignment points, weekly caps). */
export const PASS_POINT_SCALE = 2_000
/** Upper bound of the Postgres `integer` columns that hold Pass points. */
export const PASS_POINT_COLUMN_MAX = 2_147_483_647
/** `MAYORS_PASS_THRESHOLDS` before task 15.1 (30 tiers, old unit). Used only to find the tier a save had reached. */
export const OLD_MAYORS_PASS_THRESHOLDS: readonly number[] = [
  100, 220, 360, 520, 700, 900, 1120, 1360, 1620, 1900, 2200, 2520, 2860, 3220, 3600, 4000, 4420, 4860, 5320, 5800, 6300, 6820,
  7360, 7920, 8500, 9100, 9720, 10360, 11020, 11700,
]

/** Highest tier whose threshold is at most `points` (0 when none), against any ascending threshold list. */
export function passTierAt(points: number, thresholds: readonly number[]): number {
  let tier = 0
  for (const t of thresholds) if (points >= t) tier++
  return tier
}

/**
 * New-unit season points for a saved old-unit total. Rule: `max(old * 2,000, new threshold of the tier the old total had
 * reached)`, clamped to the column maximum. Scaling alone already reaches at least the old tier for every old tier in
 * practice; the floor guarantees it for any threshold table. The tier number is unchanged for tiers 1 to 30, so claimed
 * tiers stay claimed (claim rows are not touched) and no claimed tier becomes unreached. Invalid input becomes 0.
 */
export function scalePassPoints(oldPoints: number, newThresholds: readonly number[]): number {
  if (!Number.isFinite(oldPoints) || oldPoints <= 0) return 0
  const points = Math.floor(oldPoints)
  const oldTier = passTierAt(points, OLD_MAYORS_PASS_THRESHOLDS)
  const floor = oldTier > 0 ? (newThresholds[oldTier - 1] ?? 0) : 0
  return Math.min(PASS_POINT_COLUMN_MAX, Math.max(points * PASS_POINT_SCALE, floor))
}

/** New-unit weekly counter: scaled by 2,000 and never above the new weekly cap, so it stays a valid counter. */
export function scaleWeeklyPassPoints(oldPoints: number, weeklyCap: number): number {
  if (!Number.isFinite(oldPoints) || oldPoints <= 0) return 0
  return Math.min(weeklyCap, Math.floor(oldPoints) * PASS_POINT_SCALE)
}
