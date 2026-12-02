// Mayor economic focus (specialization), the technology tree and the municipal exchange.
// All values are initial balancing assumptions (see docs/parity-sources.md: unsourced) and live here only.

export const FOCUS_IDS = ["agriculture", "manufacturing", "commerce", "logistics"] as const
export type EconomicFocusId = (typeof FOCUS_IDS)[number]

/** Effects are fractions: 0.1 = +10% (or -10% for craftTime / maintenance / linkCost). */
export interface EconomyEffects {
  /** Shorter job time for raw factories making these materials (0.25 = 25% faster), keyed by material id. */
  speed?: Record<string, number>
  /** Shorter job time for every factory and craft shop. */
  craftTime?: number
  /** Extra Simoleon tax income. */
  tax?: number
  /** Percentage points taken off the market sell fee (0.015 = 1.5 points). */
  feeReduction?: number
  /** Lower hourly maintenance on service and utility buildings. */
  maintenance?: number
  /** Cheaper Region link construction. */
  linkCost?: number
  /** Extra Region links a City may hold. */
  linkSlots?: number
}

export const ECONOMY = {
  focusUnlockLevel: 10,
  focusChangeCooldownMs: 7 * 24 * 3_600_000,
  /** Simoleons charged for switching focus (the first choice is free). */
  focusChangeFee: 5_000,
  techUnlockLevel: 12,
  maxCraftTimeReduction: 0.5,
  maxMaintenanceReduction: 0.5,
  /** The sell fee never drops below this fraction, however many reductions stack. */
  minSellFee: 0.02,
} as const

export interface FocusDef {
  id: EconomicFocusId
  name: string
  blurb: string
  effects: EconomyEffects
}

export const FOCUS_DEFS: Record<EconomicFocusId, FocusDef> = {
  agriculture: {
    id: "agriculture",
    name: "Agriculture",
    blurb: "Seed, Grain, Sugar and Cotton factories work 25% faster.",
    effects: { speed: { seeds: 0.25, grain: 0.25, sugar: 0.25, cotton: 0.25 } },
  },
  manufacturing: { id: "manufacturing", name: "Manufacturing", blurb: "Every factory and craft shop works 15% faster.", effects: { craftTime: 0.15 } },
  commerce: { id: "commerce", name: "Commerce", blurb: "+10% taxes and 1.5 points off the market fee.", effects: { tax: 0.1, feeReduction: 0.015 } },
  logistics: {
    id: "logistics",
    name: "Logistics",
    blurb: "Metal, Wood, Plastic and Minerals factories work 15% faster, 1 point off the market fee, 25% cheaper Region links and 2 extra link slots.",
    effects: { speed: { metal: 0.15, wood: 0.15, plastic: 0.15, minerals: 0.15 }, feeReduction: 0.01, linkCost: 0.25, linkSlots: 2 },
  },
}

export const TECH_BRANCHES = ["agriculture", "manufacturing", "transportation", "utilities", "commercial", "environmental"] as const
export type TechBranchId = (typeof TECH_BRANCHES)[number]
export const TECH_TIERS = 3

export interface TechDef {
  id: string
  branch: TechBranchId
  tier: number
  name: string
  cost: number
  durationMs: number
  minLevel: number
  effects: EconomyEffects
}

export const TECH_BRANCH_LABELS: Record<TechBranchId, { name: string; perTier: string }> = {
  agriculture: { name: "Agriculture", perTier: "Seed, Grain, Sugar and Cotton factories work 10% faster per tier" },
  manufacturing: { name: "Manufacturing", perTier: "Every factory and craft shop works 5% faster per tier" },
  transportation: { name: "Transportation", perTier: "Metal, Wood, Plastic and Minerals factories work 8% faster per tier" },
  utilities: { name: "Utilities", perTier: "8% lower maintenance per tier" },
  commercial: { name: "Commercial economy", perTier: "+2% taxes and 0.5 points off the market fee per tier" },
  environmental: { name: "Environmental technology", perTier: "+4% taxes per tier (cleaner city, happier taxpayers)" },
}

const BRANCH_EFFECTS: Record<TechBranchId, EconomyEffects> = {
  agriculture: { speed: { seeds: 0.1, grain: 0.1, sugar: 0.1, cotton: 0.1 } },
  manufacturing: { craftTime: 0.05 },
  transportation: { speed: { metal: 0.08, wood: 0.08, plastic: 0.08, minerals: 0.08 } },
  utilities: { maintenance: 0.08 },
  commercial: { tax: 0.02, feeReduction: 0.005 },
  environmental: { tax: 0.04 },
}
const TIER_COST = [2_000, 8_000, 25_000] as const
const TIER_DURATION_MS = [30 * 60_000, 2 * 3_600_000, 8 * 3_600_000] as const
const TIER_NAMES = ["I", "II", "III"] as const

export const TECH_DEFS: Record<string, TechDef> = Object.fromEntries(
  TECH_BRANCHES.flatMap((branch) =>
    Array.from({ length: TECH_TIERS }, (_, i) => {
      const def: TechDef = {
        id: `${branch}_${i + 1}`,
        branch,
        tier: i + 1,
        name: `${TECH_BRANCH_LABELS[branch].name} ${TIER_NAMES[i]}`,
        cost: TIER_COST[i],
        durationMs: TIER_DURATION_MS[i],
        minLevel: ECONOMY.techUnlockLevel + i * 2,
        effects: BRANCH_EFFECTS[branch],
      }
      return [def.id, def] as const
    }),
  ),
)
export const TECH_IDS = Object.keys(TECH_DEFS) as [string, ...string[]]

/** Municipal exchange: a guaranteed but unattractive buyer and seller of ordinary goods. */
export const MUNICIPAL = {
  /** Extra fee on what the exchange pays the player, on top of the price spread. */
  sellFee: 0.1,
  /** Daily gross value (Simoleons, buying + selling) per player; resets at 00:00 UTC. */
  dailyCapBase: 2_000,
  dailyCapPerLevel: 250,
} as const
