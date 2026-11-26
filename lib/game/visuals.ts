/**
 * Pure decision logic for visual polish (Req 31.3 - 31.7).
 * The scene components only render what these functions decide.
 */
import { BUILDING_BY_ID, type ResidentialTierId } from "./config"
import type { Building } from "./types"
import { commercialVariants, residentialVariants, variantIndex, type BuildingVariant } from "./variants"

// ---------------------------------------------------------------------------
// variants (Req 31.1, 31.2)

/** Variant for a housing or commercial building; null for other categories. */
export function variantForBuilding(b: Pick<Building, "id" | "type" | "tier">): BuildingVariant | null {
  const def = BUILDING_BY_ID.get(b.type)
  if (!def) return null
  let list: readonly BuildingVariant[]
  if (def.category === "housing") list = residentialVariants((b.tier ?? "low") as ResidentialTierId)
  else if (def.category === "commercial") list = commercialVariants(b.type)
  else return null
  return list[variantIndex(b.id, list.length)] ?? null
}

// ---------------------------------------------------------------------------
// construction visuals (Req 31.3, 31.4, 31.7)

/** The construction visual must appear no later than this after a stage starts. */
export const CONSTRUCTION_VISUAL_MAX_DELAY_MS = 500
/** Completion animation length: > 0 and <= 2000 ms. */
export const COMPLETION_ANIMATION_MS = 1500

export interface ConstructionVisual {
  /** Scaffolding / crane shown on the plot. */
  scaffold: boolean
  /** Completion animation progress in (0, 1), or null when not playing. */
  completion: number | null
}

/**
 * @param stageActive   a Building_Plan stage (or construction) is in progress
 * @param completedAt   epoch ms when the last stage completed, or null
 * @param now           epoch ms
 * @param reducedMotion completion animation is skipped; scaffold stays static
 *
 * The scaffold is shown for the whole time the stage is active, so it is
 * visible from the first render after the stage starts (well under 500 ms).
 */
export function constructionVisual(
  stageActive: boolean,
  completedAt: number | null,
  now: number,
  reducedMotion: boolean,
): ConstructionVisual {
  if (stageActive) return { scaffold: true, completion: null }
  if (reducedMotion || completedAt === null) return { scaffold: false, completion: null }
  const t = (now - completedAt) / COMPLETION_ANIMATION_MS
  if (t < 0 || t >= 1) return { scaffold: false, completion: null }
  return { scaffold: false, completion: t }
}

// ---------------------------------------------------------------------------
// traffic (Req 31.5)

export const MAX_VEHICLES_PER_SEGMENT = 3

/** Vehicles on a segment: the traffic load, clamped to an integer in 0..max. */
export function vehicleCount(load: number, max: number = MAX_VEHICLES_PER_SEGMENT): number {
  if (!Number.isFinite(load) || !Number.isFinite(max)) return 0
  const m = Math.max(0, Math.floor(max))
  return Math.min(m, Math.max(0, Math.floor(load)))
}

// ---------------------------------------------------------------------------
// adaptive quality (Req 31.6)

export const FPS_THRESHOLD = 30
export const FPS_LOW_SECONDS = 5
export const FPS_CHECK_INTERVAL_MS = 1000
/** Fraction of vehicles / effects kept at each reduction level. */
export const QUALITY_LEVELS: readonly number[] = [1, 0.75, 0.5, 0.25, 0]

export interface GovernorState {
  /** Index into QUALITY_LEVELS; 0 = full quality. */
  level: number
  /** Consecutive 1-second checks below the threshold. */
  lowSeconds: number
}

export const INITIAL_GOVERNOR: GovernorState = { level: 0, lowSeconds: 0 }

/**
 * Evaluate one 1-second frame-rate sample. After 5 consecutive low samples the
 * level steps down once and the count restarts, so reduction continues in
 * steps for as long as the rate stays below the threshold. A sample at or
 * above the threshold stops further reduction.
 */
export function governorStep(state: GovernorState, fps: number): GovernorState {
  if (fps >= FPS_THRESHOLD) return state.lowSeconds === 0 ? state : { ...state, lowSeconds: 0 }
  const low = state.lowSeconds + 1
  if (low >= FPS_LOW_SECONDS) {
    return { level: Math.min(QUALITY_LEVELS.length - 1, state.level + 1), lowSeconds: 0 }
  }
  return { level: state.level, lowSeconds: low }
}

export function qualityScale(level: number): number {
  return QUALITY_LEVELS[Math.max(0, Math.min(QUALITY_LEVELS.length - 1, level))]
}

/** Vehicle budget after adaptive reduction. */
export function scaledVehicleCap(cap: number, level: number): number {
  return Math.floor(cap * qualityScale(level))
}

/** Ambient effects (shadows, spinning turbines, ...) stay on until the last levels. */
export function effectsEnabled(level: number): boolean {
  return level < 2
}

// ---------------------------------------------------------------------------
// reduced motion (Req 31.7)

/** Vehicle movement and ambient animation run only when motion is allowed. */
export function animationsEnabled(reducedMotion: boolean): boolean {
  return !reducedMotion
}
