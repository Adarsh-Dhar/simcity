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
  spec_hot_forest_cafe: "forest",
  spec_hot_desert_bazaar: "desert",
  spec_hot_industrial_pier: "industrial",
  spec_hot_tundra_lodge: "tundra",
  spec_hot_island_resort: "island",
}

/**
 * Regional_Currency cost to raise a Hot_Spot from level n to n + 1 (index n - 1), n = 1..9.
 * Unsourced: the wiki says the cost increases per level but publishes no numbers. Strictly increasing.
 */
export const HOT_SPOT_UPGRADE_COST_BY_LEVEL: readonly number[] = [50, 120, 240, 420, 700, 1100, 1700, 2500, 3600]

/**
 * Bonus multiplier at level n (index n - 1), n = 1..10; level 1 is 1. Unsourced: the wiki says each level raises
 * the boost but publishes no numbers. Strictly increasing.
 */
export const HOT_SPOT_BONUS_BY_LEVEL: readonly number[] = [1, 1.1, 1.22, 1.36, 1.52, 1.7, 1.9, 2.12, 2.36, 2.62]
