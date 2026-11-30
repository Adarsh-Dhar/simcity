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
 * Native region (Official_Region id) of each Hot_Spot, keyed by building id.
 * The 20-entry roster comes from the community reference pack
 * `buildit-supplemental-2026-11-30/hotspots/regional_hotspot_roster.csv`
 * (community_reference_user_observations): 5 education, 6 transportation,
 * 5 entertainment, 4 gambling. Purchase/upgrade currency is tied to this
 * region wherever the Hot_Spot is placed.
 */
export const HOT_SPOT_NATIVE_REGIONS: Readonly<Record<string, string>> = {
  // Green Valley
  contemporary_art_museum: "green_valley",
  bicycle_rental: "green_valley",
  pet_park: "green_valley",
  hoverboard_terminal: "green_valley",
  // Limestone Cliffs
  martial_arts_school: "limestone_cliffs",
  tuk_tuk_station: "limestone_cliffs",
  tea_house: "limestone_cliffs",
  mahjong_hall: "limestone_cliffs",
  // Frosty Fjords
  northern_lights_research_institute: "frosty_fjords",
  quad_bike_station: "frosty_fjords",
  longship_museum: "frosty_fjords",
  ice_casino: "frosty_fjords",
  // Sunny Isles
  oceanographic_institute: "sunny_isles",
  taxi_stop: "sunny_isles",
  luau_party: "sunny_isles",
  volcano_casino: "sunny_isles",
  // Cactus Canyon
  secret_research_lab: "cactus_canyon",
  big_rig_route: "cactus_canyon",
  ufo_landing_site: "cactus_canyon",
  oasis_casino: "cactus_canyon",
}

export type HotSpotSpecialization = "education" | "transportation" | "entertainment" | "gambling"

/** One row of the community Hot_Spot roster (display name -> runtime id already applied). */
export interface HotSpotRosterEntry {
  id: string
  name: string
  nativeRegion: string
  specialization: HotSpotSpecialization
  /** Building footprint in tiles. */
  width: number
  height: number
  /** Observed initial purchase cost in the native Regional_Currency (community observation). */
  initialCostRegional: number
}

/**
 * The 20 regional Hot Spots (community_reference_user_observations). Runtime
 * ids are the roster ids verbatim; display names are the official building
 * names. Hoverboard Terminal is Transportation but follows the Gambling
 * population profile (see HOT_SPOT_UPGRADE_POPULATION note in hotspots.ts).
 */
