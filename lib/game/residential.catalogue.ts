import { RESIDENTIAL_TIERS, type ResidentialTierId } from "./config"
import type { StorableId } from "./types"

// ---------------------------------------------------------------------------
// Residential zone evolution data (buildit-parity Milestone 2)
//
// Per-stage data for the residential Building_Plan lifecycle: appearance,
// style, material requirements, coin cost, construction time, population
// capacity, unlock level and special rules. Values are derived from
// RESIDENTIAL_TIERS; every field without a published source stays an
// approximation and is recorded as `unsourced` in docs/parity-sources.md.
// ---------------------------------------------------------------------------

export interface ResidentialStageData {
  /** 1-based stage index within the zone's evolution. */
  stage: number
  /** Visual/model id shown once this stage completes. */
  appearanceId: string
  /** Residential style grouping (region styling hook). */
  styleId: string
  materials: Partial<Record<StorableId, number>>
  /** Simoleons charged when this stage's construction timer starts. */
  coinsCost: number
  durationSeconds: number
  /** Population capacity once this stage completes. */
  populationCapacity: number
  /** City level required before this stage can be constructed. */
  unlockLevel: number
}

export interface ResidentialZoneDef {
  tier: ResidentialTierId
  name: string
  buildingId: string
  unlockLevel: number
  stages: readonly ResidentialStageData[]
  /** Population capacity once the final stage completes. */
  residentCapacity: number
  taxPerResidentPerHour: number
  taxMultiplier: number
}

/**
 * Default per-stage population ramp. Stage i (1-based) of n holds
 * ceil(capacity * i / n) residents, so capacity grows as each Evolution_Stage
 * completes and reaches `residentCapacity` exactly at the final stage.
 * Approximation — the real per-stage capacities are unsourced.
 */
export function stagePopulationCapacity(residentCapacity: number, stage: number, stageCount: number): number {
  if (stageCount <= 0) return residentCapacity
  return Math.min(residentCapacity, Math.max(1, Math.ceil((residentCapacity * stage) / stageCount)))
}

function buildZoneDef(tier: ResidentialTierId): ResidentialZoneDef {
  const def = RESIDENTIAL_TIERS[tier]
  const stageCount = def.stages.length
  const stages: ResidentialStageData[] = def.stages.map((s, i) => ({
    stage: i + 1,
    appearanceId: `${def.buildingId}_e${i + 1}`,
    styleId: `res_${tier}`,
    materials: { ...s.materials },
    coinsCost: s.coinsCost ?? 0,
    durationSeconds: s.durationSeconds,
    populationCapacity: stagePopulationCapacity(def.residentCapacity, i + 1, stageCount),
    unlockLevel: s.unlockLevel ?? def.unlockLevel,
  }))
  return {
    tier,
    name: def.name,
    buildingId: def.buildingId,
    unlockLevel: def.unlockLevel,
    stages,
    residentCapacity: def.residentCapacity,
    taxPerResidentPerHour: def.taxPerResidentPerHour,
    taxMultiplier: def.taxMultiplier,
  }
}

export const RESIDENTIAL_ZONE_DEFS: Record<ResidentialTierId, ResidentialZoneDef> = {
  low: buildZoneDef("low"),
  medium: buildZoneDef("medium"),
  high: buildZoneDef("high"),
}

export function residentialZoneDef(tier: ResidentialTierId): ResidentialZoneDef {
  return RESIDENTIAL_ZONE_DEFS[tier]
}

/** Stage data for a 1-based stage index, or undefined when out of range. */
export function residentialStage(tier: ResidentialTierId, stage: number): ResidentialStageData | undefined {
  return RESIDENTIAL_ZONE_DEFS[tier].stages[stage - 1]
}

// ---------------------------------------------------------------------------
// Lifecycle constants — all unsourced approximations pending in-game capture.
// ---------------------------------------------------------------------------

/**
 * Minimum time between moves of a residential zone. The real BuildIt move
 * cooldown has not been measured; this is a placeholder.
 */
export const RESIDENTIAL_ZONE_MOVE_COOLDOWN_MS = 5 * 60_000

/**
 * How long a zone's undelivered material requirements stay valid before the
 * plan refreshes (re-rolls) them. Placeholder pending measurement.
 */
export const RESIDENTIAL_PLAN_TTL_MS = 24 * 60 * 60_000

/** Material pool a refreshed plan stage draws from (union of the tier's stages). */
export function residentialPlanMaterialPool(tier: ResidentialTierId): StorableId[] {
  const pool = new Set<StorableId>()
  for (const s of RESIDENTIAL_ZONE_DEFS[tier].stages) {
    for (const id of Object.keys(s.materials)) pool.add(id as StorableId)
  }
  return [...pool]
}

/** Deterministic 32-bit hash for plan-refresh rerolls (no RNG state). */
function hashSeed(key: string): number {
  let h = 2166136261 >>> 0
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i)
    h = Math.imul(h, 16777619) >>> 0
  }
  return h >>> 0
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * Re-roll the material requirements of an unstarted plan stage. Deterministic
 * per (zone id, refresh timestamp) so saves replay identically. Returns the
 * new requirements; quantities are small placeholders until the real refresh
 * rules are measured in-game.
 */
export function rerollResidentialStageMaterials(
  tier: ResidentialTierId,
  stage: number,
  zoneId: string,
  refreshedAt: number,
): Partial<Record<StorableId, number>> {
  const pool = residentialPlanMaterialPool(tier)
  if (pool.length === 0) return {}
  const rand = mulberry32(hashSeed(`${zoneId}:${stage}:${refreshedAt}`))
  const count = Math.min(pool.length, 2 + Math.floor(rand() * 2))
  const picked = new Set<number>()
  const out: Partial<Record<StorableId, number>> = {}
  while (picked.size < count) {
    const idx = Math.floor(rand() * pool.length)
    if (picked.has(idx)) continue
    picked.add(idx)
    out[pool[idx]] = 1 + Math.floor(rand() * 3)
  }
  return out
}
