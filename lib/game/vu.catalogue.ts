// Dr. Vu disaster catalogue (buildit-mechanics-parity-rebuild Req 9.1, 9.2, 9.13).
//
// Six disasters with three tiers each, replacing the invented vu_blackout / vu_tremor / vu_meltdown.
// Sourced from https://tradenotwarclub.wordpress.com/2020/12/08/vu-tower/ (summarising the community
// overview https://www.reddit.com/r/SCBuildIt/comments/65xj1l/vu_tower_overview_and_strategy) and
// https://simcity-buildit.fandom.com/wiki/Vu_Tower. Every field's status is in docs/parity-sources.md.
import type { SpecialItemId } from "./types"

/** One step of the Recovery_Loop: deliver `quantity` of `materialId` to a damaged building. */
export interface RecoveryAction {
  id: string
  materialId: string
  quantity: number
}

export interface VuDisasterDef {
  id: string
  /** Disaster family, e.g. `meteor_strike`. */
  family: string
  /** Tier 1-3 within the family. */
  tier: 1 | 2 | 3
  requiredItems: Readonly<Partial<Record<SpecialItemId, number>>>
  requiredTowerLevel: number
  /** Radius in tiles around the launch point. */
  radius: number
  cooldownMs: number
  rewards: { items: Readonly<Partial<Record<SpecialItemId, number>>>; vuPoints: number }
  /** Reward credited when the Recovery_Loop of a damaged building completes (Req 9.11). */
  recoveryReward: { simoleons: number }
  recoveryLoop: readonly RecoveryAction[]
}

/** Maximum Dr_Vu_Tower level (sourced). */
export const VU_MAX_LEVEL = 18

/** Repair classes: the sourced examples are 2 items (Easy) and 12 items (Hard); Medium is interpolated. */
const REPAIR_QUANTITY = { easy: 2, medium: 6, hard: 12 } as const
type RepairClass = keyof typeof REPAIR_QUANTITY

/** Simoleons credited per recovered building (sourced: 500 Simoleons). */
const RECOVERY_SIMOLEONS = 500

/** Cooldown per disaster. Unsourced placeholder (1 h). */
const COOLDOWN_MS = 3_600_000

interface FamilySpec {
  family: string
  vuPoints: number
  repair: RepairClass
  /** Which Vu item the family consumes. The wiki gives the count only; the item kind is unsourced. */
  item: SpecialItemId
  /** Per tier: [items consumed, zones destroyed, golden keys, required tower level]. */
  tiers: readonly [number, number, number, number][]
}

const FAMILIES: readonly FamilySpec[] = [
  { family: "meteor_strike", vuPoints: 1, repair: "medium", item: "vu_circuit", tiers: [[2, 2, 1, 1], [3, 3, 2, 3], [4, 4, 3, 6]] },
  { family: "earthquake", vuPoints: 2, repair: "easy", item: "vu_coil", tiers: [[3, 2, 1, 2], [4, 4, 2, 5], [5, 6, 3, 9]] },
  { family: "alien_invasion", vuPoints: 3, repair: "hard", item: "vu_lens", tiers: [[4, 2, 2, 4], [5, 3, 3, 8], [6, 4, 4, 11]] },
  { family: "tornado", vuPoints: 4, repair: "easy", item: "vu_circuit", tiers: [[5, 4, 2, 7], [6, 6, 3, 12], [7, 8, 4, 15]] },
  { family: "lightning_storm", vuPoints: 5, repair: "medium", item: "vu_coil", tiers: [[6, 4, 3, 10], [7, 5, 4, 14], [8, 7, 5, 17]] },
  { family: "robot", vuPoints: 6, repair: "hard", item: "vu_lens", tiers: [[7, 5, 5, 13], [8, 6, 6, 16], [9, 7, 7, 18]] },
]

/** Radius in tiles: `zones + 2`. The sourced data gives zones destroyed, not a radius, so this is unsourced. */
const radiusFor = (zones: number) => zones + 2

export const DISASTER_CATALOGUE: readonly VuDisasterDef[] = FAMILIES.flatMap((f) =>
  f.tiers.map(([items, zones, keys, level], i): VuDisasterDef => {
    const tier = (i + 1) as 1 | 2 | 3
    return {
      id: `${f.family}_${tier}`,
      family: f.family,
      tier,
      requiredItems: { [f.item]: items },
      requiredTowerLevel: level,
      radius: radiusFor(zones),
      cooldownMs: COOLDOWN_MS,
      rewards: { items: { golden_key: keys }, vuPoints: f.vuPoints },
      recoveryReward: { simoleons: RECOVERY_SIMOLEONS },
      recoveryLoop: [{ id: `${f.family}_${tier}_repair`, materialId: "metal", quantity: REPAIR_QUANTITY[f.repair] }],
    }
  }),
)

export const DISASTER_BY_ID: ReadonlyMap<string, VuDisasterDef> = new Map(DISASTER_CATALOGUE.map((d) => [d.id, d]))

export const VU_DISASTER_IDS: readonly string[] = DISASTER_CATALOGUE.map((d) => d.id)

/**
 * Vu_Points to go from level n to n + 1, index 0 = level 1 -> 2 (17 entries).
 * Unsourced placeholder: the source gives upgrade costs in Simoleons (20,000 to 280,000), not Vu_Points.
 */
export const VU_UPGRADE_POINTS: readonly number[] = Array.from({ length: VU_MAX_LEVEL - 1 }, (_, i) => 10 * (i + 1))

/**
 * Simoleon cost to reach each tower level 2-18 (index 0 = level 2), from the
 * community reference pack `vu/tower_upgrade_costs.csv`
 * (community_reference). Recorded for reference; the live upgrade action
 * currently charges Vu_Points only — wiring the Simoleon cost needs an
 * in-game capture of the actual upgrade payment.
 */
export const VU_UPGRADE_SIMOLEON_COSTS: readonly number[] = [
  20_000, 25_000, 30_000, 40_000, 50_000, 60_000, 80_000, 100_000, 120_000,
  140_000, 160_000, 180_000, 200_000, 220_000, 240_000, 260_000, 280_000,
]