export const HOT_SPOT_ROSTER: readonly HotSpotRosterEntry[] = [
  { id: "contemporary_art_museum", name: "Contemporary Art Museum", nativeRegion: "green_valley", specialization: "education", width: 3, height: 2, initialCostRegional: 1200 },
  { id: "bicycle_rental", name: "Bicycle Rental", nativeRegion: "green_valley", specialization: "transportation", width: 2, height: 2, initialCostRegional: 1500 },
  { id: "pet_park", name: "Pet Park", nativeRegion: "green_valley", specialization: "entertainment", width: 3, height: 2, initialCostRegional: 1200 },
  { id: "hoverboard_terminal", name: "Hoverboard Terminal", nativeRegion: "green_valley", specialization: "transportation", width: 2, height: 2, initialCostRegional: 1500 },
  { id: "martial_arts_school", name: "Martial Arts School", nativeRegion: "limestone_cliffs", specialization: "education", width: 3, height: 2, initialCostRegional: 1200 },
  { id: "tuk_tuk_station", name: "Tuk Tuk Station", nativeRegion: "limestone_cliffs", specialization: "transportation", width: 2, height: 2, initialCostRegional: 1500 },
  { id: "tea_house", name: "Tea House", nativeRegion: "limestone_cliffs", specialization: "entertainment", width: 2, height: 2, initialCostRegional: 1500 },
  { id: "mahjong_hall", name: "Mahjong Hall", nativeRegion: "limestone_cliffs", specialization: "gambling", width: 2, height: 2, initialCostRegional: 1500 },
  { id: "northern_lights_research_institute", name: "Northern Lights Research Institute", nativeRegion: "frosty_fjords", specialization: "education", width: 2, height: 2, initialCostRegional: 1500 },
  { id: "quad_bike_station", name: "Quad Bike Station", nativeRegion: "frosty_fjords", specialization: "transportation", width: 2, height: 2, initialCostRegional: 1500 },
  { id: "longship_museum", name: "Longship Museum", nativeRegion: "frosty_fjords", specialization: "entertainment", width: 2, height: 3, initialCostRegional: 1200 },
  { id: "ice_casino", name: "Ice Casino", nativeRegion: "frosty_fjords", specialization: "gambling", width: 2, height: 2, initialCostRegional: 1500 },
  { id: "oceanographic_institute", name: "Oceanographic Institute", nativeRegion: "sunny_isles", specialization: "education", width: 2, height: 3, initialCostRegional: 1200 },
  { id: "taxi_stop", name: "Taxi Stop", nativeRegion: "sunny_isles", specialization: "transportation", width: 2, height: 2, initialCostRegional: 1500 },
  { id: "luau_party", name: "Luau Party", nativeRegion: "sunny_isles", specialization: "entertainment", width: 3, height: 2, initialCostRegional: 1200 },
  { id: "volcano_casino", name: "Volcano Casino", nativeRegion: "sunny_isles", specialization: "gambling", width: 3, height: 2, initialCostRegional: 1500 },
  { id: "secret_research_lab", name: "Secret Research Lab", nativeRegion: "cactus_canyon", specialization: "education", width: 3, height: 2, initialCostRegional: 1200 },
  { id: "big_rig_route", name: "Big Rig Route", nativeRegion: "cactus_canyon", specialization: "transportation", width: 3, height: 2, initialCostRegional: 1200 },
  { id: "ufo_landing_site", name: "UFO Landing Site", nativeRegion: "cactus_canyon", specialization: "entertainment", width: 3, height: 2, initialCostRegional: 1200 },
  { id: "oasis_casino", name: "Oasis Casino", nativeRegion: "cactus_canyon", specialization: "gambling", width: 2, height: 2, initialCostRegional: 1500 },
]

/**
 * Regional_Currency cost to raise a 2x2 Hot_Spot from level n to n + 1 (index n - 1), n = 1..9.
 * Sourced: the "2x2 Hot Spot" upgrade table at https://simcity-buildit.fandom.com/wiki/Hot_Spots (retrieved
 * 2026-11-29) lists the Regional Simoleons for levels 1 to 10 as 1,500, 2,300, 3,400, 5,000, 7,400, 11,000,
 * 16,500, 24,500, 36,600, 54,600. Level 1 is the purchase price, so the cost of going from level n to n + 1
 * is the entry for level n + 1. Every Game Hot_Spot is 2x2 (`config.ts`).
 */
export const HOT_SPOT_UPGRADE_COST_BY_LEVEL: readonly number[] = [2300, 3400, 5000, 7400, 11000, 16500, 24500, 36600, 54600]

/**
 * Regional_Currency cost to raise a 2x3/3x2 Hot_Spot from level n to n + 1 (index n - 1), n = 1..9.
 * Sourced: the "2x3 Hot Spot" table at https://simcity-buildit.fandom.com/wiki/Hot_Spots (retrieved
 * 2026-11-29): 1,200, 1,800, 2,700, 4,000, 5,900, 8,800, 13,200, 19,600, 29,300, 43,700 for levels 1 to 10.
 * No Game Hot_Spot has that footprint today; kept for the sourced catalogue.
 */
export const HOT_SPOT_UPGRADE_COST_2X3_BY_LEVEL: readonly number[] = [1800, 2700, 4000, 5900, 8800, 13200, 19600, 29300, 43700]

