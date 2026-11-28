// Hot_Spot rules and tables (buildit-mechanics-parity-rebuild Req 16.1 to 16.6).
// Data only: no imports, so `config.ts` can read it. Source status of every value is in docs/parity-sources.md.

/**
 * Highest Hot_Spot upgrade level. Sourced: https://simcity-buildit.fandom.com/wiki/Hot_Spots
 * (Regional Hot Spots upgrade to level 10; retrieved 2026-11-27).
 */
export const HOT_SPOT_MAX_LEVEL = 10

/**
 * Where a Hot_Spot may be placed.
 * - `any_region`: sourced rule, the official SimCity BuildIt help page on Hot Spots (URL in docs/parity-sources.md)
 *   (each Region has its own set of Hot Spots, but all can be built in any Region or the Capital City).
 * - `native_only`: reject placement outside the native region. Not used by the Game; kept so the rejection path
 *   (Req 16.2, 16.3) stays defined and testable.
 */
export type HotSpotPlacementRule = "any_region" | "native_only"
export const HOT_SPOT_PLACEMENT_RULE: HotSpotPlacementRule = "any_region"

/**
 * Upgrade currency: the Regional_Currency of the Hot_Spot's native region, whichever Region it is placed in.
 * Sourced: the SimCity BuildIt forum thread "Re: Hotspot upgrades" (URL in docs/parity-sources.md) ("No matter which
 * Region you place it in it will cost Lime Simoleons to upgrade it") and
 * https://simcity-buildit.fandom.com/wiki/Regional_Simoleons (retrieved 2026-11-27).
 */
export const HOT_SPOT_UPGRADE_CURRENCY = "native_region" as const

/**
 * Native region (Regional_Currency id) of each Hot_Spot. The region-to-currency tie is sourced (see above);
 * the building names and the region each original building is themed to are original.
 */
export const HOT_SPOT_NATIVE_REGIONS: Readonly<Record<string, string>> = {
  spec_hot_forest_cafe: "green_valley",
  spec_hot_desert_bazaar: "cactus_canyon",
  spec_hot_industrial_pier: "limestone_cliffs",
  spec_hot_tundra_lodge: "frosty_fjords",
  spec_hot_island_resort: "sunny_isles",
}

/**
 * Regional_Currency cost to raise a Hot_Spot from level n to n + 1 (index n - 1), n = 1..9.
 * Sourced: the "2x2 Hot Spot" upgrade table at https://simcity-buildit.fandom.com/wiki/Hot_Spots (Wayback Machine
 * snapshot of the same URL, retrieved 2026-11-28) lists the Regional Simoleons for levels 1 to 10 as 1,500, 2,300,
 * 3,400, 5,000, 7,400, 11,000, 16,500, 24,500, 36,600, 54,600. Level 1 is the purchase price, so the cost of
 * going from level n to n + 1 is the entry for level n + 1. Every Hot_Spot in the Game is 2x2 (`config.ts`).
 * The 2x3 table (2,700 to 43,700 at levels 3 to 10) is not used: no Game Hot_Spot has that footprint.
 */
export const HOT_SPOT_UPGRADE_COST_BY_LEVEL: readonly number[] = [2300, 3400, 5000, 7400, 11000, 16500, 24500, 36600, 54600]
/**
 * Bonus multiplier at level n (index n - 1), n = 1..10; level 1 is 1. Unsourced: the wiki publishes a boost
 * of 15% to 80% (percent of an area effect), a different scale from this multiplier, so no value is replaced
 * (see docs/parity-sources.md, task 11.4). Strictly increasing.
 */
export const HOT_SPOT_BONUS_BY_LEVEL: readonly number[] = [1, 1.1, 1.22, 1.36, 1.52, 1.7, 1.9, 2.12, 2.36, 2.62]