/**
 * Boost applied by a Hot_Spot at level n (index n - 1), n = 1..10, as a fraction (0.15 = +15%).
 * Sourced: https://simcity-buildit.fandom.com/wiki/Hot_Spots (retrieved 2026-11-29) gives Boost
 * 15%, 20%, 25%, 30%, 35%, 40%, 50%, 60%, 70%, 80% for levels 1 to 10. The boost is an area effect:
 * specialization buildings inside the Hot_Spot's Area get their bonus multiplied by (1 + boost).
 */
export const HOT_SPOT_BOOST_BY_LEVEL: readonly number[] = [0.15, 0.2, 0.25, 0.3, 0.35, 0.4, 0.5, 0.6, 0.7, 0.8]

/**
 * Hot_Spot effect area in tiles at level n (index n - 1), n = 1..10.
 * Sourced: the same Hot_Spots tables (retrieved 2026-11-29). `square` is the 2x2 table
 * (12x12 up to 26x26); `wide` is the 2x3/3x2 table (12x14 up to 26x28). Stored as { w, h } tile
 * extents centred on the Hot_Spot; the effect radius is half the larger extent.
 */
export const HOT_SPOT_AREA_BY_LEVEL: Readonly<{
  square: readonly { w: number; h: number }[]
  wide: readonly { w: number; h: number }[]
}> = {
  square: [
    { w: 12, h: 12 }, { w: 12, h: 12 }, { w: 14, h: 14 }, { w: 14, h: 14 }, { w: 16, h: 16 },
    { w: 18, h: 18 }, { w: 20, h: 20 }, { w: 22, h: 22 }, { w: 24, h: 24 }, { w: 26, h: 26 },
  ],
  wide: [
    { w: 12, h: 14 }, { w: 12, h: 14 }, { w: 14, h: 16 }, { w: 14, h: 16 }, { w: 16, h: 18 },
    { w: 18, h: 20 }, { w: 20, h: 22 }, { w: 22, h: 24 }, { w: 24, h: 26 }, { w: 26, h: 28 },
  ],
}

/** Epic Points a Hot_Spot grants per level n (index n - 1), n = 1..10. Sourced: Hot_Spots tables. */
export const HOT_SPOT_EPIC_POINTS_BY_LEVEL: readonly number[] = [1, 1, 2, 2, 2, 3, 3, 4, 4, 5]

/**
 * Regional population required to hold a Hot_Spot at level n (index n - 1), n = 1..10, per
 * specialization. Sourced: https://simcity-buildit.fandom.com/wiki/Hot_Spots (retrieved 2026-11-29).
 * Hoverboard Terminal follows the Gambling row even though it is a Transportation building.
 * Not yet enforced: the Game has no per-region population, only the city total.
 */
export const HOT_SPOT_UPGRADE_POPULATION: Readonly<Record<"education" | "transportation" | "entertainment" | "gambling", readonly number[]>> = {
  education: [1000, 2000, 4000, 8000, 12000, 18000, 36000, 72000, 140000, 280000],
  transportation: [1500, 3000, 6000, 12000, 18000, 27000, 54000, 108000, 220000, 440000],
  entertainment: [3000, 6000, 12000, 24000, 36000, 54000, 108000, 216000, 430000, 860000],
  gambling: [3500, 7000, 14000, 28000, 42000, 63000, 126000, 252000, 500000, 1000000],
}

/**
 * Building ids that are Hot Spots: the 20-entry community roster plus the
 * retired `spec_hot_*` placeholders kept in `hot_spots` so old saves still
 * load and upgrade. The six older retired placeholders (`spec_food_court`,
 * `spec_night_market`, `spec_beach_club`, `spec_rooftop_lounge`,
 * `spec_tech_hub`, `spec_skyline_lofts`) predate the roster and are no
 * longer treated as Hot Spots.
 */
export const HOT_SPOT_IDS: ReadonlySet<string> = new Set(HOT_SPOT_ROSTER.map((h) => h.id))

/** True for roster Hot Spots and retired `spec_hot_*` placeholders; false for every other building. */
export const isHotSpotType = (t: string): boolean => HOT_SPOT_IDS.has(t) || t.startsWith("spec_hot_")
