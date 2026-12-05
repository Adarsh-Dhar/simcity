import { z } from "zod";
import { context, createServer, reddit, redis } from "@devvit/web/server";
import { createHash, randomUUID } from "node:crypto";
import { Hono } from "hono";
// \0rolldown/runtime.js
var __defProp = Object.defineProperty;
var __exportAll = (all, flags) => {
	let target = Object.setPrototypeOf({}, null);
	for (var name in all) __defProp(target, name, {
		get: all[name],
		enumerable: true
	});
	if (!(flags & 1)) __defProp(target, Symbol.toStringTag, { value: "Module" });
	return flags & 2 ? target : Object.preventExtensions(target);
};
// lib/game/festival.catalogue.ts
/** Festival_Season window as UTC timestamps (Req 13.6). Start is the 24 November 2026 update; the end is unsourced. */
var FESTIVAL_SEASON = {
	startUtc: Date.UTC(2026, 10, 24, 0, 0, 0),
	endUtc: Date.UTC(2026, 11, 15, 0, 0, 0)
};
var SERENITY_SHORE_ID = "serenity_shore";
var SMALL_CANAL_ID = "small_canal";
/** Per-level upgrade costs of the two upgradeable buildings (unsourced). Index 0 upgrades level 1 to 2. */
var FESTIVAL_UPGRADES = {
	[SERENITY_SHORE_ID]: [{
		toLevel: 2,
		tokens: 30,
		materials: {
			planks: 20,
			stone: 20
		},
		appearance: "shore_lanterns"
	}, {
		toLevel: 3,
		tokens: 60,
		materials: {
			planks: 40,
			bricks: 30
		},
		appearance: "shore_floating_lanterns"
	}],
	[SMALL_CANAL_ID]: [{
		toLevel: 2,
		tokens: 20,
		materials: { stone: 15 },
		appearance: "canal_lit_banks"
	}, {
		toLevel: 3,
		tokens: 40,
		materials: {
			stone: 30,
			bricks: 15
		},
		appearance: "canal_glow_bridge"
	}]
};
/** Reward tiers by cumulative Festival_Tokens earned (unsourced). */
var FESTIVAL_REWARD_TIERS = [
	{
		tier: 1,
		threshold: 25,
		reward: { simoleons: 2e3 }
	},
	{
		tier: 2,
		threshold: 75,
		reward: { simoleons: 5e3 }
	},
	{
		tier: 3,
		threshold: 150,
		reward: { cityCash: 10 }
	},
	{
		tier: 4,
		threshold: 300,
		reward: { cityCash: 25 }
	}
];
/** Seasonal buildings. Serenity_Shore and Small_Canal are upgradeable; the light buildings are decorations. */
var FESTIVAL_SEASONAL_BUILDINGS = [
	{
		id: SERENITY_SHORE_ID,
		name: "Serenity Shore",
		category: "park",
		width: 4,
		height: 2,
		cost: {
			coins: 4e3,
			planks: 30
		},
		buildSeconds: 1200,
		unlockLevel: 10,
		seasonal: true
	},
	{
		id: SMALL_CANAL_ID,
		name: "Small Canal",
		category: "park",
		width: 2,
		height: 2,
		cost: {
			coins: 500,
			stone: 10
		},
		buildSeconds: 60,
		unlockLevel: 10,
		seasonal: true
	},
	{
		id: "lantern_garden",
		name: "Lantern Garden",
		category: "park",
		width: 2,
		height: 2,
		cost: { coins: 1500 },
		buildSeconds: 300,
		unlockLevel: 10,
		seasonal: true
	},
	{
		id: "aurora_pavilion",
		name: "Aurora Pavilion",
		category: "park",
		width: 4,
		height: 4,
		cost: { coins: 5e3 },
		buildSeconds: 1500,
		unlockLevel: 12,
		seasonal: true
	},
	{
		id: "beacon_arch",
		name: "Beacon Arch",
		category: "park",
		width: 2,
		height: 2,
		cost: { coins: 2500 },
		buildSeconds: 600,
		unlockLevel: 11,
		seasonal: true
	}
];
// lib/game/contest.catalogue.ts
var HOUR$1 = 36e5;
var std = (id, name, category, hours, target, points, passPoints) => ({
	id,
	name,
	durationMs: hours * HOUR$1,
	target,
	points,
	passPoints,
	rewards: [],
	qualifyingAction: { category }
});
var fest = (id, name, hours, target, points, passPoints) => ({
	id,
	name,
	festival: true,
	durationMs: hours * HOUR$1,
	target,
	points,
	passPoints,
	rewards: [{
		kind: "festivalTokens",
		amount: 5
	}],
	qualifyingAction: { category: "festival" }
});
/** Assignments offered all year. */
var STANDARD_ASSIGNMENTS = [
	std("produce_items", "Produce Items", "produce_collect", 24, 40, 10, 4e4),
	std("collect_income", "Collect Income", "produce_collect", 24, 20, 10, 4e4),
	std("upgrade_buildings", "Upgrade Buildings", "upgrade", 48, 4, 12, 4e4),
	std("upgrade_residential", "Upgrade Residential Buildings", "upgrade", 48, 6, 12, 4e4),
	std("win_wars", "Win City Wars Attacks", "war", 48, 3, 15, 5e4),
	std("launch_vu_disasters", "Launch Dr. Vu Disasters", "vu_tower", 48, 2, 15, 5e4),
	std("earn_vu_points", "Earn Vu Points", "vu_tower", 48, 60, 12, 4e4),
	std("complete_deliveries", "Complete Deliveries", "delivery", 24, 6, 14, 4e4),
	std("send_trains", "Send Trains", "train", 24, 4, 14, 4e4),
	std("expand_land", "Expand Land", "expand", 72, 2, 12, 4e4),
	std("expand_storage", "Expand Storage", "expand", 48, 5, 10, 3e4),
	std("earn_simoleons", "Earn Simoleons", "earn", 24, 2e4, 10, 3e4),
	std("trade_market", "Trade on the Market", "export_trade", 24, 8, 10, 3e4),
	std("ship_orders", "Ship Orders", "export_trade", 24, 10, 15, 5e4),
	std("finish_design_challenges", "Finish Design Challenges", "design_challenge", 48, 3, 12, 4e4)
];
/** Festival of Lights assignments (original names). Offered only while the Festival_Season is active. */
var FESTIVAL_ASSIGNMENTS = [
	fest("light_lanterns", "Light Lanterns", 48, 12, 12, 4e4),
	fest("host_glow_parade", "Host a Glow Parade", 48, 3, 15, 5e4),
	fest("decorate_canals", "Decorate the Canals", 48, 6, 12, 4e4),
	fest("visit_harbor_lights", "Visit Harbor Lights", 24, 10, 10, 3e4)
];
var ASSIGNMENT_CATALOGUE = [...STANDARD_ASSIGNMENTS, ...FESTIVAL_ASSIGNMENTS];
new Set(FESTIVAL_ASSIGNMENTS.map((a) => a.id));
var BY_ID = new Map(ASSIGNMENT_CATALOGUE.map((a) => [a.id, a]));
function assignmentDefById(id) {
	return BY_ID.get(id);
}
/** Contest points a player can earn from assignments in one Contest_Week (unsourced). */
var WEEKLY_CONTEST_POINT_CAP = 1e3;
/**
* Promotion positions per League (top N of `LEAGUE_GROUP_SIZE`), by league index 0 to 5: Neighborhood 1-30,
* Suburban 1-30, Town 1-20, City 1-20, Metropolis 1-10, Megalopolis none (sourced, Contest of Mayors wiki page).
*/
var LEAGUE_PROMOTION_POSITIONS = [
	30,
	30,
	20,
	20,
	10,
	0
];
/**
* Demotion positions per League (bottom N of `LEAGUE_GROUP_SIZE`), by league index 0 to 5: Neighborhood none,
* every other League positions 81-100 (sourced, Contest of Mayors wiki page).
*/
var LEAGUE_DEMOTION_POSITIONS = [
	0,
	20,
	20,
	20,
	20,
	20
];
/** Weekly League reward by league index 0 to 5 (unsourced). */
var LEAGUE_REWARD_TABLE = [
	100,
	200,
	300,
	400,
	500,
	600
];
var SEASONAL_IDS = new Set(FESTIVAL_SEASONAL_BUILDINGS.map((b) => b.id));
var RESOURCE_KEYS = [
	"timber",
	"stone",
	"planks",
	"bricks",
	"food",
	"metal",
	"goods"
];
function err$1(code, message, details) {
	return {
		ok: false,
		error: {
			code,
			message,
			...details ? { details } : {}
		}
	};
}
/** True while `startUtc <= now < endUtc`. */
function festivalActive(now) {
	return now >= FESTIVAL_SEASON.startUtc && now < FESTIVAL_SEASON.endUtc;
}
/** Placement check for seasonal buildings: null when allowed (Req 13.12). */
function seasonalPlacementError(def, now) {
	if (!def.seasonal && !SEASONAL_IDS.has(def.id)) return null;
	if (festivalActive(now)) return null;
	if (now >= FESTIVAL_SEASON.endUtc) return {
		code: "season_ended",
		message: `The Festival of Lights has ended, so ${def.name} can no longer be placed.`
	};
	return {
		code: "locked",
		message: `${def.name} becomes available when the Festival of Lights starts.`
	};
}
function festivalState(city) {
	return city.festival ?? {
		tokens: 0,
		earned: 0,
		buildingLevels: {},
		claimedTiers: []
	};
}
/**
* Upgrade a placed Serenity_Shore or Small_Canal by exactly one level. The Festival_Tokens and materials are
* deducted together, or nothing changes (Req 13.3, 13.10).
*/
function upgradeFestivalBuilding(city, buildingId, now) {
	const building = city.buildings.find((b) => b.id === buildingId);
	if (!building) return err$1("not_found", "Building not found.");
	const steps = FESTIVAL_UPGRADES[building.type];
	if (!steps) return err$1("invalid_state", "That building cannot be upgraded with Light Tokens.");
	if (!festivalActive(now)) return err$1("season_ended", "The Festival of Lights is not active, so this building cannot be upgraded.");
	const level = building.level ?? 1;
	if (level >= 3) return err$1("max_level", "That building is already at its maximum level.");
	const step = steps.find((s) => s.toLevel === level + 1);
	if (!step) return err$1("max_level", "That building is already at its maximum level.");
	const fest = festivalState(city);
	const missing = {};
	if (fest.tokens < step.tokens) missing.festivalTokens = step.tokens - fest.tokens;
	for (const key of RESOURCE_KEYS) {
		const need = step.materials[key] ?? 0;
		const have = city.inventory[key] ?? 0;
		if (need > have) missing[key] = need - have;
	}
	const shortfall = Object.values(missing).reduce((a, b) => a + b, 0);
	if (shortfall > 0) return err$1("unaffordable", `Not enough to upgrade: short ${Object.entries(missing).map(([k, v]) => `${v} ${k}`).join(", ")}.`, {
		shortfall,
		...missing
	});
	const inventory = { ...city.inventory };
	for (const key of RESOURCE_KEYS) inventory[key] = inventory[key] - (step.materials[key] ?? 0);
	return {
		ok: true,
		state: {
			...city,
			inventory,
			buildings: city.buildings.map((b) => b.id === buildingId ? {
				...b,
				level: step.toLevel
			} : b),
			festival: {
				...fest,
				tokens: fest.tokens - step.tokens,
				buildingLevels: {
					...fest.buildingLevels,
					[buildingId]: step.toLevel
				}
			}
		}
	};
}
/** Claim a reward tier once its threshold is reached by cumulative tokens earned (Req 13.5, 13.11). */
function claimFestivalTier(city, tier) {
	const def = FESTIVAL_REWARD_TIERS.find((t) => t.tier === tier);
	if (!def) return err$1("not_found", "Unknown reward tier.");
	const fest = festivalState(city);
	if (fest.claimedTiers.includes(tier)) return err$1("already_claimed", "That reward tier is already claimed.");
	const earned = fest.earned ?? 0;
	if (earned < def.threshold) return err$1("not_reached", `Earn ${def.threshold - earned} more Light Tokens to claim this tier.`, { shortfall: def.threshold - earned });
	return {
		ok: true,
		state: {
			...city,
			simoleons: city.simoleons + (def.reward.simoleons ?? 0),
			cityCash: city.cityCash + (def.reward.cityCash ?? 0),
			festival: {
				...fest,
				claimedTiers: [...fest.claimedTiers, tier]
			}
		}
	};
}
/**
* Credit the Festival_Tokens of a completed festival assignment (Req 13.4). Call exactly once at the completion
* transition. Standard or unknown assignments leave the city unchanged. Tokens also count toward `earned`, which
* drives reward tiers. Completing after the season ends still credits, since the pick stays completable (Req 11.6).
*/
function creditFestivalAssignmentTokens(city, assignmentId) {
	const def = assignmentDefById(assignmentId);
	if (!def?.festival) return city;
	const amount = def.rewards.reduce((n, r) => r.kind === "festivalTokens" ? n + r.amount : n, 0);
	if (amount <= 0) return city;
	const fest = festivalState(city);
	return {
		...city,
		festival: {
			...fest,
			tokens: fest.tokens + amount,
			earned: (fest.earned ?? 0) + amount
		}
	};
}
// lib/game/hotspots.catalogue.ts
var HOT_SPOT_PLACEMENT_RULE = "any_region";
/**
* The 20 regional Hot Spots (community_reference_user_observations). Runtime
* ids are the roster ids verbatim; display names are the official building
* names. Hoverboard Terminal is Transportation but follows the Gambling
* population profile (see HOT_SPOT_UPGRADE_POPULATION note in hotspots.ts).
*/
var HOT_SPOT_ROSTER = [
	{
		id: "contemporary_art_museum",
		name: "Contemporary Art Museum",
		nativeRegion: "green_valley",
		specialization: "education",
		width: 3,
		height: 2,
		initialCostRegional: 1200
	},
	{
		id: "bicycle_rental",
		name: "Bicycle Rental",
		nativeRegion: "green_valley",
		specialization: "transportation",
		width: 2,
		height: 2,
		initialCostRegional: 1500
	},
	{
		id: "pet_park",
		name: "Pet Park",
		nativeRegion: "green_valley",
		specialization: "entertainment",
		width: 3,
		height: 2,
		initialCostRegional: 1200
	},
	{
		id: "hoverboard_terminal",
		name: "Hoverboard Terminal",
		nativeRegion: "green_valley",
		specialization: "transportation",
		width: 2,
		height: 2,
		initialCostRegional: 1500
	},
	{
		id: "martial_arts_school",
		name: "Martial Arts School",
		nativeRegion: "limestone_cliffs",
		specialization: "education",
		width: 3,
		height: 2,
		initialCostRegional: 1200
	},
	{
		id: "tuk_tuk_station",
		name: "Tuk Tuk Station",
		nativeRegion: "limestone_cliffs",
		specialization: "transportation",
		width: 2,
		height: 2,
		initialCostRegional: 1500
	},
	{
		id: "tea_house",
		name: "Tea House",
		nativeRegion: "limestone_cliffs",
		specialization: "entertainment",
		width: 2,
		height: 2,
		initialCostRegional: 1500
	},
	{
		id: "mahjong_hall",
		name: "Mahjong Hall",
		nativeRegion: "limestone_cliffs",
		specialization: "gambling",
		width: 2,
		height: 2,
		initialCostRegional: 1500
	},
	{
		id: "northern_lights_research_institute",
		name: "Northern Lights Research Institute",
		nativeRegion: "frosty_fjords",
		specialization: "education",
		width: 2,
		height: 2,
		initialCostRegional: 1500
	},
	{
		id: "quad_bike_station",
		name: "Quad Bike Station",
		nativeRegion: "frosty_fjords",
		specialization: "transportation",
		width: 2,
		height: 2,
		initialCostRegional: 1500
	},
	{
		id: "longship_museum",
		name: "Longship Museum",
		nativeRegion: "frosty_fjords",
		specialization: "entertainment",
		width: 2,
		height: 3,
		initialCostRegional: 1200
	},
	{
		id: "ice_casino",
		name: "Ice Casino",
		nativeRegion: "frosty_fjords",
		specialization: "gambling",
		width: 2,
		height: 2,
		initialCostRegional: 1500
	},
	{
		id: "oceanographic_institute",
		name: "Oceanographic Institute",
		nativeRegion: "sunny_isles",
		specialization: "education",
		width: 2,
		height: 3,
		initialCostRegional: 1200
	},
	{
		id: "taxi_stop",
		name: "Taxi Stop",
		nativeRegion: "sunny_isles",
		specialization: "transportation",
		width: 2,
		height: 2,
		initialCostRegional: 1500
	},
	{
		id: "luau_party",
		name: "Luau Party",
		nativeRegion: "sunny_isles",
		specialization: "entertainment",
		width: 3,
		height: 2,
		initialCostRegional: 1200
	},
	{
		id: "volcano_casino",
		name: "Volcano Casino",
		nativeRegion: "sunny_isles",
		specialization: "gambling",
		width: 3,
		height: 2,
		initialCostRegional: 1500
	},
	{
		id: "secret_research_lab",
		name: "Secret Research Lab",
		nativeRegion: "cactus_canyon",
		specialization: "education",
		width: 3,
		height: 2,
		initialCostRegional: 1200
	},
	{
		id: "big_rig_route",
		name: "Big Rig Route",
		nativeRegion: "cactus_canyon",
		specialization: "transportation",
		width: 3,
		height: 2,
		initialCostRegional: 1200
	},
	{
		id: "ufo_landing_site",
		name: "UFO Landing Site",
		nativeRegion: "cactus_canyon",
		specialization: "entertainment",
		width: 3,
		height: 2,
		initialCostRegional: 1200
	},
	{
		id: "oasis_casino",
		name: "Oasis Casino",
		nativeRegion: "cactus_canyon",
		specialization: "gambling",
		width: 2,
		height: 2,
		initialCostRegional: 1500
	}
];
/**
* Regional_Currency cost to raise a 2x2 Hot_Spot from level n to n + 1 (index n - 1), n = 1..9.
* Sourced: the "2x2 Hot Spot" upgrade table at https://simcity-buildit.fandom.com/wiki/Hot_Spots (retrieved
* 2026-11-29) lists the Regional Simoleons for levels 1 to 10 as 1,500, 2,300, 3,400, 5,000, 7,400, 11,000,
* 16,500, 24,500, 36,600, 54,600. Level 1 is the purchase price, so the cost of going from level n to n + 1
* is the entry for level n + 1. Every Game Hot_Spot is 2x2 (`config.ts`).
*/
var HOT_SPOT_UPGRADE_COST_BY_LEVEL = [
	2300,
	3400,
	5e3,
	7400,
	11e3,
	16500,
	24500,
	36600,
	54600
];
/**
* Regional_Currency cost to raise a 2x3/3x2 Hot_Spot from level n to n + 1 (index n - 1), n = 1..9.
* Sourced: the "2x3 Hot Spot" table at https://simcity-buildit.fandom.com/wiki/Hot_Spots (retrieved
* 2026-11-29): 1,200, 1,800, 2,700, 4,000, 5,900, 8,800, 13,200, 19,600, 29,300, 43,700 for levels 1 to 10.
* No Game Hot_Spot has that footprint today; kept for the sourced catalogue.
*/
var HOT_SPOT_UPGRADE_COST_2X3_BY_LEVEL = [
	1800,
	2700,
	4e3,
	5900,
	8800,
	13200,
	19600,
	29300,
	43700
];
/**
* Boost applied by a Hot_Spot at level n (index n - 1), n = 1..10, as a fraction (0.15 = +15%).
* Sourced: https://simcity-buildit.fandom.com/wiki/Hot_Spots (retrieved 2026-11-29) gives Boost
* 15%, 20%, 25%, 30%, 35%, 40%, 50%, 60%, 70%, 80% for levels 1 to 10. The boost is an area effect:
* specialization buildings inside the Hot_Spot's Area get their bonus multiplied by (1 + boost).
*/
var HOT_SPOT_BOOST_BY_LEVEL = [
	.15,
	.2,
	.25,
	.3,
	.35,
	.4,
	.5,
	.6,
	.7,
	.8
];
/**
* Hot_Spot effect area in tiles at level n (index n - 1), n = 1..10.
* Sourced: the same Hot_Spots tables (retrieved 2026-11-29). `square` is the 2x2 table
* (12x12 up to 26x26); `wide` is the 2x3/3x2 table (12x14 up to 26x28). Stored as { w, h } tile
* extents centred on the Hot_Spot; the effect radius is half the larger extent.
*/
var HOT_SPOT_AREA_BY_LEVEL = {
	square: [
		{
			w: 12,
			h: 12
		},
		{
			w: 12,
			h: 12
		},
		{
			w: 14,
			h: 14
		},
		{
			w: 14,
			h: 14
		},
		{
			w: 16,
			h: 16
		},
		{
			w: 18,
			h: 18
		},
		{
			w: 20,
			h: 20
		},
		{
			w: 22,
			h: 22
		},
		{
			w: 24,
			h: 24
		},
		{
			w: 26,
			h: 26
		}
	],
	wide: [
		{
			w: 12,
			h: 14
		},
		{
			w: 12,
			h: 14
		},
		{
			w: 14,
			h: 16
		},
		{
			w: 14,
			h: 16
		},
		{
			w: 16,
			h: 18
		},
		{
			w: 18,
			h: 20
		},
		{
			w: 20,
			h: 22
		},
		{
			w: 22,
			h: 24
		},
		{
			w: 24,
			h: 26
		},
		{
			w: 26,
			h: 28
		}
	]
};
/**
* Regional population required to hold a Hot_Spot at level n (index n - 1), n = 1..10, per
* specialization. Sourced: https://simcity-buildit.fandom.com/wiki/Hot_Spots (retrieved 2026-11-29).
* Hoverboard Terminal follows the Gambling row even though it is a Transportation building.
* Not yet enforced: the Game has no per-region population, only the city total.
*/
var HOT_SPOT_UPGRADE_POPULATION = {
	education: [
		1e3,
		2e3,
		4e3,
		8e3,
		12e3,
		18e3,
		36e3,
		72e3,
		14e4,
		28e4
	],
	transportation: [
		1500,
		3e3,
		6e3,
		12e3,
		18e3,
		27e3,
		54e3,
		108e3,
		22e4,
		44e4
	],
	entertainment: [
		3e3,
		6e3,
		12e3,
		24e3,
		36e3,
		54e3,
		108e3,
		216e3,
		43e4,
		86e4
	],
	gambling: [
		3500,
		7e3,
		14e3,
		28e3,
		42e3,
		63e3,
		126e3,
		252e3,
		5e5,
		1e6
	]
};
/**
* Building ids that are Hot Spots: the 20-entry community roster plus the
* retired `spec_hot_*` placeholders kept in `hot_spots` so old saves still
* load and upgrade. The six older retired placeholders (`spec_food_court`,
* `spec_night_market`, `spec_beach_club`, `spec_rooftop_lounge`,
* `spec_tech_hub`, `spec_skyline_lofts`) predate the roster and are no
* longer treated as Hot Spots.
*/
var HOT_SPOT_IDS = new Set(HOT_SPOT_ROSTER.map((h) => h.id));
/** True for roster Hot Spots and retired `spec_hot_*` placeholders; false for every other building. */
var isHotSpotType = (t) => HOT_SPOT_IDS.has(t) || t.startsWith("spec_hot_");
// lib/game/supply.catalogue.ts
var FACTORY_BUILDINGS = [
	{
		id: "small_factory",
		name: "Small Factory",
		regionId: "capital",
		priceSimoleons: 0,
		unlock: {
			type: "city_level",
			level: 1
		},
		productionSlots: 2,
		pollutionArea: {
			width: 12,
			height: 12
		},
		allowedProduction: "all-standard-raw-materials",
		provenance: "corroborated_community_reference"
	},
	{
		id: "basic_factory",
		name: "Basic Factory",
		regionId: "capital",
		priceSimoleons: 500,
		unlock: {
			type: "population",
			threshold: 4e3
		},
		productionSlots: 3,
		pollutionArea: {
			width: 10,
			height: 10
		},
		allowedProduction: "all-standard-raw-materials",
		provenance: "corroborated_community_reference"
	},
	{
		id: "mass_production_factory",
		name: "Mass Production Factory",
		regionId: "capital",
		priceSimoleons: 7e3,
		unlock: {
			type: "population",
			threshold: 27e3
		},
		productionSlots: 4,
		pollutionArea: {
			width: 8,
			height: 8
		},
		allowedProduction: "all-standard-raw-materials",
		provenance: "corroborated_community_reference"
	},
	{
		id: "high_tech_factory",
		name: "High-tech Factory",
		regionId: "capital",
		priceSimoleons: 2e4,
		unlock: {
			type: "population",
			threshold: 8e4
		},
		productionSlots: 5,
		pollutionArea: {
			width: 6,
			height: 6
		},
		allowedProduction: "all-standard-raw-materials",
		provenance: "corroborated_community_reference"
	},
	{
		id: "nano_tech_factory",
		name: "Nano-tech Factory",
		regionId: "capital",
		priceSimoleons: 5e4,
		unlock: {
			type: "population",
			threshold: 15e4
		},
		productionSlots: 5,
		pollutionArea: null,
		allowedProduction: "all-standard-raw-materials",
		provenance: "corroborated_community_reference"
	},
	{
		id: "green_factory",
		name: "Green Factory",
		regionId: "green_valley",
		priceSimoleons: 15e3,
		unlock: {
			type: "region_owned",
			regionId: "green_valley"
		},
		productionSlots: 5,
		pollutionArea: null,
		footprint: {
			width: 2,
			height: 2
		},
		allowedProduction: { materialId: "recycled_fabric" },
		provenance: "community_reference_unverified"
	},
	{
		id: "oil_plant",
		name: "Oil Plant",
		regionId: "cactus_canyon",
		priceSimoleons: 15e3,
		unlock: {
			type: "region_owned",
			regionId: "cactus_canyon"
		},
		productionSlots: 5,
		pollutionArea: {
			width: 10,
			height: 10
		},
		footprint: {
			width: 2,
			height: 2
		},
		allowedProduction: { materialId: "crude_oil" },
		provenance: "community_reference_unverified"
	},
	{
		id: "mulberry_grove",
		name: "Mulberry Grove",
		regionId: "limestone_cliffs",
		priceSimoleons: 15e3,
		unlock: {
			type: "region_owned",
			regionId: "limestone_cliffs"
		},
		productionSlots: 5,
		pollutionArea: {
			width: 6,
			height: 6
		},
		footprint: {
			width: 2,
			height: 2
		},
		allowedProduction: { materialId: "silk" },
		provenance: "community_reference_unverified"
	},
	{
		id: "coconut_farm",
		name: "Coconut Farm",
		regionId: "sunny_isles",
		priceSimoleons: 15e3,
		unlock: {
			type: "region_owned",
			regionId: "sunny_isles"
		},
		productionSlots: 5,
		pollutionArea: {
			width: 10,
			height: 10
		},
		footprint: {
			width: 2,
			height: 4
		},
		allowedProduction: { materialId: "coconut" },
		provenance: "community_reference_unverified"
	},
	{
		id: "fishery",
		name: "Fishery",
		regionId: "frosty_fjords",
		priceSimoleons: 15e3,
		unlock: {
			type: "region_owned",
			regionId: "frosty_fjords"
		},
		productionSlots: 5,
		pollutionArea: {
			width: 12,
			height: 8
		},
		footprint: {
			width: 2,
			height: 4
		},
		allowedProduction: { materialId: "fish" },
		provenance: "community_reference_unverified"
	}
];
/** Max number of factories a city may hold, by city level (community reference, unverified). */
var FACTORY_COUNT_BY_LEVEL = [
	{
		cityLevel: 1,
		maxFactories: 1
	},
	{
		cityLevel: 2,
		maxFactories: 2
	},
	{
		cityLevel: 3,
		maxFactories: 3
	},
	{
		cityLevel: 4,
		maxFactories: 4
	},
	{
		cityLevel: 6,
		maxFactories: 5
	},
	{
		cityLevel: 12,
		maxFactories: 6
	},
	{
		cityLevel: 18,
		maxFactories: 7
	},
	{
		cityLevel: 24,
		maxFactories: 8
	},
	{
		cityLevel: 30,
		maxFactories: 9
	},
	{
		cityLevel: 37,
		maxFactories: 10
	},
	{
		cityLevel: 46,
		maxFactories: 11
	},
	{
		cityLevel: 58,
		maxFactories: 12
	}
];
var RAW_MATERIAL_JOBS = [
	{
		materialId: "metal",
		kind: "standard_raw_material",
		regionId: "capital",
		unlockLevel: 1,
		durationSeconds: 60,
		outputQuantity: 1,
		inputs: {},
		speedUpSimCash: 1,
		maxTradeDepotPricePerUnit: 10,
		provenance: "corroborated_community_reference"
	},
	{
		materialId: "wood",
		kind: "standard_raw_material",
		regionId: "capital",
		unlockLevel: 2,
		durationSeconds: 180,
		outputQuantity: 1,
		inputs: {},
		speedUpSimCash: 2,
		maxTradeDepotPricePerUnit: 20,
		provenance: "corroborated_community_reference"
	},
	{
		materialId: "plastic",
		kind: "standard_raw_material",
		regionId: "capital",
		unlockLevel: 5,
		durationSeconds: 540,
		outputQuantity: 1,
		inputs: {},
		speedUpSimCash: 5,
		maxTradeDepotPricePerUnit: 25,
		provenance: "corroborated_community_reference"
	},
	{
		materialId: "seeds",
		kind: "standard_raw_material",
		regionId: "capital",
		unlockLevel: 7,
		durationSeconds: 1200,
		outputQuantity: 1,
		inputs: {},
		speedUpSimCash: 9,
		maxTradeDepotPricePerUnit: 30,
		provenance: "corroborated_community_reference"
	},
	{
		materialId: "minerals",
		kind: "standard_raw_material",
		regionId: "capital",
		unlockLevel: 11,
		durationSeconds: 1800,
		outputQuantity: 1,
		inputs: {},
		speedUpSimCash: 12,
		maxTradeDepotPricePerUnit: 40,
		provenance: "corroborated_community_reference"
	},
	{
		materialId: "chemicals",
		kind: "standard_raw_material",
		regionId: "capital",
		unlockLevel: 13,
		durationSeconds: 7200,
		outputQuantity: 1,
		inputs: {},
		speedUpSimCash: 28,
		maxTradeDepotPricePerUnit: 60,
		provenance: "corroborated_community_reference"
	},
	{
		materialId: "textiles",
		kind: "standard_raw_material",
		regionId: "capital",
		unlockLevel: 15,
		durationSeconds: 10800,
		outputQuantity: 1,
		inputs: {},
		speedUpSimCash: 36,
		maxTradeDepotPricePerUnit: 90,
		provenance: "corroborated_community_reference"
	},
	{
		materialId: "sugar_and_spices",
		kind: "standard_raw_material",
		regionId: "capital",
		unlockLevel: 17,
		durationSeconds: 14400,
		outputQuantity: 1,
		inputs: {},
		speedUpSimCash: 44,
		maxTradeDepotPricePerUnit: 110,
		provenance: "corroborated_community_reference"
	},
	{
		materialId: "glass",
		kind: "standard_raw_material",
		regionId: "capital",
		unlockLevel: 19,
		durationSeconds: 18e3,
		outputQuantity: 1,
		inputs: {},
		speedUpSimCash: 52,
		maxTradeDepotPricePerUnit: 120,
		provenance: "corroborated_community_reference"
	},
	{
		materialId: "animal_feed",
		kind: "standard_raw_material",
		regionId: "capital",
		unlockLevel: 23,
		durationSeconds: 21600,
		outputQuantity: 1,
		inputs: {},
		speedUpSimCash: 60,
		maxTradeDepotPricePerUnit: 140,
		provenance: "corroborated_community_reference"
	},
	{
		materialId: "electrical_components",
		kind: "standard_raw_material",
		regionId: "capital",
		unlockLevel: 29,
		durationSeconds: 25200,
		outputQuantity: 1,
		inputs: {},
		speedUpSimCash: 65,
		maxTradeDepotPricePerUnit: 160,
		provenance: "corroborated_community_reference"
	},
	{
		materialId: "recycled_fabric",
		kind: "regional_raw_material",
		regionId: "green_valley",
		unlockLevel: 25,
		durationSeconds: 360,
		outputQuantity: 1,
		inputs: {},
		speedUpSimCash: 3,
		maxTradeDepotPricePerUnit: 30,
		provenance: "community_reference_unverified"
	},
	{
		materialId: "crude_oil",
		kind: "regional_raw_material",
		regionId: "cactus_canyon",
		unlockLevel: 25,
		durationSeconds: 360,
		outputQuantity: 1,
		inputs: {},
		speedUpSimCash: 3,
		maxTradeDepotPricePerUnit: 30,
		provenance: "community_reference_unverified"
	},
	{
		materialId: "silk",
		kind: "regional_raw_material",
		regionId: "limestone_cliffs",
		unlockLevel: 25,
		durationSeconds: 360,
		outputQuantity: 1,
		inputs: {},
		speedUpSimCash: 3,
		maxTradeDepotPricePerUnit: 30,
		provenance: "community_reference_unverified"
	},
	{
		materialId: "coconut",
		kind: "regional_raw_material",
		regionId: "sunny_isles",
		unlockLevel: 25,
		durationSeconds: 360,
		outputQuantity: 1,
		inputs: {},
		speedUpSimCash: 3,
		maxTradeDepotPricePerUnit: 30,
		provenance: "community_reference_unverified"
	},
	{
		materialId: "fish",
		kind: "regional_raw_material",
		regionId: "frosty_fjords",
		unlockLevel: 25,
		durationSeconds: 360,
		outputQuantity: 1,
		inputs: {},
		speedUpSimCash: 3,
		maxTradeDepotPricePerUnit: 30,
		provenance: "community_reference_unverified"
	}
];
var STANDARD_RAW_MATERIAL_IDS = RAW_MATERIAL_JOBS.filter((j) => j.kind === "standard_raw_material").map((j) => j.materialId);
RAW_MATERIAL_JOBS.filter((j) => j.kind === "regional_raw_material").map((j) => j.materialId);
var COMMERCIAL_BUILDING_ROWS = [
	{
		id: "building_supplies_store",
		name: "Building Supplies Store",
		regionId: "capital",
		priceSimoleons: 100,
		unlockLevel: 1,
		upgrades: [
			{
				price: 12e3,
				unlockLevel: 13
			},
			{
				price: 24e3,
				unlockLevel: 26
			},
			{
				price: 32e3,
				unlockLevel: 33
			}
		],
		provenance: "community_reference_unverified"
	},
	{
		id: "hardware_store",
		name: "Hardware Store",
		regionId: "capital",
		priceSimoleons: 2500,
		unlockLevel: 4,
		upgrades: [
			{
				price: 15e3,
				unlockLevel: 16
			},
			{
				price: 27e3,
				unlockLevel: 28
			},
			{
				price: 35e3,
				unlockLevel: 36
			}
		],
		provenance: "community_reference_unverified"
	},
	{
		id: "farmers_market",
		name: "Farmers Market",
		regionId: "capital",
		priceSimoleons: 5e3,
		unlockLevel: 8,
		upgrades: [
			{
				price: 19e3,
				unlockLevel: 20
			},
			{
				price: 31e3,
				unlockLevel: 32
			},
			{
				price: 39e3,
				unlockLevel: 40
			}
		],
		provenance: "community_reference_unverified"
	},
	{
		id: "furniture_store",
		name: "Furniture Store",
		regionId: "capital",
		priceSimoleons: 8e3,
		unlockLevel: 10,
		upgrades: [
			{
				price: 21e3,
				unlockLevel: 22
			},
			{
				price: 33e3,
				unlockLevel: 34
			},
			{
				price: 41e3,
				unlockLevel: 42
			}
		],
		provenance: "community_reference_unverified"
	},
	{
		id: "gardening_supplies_store",
		name: "Gardening Supplies Store",
		regionId: "capital",
		priceSimoleons: 13e3,
		unlockLevel: 14,
		upgrades: [
			{
				price: 25e3,
				unlockLevel: 27
			},
			{
				price: 37e3,
				unlockLevel: 38
			},
			{
				price: 45e3,
				unlockLevel: 46
			}
		],
		provenance: "community_reference_unverified"
	},
	{
		id: "donut_shop",
		name: "Donut Shop",
		regionId: "capital",
		priceSimoleons: 17e3,
		unlockLevel: 18,
		upgrades: [
			{
				price: 29e3,
				unlockLevel: 30
			},
			{
				price: 41e3,
				unlockLevel: 42
			},
			{
				price: 49e3,
				unlockLevel: 50
			}
		],
		provenance: "community_reference_unverified"
	},
	{
		id: "fashion_store",
		name: "Fashion Store",
		regionId: "capital",
		priceSimoleons: 22e3,
		unlockLevel: 19,
		upgrades: [
			{
				price: 3e4,
				unlockLevel: 31
			},
			{
				price: 42e3,
				unlockLevel: 43
			},
			{
				price: 5e4,
				unlockLevel: 51
			}
		],
		provenance: "community_reference_unverified"
	},
	{
		id: "fast_food_restaurant",
		name: "Fast Food Restaurant",
		regionId: "capital",
		priceSimoleons: 25e3,
		unlockLevel: 25,
		upgrades: [
			{
				price: 36e3,
				unlockLevel: 37
			},
			{
				price: 48e3,
				unlockLevel: 49
			},
			{
				price: 56e3,
				unlockLevel: 57
			}
		],
		provenance: "community_reference_unverified"
	},
	{
		id: "home_appliances_store",
		name: "Home Appliances Store",
		regionId: "capital",
		priceSimoleons: 3e4,
		unlockLevel: 29,
		upgrades: [
			{
				price: 4e4,
				unlockLevel: 41
			},
			{
				price: 52e3,
				unlockLevel: 53
			},
			{
				price: 6e4,
				unlockLevel: 61
			}
		],
		provenance: "community_reference_unverified"
	},
	{
		id: "sports_shop",
		name: "Sports Shop",
		regionId: "capital",
		priceSimoleons: 8e4,
		unlockLevel: 35,
		upgrades: [
			{
				price: null,
				unlockLevel: 55
			},
			{
				price: null,
				unlockLevel: null
			},
			{
				price: 5e5,
				unlockLevel: null
			}
		],
		provenance: "community_reference_unverified"
	},
	{
		id: "toy_shop",
		name: "Toy Shop",
		regionId: "capital",
		priceSimoleons: 1e5,
		unlockLevel: 40,
		upgrades: [
			{
				price: 28e4,
				unlockLevel: null
			},
			{
				price: 42e4,
				unlockLevel: null
			},
			{
				price: 55e4,
				unlockLevel: 75
			}
		],
		provenance: "community_reference_unverified"
	},
	{
		id: "bureau_of_restoration",
		name: "Bureau of Restoration",
		regionId: "capital",
		priceSimoleons: 25e4,
		unlockLevel: 45,
		upgrades: [
			{
				price: 45e4,
				unlockLevel: null
			},
			{
				price: 6e5,
				unlockLevel: null
			},
			{
				price: 75e4,
				unlockLevel: null
			}
		],
		provenance: "community_reference_unverified"
	},
	{
		id: "country_store",
		name: "Country Store",
		regionId: "capital",
		priceSimoleons: 3e5,
		unlockLevel: 50,
		upgrades: [
			{
				price: 31e4,
				unlockLevel: null
			},
			{
				price: 4e5,
				unlockLevel: null
			},
			{
				price: 45e4,
				unlockLevel: null
			}
		],
		provenance: "community_reference_unverified"
	},
	{
		id: "dessert_shop",
		name: "Dessert Shop",
		regionId: "capital",
		priceSimoleons: 35e4,
		unlockLevel: 55,
		upgrades: [
			{
				price: 45e4,
				unlockLevel: null
			},
			{
				price: 55e4,
				unlockLevel: null
			},
			{
				price: 87e4,
				unlockLevel: null
			}
		],
		provenance: "community_reference_unverified"
	},
	{
		id: "eco_shop",
		name: "Eco Shop",
		regionId: "green_valley",
		priceSimoleons: 13e3,
		unlockLevel: 25,
		upgrades: [
			{
				price: 25e3,
				unlockLevel: null
			},
			{
				price: 37e3,
				unlockLevel: null
			},
			{
				price: 45e3,
				unlockLevel: 35
			}
		],
		footprint: {
			width: 2,
			height: 2
		},
		provenance: "community_reference_unverified"
	},
	{
		id: "car_parts_store",
		name: "Car Parts Store",
		regionId: "cactus_canyon",
		priceSimoleons: 13e3,
		unlockLevel: 25,
		upgrades: [
			{
				price: 25e3,
				unlockLevel: null
			},
			{
				price: 37e3,
				unlockLevel: null
			},
			{
				price: 45e3,
				unlockLevel: 35
			}
		],
		footprint: {
			width: 2,
			height: 2
		},
		provenance: "community_reference_unverified"
	},
	{
		id: "silk_store",
		name: "Silk Store",
		regionId: "limestone_cliffs",
		priceSimoleons: 13e3,
		unlockLevel: 25,
		upgrades: [
			{
				price: 25e3,
				unlockLevel: null
			},
			{
				price: 37e3,
				unlockLevel: null
			},
			{
				price: 45e3,
				unlockLevel: 35
			}
		],
		footprint: {
			width: 2,
			height: 2
		},
		provenance: "community_reference_unverified"
	},
	{
		id: "tropical_products_store",
		name: "Tropical Products Store",
		regionId: "sunny_isles",
		priceSimoleons: 13e3,
		unlockLevel: 25,
		upgrades: [
			{
				price: 25e3,
				unlockLevel: null
			},
			{
				price: 37e3,
				unlockLevel: null
			},
			{
				price: 45e3,
				unlockLevel: 35
			}
		],
		footprint: {
			width: 2,
			height: 2
		},
		provenance: "community_reference_unverified"
	},
	{
		id: "fish_market",
		name: "Fish Market",
		regionId: "frosty_fjords",
		priceSimoleons: 13e3,
		unlockLevel: 25,
		upgrades: [
			{
				price: 25e3,
				unlockLevel: null
			},
			{
				price: 37e3,
				unlockLevel: null
			},
			{
				price: 45e3,
				unlockLevel: 35
			}
		],
		footprint: {
			width: 2,
			height: 2
		},
		provenance: "community_reference_unverified"
	}
];
/**
* Community reference (unverified, pending in-game captures): each successive
* star tier reduces craft time — 10% at one star, 15% at two, 20% at three.
* Applied only where a tier does not already carry an explicit value.
*/
var STAR_PRODUCTION_TIME_REDUCTION = [
	.1,
	.15,
	.2
];
var COMMERCIAL_BUILDINGS = COMMERCIAL_BUILDING_ROWS.map((cb) => ({
	...cb,
	upgrades: cb.upgrades.map((u, i) => ({
		...u,
		productionTimeReduction: u.productionTimeReduction ?? (i < STAR_PRODUCTION_TIME_REDUCTION.length ? STAR_PRODUCTION_TIME_REDUCTION[i] : void 0)
	}))
}));
var RECIPE = (id, name, shopId, minutes, speedUp, unlock, star, inputs, maxPrice, materialCost, provenance = "community_reference_unverified", reviewNote) => ({
	id,
	name,
	shopId,
	durationSeconds: minutes === null ? null : minutes * 60,
	speedUpSimCash: speedUp,
	unlockLevel: unlock,
	requiredShopStarLevel: star,
	inputs,
	maxTradeDepotPricePerUnit: maxPrice,
	sourceMaterialCostSimoleons: materialCost,
	provenance,
	reviewNote
});
/** All 89 sourced recipe rows; anomalous rows keep their status and are excluded from runtime use. */
var COMMERCIAL_RECIPES = [
	RECIPE("nails", "Nails", "building_supplies_store", 5, 3, 1, 0, { metal: 2 }, 80, 20),
	RECIPE("planks", "Planks", "building_supplies_store", 30, 12, 3, 0, { wood: 2 }, 120, 40),
	RECIPE("bricks", "Bricks", "building_supplies_store", 20, 9, 13, 0, { minerals: 2 }, 190, 80),
	RECIPE("cement", "Cement", "building_supplies_store", 50, 17, 14, 0, {
		minerals: 2,
		chemicals: 1
	}, 440, 140),
	RECIPE("glue", "Glue", "building_supplies_store", 60, 20, 15, 0, {
		plastic: 1,
		chemicals: 2
	}, 440, 145),
	RECIPE("paint", "Paint", "building_supplies_store", 60, 9, 16, 1, {
		metal: 2,
		minerals: 1,
		chemicals: 2
	}, 320, 180),
	RECIPE("hammer", "Hammer", "hardware_store", 14, 7, 4, 0, {
		metal: 1,
		wood: 1
	}, 90, 30),
	RECIPE("measuring_tape", "Measuring Tape", "hardware_store", 20, 9, 6, 0, {
		metal: 1,
		plastic: 1
	}, 110, 35),
	RECIPE("hand_shovel", "Shovel", "hardware_store", 30, 12, 9, 0, {
		metal: 1,
		plastic: 1,
		wood: 1
	}, 150, 55),
	RECIPE("cooking_utensils", "Cooking Utensils", "hardware_store", 45, 16, 17, 0, {
		metal: 2,
		plastic: 2,
		wood: 2
	}, 250, 110),
	RECIPE("ladder", "Ladder", "hardware_store", 60, 17, 20, 1, {
		planks: 2,
		metal: 2
	}, 420, 260),
	RECIPE("drill", "Drill", "hardware_store", 120, null, 30, 0, {
		metal: 2,
		plastic: 2,
		electrical_components: 1
	}, 590, null),
	RECIPE("vegetables", "Vegetables", "farmers_market", 20, 9, 8, 0, { seeds: 2 }, 160, 60),
	RECIPE("flour_bag", "Flour Bag", "farmers_market", 30, 12, 17, 0, {
		seeds: 2,
		textiles: 2
	}, 570, 240),
	RECIPE("fruit_and_berries", "Fruit and Berries", "farmers_market", 90, 24, 18, 0, {
		seeds: 2,
		sapling: 1
	}, null, 480, "community_reference_unverified", "Price conflict: wikiwiki lists 730; Fandom Trade Depot table lists 750. Do not select a single max price until checked in-game."),
	RECIPE("cream", "Cream", "farmers_market", 75, 22, 23, 0, { animal_feed: 1 }, 440, 140),
	RECIPE("corn", "Corn", "farmers_market", 60, 17, 24, 1, {
		minerals: 1,
		seeds: 4
	}, 280, 160),
	RECIPE("cheese", "Cheese", "farmers_market", 105, null, 26, 0, { animal_feed: 2 }, 660, null),
	RECIPE("beef", "Beef", "farmers_market", 150, null, 27, 0, { animal_feed: 3 }, 860, null),
	RECIPE("chairs", "Chairs", "furniture_store", 20, 9, 10, 0, {
		wood: 2,
		nails: 1,
		hammer: 1
	}, 300, 210),
	RECIPE("table", "Table", "furniture_store", 30, 12, 16, 0, {
		nails: 2,
		planks: 1,
		hammer: 1
	}, 500, 370),
	RECIPE("home_textiles", "Home Textiles", "furniture_store", 75, 22, 25, 0, {
		textiles: 2,
		measuring_tape: 1
	}, 610, 290),
	RECIPE("cupboard", "Cupboard", "furniture_store", 45, 13, 26, 1, {
		planks: 2,
		glass: 2,
		paint: 1
	}, 900, 800),
	RECIPE("couch", "Couch", "furniture_store", 150, 32, 33, 0, {
		textiles: 3,
		drill: 1,
		glue: 1
	}, 1810, 1300),
	RECIPE("grass", "Grass", "gardening_supplies_store", 30, 12, 14, 0, {
		seeds: 1,
		hand_shovel: 1
	}, 310, 180),
	RECIPE("sapling", "Tree Sapling", "gardening_supplies_store", 90, 24, 16, 0, {
		seeds: 2,
		hand_shovel: 1
	}, 420, 210),
	RECIPE("garden_chair", "Garden Chair", "gardening_supplies_store", 135, 30, 21, 0, {
		planks: 2,
		plastic: 2,
		textiles: 2
	}, 820, 470),
	RECIPE("firepit", "Fire Pit", "gardening_supplies_store", 240, 44, 28, 0, {
		bricks: 2,
		hand_shovel: 1,
		cement: 2
	}, 1740, 1410),
	RECIPE("lawn_mower", "Lawn Mower", "gardening_supplies_store", 120, null, 30, 1, {
		metal: 3,
		paint: 1,
		electrical_components: 1
	}, 840, null),
	RECIPE("garden_gnome", "Garden Gnome", "gardening_supplies_store", 90, null, 34, 0, {
		cement: 2,
		glue: 1
	}, 1600, null),
	RECIPE("donuts", "Donuts", "donut_shop", 45, 16, 18, 0, {
		flour_bag: 1,
		sugar_and_spices: 1
	}, 950, 680),
	RECIPE("green_smoothie", "Green Smoothie", "donut_shop", 30, 12, 20, 0, {
		vegetables: 1,
		fruit_and_berries: 1
	}, 1150, 890),
	RECIPE("bread_roll", "Bread Roll", "donut_shop", 60, 20, 24, 0, {
		flour_bag: 2,
		cream: 1
	}, 1840, 1580),
	RECIPE("cherry_cheesecake", "Cherry Cheesecake", "donut_shop", 90, 24, 27, 0, {
		flour_bag: 1,
		fruit_and_berries: 1,
		cheese: 1
	}, 2240, 1960),
	RECIPE("frozen_yogurt", "Frozen Yogurt", "donut_shop", 240, 44, 28, 0, {
		fruit_and_berries: 1,
		cream: 1,
		sugar_and_spices: 1
	}, 1750, 1280),
	RECIPE("coffee", "Coffee", "donut_shop", 60, 17, 33, 1, {
		cream: 1,
		seeds: 2,
		sugar_and_spices: 1
	}, 750, 610),
	RECIPE("cap", "Cap", "fashion_store", 60, 20, 19, 0, {
		textiles: 2,
		measuring_tape: 1
	}, 600, 290),
	RECIPE("sneakers", "Sneakers", "fashion_store", 75, 22, 21, 0, {
		textiles: 2,
		plastic: 1,
		glue: 1
	}, 980, 645),
	RECIPE("watch", "Watch", "fashion_store", 90, 24, 22, 0, {
		plastic: 2,
		glass: 1,
		chemicals: 1
	}, 580, 230),
	RECIPE("business_suit", "Business Suit", "fashion_store", 210, null, 32, 0, {
		textiles: 3,
		measuring_tape: 1,
		glue: 1
	}, 1170, null),
	RECIPE("backpack", "Backpack", "fashion_store", 150, null, 34, 1, {
		textiles: 2,
		plastic: 2,
		measuring_tape: 1
	}, 430, null, "community_reference_unverified", "Low max value is what the community table reports; verify in-game."),
	RECIPE("ice_cream_sandwich", "Ice Cream Sandwich", "fast_food_restaurant", 14, 7, 25, 0, {
		bread_roll: 1,
		cream: 1
	}, 2560, 2280),
	RECIPE("pizza", "Pizza", "fast_food_restaurant", 24, 10, 28, 0, {
		flour_bag: 1,
		cheese: 1,
		beef: 1
	}, 2560, 2090),
	RECIPE("burger", "Burger", "fast_food_restaurant", 35, 13, 31, 0, {
		beef: 1,
		bread_roll: 1,
		bbq_grill: 1
	}, 3620, 3230),
	RECIPE("cheese_fries", "Cheese Fries", "fast_food_restaurant", 20, 9, 33, 0, {
		vegetables: 1,
		cheese: 1
	}, 1050, 820),
	RECIPE("bottled_lemonade", "Lemonade Bottle", "fast_food_restaurant", 60, 20, 37, 0, {
		glass: 2,
		sugar_and_spices: 2,
		fruit_and_berries: 1
	}, 1690, 1190),
	RECIPE("popcorn", "Popcorn", "fast_food_restaurant", 30, 10, 43, 1, {
		microwave: 1,
		corn: 2
	}, 1250, 1040),
	RECIPE("bbq_grill", "BBQ Grill", "home_appliances_store", 165, 34, 29, 0, {
		metal: 3,
		cooking_utensils: 1
	}, 530, 280),
	RECIPE("refrigerator", "Refrigerator", "home_appliances_store", 210, 40, 35, 0, {
		plastic: 2,
		chemicals: 2,
		electrical_components: 2
	}, 1060, 490),
	RECIPE("lighting_system", "Lighting System", "home_appliances_store", 105, 26, 36, 0, {
		chemicals: 1,
		electrical_components: 1,
		glass: 1
	}, 890, 340),
	RECIPE("tv", "TV", "home_appliances_store", 150, 32, 38, 0, {
		plastic: 2,
		glass: 2,
		electrical_components: 2
	}, 1280, 610),
	RECIPE("microwave", "Microwave Oven", "home_appliances_store", 120, 25, 42, 1, {
		metal: 4,
		glass: 1,
		electrical_components: 1
	}, 480, 320),
	RECIPE("tennis_racket", "Tennis Racket", "sports_shop", 45, null, null, 0, {
		minerals: 4,
		hammer: 2
	}, 780, 340, "community_reference_unverified", "The main shop table has player-level value shown as unknown. Recipe/value are community-table values."),
	RECIPE("sports_drink", "Sports Drink", "sports_shop", 35, null, null, 0, {
		fruit_and_berries: 2,
		sugar_and_spices: 4
	}, null, 1900, "source_anomaly_review_required", "Source table lists a selling value of 270 and material cost 1,900, an obvious anomaly. Price omitted from runtime-ready field."),
	RECIPE("football_shoes", "Football Shoes", "sports_shop", 35, null, null, 0, {
		sneakers: 1,
		chemicals: 3
	}, 920, 1160, "source_anomaly_review_required", "Source material cost exceeds listed max value; do not accept as economically verified."),
	RECIPE("protein_bar", "Protein Bar", "sports_shop", 45, null, null, 0, {
		cherry_cheesecake: 1,
		sugar_and_spices: 2
	}, 1045, 2460, "source_anomaly_review_required", "Source material cost exceeds listed max value; verify source table and game capture."),
	RECIPE("table_tennis_table", "Table Tennis Table", "sports_shop", 90, null, null, 0, {
		table: 1,
		minerals: 4,
		wood: 4
	}, 1245, 740, "community_reference_unverified", "Player unlock level is not stated in source table."),
	RECIPE("letter_blocks", "Letter Blocks", "toy_shop", 60, null, 40, 0, {
		wood: 4,
		measuring_tape: 1
	}, 360, 190),
	RECIPE("kite", "Kite", "toy_shop", 75, null, null, 0, {
		home_textiles: 2,
		planks: 2,
		paint: 2
	}, 1e3, 2100, "source_anomaly_review_required", "Source material cost exceeds listed max value and item unlock level is unknown; review before runtime use."),
	RECIPE("teddy_bear", "Teddy Bear", "toy_shop", 60, null, null, 0, {
		home_textiles: 4,
		plastic: 2
	}, 600, 2490, "source_anomaly_review_required", "Source material cost exceeds listed max value and item unlock level is unknown; review before runtime use."),
	RECIPE("video_game", "Video Game", "toy_shop", 75, null, 58, 1, {
		lighting_system: 1,
		glass: 3,
		electrical_components: 3
	}, 2240, 1730),
	RECIPE("wrought_iron", "Wrought Iron", "bureau_of_restoration", 30, null, 45, 0, {
		metal: 4,
		hammer: 2,
		chemicals: 2
	}, 560, 340),
	RECIPE("sculpted_wood", "Sculpted Wood", "bureau_of_restoration", 60, null, 54, 0, {
		planks: 5,
		measuring_tape: 2,
		drill: 2
	}, 2800, 2e3),
	RECIPE("carved_stone", "Carved Stone", "bureau_of_restoration", null, null, 59, 0, {
		hammer: 2,
		minerals: 6,
		drill: 2
	}, 2300, 1600, "community_reference_unverified", "Production time is not present in source table."),
	RECIPE("tapestry", "Tapestry", "bureau_of_restoration", null, null, 67, 0, {
		textiles: 4,
		paint: 2,
		glue: 2
	}, 2560, 1880, "community_reference_unverified", "Production time is not present in source table."),
	RECIPE("stained_glass", "Stained Glass", "bureau_of_restoration", null, null, 76, 0, {
		metal: 5,
		glass: 6,
		glue: 2
	}, 2300, 1650, "community_reference_unverified", "Production time is not present in source table."),
	RECIPE("wool_shirt", "Wool Shirt", "country_store", 75, null, 50, 0, {
		textiles: 4,
		measuring_tape: 2,
		paint: 2
	}, 1700, 1310),
	RECIPE("picnic_basket", "Picnic Basket", "country_store", null, null, null, 0, {
		fruit_and_berries: 4,
		textiles: 4,
		glue: 2
	}, 6e3, null, "community_reference_unverified", "Time, unlock and material cost are missing in source table."),
	RECIPE("apple_jam", "Apple Jam", "country_store", null, null, 73, 0, {
		seeds: 4,
		glass: 2,
		flour_bag: 4
	}, 3700, null, "community_reference_unverified", "Time and material cost are missing in source table."),
	RECIPE("tiramisu", "Tiramisu", "dessert_shop", null, null, 55, 0, {
		sugar_and_spices: 1,
		vegetables: 1,
		cream: 1
	}, 1250, null, "community_reference_unverified", "Time and material cost are missing in source table."),
	RECIPE("churros", "Churros", "dessert_shop", null, null, 62, 0, {
		cooking_utensils: 1,
		flour_bag: 2
	}, 1750, null, "community_reference_unverified", "Time and material cost are missing in source table."),
	RECIPE("profiteroles", "Profiteroles", "dessert_shop", null, null, 71, 0, {
		donuts: 2,
		bread_roll: 2,
		cream: 1
	}, 6550, null, "community_reference_unverified", "Time and material cost are missing in source table."),
	RECIPE("mochi", "Mochi", "dessert_shop", null, null, 79, 0, {
		frozen_yogurt: 1,
		green_smoothie: 1
	}, 3950, null, "community_reference_unverified", "Time and material cost are missing in source table."),
	RECIPE("pavlova", "Pavlova", "dessert_shop", null, null, null, 0, {
		cooking_utensils: 1,
		fruit_and_berries: 2,
		cream: 2
	}, 3470, null, "community_reference_unverified", "Time, unlock and material cost are missing in source table."),
	RECIPE("reusable_bag", "Reusable Bag", "eco_shop", 20, null, 25, 0, { recycled_fabric: 2 }, 120, 90),
	RECIPE("eco_shoes", "Eco Shoes", "eco_shop", 120, null, 30, 0, {
		recycled_fabric: 2,
		glue: 1,
		measuring_tape: 1
	}, 750, 562),
	RECIPE("yoga_mat", "Yoga Mat", "eco_shop", 240, null, 35, 0, {
		recycled_fabric: 3,
		home_textiles: 2,
		paint: 1
	}, 2e3, 1500),
	RECIPE("motor_oil", "Motor Oil", "car_parts_store", 20, null, 25, 0, { crude_oil: 2 }, 120, 90),
	RECIPE("car_tire", "Car Tire", "car_parts_store", 120, null, 30, 0, {
		crude_oil: 2,
		glue: 1,
		nails: 3
	}, null, 950, "source_conflict_review_required", "Source table reports 712 as max value and 950 as material cost. Fandom/other trade reference reports a conflicting max of 950. The 2026-11-30 pack lists 712 as the default listing price and 950 as the max — still unresolved."),
	RECIPE("engine", "Engine", "car_parts_store", 240, null, 35, 0, {
		electrical_components: 1,
		drill: 1,
		nails: 3
	}, 2e3, 1500),
	RECIPE("thread", "Thread", "silk_store", 20, null, 25, 0, { silk: 2 }, 120, 90),
	RECIPE("fan", "Fan", "silk_store", 150, null, 30, 0, {
		silk: 2,
		wood: 1,
		glue: 2
	}, 1100, 825),
	RECIPE("robe", "Robe", "silk_store", 240, null, 35, 0, {
		silk: 3,
		paint: 2,
		home_textiles: 1
	}, 2e3, 1500),
	RECIPE("coconut_oil", "Coconut Oil", "tropical_products_store", 20, null, 25, 0, { coconut: 2 }, 120, 90),
	RECIPE("face_cream", "Face Cream", "tropical_products_store", 120, null, 30, 0, {
		coconut_oil: 2,
		chemicals: 1
	}, null, 950, "source_anomaly_review_required", "Source table reports max value 712 and material cost 950; treat as anomaly and do not use max price pending in-game check. The 2026-11-30 pack disagrees further: 90 min base time, chemicals:2, max listing 850 — unresolved."),
	RECIPE("tropical_drink", "Tropical Drink", "tropical_products_store", 240, null, 35, 0, {
		fruit_and_berries: 2,
		coconut: 2,
		sugar_and_spices: 1
	}, 2e3, 1500, "community_reference_unverified", "The 2026-11-30 pack reports a 250 min base time vs 240 here; minor conflict, 240 kept pending captures."),
	RECIPE("canned_fish", "Canned Fish", "fish_market", 20, null, 25, 0, {
		fish: 1,
		metal: 1
	}, 120, 90),
	RECIPE("fish_soup", "Fish Soup", "fish_market", 120, null, 30, 0, {
		vegetables: 1,
		fish: 2,
		cooking_utensils: 2
	}, 1100, 825, "source_conflict_review_required", "Wikiwiki table says 1,100; Fandom Trade Depot table says 400. The 2026-11-30 pack corroborates 400 (default 300 / max 400) — still a 2-vs-1 community conflict, unresolved."),
	RECIPE("salmon_sandwich", "Salmon Sandwich", "fish_market", 180, null, 35, 0, {
		bread_roll: 1,
		fish: 2
	}, 2200, 1650)
];
/**
* Trade Depot maximum per-unit prices (trade_prices.csv). This is the
* seller's maximum listing price — a different concept from resident sale
* prices and from any Global Trade HQ midpoint (which the sources do not
* publish). Anomalous/conflicted rows carry their review status.
*/
var TRADE_MAX_PRICE_STATUS = {
	metal: {
		maxPerUnit: 10,
		status: "corroborated_community_reference"
	},
	wood: {
		maxPerUnit: 20,
		status: "corroborated_community_reference"
	},
	plastic: {
		maxPerUnit: 25,
		status: "corroborated_community_reference"
	},
	seeds: {
		maxPerUnit: 30,
		status: "corroborated_community_reference"
	},
	minerals: {
		maxPerUnit: 40,
		status: "corroborated_community_reference"
	},
	chemicals: {
		maxPerUnit: 60,
		status: "corroborated_community_reference"
	},
	textiles: {
		maxPerUnit: 90,
		status: "corroborated_community_reference"
	},
	sugar_and_spices: {
		maxPerUnit: 110,
		status: "corroborated_community_reference"
	},
	glass: {
		maxPerUnit: 120,
		status: "corroborated_community_reference"
	},
	animal_feed: {
		maxPerUnit: 140,
		status: "corroborated_community_reference"
	},
	electrical_components: {
		maxPerUnit: 160,
		status: "corroborated_community_reference"
	},
	recycled_fabric: {
		maxPerUnit: 30,
		status: "community_reference_unverified"
	},
	crude_oil: {
		maxPerUnit: 30,
		status: "community_reference_unverified"
	},
	silk: {
		maxPerUnit: 30,
		status: "community_reference_unverified"
	},
	coconut: {
		maxPerUnit: 30,
		status: "community_reference_unverified"
	},
	fish: {
		maxPerUnit: 30,
		status: "community_reference_unverified"
	},
	fruit_and_berries: {
		maxPerUnit: null,
		status: "community_reference_unverified",
		note: "Price conflict: wikiwiki 730 vs Fandom 750."
	},
	football_shoes: {
		maxPerUnit: 920,
		status: "source_anomaly_review_required"
	},
	protein_bar: {
		maxPerUnit: 1045,
		status: "source_anomaly_review_required"
	},
	kite: {
		maxPerUnit: 1e3,
		status: "source_anomaly_review_required"
	},
	teddy_bear: {
		maxPerUnit: 600,
		status: "source_anomaly_review_required"
	},
	car_tire: {
		maxPerUnit: null,
		status: "source_conflict_review_required",
		note: "Max 712 vs conflicting 950."
	},
	face_cream: {
		maxPerUnit: null,
		status: "source_anomaly_review_required"
	},
	fish_soup: {
		maxPerUnit: 1100,
		status: "source_conflict_review_required",
		note: "Wikiwiki 1,100 vs Fandom 400."
	}
};
for (const r of COMMERCIAL_RECIPES) if (r.maxTradeDepotPricePerUnit !== null && !(r.id in TRADE_MAX_PRICE_STATUS)) TRADE_MAX_PRICE_STATUS[r.id] = {
	maxPerUnit: r.maxTradeDepotPricePerUnit,
	status: r.provenance
};
/**
* Maximum per-unit price a Trade Depot listing may ask for, from the supply
* pack (raw_materials.csv + commercial_recipes.csv + trade_prices.csv).
* Returns null when the sources give no usable max (conflicted/anomalous
* rows) — callers must not treat null as "unlimited", only as "no sourced cap".
*/
function tradeDepotMaxPrice(itemId) {
	const job = RAW_MATERIAL_JOBS.find((j) => j.materialId === itemId);
	if (job) return job.maxTradeDepotPricePerUnit;
	const recipe = COMMERCIAL_RECIPES.find((r) => r.id === itemId);
	if (recipe) return recipe.maxTradeDepotPricePerUnit;
	return TRADE_MAX_PRICE_STATUS[itemId]?.maxPerUnit ?? null;
}
/**
* Reviewed name/id mappings. Only entries whose pack and runtime names differ
* are listed; identical ids (eco_shop, silk_store, …) need no alias.
*/
var REGIONAL_PACK_ALIASES = [
	{
		packId: "car_parts",
		packName: "Car Parts",
		runtimeId: "car_parts_store",
		note: "Pack drops the 'Store' suffix."
	},
	{
		packId: "fish_marketplace",
		packName: "Fish Marketplace",
		runtimeId: "fish_market",
		note: "Pack uses 'Marketplace'; runtime id keeps 'market'."
	},
	{
		packId: "Ecological Shoes",
		packName: "Ecological Shoes",
		runtimeId: "eco_shoes",
		regionsCatalogueId: "ecological_shoes"
	},
	{
		packId: "String",
		packName: "String",
		runtimeId: "thread",
		regionsCatalogueId: "string",
		note: "Two community sources name the silk product differently; runtime keeps 'thread'."
	}
];
// lib/game/cityWars.catalogue.ts
/** The 24 reported Disaster Cards. community_reference; runtime_eligible false in the pack. */
var CITY_WARS_CARD_ROSTER = [
	{
		id: "comic-hand",
		name: "Comic Hand",
		classSize: "S",
		rarity: "common",
		reportedTarget: "up to 1"
	},
	{
		id: "shrink-ray",
		name: "Shrink Ray",
		classSize: "S",
		rarity: "rare",
		reportedTarget: "3"
	},
	{
		id: "giant-rock-monster",
		name: "Giant Rock Monster",
		classSize: "S",
		rarity: "rare",
		reportedTarget: "2"
	},
	{
		id: "not-in-kansas",
		name: "Not In Kansas",
		classSize: "S",
		rarity: "legendary",
		reportedTarget: "3"
	},
	{
		id: "magnetism",
		name: "Magnetism",
		classSize: "M",
		rarity: "common",
		reportedTarget: "3"
	},
	{
		id: "tentacle-vortex",
		name: "Tentacle Vortex",
		classSize: "M",
		rarity: "common",
		reportedTarget: "2"
	},
	{
		id: "flying-vu-robot",
		name: "Flying Vu Robot",
		classSize: "M",
		rarity: "rare",
		reportedTarget: "4"
	},
	{
		id: "disco-twister",
		name: "Disco Twister",
		classSize: "M",
		rarity: "legendary",
		reportedTarget: "6"
	},
	{
		id: "plant-monster",
		name: "Plant Monster",
		classSize: "L",
		rarity: "common",
		reportedTarget: "4"
	},
	{
		id: "blizzaster",
		name: "Blizzaster",
		classSize: "L",
		rarity: "rare",
		reportedTarget: "6"
	},
	{
		id: "fishaster",
		name: "Fishaster",
		classSize: "L",
		rarity: "rare",
		reportedTarget: "7"
	},
	{
		id: "ancient-curse",
		name: "Ancient Curse",
		classSize: "L",
		rarity: "legendary",
		reportedTarget: "8"
	},
	{
		id: "hands-of-doom",
		name: "Hands Of Doom",
		classSize: "XL",
		rarity: "common",
		reportedTarget: "8"
	},
	{
		id: "16-tons",
		name: "16 Tons",
		classSize: "XL",
		rarity: "common",
		reportedTarget: "6"
	},
	{
		id: "spiders",
		name: "Spiders",
		classSize: "XL",
		rarity: "rare",
		reportedTarget: "9"
	},
	{
		id: "dance-shoes",
		name: "Dance Shoes",
		classSize: "XL",
		rarity: "legendary",
		reportedTarget: "10"
	},
	{
		id: "building-portal",
		name: "Building Portal",
		classSize: "XXL",
		rarity: "common",
		reportedTarget: "8"
	},
	{
		id: "b-movie-monster",
		name: "B Movie Monster",
		classSize: "XXL",
		rarity: "legendary",
		reportedTarget: "10"
	},
	{
		id: "hissy-fit",
		name: "Hissy Fit",
		classSize: "XXL",
		rarity: "rare",
		reportedTarget: "8"
	},
	{
		id: "mellow-bellow",
		name: "Mellow Bellow",
		classSize: "XXL",
		rarity: "rare",
		reportedTarget: "11"
	},
	{
		id: "doomsday-quack",
		name: "Doomsday Quack",
		classSize: "A+",
		rarity: "unknown",
		reportedTarget: "all enemy cities"
	},
	{
		id: "electric-deity",
		name: "Electric Deity",
		classSize: "A+",
		rarity: "unknown",
		reportedTarget: "3 neighboring enemy cities"
	},
	{
		id: "shield-buster",
		name: "Shield Buster",
		classSize: "A+",
		rarity: "unknown",
		reportedTarget: "removes shielded status"
	},
	{
		id: "zest-from-above",
		name: "Zest From Above",
		classSize: "A+",
		rarity: "unknown",
		reportedTarget: "random 4 to 12"
	}
];
// lib/game/tuning.ts
/**
* Central tunable design values. Every number here is an invented design
* choice, not derived from rules. See docs/tuning.md for meaning and defaults.
*
* This module is a leaf: it must not import from config.ts or any other game
* module (config.ts imports it), so it stays free of circular imports. The one
* exception is `cityWars.catalogue.ts`, itself a leaf data module.
*/
/** Total Population across the Account's Cities needed to found each region (Req 10.4, 10.5). */
var REGION_POPULATION_MILESTONES = {
	forest: 0,
	desert: 15e3,
	industrial: 25e4,
	tundra: 1e6,
	island: 1e7
};
var PORT = {
	/** Shipment slots per ship. Source: Cargo Ship Dock guide, 3 slots (see docs/parity-sources.md). */
	minCrates: 3,
	maxCrates: 3,
	/** How long a ship waits at the Port before departing. Sourced: the Cargo Ship Dock ship stays 18 hours (https://simcity-buildit.fandom.com/wiki/Cargo_Ship_Dock, retrieved 2026-11-28). */
	shipDurationMs: 648e5,
	/** Quantity per slot is 1 to 4. Source: same guide. */
	baseMaxQty: 4,
	levelsPerQty: 1e6,
	maxQtyCap: 4,
	/** Crate reward = reference value of its items times this multiplier. */
	rewardMultiplier: 1.5,
	bonusFraction: 0,
	/** Golden Keys granted for a full shipment. UNSOURCED amount. */
	goldenKeyBonus: 1,
	/** Wait between a ship departing and the next one arriving. Sourced: a new ship arrives 6 hours later (Cargo_Ship_Dock, retrieved 2026-11-28). */
	arrivalWaitMs: 216e5,
	/**
	* City_Cash cost to skip the wait: base plus a per-hour rate on the remaining wait. Sourced: speeding up the next
	* ship costs 10 SimCash and does not change with the time left (Cargo_Ship_Dock, retrieved 2026-11-28).
	*/
	skipBaseCost: 10,
	skipCostPerHour: 0
};
/** Streetcar tuning (buildit-parity-completion Req 20). */
var STREETCARS = {
	stopBuildingId: "streetcar_stop",
	trackBuildingId: "streetcar_track",
	/** Multiplier on the road demand of a Residential_Zone served by a Streetcar (Req 20.3). */
	demandReductionFactor: .7,
	/** Max distance in tiles from a zone to its nearest Streetcar_Stop for the stop to serve it. */
	serviceRadius: 12,
	/** Tiles travelled per second by a Streetcar. */
	speedTilesPerSecond: 1.5
};
/** Train tuning; every number is an unsourced placeholder (see docs/parity-sources.md). */
var TRAINS = {
	trackBuildingId: "train_track",
	stationBuildingId: "train_station",
	/** Tiles travelled per second by a Train. */
	speedTilesPerSecond: 3,
	/** Seconds a Train waits at each station. */
	dwellSeconds: 20,
	/** Max Trains per Rail_Line. */
	maxTrains: 6
};
/** Vu Tower tuning; every number except unlockPopulation and cost is an unsourced placeholder (see docs/parity-sources.md). */
var VU_TOWER = {
	buildingId: "vu_tower",
	/** Population needed before the tower can be placed. */
	unlockPopulation: 9e4,
	/** Simoleons to build the tower. */
	cost: 4e4,
	/** Maximum tower level (sourced). Disasters, cooldowns and upgrade costs live in `vu.catalogue.ts`. */
	maxLevel: 18
};
/** Contest tuning; all values are unsourced placeholders (see docs/parity-sources.md). */
var CONTEST = {
	assignmentsPerWeek: 5,
	weeklyPassPointCap: 1e6,
	leagueCount: 6
};
var MAYORS_PASS = {
	/** Tiers on each track (Req 15.1). */
	tiers: 48,
	/** In-game price of each track in City_Cash; all purchases are simulated (Req 17.2). */
	price: {
		premium: 100,
		premium_plus: 250
	},
	/**
	* Temporary storage granted on buying Premium_Plus. `amount` 40 is sourced (https://simcity-buildit.fandom.com/wiki/Mayor's_Pass,
	* retrieved 2026-11-28); the wiki says the boost lasts for the season, and `durationMs` stays an unsourced placeholder.
	*/
	premiumPlusStorageBoost: {
		amount: 40,
		durationMs: 6048e5
	}
};
var CITY_WARS_CONFIG = {
	/** Matched Clubs' member counts differ by at most this many (30.1). */
	maxMemberDifference: 5,
	/** Sourced Club Wars phases: a 12 h preparation phase, then a 36 h attack phase (EA Answers FAQ, Club Wars wiki). */
	preparationMs: 432e5,
	attackMs: 1296e5,
	/** After a war ends a Club waits this long before it can enter another (EA Help cool-down). */
	cooldownMs: 1656e5,
	/** Round span = preparation + attack; scoring and combat run only during the attack phase. */
	roundDurationMs: 1728e5,
	/** Matchmaking runs once per window of this length (Server_Time aligned); at most 15 minutes (6.4). */
	matchmakingPeriodMs: 9e5,
	/** Fewest members a Club needs to enter matchmaking (6.5). */
	minMembers: 2,
	participationReward: 200,
	winnerReward: 500,
	/** Retries after the first failed grant (30.8). */
	maxRetries: 3,
	retryIntervalMs: 1e4,
	/** Share of an incoming Attack_Action's points removed while the target has defence active (7.8). */
	defenceReductionPercent: 50,
	/** Simoleons to repair one point of building damage (7.9). */
	repairCostPerDamagePoint: 10,
	/** Highest damage a building can hold. */
	maxBuildingDamage: 100,
	/** Monster_Trouble (9.1, 9.3, 9.4). */
	monsterHealth: 1e3,
	/** The monster damages a random participating City this often while alive (9.3). */
	monsterAttackIntervalMs: 6e5,
	/** Strikes applied per sweep at most, so a long gap cannot flatten a City. */
	monsterMaxStrikesPerSweep: 3,
	monsterStrikeDamage: 15,
	/** Simoleons shared among contributors in proportion to damage dealt when the monster is defeated (9.4). */
	monsterVictoryPool: 1e3
};
var ATTACK_ACTIONS = {
	graffiti: {
		id: "graffiti",
		name: "Graffiti",
		kind: "attack",
		cost: { simoleons: 200 },
		points: 10,
		cooldownMs: 6e4,
		hits: 1,
		damage: 10,
		durationMs: 0
	},
	wrecking_crew: {
		id: "wrecking_crew",
		name: "Wrecking Crew",
		kind: "attack",
		cost: { simoleons: 1e3 },
		points: 40,
		cooldownMs: 3e5,
		hits: 2,
		damage: 25,
		durationMs: 0
	},
	air_strike: {
		id: "air_strike",
		name: "Air Strike",
		kind: "attack",
		cost: { cityCash: 3 },
		points: 120,
		cooldownMs: 9e5,
		hits: 3,
		damage: 40,
		durationMs: 0
	},
	shield_wall: {
		id: "shield_wall",
		name: "Shield Wall",
		kind: "defence",
		cost: { simoleons: 500 },
		points: 15,
		cooldownMs: 6e5,
		hits: 0,
		damage: 0,
		durationMs: 36e5,
		monsterDamage: 100
	}
};
/**
* Combat Disaster Cards: all 24 reported City Wars cards from
* CITY_WARS_CARD_ROSTER. Per-card energy costs, War Supply needs, damage and
* durations are unmeasured, so every card keeps the same generic placeholder
* effect flagged `approximate` until captures establish the real values.
*/
var DISASTER_CARDS = Object.fromEntries(CITY_WARS_CARD_ROSTER.map((c) => [c.id, {
	id: c.id,
	name: c.name,
	points: 50,
	durationMs: 36e5,
	productionMultiplier: .5,
	incomeMultiplier: .5,
	approximate: true
}]));
// lib/game/regions.catalogue.ts
var RETRIEVED = "2026-11-27";
var WIKI = "https://simcity-buildit.fandom.com/wiki/";
var src = (page) => ({
	url: `${WIKI}${page}`,
	retrieved: RETRIEVED
});
/**
* Maps an `OFFICIAL_REGIONS` catalogue id (regionalGoods / commercialGoods /
* buildings / resources) to the runtime id used by the supply catalogue and
* inventories. Reviewed alias map lives in `supply.catalogue.ts`; ids without
* an alias resolve to themselves.
*/
var canonicalGoodId = (id) => REGIONAL_PACK_ALIASES.find((a) => a.regionsCatalogueId === id)?.runtimeId ?? id;
var OFFICIAL_REGIONS = [
	{
		id: "green_valley",
		name: "Green Valley",
		theme: "Eco-friendly valley with beaches and organic services",
		order: 1,
		gate: {
			kind: "capital_level",
			level: 25
		},
		currency: {
			id: "leaf_simoleons",
			name: "Leaf Simoleons"
		},
		buildings: ["green_factory", "eco_shop"],
		resources: ["recycled_fabric"],
		regionalGoods: [{
			id: "recycled_fabric",
			currencyId: "leaf_simoleons",
			price: 10
		}],
		commercialGoods: [
			{
				id: "reusable_bag",
				name: "Reusable Bag",
				shopId: "eco_shop"
			},
			{
				id: "ecological_shoes",
				name: "Ecological Shoes",
				shopId: "eco_shop"
			},
			{
				id: "yoga_mat",
				name: "Yoga Mat",
				shopId: "eco_shop"
			}
		],
		services: {
			regionalService: "Organic Food",
			increasedDemand: "Waste Management"
		},
		zoneSupport: {
			supports: ["Beach Zones"],
			doesNotSupport: ["Mountain Zones"]
		},
		sources: {
			green_factory: src("Recycled_Fabric"),
			eco_shop: src("Eco_Shop"),
			recycled_fabric: src("Recycled_Fabric")
		}
	},
	{
		id: "cactus_canyon",
		name: "Cactus Canyon",
		theme: "Desert canyon with oil and car parts",
		order: 2,
		gate: {
			kind: "population",
			threshold: REGION_POPULATION_MILESTONES.desert
		},
		currency: {
			id: "cactus_simoleons",
			name: "Cactus Simoleons"
		},
		buildings: ["oil_plant", "car_parts"],
		resources: ["crude_oil"],
		regionalGoods: [{
			id: "crude_oil",
			currencyId: "cactus_simoleons",
			price: 10
		}],
		commercialGoods: [
			{
				id: "motor_oil",
				name: "Motor Oil",
				shopId: "car_parts"
			},
			{
				id: "car_tire",
				name: "Car Tire",
				shopId: "car_parts"
			},
			{
				id: "engine",
				name: "Engine",
				shopId: "car_parts"
			}
		],
		services: {
			regionalService: "Gas Station",
			increasedDemand: "Water"
		},
		zoneSupport: {
			supports: [],
			doesNotSupport: ["Beach Zones", "Mountain Zones"]
		},
		sources: {
			oil_plant: src("Oil_Plant"),
			car_parts: src("Cactus_Canyon"),
			crude_oil: src("Crude_Oil")
		}
	},
	{
		id: "limestone_cliffs",
		name: "Limestone Cliffs",
		theme: "Cliff country with silk and street food",
		order: 3,
		gate: {
			kind: "population",
			threshold: REGION_POPULATION_MILESTONES.industrial
		},
		currency: {
			id: "lime_simoleons",
			name: "Lime Simoleons"
		},
		buildings: ["mulberry_grove", "silk_store"],
		resources: ["silk"],
		regionalGoods: [{
			id: "silk",
			currencyId: "lime_simoleons",
			price: 10
		}],
		commercialGoods: [
			{
				id: "string",
				name: "String",
				shopId: "silk_store"
			},
			{
				id: "fan",
				name: "Fan",
				shopId: "silk_store"
			},
			{
				id: "robe",
				name: "Robe",
				shopId: "silk_store"
			}
		],
		services: {
			regionalService: "Street Food",
			increasedDemand: "Sewage"
		},
		zoneSupport: {
			supports: [],
			doesNotSupport: ["Beach Zones", "Mountain Zones"]
		},
		sources: {
			mulberry_grove: src("Silk"),
			silk_store: src("Silk_Store"),
			silk: src("Silk")
		}
	},
	{
		id: "frosty_fjords",
		name: "Frosty Fjords",
		theme: "Snowy fjords with fisheries and central heating",
		order: 4,
		gate: {
			kind: "population",
			threshold: REGION_POPULATION_MILESTONES.tundra
		},
		currency: {
			id: "fish_simoleons",
			name: "Fish Simoleons"
		},
		buildings: ["fishery", "fish_marketplace"],
		resources: ["fish"],
		regionalGoods: [{
			id: "fish",
			currencyId: "fish_simoleons",
			price: 10
		}],
		commercialGoods: [
			{
				id: "canned_fish",
				name: "Canned Fish",
				shopId: "fish_marketplace"
			},
			{
				id: "fish_soup",
				name: "Fish Soup",
				shopId: "fish_marketplace"
			},
			{
				id: "salmon_sandwich",
				name: "Salmon Sandwich",
				shopId: "fish_marketplace"
			}
		],
		services: {
			regionalService: "Central Heating",
			increasedDemand: "Power"
		},
		zoneSupport: {
			supports: ["Mountain Zones"],
			doesNotSupport: ["Beach Zones"]
		},
		sources: {
			fishery: src("Fish"),
			fish_marketplace: src("Fish_Marketplace"),
			fish: src("Fish")
		}
	},
	{
		id: "sunny_isles",
		name: "Sunny Isles",
		theme: "Tropical islands with coconuts and tourism",
		order: 5,
		gate: {
			kind: "population",
			threshold: REGION_POPULATION_MILESTONES.island
		},
		currency: {
			id: "wave_simoleons",
			name: "Wave Simoleons"
		},
		buildings: ["coconut_farm", "tropical_products_store"],
		resources: ["coconut"],
		regionalGoods: [{
			id: "coconut",
			currencyId: "wave_simoleons",
			price: 10
		}],
		commercialGoods: [
			{
				id: "coconut_oil",
				name: "Coconut Oil",
				shopId: "tropical_products_store"
			},
			{
				id: "face_cream",
				name: "Face Cream",
				shopId: "tropical_products_store"
			},
			{
				id: "tropical_drink",
				name: "Tropical Drink",
				shopId: "tropical_products_store"
			}
		],
		services: {
			regionalService: "Tourist Info",
			increasedDemand: "Power"
		},
		zoneSupport: {
			supports: ["Beach Zones"],
			doesNotSupport: ["Mountain Zones"]
		},
		sources: {
			coconut_farm: src("Coconut"),
			tropical_products_store: src("Coconut_Oil"),
			coconut: src("Coconut")
		}
	}
];
/**
* Previous custom region id -> Official_Region id, or null when the previous region has no
* official counterpart (kept resolvable as a retired region, Req 2.4, 2.5).
*/
var RETIRED_REGION_MAP = {
	forest: "green_valley",
	desert: "cactus_canyon",
	industrial: "limestone_cliffs",
	tundra: "frosty_fjords",
	island: "sunny_isles",
	tech: null
};
// lib/game/designChallenges.ts
var DESIGN_CHALLENGE = {
	minObjectives: 3,
	maxObjectives: 8,
	durationMs: 6048e5,
	/** Fraction of participants promoted and demoted at settlement. */
	movementFraction: .2
};
/** Original objective pool. A challenge draws 3 to 8 of these. */
var OBJECTIVE_POOL = [
	{
		id: "lantern_lane",
		name: "Lantern Lane: lay 20 road tiles",
		metric: "roads_laid",
		target: 20,
		designCurrencyReward: 10
	},
	{
		id: "pocket_gardens",
		name: "Pocket Gardens: place 5 decorations",
		metric: "decor_placed",
		target: 5,
		designCurrencyReward: 15
	},
	{
		id: "skyline_sketch",
		name: "Skyline Sketch: place 12 buildings",
		metric: "buildings_placed",
		target: 12,
		designCurrencyReward: 20
	},
	{
		id: "bright_blocks",
		name: "Bright Blocks: reach 70 happiness",
		metric: "happiness_reached",
		target: 70,
		designCurrencyReward: 25
	},
	{
		id: "bustling_quarter",
		name: "Bustling Quarter: reach 500 population",
		metric: "population_reached",
		target: 500,
		designCurrencyReward: 25
	},
	{
		id: "workshop_flair",
		name: "Workshop Flair: craft 15 items",
		metric: "items_crafted",
		target: 15,
		designCurrencyReward: 15
	},
	{
		id: "fresh_facades",
		name: "Fresh Facades: upgrade 4 buildings",
		metric: "upgrades_done",
		target: 4,
		designCurrencyReward: 20
	},
	{
		id: "caring_corners",
		name: "Caring Corners: build 3 service buildings",
		metric: "services_built",
		target: 3,
		designCurrencyReward: 20
	},
	{
		id: "terrace_tidy",
		name: "Terrace Tidy: place 10 decorations",
		metric: "decor_placed",
		target: 10,
		designCurrencyReward: 30
	},
	{
		id: "grand_grid",
		name: "Grand Grid: lay 60 road tiles",
		metric: "roads_laid",
		target: 60,
		designCurrencyReward: 30
	}
];
function hashString$6(text) {
	let h = 0x811c9dc5;
	for (let i = 0; i < text.length; i++) {
		h ^= text.charCodeAt(i);
		h = Math.imul(h, 16777619);
	}
	return h >>> 0;
}
function mulberry32$3(seed) {
	let a = seed >>> 0;
	return () => {
		a = a + 0x6d2b79f5 >>> 0;
		let t = a;
		t = Math.imul(t ^ t >>> 15, t | 1);
		t ^= t + Math.imul(t ^ t >>> 7, t | 61);
		return ((t ^ t >>> 14) >>> 0) / 4294967296;
	};
}
/** Schedules a challenge with a start and end time and 3 to 8 distinct objectives. */
function scheduleChallenge(id, startsAt, durationMs = DESIGN_CHALLENGE.durationMs) {
	const rand = mulberry32$3(hashString$6(id));
	const span = DESIGN_CHALLENGE.maxObjectives - DESIGN_CHALLENGE.minObjectives + 1;
	const count = Math.min(OBJECTIVE_POOL.length, DESIGN_CHALLENGE.minObjectives + Math.floor(rand() * span));
	const pool = [...OBJECTIVE_POOL];
	for (let i = pool.length - 1; i > 0; i--) {
		const j = Math.floor(rand() * (i + 1));
		[pool[i], pool[j]] = [pool[j], pool[i]];
	}
	return {
		id,
		startsAt,
		endsAt: startsAt + Math.max(1, durationMs),
		objectives: pool.slice(0, count)
	};
}
function isChallengeActive(challenge, now) {
	return now >= challenge.startsAt && now < challenge.endsAt;
}
function emptyPlayerState() {
	return {
		designCurrency: 0,
		objectives: {},
		claimedRewards: []
	};
}
/**
* Sets progress for an objective (monotonic: never decreases). Design_Currency is
* granted only on the transition from incomplete to complete.
*/
function recordObjectiveProgress(challenge, state, objectiveId, value, now) {
	const def = challenge.objectives.find((o) => o.id === objectiveId);
	if (!def) return {
		code: "unknown_objective",
		message: "Unknown objective."
	};
	if (!isChallengeActive(challenge, now)) return {
		code: "not_active",
		message: "This challenge is not active."
	};
	const prev = state.objectives[objectiveId] ?? { progress: 0 };
	if (prev.completedAt !== void 0) return {
		state,
		granted: 0,
		completed: true
	};
	const progress = Math.min(def.target, Math.max(prev.progress, Math.floor(Number.isFinite(value) ? value : 0)));
	const done = progress >= def.target;
	return {
		state: {
			...state,
			designCurrency: state.designCurrency + (done ? def.designCurrencyReward : 0),
			objectives: {
				...state.objectives,
				[objectiveId]: done ? {
					progress,
					completedAt: now
				} : { progress }
			}
		},
		granted: done ? def.designCurrencyReward : 0,
		completed: done
	};
}
/** Original reward track: Blueprints unlock designs, decorations are placeable buildings. */
var REWARD_TRACK = [
	{
		id: "track_bp_lantern_arch",
		name: "Blueprint: Lantern Arch",
		cost: 30,
		kind: "blueprint",
		designId: "bp_lantern_arch"
	},
	{
		id: "track_deco_mosaic_bench",
		name: "Mosaic Bench",
		cost: 40,
		kind: "decoration",
		buildingId: "deco_mosaic_bench"
	},
	{
		id: "track_bp_terrace_garden",
		name: "Blueprint: Terrace Garden",
		cost: 60,
		kind: "blueprint",
		designId: "bp_terrace_garden"
	},
	{
		id: "track_deco_wind_chimes",
		name: "Wind Chime Post",
		cost: 80,
		kind: "decoration",
		buildingId: "deco_wind_chimes"
	},
	{
		id: "track_bp_glass_pavilion",
		name: "Blueprint: Glass Pavilion",
		cost: 120,
		kind: "blueprint",
		designId: "bp_glass_pavilion"
	},
	{
		id: "track_deco_koi_pond",
		name: "Koi Pond",
		cost: 160,
		kind: "decoration",
		buildingId: "deco_koi_pond"
	}
];
/** All-or-nothing: deducts exactly the cost and records the claim, or changes nothing. */
function claimTrackReward(state, rewardId) {
	const reward = REWARD_TRACK.find((r) => r.id === rewardId);
	if (!reward) return {
		code: "unknown_reward",
		message: "Unknown reward."
	};
	if (state.claimedRewards.includes(rewardId)) return {
		code: "already_claimed",
		message: "Reward already claimed."
	};
	if (state.designCurrency < reward.cost) return {
		code: "insufficient_currency",
		message: "Not enough Design Currency.",
		missing: reward.cost - state.designCurrency
	};
	return {
		reward,
		state: {
			...state,
			designCurrency: state.designCurrency - reward.cost,
			claimedRewards: [...state.claimedRewards, rewardId]
		}
	};
}
/** Blueprint designs unlocked by the claimed rewards (feeds the Build_Menu unlock set). */
function unlockedBlueprintDesigns(claimedRewards) {
	const out = [];
	for (const r of REWARD_TRACK) if (r.kind === "blueprint" && claimedRewards.includes(r.id)) out.push(r.designId);
	return out;
}
/** Placeable designReward building ids (deco_*, bp_*) granted by the claimed rewards (Req 14.5, 14.6). */
function grantedRewardBuildings(claimedRewards) {
	const out = /* @__PURE__ */ new Set();
	for (const r of REWARD_TRACK) if (claimedRewards.includes(r.id)) out.add(r.kind === "blueprint" ? r.designId : r.buildingId);
	return out;
}
function isChallengeError(value) {
	return typeof value === "object" && value !== null && "code" in value;
}
/** Ordered lowest to highest. */
var LEAGUES = [
	{
		id: "bronze",
		name: "Bronze Drafters",
		rewardDesignCurrency: 5
	},
	{
		id: "silver",
		name: "Silver Sketchers",
		rewardDesignCurrency: 10
	},
	{
		id: "gold",
		name: "Gold Planners",
		rewardDesignCurrency: 20
	},
	{
		id: "platinum",
		name: "Platinum Architects",
		rewardDesignCurrency: 35
	},
	{
		id: "diamond",
		name: "Diamond Visionaries",
		rewardDesignCurrency: 55
	},
	{
		id: "master",
		name: "Master Designers",
		rewardDesignCurrency: 80
	}
];
function leagueIndex(id) {
	return LEAGUES.findIndex((l) => l.id === id);
}
function rankParticipants(participants) {
	return [...participants].sort((a, b) => b.score - a.score || (a.accountId < b.accountId ? -1 : a.accountId > b.accountId ? 1 : 0)).map((p) => p.accountId);
}
/** Exact top/bottom 20% partition; the two sets never overlap. */
function settleLeague(participants) {
	const ranking = rankParticipants(participants);
	const n = ranking.length;
	const k = Math.floor(n * DESIGN_CHALLENGE.movementFraction);
	return {
		ranking,
		promoted: ranking.slice(0, k),
		demoted: n - k >= k ? ranking.slice(n - k) : []
	};
}
/** League after settlement: promoted move up one, demoted down one, clamped to the ladder. */
function nextLeague$1(current, outcome) {
	const idx = leagueIndex(current);
	const shift = outcome === "promoted" ? 1 : outcome === "demoted" ? -1 : 0;
	return LEAGUES[Math.max(0, Math.min(LEAGUES.length - 1, idx + shift))].id;
}
function leagueReward$1(league) {
	return LEAGUES[leagueIndex(league)]?.rewardDesignCurrency ?? 0;
}
// lib/game/omega.catalogue.ts
/** OMEGA residential building ids (the main-city OMEGA line). */
var OMEGA_RESIDENTIAL_TYPES = [
	"omega_pod",
	"omega_loft",
	"omega_spire"
];
var OMEGA_LAB_TYPE = "omega_lab";
var OMEGA_RESEARCH_CENTER_TYPE = "omega_research_center";
var NEO_MALL_TYPE = "neomall";
var NEO_BANK_TYPE = "neobank";
var NEO_STORAGE_TYPE = "neostorage";
var OMEGA_BUILDING_TYPES = [
	...OMEGA_RESIDENTIAL_TYPES,
	OMEGA_LAB_TYPE,
	OMEGA_RESEARCH_CENTER_TYPE,
	NEO_MALL_TYPE,
	NEO_BANK_TYPE,
	NEO_STORAGE_TYPE
];
/** Highest NeoBank accrual; credits above it are discarded (Req 7.5). */
var NEO_BANK_CAPACITY = 5e4;
/**
* The ten named OMEGA research items (EA OMEGA guide, official_help; ids from
* pack omega/omega_item_names.csv). Replaces the fictional OMEGA Item I-III.
* Legacy `omega_item_1..3` ids in old saves remain valid inventory keys but are
* no longer produced.
*/
var OMEGA_RESEARCH_ITEMS = [
	{
		id: "robopet",
		name: "Robopet",
		tier: 1
	},
	{
		id: "antigravity_boots",
		name: "Antigravity Boots",
		tier: 1
	},
	{
		id: "ultrawave_oven",
		name: "Ultrawave Oven",
		tier: 2
	},
	{
		id: "jet_pack",
		name: "Jet Pack",
		tier: 2
	},
	{
		id: "hoverboard",
		name: "Hoverboard",
		tier: 2
	},
	{
		id: "solar_panels",
		name: "Solar Panels",
		tier: 3
	},
	{
		id: "cryofusion_chamber",
		name: "Cryofusion Chamber",
		tier: 3
	},
	{
		id: "holoprojector",
		name: "Holoprojector",
		tier: 3
	},
	{
		id: "telepod",
		name: "Telepod",
		tier: 3
	},
	{
		id: "four_d_printer",
		name: "4D Printer",
		tier: 3
	}
];
/** Ids of research items that research can produce. */
var OMEGA_RESEARCH_ITEM_IDS = OMEGA_RESEARCH_ITEMS.map((i) => i.id);
/**
* Container tier (1-3) of a held research item id. Named items carry their own
* tier; legacy `omega_item_N` ids map to tier N so items stored by old saves
* still satisfy tier-based upgrade requirements. Unknown ids return null.
*/
function omegaResearchItemTier(id) {
	const named = OMEGA_RESEARCH_ITEMS.find((i) => i.id === id);
	if (named) return named.tier;
	const legacy = /^omega_item_([123])$/.exec(id);
	return legacy ? Number(legacy[1]) : null;
}
/** Pseudo item ids used in upgrade requirement reports for "any research item of tier N". */
var OMEGA_RESEARCH_TIER_ITEM_IDS = {
	1: "research_tier_1",
	2: "research_tier_2",
	3: "research_tier_3"
};
var OMEGA_RESEARCH_WEIGHTS = OMEGA_RESEARCH_ITEM_IDS.map((itemId) => ({
	itemId,
	weight: null,
	provenance: "unresolved_capture_required"
}));
/** Simoleons charged to start one Lab production. */
var OMEGA_LAB_PRODUCTION_COST = 7e3;
/** Lab duration in seconds per component id (range 30 minutes to 8 hours). */
var OMEGA_LAB_DURATION_SECONDS = {
	omega_material_1: 3600,
	omega_material_2: 14400,
	omega_material_3: 28800
};
/**
* Research Center: component consumed -> processing duration. The output is a
* RANDOM named OMEGA item (EA OMEGA guide: "collect a random OMEGA item and
* other rewards"); probabilities and bonus rewards are unpublished, so the
* output is chosen by `selectOmegaResearchItem` at slot start (uniform
* approximation until captures). Durations are sourced: OMEGA I 1 hour,
* OMEGA II 3 hours, OMEGA III 8 hours.
*/
var OMEGA_RESEARCH_RECIPES = {
	omega_material_1: { durationSeconds: 3600 },
	omega_material_2: { durationSeconds: 10800 },
	omega_material_3: { durationSeconds: 28800 }
};
/** True once every research weight has been measured in-game; until then draws are uniform approximations. */
function omegaResearchWeightsKnown() {
	return OMEGA_RESEARCH_WEIGHTS.every((w) => w.weight != null);
}
/**
* Deterministic weighted research output for a slot seed (FNV-1a hash). `weights`
* maps item id -> relative weight; while any weight is null the draw falls back
* to uniform and callers should flag the result `approximate`.
*/
function selectOmegaResearchItem(seed, weights) {
	const entries = weights ? Object.keys(weights).map((id) => ({
		id,
		weight: weights[id] ?? null
	})) : OMEGA_RESEARCH_ITEM_IDS.map((id) => ({
		id,
		weight: null
	}));
	const known = entries.every((e) => e.weight != null);
	const w = entries.map((e) => known ? e.weight : 1);
	const total = w.reduce((a, b) => a + b, 0);
	let h = 0x811c9dc5;
	for (let i = 0; i < seed.length; i++) {
		h ^= seed.charCodeAt(i);
		h = Math.imul(h, 16777619);
	}
	let r = (h >>> 0) / 4294967296 * total;
	for (let i = 0; i < entries.length; i++) {
		r -= w[i];
		if (r < 0) return entries[i].id;
	}
	return entries[entries.length - 1].id;
}
/** Upgrade requirements for each level above 1. Level 1 is the placement cost. */
var OMEGA_UPGRADE_LEVELS = [
	{
		level: 2,
		simoleonCost: 1e4,
		components: {},
		researchTiers: { 1: 2 }
	},
	{
		level: 3,
		simoleonCost: 2e4,
		components: {},
		researchTiers: { 1: 4 }
	},
	{
		level: 4,
		simoleonCost: 4e4,
		components: { omega_material_1: 1 },
		researchTiers: {
			1: 4,
			2: 2
		}
	},
	{
		level: 5,
		simoleonCost: 8e4,
		components: { omega_material_2: 1 },
		researchTiers: {
			2: 4,
			3: 2
		}
	},
	{
		level: 6,
		simoleonCost: 16e4,
		components: { omega_material_3: 1 },
		researchTiers: {
			2: 4,
			3: 4
		}
	}
];
/** Simoleons charged to build one Sky_Bridge (Req 8.3). */
var SKY_BRIDGE_COST = 2e4;
// lib/game/residential.catalogue.ts
/**
* Service units a residential building demands from each service network,
* by service-demand category. Sourced: the original game requires 1 unit for
* low-demand, 2 for medium-demand and 5 for high-demand residential buildings
* (simcity-buildit.fandom.com/wiki/Residential_Buildings, corroborated by
* wikiwiki.jp/simcitybuild residential table).
*/
var RESIDENTIAL_SERVICE_DEMAND_UNITS = {
	low: 1,
	medium: 2,
	high: 5
};
var CAPITAL = "capital";
/** Stage-0 shell shared shape; each literal still spells out its own values. */
function st0(defId, capacity, style, unlockLevel = 1) {
	return {
		stage: 0,
		buildingTypeId: `${defId}_stage0`,
		appearanceId: `${defId}_e0`,
		populationCapacity: capacity,
		materials: {},
		simoleonCost: 0,
		constructionSeconds: 0,
		unlockLevel,
		regionalStyleId: style
	};
}
/**
* Explicit upgrade-stage literal. `materials`, `simoleonCost`,
* `constructionSeconds`, `unlockLevel` and `populationCapacity` are written
* per call site — this helper only avoids repeating the id/style boilerplate.
*/
function up(defId, stage, capacity, seconds, materials, unlockLevel, style) {
	return {
		stage,
		buildingTypeId: `${defId}_stage${stage}`,
		appearanceId: `${defId}_e${stage}`,
		populationCapacity: capacity,
		materials,
		simoleonCost: 0,
		constructionSeconds: seconds,
		unlockLevel,
		regionalStyleId: style
	};
}
/**
* Population per evolution stage.
*
* Sourced schedules (community references):
*  - Residential Zone: 52 / 104 / 154 / 313 / 752 / 1836 — namu.wiki facility
*    list and scbuildit.hubsinfo.net upgrade schedule (the hubsinfo final row
*    reads 836; namu.wiki and the published 1,836 max population agree on
*    1,836, which is used here).
*  - Tokyo Town Zone: 52 / 125 / 185 / 375 / 902 / 2204 — hubsinfo schedule
*    with the final value corrected to the sourced 2,204 max population.
*  - Parisian Zone: 52 / 125 / 185 / 375 / 902 / 2019 — hubsinfo schedule.
* All other ramps are explicit unverified approximations ending at the sourced
* max population for that type; no published intermediate schedule exists for
* them, so each stage is recorded separately as UNSOURCED.
*/
var RESIDENTIAL_DEFINITIONS = {
	residential_zone: {
		id: "residential_zone",
		name: "Residential Zone",
		regionId: null,
		unlockLevel: 1,
		unlockCondition: {
			type: "city_level",
			level: 1
		},
		serviceDemand: "low",
		taxPerResidentPerHour: 1,
		taxMultiplier: 1,
		stages: [
			st0("residential_zone", 52, CAPITAL),
			up("residential_zone", 1, 104, 300, {
				planks: 2,
				bricks: 1
			}, 1, CAPITAL),
			up("residential_zone", 2, 154, 900, {
				planks: 3,
				bricks: 2,
				glass: 1
			}, 1, CAPITAL),
			up("residential_zone", 3, 313, 1800, {
				bricks: 4,
				cement: 2,
				hammer: 1
			}, 1, CAPITAL),
			up("residential_zone", 4, 752, 3600, {
				cement: 4,
				glass: 3,
				hammer: 2
			}, 1, CAPITAL),
			up("residential_zone", 5, 1836, 7200, {
				glass: 5,
				cement: 4,
				hammer: 3
			}, 1, CAPITAL)
		]
	},
	old_town_house: {
		id: "old_town_house",
		name: "Old Town House",
		regionId: null,
		unlockLevel: 6,
		unlockCondition: {
			type: "city_level",
			level: 6
		},
		serviceDemand: "low",
		taxPerResidentPerHour: 1,
		taxMultiplier: 1,
		stages: [st0("old_town_house", 52, CAPITAL, 6), up("old_town_house", 1, 300, 1800, {
			planks: 4,
			bricks: 2
		}, 6, CAPITAL)]
	},
	latin_america_zone: {
		id: "latin_america_zone",
		name: "Latin America Zone",
		regionId: null,
		unlockLevel: 6,
		unlockCondition: {
			type: "city_level",
			level: 6
		},
		serviceDemand: "low",
		taxPerResidentPerHour: 1,
		taxMultiplier: 1,
		stages: [
			st0("latin_america_zone", 52, CAPITAL, 6),
			up("latin_america_zone", 1, 400, 300, {
				planks: 2,
				bricks: 1
			}, 6, CAPITAL),
			up("latin_america_zone", 2, 900, 900, {
				planks: 3,
				bricks: 2,
				glass: 1
			}, 6, CAPITAL),
			up("latin_america_zone", 3, 1836, 1800, {
				bricks: 4,
				cement: 2,
				hammer: 1
			}, 6, CAPITAL)
		]
	},
	kyoto_house: {
		id: "kyoto_house",
		name: "Kyoto House",
		regionId: null,
		unlockLevel: 6,
		unlockCondition: {
			type: "city_level",
			level: 6
		},
		serviceDemand: "low",
		taxPerResidentPerHour: 1,
		taxMultiplier: 1,
		stages: [
			st0("kyoto_house", 52, CAPITAL, 6),
			up("kyoto_house", 1, 400, 300, {
				planks: 2,
				bricks: 1
			}, 6, CAPITAL),
			up("kyoto_house", 2, 900, 900, {
				planks: 3,
				bricks: 2,
				glass: 1
			}, 6, CAPITAL),
			up("kyoto_house", 3, 1836, 1800, {
				bricks: 4,
				cement: 2,
				hammer: 1
			}, 6, CAPITAL)
		]
	},
	florentine_zone: {
		id: "florentine_zone",
		name: "Florentine Zone",
		regionId: null,
		unlockLevel: 6,
		unlockCondition: {
			type: "city_level",
			level: 6
		},
		serviceDemand: "low",
		taxPerResidentPerHour: 1,
		taxMultiplier: 1,
		stages: [
			st0("florentine_zone", 52, CAPITAL, 6),
			up("florentine_zone", 1, 400, 300, {
				planks: 2,
				bricks: 1
			}, 6, CAPITAL),
			up("florentine_zone", 2, 900, 900, {
				planks: 3,
				bricks: 2,
				glass: 1
			}, 6, CAPITAL),
			up("florentine_zone", 3, 1836, 1800, {
				bricks: 4,
				cement: 2,
				hammer: 1
			}, 6, CAPITAL)
		]
	},
	art_nouveau_zone: {
		id: "art_nouveau_zone",
		name: "Art Nouveau Zone",
		regionId: null,
		unlockLevel: 6,
		unlockCondition: {
			type: "city_level",
			level: 6
		},
		serviceDemand: "low",
		taxPerResidentPerHour: 1,
		taxMultiplier: 1,
		stages: [
			st0("art_nouveau_zone", 52, CAPITAL, 6),
			up("art_nouveau_zone", 1, 400, 300, {
				planks: 2,
				bricks: 1
			}, 6, CAPITAL),
			up("art_nouveau_zone", 2, 900, 900, {
				planks: 3,
				bricks: 2,
				glass: 1
			}, 6, CAPITAL),
			up("art_nouveau_zone", 3, 1836, 1800, {
				bricks: 4,
				cement: 2,
				hammer: 1
			}, 6, CAPITAL)
		]
	},
	parisian_zone: {
		id: "parisian_zone",
		name: "Parisian Zone",
		regionId: null,
		unlockLevel: 1,
		unlockCondition: { type: "airport_built" },
		serviceDemand: "medium",
		taxPerResidentPerHour: 1.5,
		taxMultiplier: 1.25,
		stages: [
			st0("parisian_zone", 52, CAPITAL, 1),
			up("parisian_zone", 1, 125, 300, {
				planks: 2,
				bricks: 1
			}, 1, CAPITAL),
			up("parisian_zone", 2, 185, 900, {
				planks: 3,
				bricks: 2,
				glass: 1
			}, 1, CAPITAL),
			up("parisian_zone", 3, 375, 1800, {
				bricks: 4,
				cement: 2,
				hammer: 1
			}, 1, CAPITAL),
			up("parisian_zone", 4, 902, 3600, {
				cement: 4,
				glass: 3,
				hammer: 2
			}, 1, CAPITAL),
			up("parisian_zone", 5, 2019, 7200, {
				glass: 5,
				cement: 4,
				hammer: 3
			}, 1, CAPITAL)
		]
	},
	london_town_zone: {
		id: "london_town_zone",
		name: "London Town Zone",
		regionId: null,
		unlockLevel: 1,
		unlockCondition: {
			type: "airport_delivery_count",
			count: 3,
			destinationId: "london"
		},
		serviceDemand: "medium",
		taxPerResidentPerHour: 1.5,
		taxMultiplier: 1.25,
		stages: [
			st0("london_town_zone", 52, CAPITAL, 1),
			up("london_town_zone", 1, 120, 300, {
				planks: 2,
				bricks: 1
			}, 1, CAPITAL),
			up("london_town_zone", 2, 180, 900, {
				planks: 3,
				bricks: 2,
				glass: 1
			}, 1, CAPITAL),
			up("london_town_zone", 3, 360, 1800, {
				bricks: 4,
				cement: 2,
				hammer: 1
			}, 1, CAPITAL),
			up("london_town_zone", 4, 880, 3600, {
				cement: 4,
				glass: 3,
				hammer: 2
			}, 1, CAPITAL),
			up("london_town_zone", 5, 2111, 7200, {
				glass: 5,
				cement: 4,
				hammer: 3
			}, 1, CAPITAL)
		]
	},
	tokyo_town_zone: {
		id: "tokyo_town_zone",
		name: "Tokyo Town Zone",
		regionId: null,
		unlockLevel: 1,
		unlockCondition: {
			type: "airport_delivery_count",
			count: 3,
			destinationId: "tokyo"
		},
		serviceDemand: "medium",
		taxPerResidentPerHour: 1.5,
		taxMultiplier: 1.25,
		stages: [
			st0("tokyo_town_zone", 52, CAPITAL, 1),
			up("tokyo_town_zone", 1, 125, 300, {
				planks: 2,
				bricks: 1
			}, 1, CAPITAL),
			up("tokyo_town_zone", 2, 185, 900, {
				planks: 3,
				bricks: 2,
				glass: 1
			}, 1, CAPITAL),
			up("tokyo_town_zone", 3, 375, 1800, {
				bricks: 4,
				cement: 2,
				hammer: 1
			}, 1, CAPITAL),
			up("tokyo_town_zone", 4, 902, 3600, {
				cement: 4,
				glass: 3,
				hammer: 2
			}, 1, CAPITAL),
			up("tokyo_town_zone", 5, 2204, 7200, {
				glass: 5,
				cement: 4,
				hammer: 3
			}, 1, CAPITAL)
		]
	},
	omega_zone: {
		id: "omega_zone",
		name: "OMEGA Zone",
		regionId: null,
		unlockLevel: 30,
		unlockCondition: {
			type: "building_completed",
			buildingId: "neomall"
		},
		serviceDemand: "high",
		taxPerResidentPerHour: 2,
		taxMultiplier: 1.5,
		stages: [
			st0("omega_zone", 52, CAPITAL, 30),
			up("omega_zone", 1, 300, 600, {
				planks: 3,
				bricks: 2,
				glass: 1
			}, 30, CAPITAL),
			up("omega_zone", 2, 800, 1200, {
				bricks: 4,
				cement: 2,
				hammer: 1
			}, 30, CAPITAL),
			up("omega_zone", 3, 1400, 2400, {
				cement: 4,
				glass: 3,
				hammer: 2
			}, 30, CAPITAL),
			up("omega_zone", 4, 2e3, 4800, {
				glass: 5,
				cement: 4,
				hammer: 3
			}, 30, CAPITAL),
			up("omega_zone", 5, 2550, 7200, {
				glass: 6,
				cement: 5,
				hammer: 4
			}, 30, CAPITAL)
		]
	},
	green_valley_zone: {
		id: "green_valley_zone",
		name: "Green Valley Zone",
		regionId: "green_valley",
		unlockLevel: 1,
		unlockCondition: {
			type: "region_owned",
			regionId: "green_valley"
		},
		serviceDemand: "medium",
		taxPerResidentPerHour: 1.5,
		taxMultiplier: 1.25,
		stages: [
			st0("green_valley_zone", 52, "green_valley", 1),
			up("green_valley_zone", 1, 120, 300, {
				planks: 2,
				bricks: 1
			}, 1, "green_valley"),
			up("green_valley_zone", 2, 180, 900, {
				planks: 3,
				bricks: 2,
				glass: 1
			}, 1, "green_valley"),
			up("green_valley_zone", 3, 370, 1800, {
				bricks: 4,
				cement: 2,
				hammer: 1
			}, 1, "green_valley"),
			up("green_valley_zone", 4, 900, 3600, {
				cement: 4,
				glass: 3,
				hammer: 2
			}, 1, "green_valley"),
			up("green_valley_zone", 5, 2347, 7200, {
				glass: 5,
				cement: 4,
				hammer: 3
			}, 1, "green_valley")
		]
	},
	cactus_canyon_zone: {
		id: "cactus_canyon_zone",
		name: "Cactus Canyon Zone",
		regionId: "cactus_canyon",
		unlockLevel: 1,
		unlockCondition: {
			type: "region_owned",
			regionId: "cactus_canyon"
		},
		serviceDemand: "medium",
		taxPerResidentPerHour: 1.5,
		taxMultiplier: 1.25,
		stages: [
			st0("cactus_canyon_zone", 52, "cactus_canyon", 1),
			up("cactus_canyon_zone", 1, 120, 300, {
				planks: 2,
				bricks: 1
			}, 1, "cactus_canyon"),
			up("cactus_canyon_zone", 2, 180, 900, {
				planks: 3,
				bricks: 2,
				glass: 1
			}, 1, "cactus_canyon"),
			up("cactus_canyon_zone", 3, 370, 1800, {
				bricks: 4,
				cement: 2,
				hammer: 1
			}, 1, "cactus_canyon"),
			up("cactus_canyon_zone", 4, 900, 3600, {
				cement: 4,
				glass: 3,
				hammer: 2
			}, 1, "cactus_canyon"),
			up("cactus_canyon_zone", 5, 2347, 7200, {
				glass: 5,
				cement: 4,
				hammer: 3
			}, 1, "cactus_canyon")
		]
	},
	sunny_isles_zone: {
		id: "sunny_isles_zone",
		name: "Sunny Isles Zone",
		regionId: "sunny_isles",
		unlockLevel: 1,
		unlockCondition: {
			type: "region_owned",
			regionId: "sunny_isles"
		},
		serviceDemand: "medium",
		taxPerResidentPerHour: 1.5,
		taxMultiplier: 1.25,
		stages: [
			st0("sunny_isles_zone", 52, "sunny_isles", 1),
			up("sunny_isles_zone", 1, 120, 300, {
				planks: 2,
				bricks: 1
			}, 1, "sunny_isles"),
			up("sunny_isles_zone", 2, 180, 900, {
				planks: 3,
				bricks: 2,
				glass: 1
			}, 1, "sunny_isles"),
			up("sunny_isles_zone", 3, 370, 1800, {
				bricks: 4,
				cement: 2,
				hammer: 1
			}, 1, "sunny_isles"),
			up("sunny_isles_zone", 4, 900, 3600, {
				cement: 4,
				glass: 3,
				hammer: 2
			}, 1, "sunny_isles"),
			up("sunny_isles_zone", 5, 2347, 7200, {
				glass: 5,
				cement: 4,
				hammer: 3
			}, 1, "sunny_isles")
		]
	},
	frosty_fjords_zone: {
		id: "frosty_fjords_zone",
		name: "Frosty Fjords Zone",
		regionId: "frosty_fjords",
		unlockLevel: 1,
		unlockCondition: {
			type: "region_owned",
			regionId: "frosty_fjords"
		},
		serviceDemand: "medium",
		taxPerResidentPerHour: 1.5,
		taxMultiplier: 1.25,
		stages: [
			st0("frosty_fjords_zone", 52, "frosty_fjords", 1),
			up("frosty_fjords_zone", 1, 120, 300, {
				planks: 2,
				bricks: 1
			}, 1, "frosty_fjords"),
			up("frosty_fjords_zone", 2, 180, 900, {
				planks: 3,
				bricks: 2,
				glass: 1
			}, 1, "frosty_fjords"),
			up("frosty_fjords_zone", 3, 370, 1800, {
				bricks: 4,
				cement: 2,
				hammer: 1
			}, 1, "frosty_fjords"),
			up("frosty_fjords_zone", 4, 900, 3600, {
				cement: 4,
				glass: 3,
				hammer: 2
			}, 1, "frosty_fjords"),
			up("frosty_fjords_zone", 5, 2347, 7200, {
				glass: 5,
				cement: 4,
				hammer: 3
			}, 1, "frosty_fjords")
		]
	},
	limestone_cliffs_zone: {
		id: "limestone_cliffs_zone",
		name: "Limestone Cliffs Zone",
		regionId: "limestone_cliffs",
		unlockLevel: 1,
		unlockCondition: {
			type: "region_owned",
			regionId: "limestone_cliffs"
		},
		serviceDemand: "medium",
		taxPerResidentPerHour: 1.5,
		taxMultiplier: 1.25,
		stages: [
			st0("limestone_cliffs_zone", 52, "limestone_cliffs", 1),
			up("limestone_cliffs_zone", 1, 120, 300, {
				planks: 2,
				bricks: 1
			}, 1, "limestone_cliffs"),
			up("limestone_cliffs_zone", 2, 180, 900, {
				planks: 3,
				bricks: 2,
				glass: 1
			}, 1, "limestone_cliffs"),
			up("limestone_cliffs_zone", 3, 370, 1800, {
				bricks: 4,
				cement: 2,
				hammer: 1
			}, 1, "limestone_cliffs"),
			up("limestone_cliffs_zone", 4, 900, 3600, {
				cement: 4,
				glass: 3,
				hammer: 2
			}, 1, "limestone_cliffs"),
			up("limestone_cliffs_zone", 5, 2347, 7200, {
				glass: 5,
				cement: 4,
				hammer: 3
			}, 1, "limestone_cliffs")
		]
	}
};
var RESIDENTIAL_DEFINITION_IDS = Object.keys(RESIDENTIAL_DEFINITIONS);
function residentialDefinition(id) {
	return id === void 0 ? void 0 : RESIDENTIAL_DEFINITIONS[id];
}
/** Definition whose placed building type is `buildingId`, if any. */
function residentialDefinitionForType(buildingId) {
	return RESIDENTIAL_DEFINITION_IDS.map((id) => RESIDENTIAL_DEFINITIONS[id]).find((d) => d.id === buildingId);
}
/** Population capacity at a 0-based evolution stage, clamped to the ladder. */
function residentialStageCapacity(defId, evolutionStage) {
	const d = RESIDENTIAL_DEFINITIONS[defId];
	const idx = Math.max(0, Math.min(d.stages.length - 1, Math.floor(evolutionStage)));
	return d.stages[idx]?.populationCapacity ?? 0;
}
/** Stage data for a 0-based evolution stage index, or undefined when out of range. */
function residentialStage(defId, stage) {
	return RESIDENTIAL_DEFINITIONS[defId]?.stages[stage];
}
// lib/game/config.ts
var GRID = {
	width: 48,
	height: 48
};
var STARTING_CITY = {
	level: 1,
	coins: 1e3,
	resources: {
		timber: 0,
		stone: 0,
		planks: 0
	},
	warehouseCapacityPerResource: 100
};
var RESOURCES = [
	"timber",
	"stone",
	"planks",
	"bricks",
	"food",
	"metal",
	"goods"
];
/** All service entries a definition provides: `service` plus every `services` entry. */
function serviceEntries(def) {
	return [...def.service ? [def.service] : [], ...def.services ?? []];
}
/** The service entry of a definition for a given kind, from `service` or `services`. */
function serviceOf(def, kind) {
	if (def.service?.kind === kind) return def.service;
	return def.services?.find((s) => s.kind === kind);
}
var WORSHIP_CATEGORIES = [
	{
		id: "dawn",
		name: "Dawn Sanctuary",
		icon: "🌅"
	},
	{
		id: "lotus",
		name: "Lotus Temple",
		icon: "🪷"
	},
	{
		id: "star",
		name: "Starlight Chapel",
		icon: "🌟"
	},
	{
		id: "stone",
		name: "Standing Stones",
		icon: "🗿"
	},
	{
		id: "tide",
		name: "Tidewater Shrine",
		icon: "🌊"
	},
	{
		id: "grove",
		name: "Elder Grove",
		icon: "🌳"
	},
	{
		id: "ember",
		name: "Ember Hall",
		icon: "🕯️"
	}
];
/** Specialization building rows added by buildit-parity-completion (spec id + def). */
function sb(spec, id, name, unlockLevel, cost, buildSeconds, bonusType, bonusValue, radius, extra = {}) {
	return {
		spec,
		def: {
			id,
			name,
			unlockLevel,
			cost,
			buildSeconds,
			bonusType,
			bonusValue,
			radius,
			...extra
		}
	};
}
var wc = (id) => WORSHIP_CATEGORIES.find((c) => c.id === id).icon;
var EXTRA_SPEC_ROWS = [
	sb("parks", "spec_playground", "Playground", 3, 500, 180, "happiness", 2, 7),
	sb("parks", "spec_city_square", "City Square", 7, 1800, 600, "happiness", 4, 9),
	sb("parks", "spec_botanic_garden", "Botanic Garden", 11, 3500, 1200, "happiness", 5, 11),
	sb("parks", "spec_zen_park", "Zen Park", 15, 6e3, 2400, "happiness", 7, 12),
	sb("education", "spec_primary_academy", "Primary Academy", 9, 2200, 900, "happiness", 3, 10),
	sb("education", "spec_art_school", "Art School", 12, 3800, 1800, "happiness", 4, 12),
	sb("education", "spec_science_museum", "Science Museum", 15, 5500, 2700, "taxMultiplier", .04, 14),
	sb("education", "spec_research_lab", "Research Lab", 19, 9e3, 4500, "taxMultiplier", .06, 16),
	sb("entertainment", "spec_arcade", "Arcade", 11, 2600, 900, "happiness", 3, 10),
	sb("entertainment", "spec_theater", "Theater", 13, 4500, 1800, "happiness", 5, 13),
	sb("entertainment", "spec_amusement_park", "Amusement Park", 17, 9e3, 3600, "taxMultiplier", .06, 16),
	sb("entertainment", "spec_concert_hall", "Concert Hall", 20, 15e3, 6e3, "populationCapacity", 250, 0),
	sb("gambling", "spec_lottery_kiosk", "Lottery Kiosk", 18, 6e3, 1800, "taxMultiplier", .02, 10),
	sb("gambling", "spec_card_club", "Card Club", 19, 1e4, 3600, "taxMultiplier", .04, 14),
	sb("gambling", "spec_racetrack", "Racetrack", 21, 18e3, 5400, "taxMultiplier", .06, 18),
	sb("gambling", "spec_slot_hall", "Slot Hall", 22, 24e3, 7200, "taxMultiplier", .08, 18),
	sb("gambling", "spec_grand_casino", "Grand Casino", 24, 4e4, 10800, "taxMultiplier", .12, 22),
	sb("landmarks", "spec_clock_tower", "Clock Tower", 11, 5e3, 2400, "happiness", 5, 14),
	sb("landmarks", "spec_obelisk", "Obelisk", 15, 12e3, 5400, "happiness", 6, 16),
	sb("landmarks", "spec_grand_arch", "Grand Arch", 20, 22e3, 8100, "populationCapacity", 350, 0),
	sb("landmarks", "spec_sky_tower", "Sky Tower", 24, 4e4, 12600, "populationCapacity", 600, 0),
	sb("transportation", "spec_taxi_stand", "Taxi Stand", 8, 1500, 600, "happiness", 1, 10, { trafficReduction: .1 }),
	sb("transportation", "spec_tram_stop", "Tram Stop", 12, 4e3, 1800, "happiness", 2, 14, { trafficReduction: .25 }),
	sb("transportation", "spec_rail_station", "Rail Station", 18, 14e3, 5400, "happiness", 3, 20, { trafficReduction: .45 }),
	sb("transportation", "spec_air_terminal", "Air Terminal", 23, 28e3, 9e3, "taxMultiplier", .08, 22, { trafficReduction: .3 }),
	...WORSHIP_CATEGORIES.flatMap((c, i) => [sb("worship", `spec_${c.id}_shrine`, `${c.name} Shrine`, 6 + i, 1500 + i * 200, 600, "happiness", 2 + i % 3, 8, {
		worshipCategory: c.id,
		icon: wc(c.id)
	}), sb("worship", `spec_${c.id}_temple`, `Grand ${c.name}`, 12 + i, 6e3 + i * 500, 2400, "happiness", 5 + i % 3, 13, {
		worshipCategory: c.id,
		icon: wc(c.id)
	})]),
	...HOT_SPOT_ROSTER.map((h) => sb(h.specialization, h.id, h.name, 1, 0, 1200, "taxMultiplier", .02, 10, {
		icon: "🔥",
		nativeRegion: h.nativeRegion,
		maxLevel: 10,
		width: h.width,
		height: h.height,
		hotSpot: true,
		regionalCost: h.initialCostRegional
	})),
	sb("hot_spots", "spec_hot_forest_cafe", "Canopy Cafe", 10, 3e3, 1200, "taxMultiplier", .03, 10, {
		icon: "🍃",
		nativeRegion: "green_valley",
		maxLevel: 10,
		retired: true
	}),
	sb("hot_spots", "spec_hot_desert_bazaar", "Mesa Bazaar", 13, 5e3, 1800, "taxMultiplier", .05, 12, {
		icon: "🏜️",
		nativeRegion: "cactus_canyon",
		maxLevel: 10,
		retired: true
	}),
	sb("hot_spots", "spec_hot_industrial_pier", "Harbor Pier Market", 16, 8e3, 3e3, "happiness", 5, 12, {
		icon: "⚓",
		nativeRegion: "limestone_cliffs",
		maxLevel: 10,
		retired: true
	}),
	sb("hot_spots", "spec_hot_tundra_lodge", "Aurora Lodge", 19, 12e3, 4500, "happiness", 7, 13, {
		icon: "🏔️",
		nativeRegion: "frosty_fjords",
		maxLevel: 10,
		retired: true
	}),
	sb("hot_spots", "spec_hot_island_resort", "Lagoon Resort", 22, 18e3, 6e3, "populationCapacity", 450, 0, {
		icon: "🌴",
		nativeRegion: "sunny_isles",
		maxLevel: 10,
		retired: true
	}),
	sb("hot_spots", "spec_food_court", "Food Court", 10, 3e3, 1200, "taxMultiplier", .03, 10, {
		icon: "🍜",
		retired: true
	}),
	sb("hot_spots", "spec_night_market", "Night Market", 14, 5e3, 1800, "taxMultiplier", .05, 12, {
		icon: "🏮",
		retired: true
	}),
	sb("hot_spots", "spec_beach_club", "Beach Club", 13, 4500, 1800, "happiness", 4, 11, {
		icon: "🏖️",
		retired: true
	}),
	sb("hot_spots", "spec_rooftop_lounge", "Rooftop Lounge", 17, 8e3, 3e3, "happiness", 6, 13, {
		icon: "🍸",
		retired: true
	}),
	sb("hot_spots", "spec_tech_hub", "Tech Hub", 19, 12e3, 4500, "populationCapacity", 300, 0, {
		icon: "💡",
		retired: true
	}),
	sb("hot_spots", "spec_skyline_lofts", "Skyline Lofts", 21, 18e3, 6e3, "populationCapacity", 450, 0, {
		icon: "🏙️",
		retired: true
	})
];
var EXTRA_SPEC_BUILDINGS = EXTRA_SPEC_ROWS.map(({ def }) => {
	const fp = def;
	return {
		id: def.id,
		name: def.name,
		category: "park",
		width: fp.width ?? 2,
		height: fp.height ?? 2,
		cost: { coins: def.cost },
		buildSeconds: def.buildSeconds,
		unlockLevel: def.unlockLevel,
		...def.retired ? { retired: true } : {}
	};
});
/** Footprint, cost and happiness radius for each Design_Challenge reward building. */
var DESIGN_REWARD_STATS = {
	deco_mosaic_bench: {
		w: 2,
		h: 2,
		coins: 200,
		secs: 60
	},
	deco_wind_chimes: {
		w: 2,
		h: 2,
		coins: 350,
		secs: 90
	},
	deco_koi_pond: {
		w: 2,
		h: 2,
		coins: 600,
		secs: 150
	},
	bp_lantern_arch: {
		w: 2,
		h: 2,
		coins: 500,
		secs: 120,
		radius: 6
	},
	bp_terrace_garden: {
		w: 4,
		h: 4,
		coins: 1500,
		secs: 360,
		radius: 9
	},
	bp_glass_pavilion: {
		w: 4,
		h: 4,
		coins: 3e3,
		secs: 600,
		radius: 12
	}
};
/** deco_* decorative buildings and bp_* Blueprint designs granted by the Design_Challenge reward track. */
var DESIGN_REWARD_BUILDINGS = REWARD_TRACK.map((r) => {
	const id = r.kind === "blueprint" ? r.designId : r.buildingId;
	const s = DESIGN_REWARD_STATS[id];
	return {
		id,
		name: r.name.replace(/^Blueprint: /, ""),
		category: "park",
		width: s.w,
		height: s.h,
		cost: { coins: s.coins },
		buildSeconds: s.secs,
		unlockLevel: 1,
		designReward: true,
		...s.radius ? { service: {
			kind: "plaza",
			radius: s.radius
		} } : {}
	};
});
/** Raw_Factory rows: [building id, name, raw material, unlock level, cost in Simoleons]. */
var NEW_FACTORY_ROWS = [
	[
		"clay_factory",
		"Clay Factory",
		"clay",
		3,
		500
	],
	[
		"sand_factory",
		"Sand Factory",
		"sand",
		5,
		600
	],
	[
		"cotton_factory",
		"Cotton Factory",
		"cotton",
		7,
		800
	],
	[
		"copper_factory",
		"Copper Factory",
		"copper",
		8,
		1e3
	],
	[
		"rubber_factory",
		"Rubber Factory",
		"rubber",
		10,
		1300
	],
	[
		"grain_factory",
		"Grain Factory",
		"grain",
		12,
		1600
	],
	[
		"sugar_factory",
		"Sugar Factory",
		"sugar",
		14,
		1900
	],
	[
		"salt_factory",
		"Salt Factory",
		"salt",
		16,
		2200
	],
	[
		"resin_factory",
		"Resin Factory",
		"resin",
		18,
		2600
	],
	[
		"silica_factory",
		"Silica Factory",
		"silica",
		20,
		3e3
	],
	[
		"fiber_factory",
		"Fiber Factory",
		"fiber",
		22,
		3400
	],
	[
		"dye_factory",
		"Dye Factory",
		"dye",
		24,
		3800
	]
];
/** Commercial crafting shop rows with their recipes (see ITEM_RECIPES). */
var NEW_SHOP_ROWS = [
	{
		id: "pottery_studio",
		name: "Pottery Studio",
		unlockLevel: 8,
		coins: 1200,
		buildSeconds: 240,
		slots: 3,
		recipes: [[
			"pottery",
			{ clay: 2 },
			1,
			120,
			8
		], [
			"ceramic_tiles",
			{
				clay: 2,
				minerals: 1
			},
			2,
			240,
			10
		]]
	},
	{
		id: "glassworks",
		name: "Glassworks",
		unlockLevel: 9,
		coins: 1500,
		buildSeconds: 270,
		slots: 3,
		recipes: [[
			"bottles",
			{ sand: 2 },
			2,
			150,
			9
		], [
			"lenses",
			{
				silica: 1,
				glass: 1
			},
			1,
			300,
			22
		]]
	},
	{
		id: "textile_shop",
		name: "Textile Shop",
		unlockLevel: 10,
		coins: 1800,
		buildSeconds: 300,
		slots: 3,
		recipes: [[
			"fabric",
			{ cotton: 2 },
			1,
			180,
			10
		], [
			"rope",
			{ fiber: 2 },
			1,
			150,
			23
		]]
	},
	{
		id: "wire_shop",
		name: "Wire Works",
		unlockLevel: 11,
		coins: 2e3,
		buildSeconds: 300,
		slots: 3,
		recipes: [[
			"copper_wire",
			{ copper: 1 },
			2,
			150,
			11
		], [
			"cable",
			{
				copper_wire: 2,
				rubber: 1
			},
			1,
			300,
			12
		]]
	},
	{
		id: "tire_shop",
		name: "Tire Shop",
		unlockLevel: 12,
		coins: 2200,
		buildSeconds: 330,
		slots: 3,
		recipes: [[
			"tires",
			{
				rubber: 2,
				metal: 1
			},
			1,
			300,
			12
		]]
	},
	{
		id: "tailor",
		name: "Tailor",
		unlockLevel: 13,
		coins: 2500,
		buildSeconds: 360,
		slots: 3,
		recipes: [[
			"shirt",
			{ fabric: 2 },
			1,
			300,
			13
		], [
			"jacket",
			{
				fabric: 2,
				plastic: 1,
				dye: 1
			},
			1,
			600,
			25
		]]
	},
	{
		id: "pasta_house",
		name: "Pasta House",
		unlockLevel: 14,
		coins: 2600,
		buildSeconds: 360,
		slots: 3,
		recipes: [[
			"pasta",
			{ grain: 2 },
			1,
			240,
			14
		]]
	},
	{
		id: "garden_center",
		name: "Garden Center",
		unlockLevel: 15,
		coins: 2800,
		buildSeconds: 390,
		slots: 3,
		recipes: [[
			"fertilizer",
			{
				chemicals: 1,
				seeds: 1
			},
			2,
			240,
			15
		], [
			"flower_pot",
			{
				pottery: 1,
				seeds: 1
			},
			1,
			240,
			15
		]]
	},
	{
		id: "candy_shop",
		name: "Candy Shop",
		unlockLevel: 16,
		coins: 3e3,
		buildSeconds: 390,
		slots: 3,
		recipes: [[
			"candy",
			{ sugar: 2 },
			2,
			180,
			16
		]]
	},
	{
		id: "soap_shop",
		name: "Soap Shop",
		unlockLevel: 17,
		coins: 3200,
		buildSeconds: 420,
		slots: 3,
		recipes: [[
			"soap",
			{
				salt: 1,
				chemicals: 1
			},
			2,
			240,
			17
		]]
	},
	{
		id: "deli",
		name: "Deli",
		unlockLevel: 18,
		coins: 3400,
		buildSeconds: 420,
		slots: 3,
		recipes: [[
			"jam",
			{
				sugar: 1,
				vegetables: 1
			},
			1,
			240,
			18
		], [
			"soup",
			{
				vegetables: 2,
				salt: 1
			},
			1,
			300,
			18
		]]
	},
	{
		id: "sports_store",
		name: "Sports Store",
		unlockLevel: 19,
		coins: 3600,
		buildSeconds: 450,
		slots: 3,
		recipes: [[
			"ball",
			{
				rubber: 1,
				fabric: 1
			},
			1,
			300,
			19
		]]
	},
	{
		id: "appliance_store",
		name: "Appliance Store",
		unlockLevel: 21,
		coins: 4e3,
		buildSeconds: 480,
		slots: 3,
		recipes: [[
			"toaster",
			{
				metal: 2,
				cable: 1
			},
			1,
			480,
			21
		]]
	},
	{
		id: "lighting_store",
		name: "Lighting Store",
		unlockLevel: 22,
		coins: 4300,
		buildSeconds: 510,
		slots: 3,
		recipes: [[
			"lamp",
			{
				glass: 1,
				cable: 1
			},
			1,
			360,
			22
		]]
	},
	{
		id: "pharmacy",
		name: "Pharmacy",
		unlockLevel: 23,
		coins: 4600,
		buildSeconds: 540,
		slots: 3,
		recipes: [[
			"varnish",
			{
				resin: 2,
				chemicals: 1
			},
			1,
			300,
			20
		], [
			"medicine",
			{
				chemicals: 2,
				sugar: 1
			},
			1,
			420,
			23
		]]
	},
	{
		id: "bookshop",
		name: "Bookshop",
		unlockLevel: 24,
		coins: 5e3,
		buildSeconds: 540,
		slots: 3,
		recipes: [[
			"paper",
			{ fiber: 2 },
			2,
			240,
			24
		], [
			"book",
			{
				paper: 3,
				dye: 1
			},
			1,
			420,
			26
		]]
	},
	{
		id: "paint_shop",
		name: "Paint Shop",
		unlockLevel: 26,
		coins: 5500,
		buildSeconds: 570,
		slots: 3,
		recipes: [[
			"paint",
			{
				dye: 1,
				resin: 1
			},
			1,
			300,
			26
		]]
	},
	{
		id: "toy_store",
		name: "Toy Store",
		unlockLevel: 27,
		coins: 6e3,
		buildSeconds: 600,
		slots: 3,
		recipes: [[
			"toy_blocks",
			{
				wood: 1,
				paint: 1
			},
			1,
			300,
			27
		], [
			"toy_car",
			{
				plastic: 2,
				tires: 1
			},
			1,
			420,
			27
		]]
	},
	{
		id: "jewelry_store",
		name: "Jewelry Store",
		unlockLevel: 28,
		coins: 6500,
		buildSeconds: 630,
		slots: 3,
		recipes: [[
			"necklace",
			{
				copper: 1,
				glass: 1
			},
			1,
			420,
			28
		]]
	},
	{
		id: "tool_depot",
		name: "Tool Depot",
		unlockLevel: 30,
		coins: 7e3,
		buildSeconds: 660,
		slots: 3,
		recipes: [[
			"drill",
			{
				tools: 1,
				circuit: 1
			},
			1,
			480,
			30
		]]
	}
];
var BUILDINGS = [
	{
		id: "dirt_road",
		name: "Dirt Road",
		category: "road",
		width: 2,
		height: 2,
		cost: { coins: 5 },
		buildSeconds: 0,
		unlockLevel: 1
	},
	{
		id: "street",
		name: "Street",
		category: "road",
		width: 2,
		height: 2,
		cost: { coins: 10 },
		buildSeconds: 0,
		unlockLevel: 1
	},
	{
		id: "roundabout",
		name: "Roundabout",
		category: "road",
		width: 4,
		height: 4,
		cost: { coins: 80 },
		buildSeconds: 0,
		unlockLevel: 4
	},
	{
		id: "avenue",
		name: "Avenue",
		category: "road",
		width: 2,
		height: 2,
		cost: { coins: 30 },
		buildSeconds: 0,
		unlockLevel: 6
	},
	{
		id: "highway",
		name: "Highway",
		category: "road",
		width: 2,
		height: 2,
		cost: { coins: 80 },
		buildSeconds: 0,
		unlockLevel: 14
	},
	{
		id: "residential_zone",
		name: "Residential Zone",
		category: "housing",
		width: 2,
		height: 2,
		cost: {},
		buildSeconds: 0,
		unlockLevel: 1
	},
	{
		id: "old_town_house",
		name: "Old Town House",
		category: "housing",
		width: 2,
		height: 2,
		cost: {},
		buildSeconds: 0,
		unlockLevel: 6
	},
	{
		id: "latin_america_zone",
		name: "Latin America Zone",
		category: "housing",
		width: 2,
		height: 2,
		cost: {},
		buildSeconds: 0,
		unlockLevel: 6
	},
	{
		id: "kyoto_house",
		name: "Kyoto House",
		category: "housing",
		width: 2,
		height: 2,
		cost: {},
		buildSeconds: 0,
		unlockLevel: 6
	},
	{
		id: "florentine_zone",
		name: "Florentine Zone",
		category: "housing",
		width: 2,
		height: 2,
		cost: {},
		buildSeconds: 0,
		unlockLevel: 6
	},
	{
		id: "art_nouveau_zone",
		name: "Art Nouveau Zone",
		category: "housing",
		width: 2,
		height: 2,
		cost: {},
		buildSeconds: 0,
		unlockLevel: 6
	},
	...[
		"parisian_zone",
		"london_town_zone",
		"tokyo_town_zone",
		"omega_zone",
		"green_valley_zone",
		"cactus_canyon_zone",
		"sunny_isles_zone",
		"frosty_fjords_zone",
		"limestone_cliffs_zone"
	].map((id) => {
		const d = RESIDENTIAL_DEFINITIONS[id];
		return {
			id,
			name: d.name,
			category: "housing",
			width: 2,
			height: 2,
			cost: {},
			buildSeconds: 0,
			unlockLevel: d.unlockLevel,
			unlockCondition: d.unlockCondition
		};
	}),
	{
		id: "cottage",
		name: "Cottage",
		category: "housing",
		width: 2,
		height: 2,
		cost: { coins: 100 },
		buildSeconds: 60,
		unlockLevel: 1,
		retired: true
	},
	{
		id: "small_house",
		name: "Small House",
		category: "housing",
		width: 2,
		height: 2,
		cost: {
			coins: 250,
			planks: 10
		},
		buildSeconds: 180,
		unlockLevel: 2,
		retired: true
	},
	{
		id: "townhouse",
		name: "Townhouse Row",
		category: "housing",
		width: 4,
		height: 2,
		cost: {
			coins: 600,
			planks: 20,
			bricks: 10
		},
		buildSeconds: 600,
		unlockLevel: 4,
		retired: true
	},
	{
		id: "apartment_block",
		name: "Apartment Block",
		category: "housing",
		width: 4,
		height: 4,
		cost: {
			coins: 1500,
			bricks: 30,
			metal: 20
		},
		buildSeconds: 1800,
		unlockLevel: 6,
		retired: true
	},
	{
		id: "highrise",
		name: "Highrise",
		category: "housing",
		width: 4,
		height: 4,
		cost: {
			coins: 3500,
			bricks: 60,
			metal: 40
		},
		buildSeconds: 3600,
		unlockLevel: 9,
		retired: true
	},
	{
		id: "farm",
		name: "Farm",
		category: "resource",
		width: 4,
		height: 4,
		cost: { coins: 150 },
		buildSeconds: 120,
		unlockLevel: 1,
		produces: {
			resource: "food",
			perHour: 12,
			bufferSize: 24
		},
		needs: { water: 1 },
		jobs: 4,
		retired: true
	},
	{
		id: "forestry_camp",
		name: "Forestry Camp",
		category: "resource",
		width: 4,
		height: 4,
		cost: { coins: 200 },
		buildSeconds: 180,
		unlockLevel: 1,
		produces: {
			resource: "timber",
			perHour: 10,
			bufferSize: 20
		},
		jobs: 5,
		retired: true
	},
	{
		id: "quarry",
		name: "Quarry",
		category: "resource",
		width: 4,
		height: 4,
		cost: {
			coins: 400,
			planks: 20
		},
		buildSeconds: 300,
		unlockLevel: 3,
		produces: {
			resource: "stone",
			perHour: 8,
			bufferSize: 16
		},
		needs: { power: 1 },
		jobs: 5,
		retired: true
	},
	{
		id: "iron_mine",
		name: "Iron Mine",
		category: "resource",
		width: 4,
		height: 4,
		cost: {
			coins: 800,
			planks: 30
		},
		buildSeconds: 420,
		unlockLevel: 5,
		produces: {
			resource: "metal",
			perHour: 6,
			bufferSize: 12
		},
		needs: { power: 1 },
		jobs: 6,
		retired: true
	},
	...[
		[
			"metal_factory",
			"Metal Factory",
			1,
			300
		],
		[
			"wood_factory",
			"Wood Factory",
			1,
			300
		],
		[
			"plastic_factory",
			"Plastic Factory",
			3,
			600
		],
		[
			"seed_factory",
			"Seed Factory",
			4,
			800
		],
		[
			"mineral_factory",
			"Mineral Factory",
			6,
			1200
		],
		[
			"chemical_factory",
			"Chemical Factory",
			9,
			2e3
		]
	].map(([id, name, unlockLevel, coins]) => ({
		id,
		name,
		category: "industry",
		width: 4,
		height: 4,
		cost: { coins },
		buildSeconds: 60,
		unlockLevel,
		jobs: 4,
		retired: true
	})),
	...FACTORY_BUILDINGS.map((fb) => ({
		id: fb.id,
		name: fb.name,
		category: "industry",
		width: fb.footprint?.width ?? 4,
		height: fb.footprint?.height ?? 4,
		cost: fb.priceSimoleons > 0 ? { coins: fb.priceSimoleons } : {},
		buildSeconds: 60,
		unlockLevel: fb.unlock.type === "city_level" ? fb.unlock.level : fb.regionId === "capital" ? 1 : 25,
		...fb.unlock.type === "population" ? { unlockPopulation: fb.unlock.threshold } : {},
		...fb.unlock.type === "region_owned" ? { unlockCondition: fb.unlock } : {},
		jobs: fb.productionSlots
	})),
	{
		id: "lumber_mill",
		name: "Lumber Mill",
		category: "industry",
		width: 4,
		height: 4,
		cost: { coins: 500 },
		buildSeconds: 480,
		unlockLevel: 3,
		recipe: {
			inputs: { timber: 6 },
			outputs: { planks: 5 },
			durationSeconds: 1200,
			jobSlots: 2
		},
		autoRun: false,
		jobs: 6,
		retired: true
	},
	{
		id: "brickworks",
		name: "Brickworks",
		category: "industry",
		width: 4,
		height: 4,
		cost: {
			coins: 800,
			planks: 20
		},
		buildSeconds: 720,
		unlockLevel: 5,
		recipe: {
			inputs: { stone: 6 },
			outputs: { bricks: 5 },
			durationSeconds: 1800,
			jobSlots: 2
		},
		autoRun: false,
		jobs: 8,
		retired: true
	},
	{
		id: "factory",
		name: "Goods Factory",
		category: "industry",
		width: 6,
		height: 4,
		cost: {
			coins: 1500,
			planks: 40,
			metal: 20
		},
		buildSeconds: 900,
		unlockLevel: 7,
		recipe: {
			inputs: {
				planks: 4,
				metal: 2
			},
			outputs: { goods: 8 },
			durationSeconds: 1200,
			jobSlots: 2
		},
		autoRun: false,
		jobs: 10,
		retired: true
	},
	{
		id: "general_store",
		name: "General Store",
		category: "commercial",
		width: 2,
		height: 2,
		cost: { coins: 300 },
		buildSeconds: 240,
		unlockLevel: 2,
		jobs: 6,
		taxBonus: .02,
		sells: {
			resources: ["goods"],
			pricePerUnit: 3,
			maxPerHour: 6,
			customerRadius: 8,
			consumptionPerHour: { goods: .03 }
		}
	},
	{
		id: "grocery",
		name: "Grocery",
		category: "commercial",
		width: 4,
		height: 2,
		cost: {
			coins: 500,
			planks: 10
		},
		buildSeconds: 300,
		unlockLevel: 3,
		jobs: 6,
		sells: {
			resources: ["food"],
			pricePerUnit: 2,
			maxPerHour: 10,
			customerRadius: 8,
			consumptionPerHour: { food: .05 }
		}
	},
	{
		id: "cafe",
		name: "Café",
		category: "commercial",
		width: 2,
		height: 2,
		cost: { coins: 400 },
		buildSeconds: 240,
		unlockLevel: 4,
		jobs: 4,
		service: {
			kind: "cafe",
			radius: 5
		}
	},
	{
		id: "market_square",
		name: "Market Square",
		category: "commercial",
		width: 4,
		height: 4,
		cost: {
			coins: 1100,
			planks: 20
		},
		buildSeconds: 480,
		unlockLevel: 5,
		jobs: 8,
		sells: {
			resources: ["goods", "food"],
			pricePerUnit: 3,
			maxPerHour: 12,
			customerRadius: 10,
			consumptionPerHour: {
				goods: .03,
				food: .05
			}
		}
	},
	{
		id: "bank",
		name: "Bank",
		category: "commercial",
		width: 4,
		height: 2,
		cost: {
			coins: 1200,
			bricks: 20
		},
		buildSeconds: 600,
		unlockLevel: 8,
		jobs: 8,
		taxBonus: .1
	},
	{
		id: "mall",
		name: "Mall",
		category: "commercial",
		width: 6,
		height: 4,
		cost: {
			coins: 3e3,
			bricks: 50,
			metal: 30
		},
		buildSeconds: 1200,
		unlockLevel: 11,
		jobs: 20,
		sells: {
			resources: ["goods"],
			pricePerUnit: 4,
			maxPerHour: 40,
			customerRadius: 14,
			consumptionPerHour: { goods: .03 }
		}
	},
	...COMMERCIAL_BUILDINGS.map((cb) => ({
		id: cb.id,
		name: cb.name,
		category: "commercial",
		width: cb.footprint?.width ?? 2,
		height: cb.footprint?.height ?? 2,
		cost: { coins: cb.priceSimoleons },
		buildSeconds: 120,
		unlockLevel: cb.unlockLevel,
		...cb.regionId !== "capital" ? { unlockCondition: {
			type: "region_owned",
			regionId: cb.regionId
		} } : {},
		jobs: 4
	})),
	...OFFICIAL_REGIONS.map((r) => ({
		id: `${r.id}_export_hq`,
		name: `${r.name} Export HQ`,
		category: "commercial",
		width: 3,
		height: 2,
		cost: { coins: 5e3 },
		buildSeconds: 300,
		unlockLevel: 1,
		unlockCondition: {
			type: "region_owned",
			regionId: r.id
		},
		jobs: 2
	})),
	...[[
		"bakery",
		"Bakery",
		11,
		1800,
		300
	], [
		"electronics_store",
		"Electronics Store",
		13,
		3e3,
		420
	]].map(([id, name, unlockLevel, coins, buildSeconds]) => ({
		id,
		name,
		category: "commercial",
		width: 2,
		height: 2,
		cost: { coins },
		buildSeconds,
		unlockLevel,
		jobs: 4,
		retired: true
	})),
	...NEW_FACTORY_ROWS.map(([id, name, , unlockLevel, coins]) => ({
		id,
		name,
		category: "industry",
		width: 4,
		height: 4,
		cost: { coins },
		buildSeconds: 60 + unlockLevel * 10,
		unlockLevel,
		jobs: 4,
		retired: true
	})),
	...NEW_SHOP_ROWS.map((s) => ({
		id: s.id,
		name: s.name,
		category: "commercial",
		width: 2,
		height: 2,
		cost: { coins: s.coins },
		buildSeconds: s.buildSeconds,
		unlockLevel: s.unlockLevel,
		jobs: 4,
		retired: true
	})),
	{
		id: "trade_depot",
		name: "Trade Depot",
		category: "commercial",
		width: 4,
		height: 2,
		cost: { coins: 1500 },
		buildSeconds: 300,
		unlockLevel: 1,
		unlockPopulation: 8e3,
		jobs: 6
	},
	{
		id: "global_trade_hq",
		name: "Global Trade HQ",
		category: "commercial",
		width: 4,
		height: 4,
		cost: { coins: 4e3 },
		buildSeconds: 900,
		unlockLevel: 1,
		unlockPopulation: 1e4,
		jobs: 10
	},
	{
		id: "cargo_dock",
		name: "Cargo Dock",
		category: "commercial",
		width: 4,
		height: 2,
		cost: { coins: 2500 },
		buildSeconds: 600,
		unlockLevel: 8,
		jobs: 6,
		retired: true
	},
	{
		id: "wind_turbine",
		name: "Wind Turbine",
		category: "utility",
		width: 2,
		height: 2,
		cost: { coins: 400 },
		buildSeconds: 180,
		unlockLevel: 2,
		provides: {
			power: 6,
			range: 12
		},
		jobs: 1
	},
	{
		id: "power_plant",
		name: "Coal Plant",
		category: "utility",
		width: 4,
		height: 4,
		cost: { coins: 1e3 },
		buildSeconds: 600,
		unlockLevel: 2,
		provides: {
			power: 40,
			range: 18
		},
		pollution: 2,
		jobs: 4
	},
	{
		id: "solar_farm",
		name: "Solar Farm",
		category: "utility",
		width: 4,
		height: 4,
		cost: {
			coins: 1200,
			planks: 20
		},
		buildSeconds: 600,
		unlockLevel: 6,
		provides: {
			power: 16,
			range: 16
		},
		jobs: 2
	},
	{
		id: "water_tower",
		name: "Water Tower",
		category: "utility",
		width: 2,
		height: 2,
		cost: { coins: 500 },
		buildSeconds: 300,
		unlockLevel: 2,
		provides: {
			water: 12,
			range: 12
		}
	},
	{
		id: "water_pump",
		name: "Pump Station",
		category: "utility",
		width: 4,
		height: 2,
		cost: {
			coins: 900,
			planks: 20
		},
		buildSeconds: 420,
		unlockLevel: 5,
		provides: {
			water: 30,
			range: 20
		},
		needs: { power: 1 },
		jobs: 4
	},
	{
		id: "sewage_outlet",
		name: "Sewage Outlet",
		category: "utility",
		width: 2,
		height: 2,
		cost: { coins: 600 },
		buildSeconds: 300,
		unlockLevel: 3,
		service: {
			kind: "sewage",
			radius: 14,
			capacity: 40
		},
		pollution: 1,
		jobs: 2
	},
	{
		id: "sewage_plant",
		name: "Sewage Treatment Plant",
		category: "utility",
		width: 4,
		height: 4,
		cost: { coins: 2e3 },
		buildSeconds: 900,
		unlockLevel: 9,
		service: {
			kind: "sewage",
			radius: 22,
			capacity: 160
		},
		jobs: 6
	},
	{
		id: "garbage_dump",
		name: "Garbage Dump",
		category: "utility",
		width: 2,
		height: 2,
		cost: { coins: 700 },
		buildSeconds: 300,
		unlockLevel: 3,
		service: {
			kind: "garbage",
			radius: 14,
			capacity: 40
		},
		pollution: 1,
		jobs: 2
	},
	{
		id: "recycling_center",
		name: "Recycling Center",
		category: "utility",
		width: 4,
		height: 4,
		cost: { coins: 2200 },
		buildSeconds: 900,
		unlockLevel: 10,
		service: {
			kind: "garbage",
			radius: 22,
			capacity: 160
		},
		jobs: 6
	},
	{
		id: "septic_tank",
		name: "Septic Tank",
		category: "utility",
		width: 2,
		height: 2,
		cost: { coins: 300 },
		buildSeconds: 120,
		unlockLevel: 2,
		service: {
			kind: "sewage",
			radius: 8,
			capacity: 12
		},
		jobs: 1
	},
	{
		id: "compost_site",
		name: "Compost Site",
		category: "utility",
		width: 2,
		height: 2,
		cost: { coins: 350 },
		buildSeconds: 120,
		unlockLevel: 2,
		service: {
			kind: "garbage",
			radius: 8,
			capacity: 12
		},
		jobs: 1
	},
	{
		id: "water_works",
		name: "Water Works",
		category: "utility",
		width: 4,
		height: 4,
		cost: { coins: 2400 },
		buildSeconds: 900,
		unlockLevel: 11,
		provides: {
			water: 90,
			range: 28
		},
		jobs: 6
	},
	{
		id: "bus_stop",
		name: "Bus Stop",
		category: "service",
		width: 2,
		height: 2,
		cost: { coins: 500 },
		buildSeconds: 180,
		unlockLevel: 4,
		service: {
			kind: "transport",
			radius: 10,
			capacity: 30
		},
		jobs: 2
	},
	{
		id: "streetcar_stop",
		name: "Streetcar Stop",
		category: "service",
		width: 2,
		height: 2,
		cost: { coins: 800 },
		buildSeconds: 120,
		unlockLevel: 8
	},
	{
		id: "streetcar_track",
		name: "Streetcar Line",
		category: "service",
		width: 2,
		height: 2,
		cost: { coins: 60 },
		buildSeconds: 0,
		unlockLevel: 8
	},
	{
		id: "train_track",
		name: "Train Track",
		category: "service",
		width: 2,
		height: 2,
		cost: { coins: 100 },
		buildSeconds: 0,
		unlockLevel: 12
	},
	{
		id: "train_station",
		name: "Train Station",
		category: "service",
		width: 4,
		height: 2,
		cost: { coins: 3e3 },
		buildSeconds: 1200,
		unlockLevel: 12,
		service: {
			kind: "transport",
			radius: 22,
			capacity: 150
		},
		jobs: 10
	},
	{
		id: "fire_station",
		name: "Fire Station",
		category: "service",
		width: 4,
		height: 2,
		cost: { coins: 900 },
		buildSeconds: 600,
		unlockLevel: 5,
		service: {
			kind: "fire",
			radius: 14,
			capacity: 30
		},
		jobs: 8
	},
	{
		id: "police_station",
		name: "Police Station",
		category: "service",
		width: 4,
		height: 2,
		cost: {
			coins: 1200,
			bricks: 10
		},
		buildSeconds: 600,
		unlockLevel: 6,
		service: {
			kind: "police",
			radius: 14,
			capacity: 30
		},
		jobs: 8
	},
	{
		id: "clinic",
		name: "Clinic",
		category: "service",
		width: 4,
		height: 4,
		cost: {
			coins: 1e3,
			bricks: 20
		},
		buildSeconds: 600,
		unlockLevel: 7,
		service: {
			kind: "clinic",
			radius: 16,
			capacity: 40
		},
		jobs: 8
	},
	{
		id: "school",
		name: "School",
		category: "service",
		width: 4,
		height: 4,
		cost: {
			coins: 1500,
			bricks: 30,
			planks: 10
		},
		buildSeconds: 900,
		unlockLevel: 8,
		service: {
			kind: "school",
			radius: 16,
			capacity: 40
		},
		jobs: 10
	},
	{
		id: "fire_post",
		name: "Fire Post",
		category: "service",
		width: 2,
		height: 2,
		cost: { coins: 450 },
		buildSeconds: 240,
		unlockLevel: 3,
		service: {
			kind: "fire",
			radius: 8,
			capacity: 12
		},
		jobs: 3
	},
	{
		id: "fire_hq",
		name: "Fire Headquarters",
		category: "service",
		width: 4,
		height: 4,
		cost: { coins: 2600 },
		buildSeconds: 1200,
		unlockLevel: 10,
		service: {
			kind: "fire",
			radius: 20,
			capacity: 120
		},
		jobs: 16
	},
	{
		id: "police_kiosk",
		name: "Police Kiosk",
		category: "service",
		width: 2,
		height: 2,
		cost: { coins: 500 },
		buildSeconds: 240,
		unlockLevel: 3,
		service: {
			kind: "police",
			radius: 8,
			capacity: 12
		},
		jobs: 3
	},
	{
		id: "police_hq",
		name: "Police Headquarters",
		category: "service",
		width: 4,
		height: 4,
		cost: { coins: 3e3 },
		buildSeconds: 1200,
		unlockLevel: 11,
		service: {
			kind: "police",
			radius: 20,
			capacity: 120
		},
		jobs: 16
	},
	{
		id: "first_aid_post",
		name: "First Aid Post",
		category: "service",
		width: 2,
		height: 2,
		cost: { coins: 450 },
		buildSeconds: 240,
		unlockLevel: 3,
		service: {
			kind: "clinic",
			radius: 10,
			capacity: 12
		},
		jobs: 3
	},
	{
		id: "hospital",
		name: "Hospital",
		category: "service",
		width: 4,
		height: 4,
		cost: { coins: 3200 },
		buildSeconds: 1500,
		unlockLevel: 11,
		service: {
			kind: "clinic",
			radius: 22,
			capacity: 140
		},
		jobs: 20
	},
	{
		id: "kindergarten",
		name: "Kindergarten",
		category: "service",
		width: 2,
		height: 2,
		cost: { coins: 600 },
		buildSeconds: 300,
		unlockLevel: 4,
		service: {
			kind: "school",
			radius: 10,
			capacity: 12
		},
		jobs: 4
	},
	{
		id: "college",
		name: "College",
		category: "service",
		width: 4,
		height: 4,
		cost: { coins: 3500 },
		buildSeconds: 1500,
		unlockLevel: 12,
		service: {
			kind: "school",
			radius: 22,
			capacity: 140
		},
		jobs: 20
	},
	{
		id: "city_hall",
		name: "City Hall",
		category: "service",
		width: 4,
		height: 4,
		cost: {},
		buildSeconds: 0,
		unlockLevel: 1,
		jobs: 8,
		provides: {
			power: 8,
			water: 8,
			range: 12
		}
	},
	{
		id: "vu_tower",
		name: "Vu Tower",
		category: "service",
		width: 3,
		height: 3,
		cost: { coins: VU_TOWER.cost },
		buildSeconds: 43200,
		unlockLevel: 1,
		unlockPopulation: VU_TOWER.unlockPopulation,
		jobs: 20
	},
	{
		id: "epic_department",
		name: "Department of Epic Projects",
		category: "service",
		width: 2,
		height: 2,
		cost: {},
		buildSeconds: 60,
		unlockLevel: 16,
		maxPerCity: 1,
		jobs: 0
	},
	{
		id: "meteorology_center",
		name: "Meteorology Center",
		category: "service",
		width: 3,
		height: 3,
		cost: {},
		buildSeconds: 1800,
		unlockLevel: 7,
		maxPerCity: 1,
		jobs: 10
	},
	{
		id: "maxis_manor",
		name: "Manor",
		category: "service",
		width: 2,
		height: 2,
		cost: {},
		buildSeconds: 0,
		unlockLevel: 22,
		services: [
			{
				kind: "fire",
				radius: 11,
				capacity: 100
			},
			{
				kind: "police",
				radius: 11,
				capacity: 100
			},
			{
				kind: "clinic",
				radius: 11,
				capacity: 100
			}
		],
		jobs: 0
	},
	{
		id: "control_hub",
		name: "Control Hub",
		category: "service",
		width: 4,
		height: 4,
		cost: { coins: 2e4 },
		buildSeconds: 2400,
		unlockLevel: 30,
		service: {
			kind: "control",
			radius: 20,
			capacity: 60
		},
		needs: { power: 2 },
		jobs: 8
	},
	...[
		[
			"omega_pod",
			"Omega Pod",
			2,
			2,
			12e3,
			600,
			6
		],
		[
			"omega_loft",
			"Omega Loft",
			4,
			2,
			3e4,
			1800,
			14
		],
		[
			"omega_spire",
			"Omega Spire",
			4,
			4,
			8e4,
			3600,
			30
		]
	].map(([id, name, width, height, coins, buildSeconds, need]) => ({
		id,
		name,
		category: "housing",
		width,
		height,
		cost: { coins },
		buildSeconds,
		unlockLevel: 30,
		needs: {
			power: need,
			water: need
		}
	})),
	{
		id: "omega_lab",
		name: "OMEGA Lab",
		category: "service",
		width: 3,
		height: 3,
		cost: { coins: 5e4 },
		buildSeconds: 3600,
		unlockLevel: 30,
		jobs: 8,
		needs: { power: 4 }
	},
	{
		id: "omega_research_center",
		name: "OMEGA Research Center",
		category: "service",
		width: 3,
		height: 3,
		cost: { coins: 6e4 },
		buildSeconds: 3600,
		unlockLevel: 30,
		jobs: 8,
		needs: { power: 4 }
	},
	{
		id: "neomall",
		name: "NeoMall",
		category: "service",
		width: 4,
		height: 3,
		cost: { coins: 8e4 },
		buildSeconds: 3600,
		unlockLevel: 30,
		jobs: 12,
		needs: { power: 6 }
	},
	{
		id: "neobank",
		name: "NeoBank",
		category: "service",
		width: 3,
		height: 3,
		cost: { coins: 7e4 },
		buildSeconds: 3600,
		unlockLevel: 30,
		jobs: 8,
		needs: { power: 4 }
	},
	{
		id: "neostorage",
		name: "NeoStorage",
		category: "storage",
		width: 4,
		height: 4,
		cost: { coins: 6e4 },
		buildSeconds: 3600,
		unlockLevel: 30,
		storageCapacity: 500
	},
	{
		id: "park",
		name: "Pocket Park",
		category: "park",
		width: 2,
		height: 2,
		cost: { coins: 200 },
		buildSeconds: 120,
		unlockLevel: 2,
		service: {
			kind: "park",
			radius: 6
		}
	},
	{
		id: "playground",
		name: "Playground",
		category: "park",
		width: 4,
		height: 2,
		cost: { coins: 350 },
		buildSeconds: 180,
		unlockLevel: 3,
		service: {
			kind: "playground",
			radius: 8
		}
	},
	{
		id: "plaza",
		name: "Plaza with Fountain",
		category: "park",
		width: 4,
		height: 4,
		cost: {
			coins: 1100,
			planks: 20
		},
		buildSeconds: 480,
		unlockLevel: 5,
		service: {
			kind: "plaza",
			radius: 10
		}
	},
	{
		id: "water",
		name: "Pond",
		category: "park",
		width: 4,
		height: 4,
		cost: { coins: 600 },
		buildSeconds: 120,
		unlockLevel: 3
	},
	{
		id: "canal",
		name: "Canal",
		category: "park",
		width: 6,
		height: 2,
		cost: { coins: 400 },
		buildSeconds: 90,
		unlockLevel: 4
	},
	{
		id: "bridge",
		name: "Bridge",
		category: "park",
		width: 4,
		height: 2,
		cost: {
			coins: 700,
			planks: 10
		},
		buildSeconds: 150,
		unlockLevel: 4
	},
	{
		id: "sports_field",
		name: "Sports Field",
		category: "park",
		width: 6,
		height: 4,
		cost: {
			coins: 1400,
			planks: 30
		},
		buildSeconds: 600,
		unlockLevel: 6,
		service: {
			kind: "sports",
			radius: 12
		}
	},
	{
		id: "lake_park",
		name: "Lake Park",
		category: "park",
		width: 6,
		height: 6,
		cost: {
			coins: 2500,
			planks: 40
		},
		buildSeconds: 900,
		unlockLevel: 9,
		service: {
			kind: "lake",
			radius: 14
		}
	},
	{
		id: "warehouse",
		name: "Warehouse",
		category: "storage",
		width: 4,
		height: 4,
		cost: {
			coins: 600,
			planks: 30
		},
		buildSeconds: 480,
		unlockLevel: 3,
		storageCapacity: 100
	},
	{
		id: "spec_flower_garden",
		name: "Flower Garden",
		category: "park",
		width: 2,
		height: 2,
		cost: { coins: 300 },
		buildSeconds: 120,
		unlockLevel: 2
	},
	{
		id: "spec_fountain_park",
		name: "Fountain Park",
		category: "park",
		width: 2,
		height: 2,
		cost: { coins: 1200 },
		buildSeconds: 480,
		unlockLevel: 6
	},
	{
		id: "spec_library",
		name: "Library",
		category: "park",
		width: 2,
		height: 2,
		cost: { coins: 2e3 },
		buildSeconds: 900,
		unlockLevel: 8
	},
	{
		id: "spec_university",
		name: "University",
		category: "park",
		width: 2,
		height: 2,
		cost: { coins: 6e3 },
		buildSeconds: 3600,
		unlockLevel: 14
	},
	{
		id: "spec_cinema",
		name: "Cinema",
		category: "park",
		width: 2,
		height: 2,
		cost: { coins: 3e3 },
		buildSeconds: 1200,
		unlockLevel: 10
	},
	{
		id: "spec_stadium",
		name: "Stadium",
		category: "park",
		width: 2,
		height: 2,
		cost: { coins: 12e3 },
		buildSeconds: 5400,
		unlockLevel: 18
	},
	{
		id: "spec_casino",
		name: "Casino",
		category: "park",
		width: 2,
		height: 2,
		cost: { coins: 2e4 },
		buildSeconds: 7200,
		unlockLevel: 20
	},
	{
		id: "spec_statue",
		name: "Grand Statue",
		category: "park",
		width: 2,
		height: 2,
		cost: { coins: 8e3 },
		buildSeconds: 3600,
		unlockLevel: 12
	},
	{
		id: "spec_monument",
		name: "Monument",
		category: "park",
		width: 2,
		height: 2,
		cost: { coins: 3e4 },
		buildSeconds: 10800,
		unlockLevel: 22
	},
	{
		id: "spec_bus_depot",
		name: "Bus Depot",
		category: "park",
		width: 2,
		height: 2,
		cost: { coins: 2500 },
		buildSeconds: 900,
		unlockLevel: 9
	},
	{
		id: "spec_subway",
		name: "Subway Station",
		category: "park",
		width: 2,
		height: 2,
		cost: { coins: 9e3 },
		buildSeconds: 3600,
		unlockLevel: 16
	},
	...EXTRA_SPEC_BUILDINGS,
	...DESIGN_REWARD_BUILDINGS,
	...FESTIVAL_SEASONAL_BUILDINGS
];
var HOUSING_CAPACITY = {
	cottage: 4,
	small_house: 8,
	townhouse: 16,
	apartment_block: 40,
	highrise: 90,
	omega_pod: 60,
	omega_loft: 140,
	omega_spire: 320
};
var BUILDING_BY_ID = new Map(BUILDINGS.map((b) => [b.id, b]));
var HOUSING_UPGRADES = {
	maxLevel: 4,
	capacityMultiplierPerLevel: 1.5,
	costScale: [
		0,
		0,
		.5,
		1,
		1.5
	],
	timeScale: [
		0,
		0,
		.5,
		1,
		1.5
	]
};
var SIMULATION = {
	occupancyBase: .5,
	unservedOccupancy: .25,
	workforceFraction: .6,
	serviceHappinessPerType: 5,
	serviceHappinessMax: 20,
	employmentHappinessPenalty: 10,
	noPoliceHappinessPenalty: 5,
	happinessBase: 50,
	happinessMin: 0,
	happinessMax: 100,
	taxCoinsPerPersonPerHour: 1,
	taxHappinessFactorBase: .5,
	taxHappinessFactorDivisor: 200,
	pendingTaxesCapHours: 24,
	settleCapHours: 24,
	pollutionPenaltyPerPointNearHouse: 1,
	pollutionRadius: 6,
	/** Houses need a clinic or school in coverage to use levels above this. */
	serviceLevelCap: 2
};
var PROGRESSION = {
	xpObjectiveMin: 50,
	xpObjectiveMax: 150,
	objectiveCoinRewardMin: 50,
	objectiveCoinRewardMax: 200,
	dailyObjectiveCount: 3,
	freeRerollsPerDay: 1
};
/**
* Published BuildIt XP requirement table. Index is the current level; the value
* is the XP needed to reach the next level. Index 99 is the published
* requirement for the theoretical level 100 (84,803,000 XP); MAX_LEVEL caps the
* game at the practical maximum 99, so xpNeededForLevel returns 0 there.
* Source: https://wikiwiki.jp/simcitybuild/レベル (retrieved 2026-11-29).
*/
var LEVEL_XP_REQUIREMENTS = [
	0,
	50,
	120,
	230,
	380,
	560,
	790,
	1060,
	1380,
	1760,
	2200,
	2680,
	3240,
	3900,
	4610,
	5430,
	6320,
	7300,
	8320,
	9440,
	10670,
	11950,
	13270,
	14790,
	16290,
	18e3,
	19690,
	21610,
	23590,
	25650,
	27870,
	30160,
	32630,
	35180,
	37910,
	40630,
	43540,
	46650,
	49860,
	53160,
	56560,
	60180,
	63910,
	67860,
	71930,
	76110,
	80540,
	85090,
	89760,
	94690,
	99750,
	104940,
	110420,
	116030,
	121770,
	127820,
	134010,
	140350,
	147010,
	153820,
	160980,
	168290,
	175760,
	183390,
	191350,
	199660,
	208330,
	217380,
	226820,
	236670,
	246950,
	257680,
	268880,
	280570,
	292770,
	305500,
	318780,
	332640,
	347100,
	362190,
	377940,
	394370,
	411510,
	429390,
	448050,
	467520,
	487840,
	509040,
	531160,
	554240,
	578320,
	603450,
	629670,
	657030,
	685580,
	715370,
	746450,
	778880,
	812720,
	84803e3
];
function xpNeededForLevel(level) {
	if (!Number.isInteger(level) || level < 1 || level >= 99) return 0;
	return LEVEL_XP_REQUIREMENTS[level] ?? 0;
}
var JOBS = { cancelRefundFraction: .5 };
var MARKET = {
	sellFeeFraction: .05,
	priceBandFraction: .5,
	defaultListingHours: 24,
	contractMaxHours: 72,
	regionMinCities: 100,
	regionMaxCities: 200,
	municipalExchangeSpread: .1
};
var HOUR_MS$1 = 36e5;
var MATERIAL_IDS = [
	"metal",
	"wood",
	"plastic",
	"seeds",
	"minerals",
	"chemicals",
	...[
		"clay",
		"sand",
		"cotton",
		"copper",
		"rubber",
		"grain",
		"sugar",
		"salt",
		"resin",
		"silica",
		"fiber",
		"dye",
		"glass",
		"textiles",
		"sugar_and_spices",
		"animal_feed",
		"electrical_components",
		"recycled_fabric",
		"crude_oil",
		"silk",
		"coconut",
		"fish"
	]
];
var ITEM_IDS = [
	"planks",
	"bricks",
	"cement",
	"glass",
	"tools",
	"vegetables",
	"flour_bag",
	"cap",
	"shoes",
	"bread",
	"circuit",
	"phone",
	"chair",
	"sofa",
	"furniture_set",
	...[
		"pottery",
		"ceramic_tiles",
		"bottles",
		"lenses",
		"fabric",
		"rope",
		"shirt",
		"jacket",
		"copper_wire",
		"cable",
		"tires",
		"candy",
		"jam",
		"soup",
		"pasta",
		"paint",
		"varnish",
		"soap",
		"toy_blocks",
		"toy_car",
		"ball",
		"toaster",
		"lamp",
		"necklace",
		"paper",
		"book",
		"medicine",
		"fertilizer",
		"flower_pot",
		"drill",
		"nails",
		"glue",
		"hammer",
		"measuring_tape",
		"hand_shovel",
		"cooking_utensils",
		"ladder",
		"fruit_and_berries",
		"cream",
		"corn",
		"cheese",
		"beef",
		"chairs",
		"table",
		"home_textiles",
		"cupboard",
		"couch",
		"grass",
		"sapling",
		"garden_chair",
		"firepit",
		"lawn_mower",
		"garden_gnome",
		"donuts",
		"green_smoothie",
		"bread_roll",
		"cherry_cheesecake",
		"frozen_yogurt",
		"coffee",
		"sneakers",
		"watch",
		"business_suit",
		"backpack",
		"ice_cream_sandwich",
		"pizza",
		"burger",
		"cheese_fries",
		"bottled_lemonade",
		"popcorn",
		"bbq_grill",
		"refrigerator",
		"lighting_system",
		"tv",
		"microwave",
		"tennis_racket",
		"sports_drink",
		"football_shoes",
		"protein_bar",
		"table_tennis_table",
		"letter_blocks",
		"kite",
		"teddy_bear",
		"video_game",
		"wrought_iron",
		"sculpted_wood",
		"carved_stone",
		"tapestry",
		"stained_glass",
		"wool_shirt",
		"picnic_basket",
		"apple_jam",
		"tiramisu",
		"churros",
		"profiteroles",
		"mochi",
		"pavlova",
		"reusable_bag",
		"eco_shoes",
		"yoga_mat",
		"motor_oil",
		"car_tire",
		"engine",
		"thread",
		"fan",
		"robe",
		"coconut_oil",
		"face_cream",
		"tropical_drink",
		"canned_fish",
		"fish_soup",
		"salmon_sandwich"
	]
];
/** Unique storable ids; `glass` is intentionally both a MaterialId and a legacy ItemId. */
var STORABLE_IDS = [.../* @__PURE__ */ new Set([...MATERIAL_IDS, ...ITEM_IDS])];
var SPECIAL_ITEM_IDS = [
	"shovel",
	"plot_marker",
	"key",
	"blueprint",
	"platinum_key",
	"golden_key",
	"storage_expansion",
	"land_expansion",
	"lucky_coin",
	"builders_hammer",
	"surveyors_lens",
	"paint_bucket",
	"trade_voucher",
	"express_ticket",
	"harvest_charm",
	"foundry_gear",
	"festival_ribbon",
	"lantern_token",
	"compass_charm",
	"mason_chisel",
	"garden_seed_pack",
	"signal_flag",
	"crate_stamp",
	"design_pencil",
	"monument_chip",
	"season_badge",
	"tide_pearl",
	"city_banner",
	"atlas_page",
	"vu_circuit",
	"vu_coil",
	"vu_lens",
	"epic_turtle_part",
	"epic_llama_part",
	"epic_cheetah_part"
];
var ROAD_TYPE_ORDER = [
	"dirt",
	"street",
	"avenue",
	"highway"
];
var CURRENCY = {
	/** Maximum balance of Simoleons and City_Cash. */
	cap: 999999999,
	startingSimoleons: STARTING_CITY.coins,
	startingCityCash: 25
};
/** Player-facing currency names. Internal ids (`cityCash`) are unchanged. */
var CURRENCY_LABELS = {
	simoleons: "Simoleons",
	cityCash: "SimCash"
};
/** XP awards (non-negative integers). */
var XP_AWARDS = {
	buildingComplete: 10,
	jobCollect: 5,
	objectiveClaim: 50
};
/** Rewards granted once per level gained / per claim source. */
var LEVEL_REWARD = {
	simoleons: 100,
	cityCash: 1
};
var CITY_CASH_REWARDS = {
	levelUp: 1,
	objective: 1,
	achievementTier: 2,
	event: 5
};
/** City_Cash cost to finish a running timer early, per started hour of remaining time. */
var SPEEDUP = {
	cityCashPerHour: 1,
	minCost: 1
};
var STORAGE = {
	/** Starting Storage_Capacity (total units of materials + items). */
	startingCapacity: 200,
	startingMaterials: {
		metal: 10,
		wood: 10
	},
	warehouseCapacityByLevel: [
		100,
		150,
		220,
		320
	]
};
/** Seconds of offline time that count toward settling jobs / abandonment. */
var OFFLINE_LIMIT_SECONDS = SIMULATION.settleCapHours * 3600;
var PLOT_GRID = {
	width: 6,
	height: 6
};
function buildPlots() {
	const cx0 = Math.floor((PLOT_GRID.width - 3) / 2);
	const cy0 = Math.floor((PLOT_GRID.height - 3) / 2);
	const raw = [];
	for (let gy = 0; gy < PLOT_GRID.height; gy++) for (let gx = 0; gx < PLOT_GRID.width; gx++) {
		const dx = Math.max(0, cx0 - gx, gx - (cx0 + 2));
		const dy = Math.max(0, cy0 - gy, gy - (cy0 + 2));
		raw.push({
			gx,
			gy,
			ring: Math.max(dx, dy)
		});
	}
	raw.sort((a, b) => a.ring - b.ring || a.gy - b.gy || a.gx - b.gx);
	let rank = 0;
	return raw.map(({ gx, gy, ring }) => {
		const start = ring === 0;
		if (!start) rank++;
		return {
			id: `plot-${gx}-${gy}`,
			gx,
			gy,
			rank: start ? 0 : rank,
			startsUnlocked: start,
			expansionCost: start ? {} : {
				shovel: rank,
				plot_marker: Math.floor(rank / 3) + 1
			},
			unlockLevel: start ? 1 : 1 + Math.ceil(rank / 2)
		};
	});
}
var PLOTS = buildPlots();
function rawFactory(buildingId, name, output, baseUnlock) {
	return {
		buildingId,
		name,
		slots: 3,
		recipes: [
			{
				id: `${output}_small`,
				output,
				outputQty: 1,
				durationSeconds: 60,
				unlockLevel: baseUnlock
			},
			{
				id: `${output}_medium`,
				output,
				outputQty: 3,
				durationSeconds: 300,
				unlockLevel: baseUnlock + 2
			},
			{
				id: `${output}_large`,
				output,
				outputQty: 8,
				durationSeconds: 1200,
				unlockLevel: baseUnlock + 5
			}
		],
		upgrades: [{
			level: 1,
			timeReduction: .1,
			extraSlots: 0,
			unlockLevel: baseUnlock + 3
		}, {
			level: 2,
			timeReduction: .2,
			extraSlots: 1,
			unlockLevel: baseUnlock + 8
		}]
	};
}
var FACTORY_RECIPES = {
	metal_factory: rawFactory("metal_factory", "Metal Factory", "metal", 1),
	wood_factory: rawFactory("wood_factory", "Wood Factory", "wood", 1),
	plastic_factory: rawFactory("plastic_factory", "Plastic Factory", "plastic", 3),
	seed_factory: rawFactory("seed_factory", "Seed Factory", "seeds", 4),
	mineral_factory: rawFactory("mineral_factory", "Mineral Factory", "minerals", 6),
	chemical_factory: rawFactory("chemical_factory", "Chemical Factory", "chemicals", 9),
	...Object.fromEntries(NEW_FACTORY_ROWS.map(([id, name, output, unlock]) => [id, rawFactory(id, name, output, unlock)])),
	...Object.fromEntries(FACTORY_BUILDINGS.map((fb) => {
		const materialIds = fb.allowedProduction === "all-standard-raw-materials" ? STANDARD_RAW_MATERIAL_IDS : [fb.allowedProduction.materialId];
		return [fb.id, {
			buildingId: fb.id,
			name: fb.name,
			slots: fb.productionSlots,
			recipes: materialIds.map((mid) => {
				const job = RAW_MATERIAL_JOBS.find((j) => j.materialId === mid);
				return {
					id: `raw_${mid}`,
					output: mid,
					outputQty: job.outputQuantity,
					durationSeconds: job.durationSeconds,
					unlockLevel: job.unlockLevel
				};
			}),
			upgrades: []
		}];
	}))
};
var ITEM_RECIPES = {
	bakery: {
		buildingId: "bakery",
		name: "Bakery",
		slots: 3,
		retired: true,
		recipes: [{
			id: "craft_bread",
			inputs: {
				flour_bag: 1,
				vegetables: 1
			},
			output: "bread",
			outputQty: 2,
			durationSeconds: 300,
			unlockLevel: 11
		}]
	},
	electronics_store: {
		buildingId: "electronics_store",
		name: "Electronics Store",
		slots: 3,
		retired: true,
		recipes: [{
			id: "craft_circuit",
			inputs: {
				metal: 1,
				plastic: 1
			},
			output: "circuit",
			outputQty: 1,
			durationSeconds: 300,
			unlockLevel: 13
		}, {
			id: "craft_phone",
			inputs: {
				circuit: 1,
				glass: 1,
				plastic: 1
			},
			output: "phone",
			outputQty: 1,
			durationSeconds: 900,
			unlockLevel: 14
		}]
	},
	...Object.fromEntries(NEW_SHOP_ROWS.map((s) => [s.id, {
		buildingId: s.id,
		name: s.name,
		slots: s.slots,
		retired: true,
		recipes: s.recipes.map(([output, inputs, outputQty, durationSeconds, unlockLevel]) => ({
			id: `craft_${output}`,
			inputs,
			output,
			outputQty,
			durationSeconds,
			unlockLevel: Math.max(unlockLevel, s.unlockLevel)
		}))
	}])),
	...Object.fromEntries(COMMERCIAL_BUILDINGS.map((cb) => {
		const recipes = COMMERCIAL_RECIPES.filter((r) => r.shopId === cb.id && r.durationSeconds !== null && r.unlockLevel !== null && r.provenance === "community_reference_unverified").map((r) => ({
			id: r.id,
			inputs: r.inputs,
			output: r.id,
			outputQty: 1,
			durationSeconds: r.durationSeconds,
			unlockLevel: Math.max(r.unlockLevel, cb.unlockLevel),
			...r.requiredShopStarLevel > 0 ? { requiredShopLevel: r.requiredShopStarLevel + 1 } : {}
		}));
		if (recipes.length === 0) return [cb.id, null];
		return [cb.id, {
			buildingId: cb.id,
			name: cb.name,
			slots: 3,
			recipes
		}];
	}).filter((e) => e[1] !== null))
};
var ADDED_ITEMS = [
	{
		id: "bread",
		unlockLevel: 11,
		storable: true
	},
	{
		id: "circuit",
		unlockLevel: 13,
		storable: true
	},
	{
		id: "phone",
		unlockLevel: 14,
		storable: true
	},
	{
		id: "chair",
		unlockLevel: 15,
		storable: true
	},
	{
		id: "sofa",
		unlockLevel: 16,
		storable: true
	},
	{
		id: "furniture_set",
		unlockLevel: 17,
		storable: true
	},
	...NEW_SHOP_ROWS.flatMap((s) => s.recipes.map(([id, , , , unlockLevel]) => ({
		id,
		unlockLevel: Math.max(unlockLevel, s.unlockLevel),
		storable: true
	})))
];
/** Buildings added by Requirement 25 and Requirement 18 crafting shops (their definitions live in BUILDINGS). */
var ADDED_BUILDING_IDS = [
	"bakery",
	"electronics_store",
	"furniture_store",
	...NEW_SHOP_ROWS.map((s) => s.id)
];
/**
* Legacy per-item reference values, kept ONLY as Trade_Depot price-band
* centres for items without a sourced depot maximum. These are invented
* approximations — they are NOT resident sale prices. BuildIt has no fixed
* per-item resident sale price; citizens offer per-offer deals instead
* (see lib/game/citizenDeals.ts and data_claude/2/DEVIN_HANDOFF.md).
*/
var LEGACY_ITEM_TRADE_REFERENCE = {
	planks: 6,
	bricks: 8,
	cement: 10,
	glass: 12,
	tools: 14,
	vegetables: 9,
	flour_bag: 12,
	cap: 16,
	shoes: 22,
	bread: 14,
	circuit: 20,
	phone: 60,
	chair: 30,
	sofa: 45,
	furniture_set: 110,
	pottery: 20,
	ceramic_tiles: 30,
	bottles: 14,
	lenses: 38,
	fabric: 22,
	rope: 18,
	shirt: 55,
	jacket: 90,
	copper_wire: 15,
	cable: 40,
	tires: 45,
	candy: 18,
	jam: 24,
	soup: 28,
	pasta: 26,
	paint: 40,
	varnish: 36,
	soap: 20,
	toy_blocks: 42,
	toy_car: 70,
	ball: 48,
	toaster: 90,
	lamp: 75,
	necklace: 85,
	paper: 20,
	book: 80,
	medicine: 70,
	fertilizer: 24,
	flower_pot: 40,
	drill: 120
};
/**
* SIMULATED market reference prices for materials and items — an invented
* approximation, NOT original-game pricing and NOT a Global Trade HQ
* reference. Seller-side Trade Depot ceilings live in
* lib/game/supply.catalogue.ts (`tradeDepotMaxPrice`); this table only feeds
* the explicitly-simulated offline market and deal/shipment estimators.
*/
var SIMULATED_SIMULATED_RESOURCE_REFERENCE_PRICES = {
	metal: 10,
	wood: 8,
	plastic: 12,
	seeds: 6,
	minerals: 9,
	chemicals: 15,
	clay: 7,
	sand: 5,
	cotton: 8,
	copper: 11,
	rubber: 10,
	grain: 6,
	sugar: 7,
	salt: 5,
	resin: 12,
	silica: 9,
	fiber: 7,
	dye: 13,
	textiles: 90,
	sugar_and_spices: 110,
	animal_feed: 140,
	electrical_components: 160,
	recycled_fabric: 30,
	crude_oil: 30,
	silk: 30,
	coconut: 30,
	fish: 30,
	...Object.fromEntries(ITEM_IDS.map((id) => [id, tradeDepotMaxPrice(id) ?? LEGACY_ITEM_TRADE_REFERENCE[id] ?? 100]))
};
var SERVICE_NETWORKS = {
	power: {
		id: "power",
		name: "Power",
		demandPerResident: .25,
		buildings: [
			{
				id: "wind_turbine",
				name: "Wind Turbine",
				cost: 400,
				unlockLevel: 2,
				maintenancePerHour: 4,
				capacity: 6,
				range: 12,
				buildSeconds: 180
			},
			{
				id: "power_plant",
				name: "Coal Plant",
				cost: 1e3,
				unlockLevel: 2,
				maintenancePerHour: 15,
				capacity: 40,
				range: 18,
				buildSeconds: 600
			},
			{
				id: "solar_farm",
				name: "Solar Farm",
				cost: 1200,
				unlockLevel: 6,
				maintenancePerHour: 10,
				capacity: 16,
				range: 16,
				buildSeconds: 600
			}
		]
	},
	water: {
		id: "water",
		name: "Water",
		demandPerResident: .25,
		buildings: [
			{
				id: "water_tower",
				name: "Water Tower",
				cost: 500,
				unlockLevel: 2,
				maintenancePerHour: 5,
				capacity: 12,
				range: 12,
				buildSeconds: 300
			},
			{
				id: "water_pump",
				name: "Pump Station",
				cost: 900,
				unlockLevel: 5,
				maintenancePerHour: 12,
				capacity: 30,
				range: 20,
				buildSeconds: 420
			},
			{
				id: "water_works",
				name: "Water Works",
				cost: 2400,
				unlockLevel: 11,
				maintenancePerHour: 30,
				capacity: 90,
				range: 28,
				buildSeconds: 900
			}
		]
	},
	sewage: {
		id: "sewage",
		name: "Sewage",
		demandPerResident: .25,
		buildings: [
			{
				id: "septic_tank",
				name: "Septic Tank",
				cost: 300,
				unlockLevel: 2,
				maintenancePerHour: 3,
				capacity: 12,
				range: 8,
				buildSeconds: 120
			},
			{
				id: "sewage_outlet",
				name: "Sewage Outlet",
				cost: 600,
				unlockLevel: 3,
				maintenancePerHour: 6,
				capacity: 40,
				range: 14,
				buildSeconds: 300
			},
			{
				id: "sewage_plant",
				name: "Sewage Treatment Plant",
				cost: 2e3,
				unlockLevel: 9,
				maintenancePerHour: 20,
				capacity: 160,
				range: 22,
				buildSeconds: 900
			}
		]
	},
	garbage: {
		id: "garbage",
		name: "Garbage",
		demandPerResident: .25,
		buildings: [
			{
				id: "compost_site",
				name: "Compost Site",
				cost: 350,
				unlockLevel: 2,
				maintenancePerHour: 3,
				capacity: 12,
				range: 8,
				buildSeconds: 120
			},
			{
				id: "garbage_dump",
				name: "Garbage Dump",
				cost: 700,
				unlockLevel: 3,
				maintenancePerHour: 6,
				capacity: 40,
				range: 14,
				buildSeconds: 300
			},
			{
				id: "recycling_center",
				name: "Recycling Center",
				cost: 2200,
				unlockLevel: 10,
				maintenancePerHour: 22,
				capacity: 160,
				range: 22,
				buildSeconds: 900
			}
		]
	},
	fire: {
		id: "fire",
		name: "Fire",
		demandPerResident: 0,
		buildings: [
			{
				id: "fire_post",
				name: "Fire Post",
				cost: 450,
				unlockLevel: 3,
				maintenancePerHour: 5,
				capacity: 12,
				range: 8,
				buildSeconds: 240
			},
			{
				id: "fire_station",
				name: "Fire Station",
				cost: 900,
				unlockLevel: 5,
				maintenancePerHour: 10,
				capacity: 30,
				range: 14,
				buildSeconds: 600
			},
			{
				id: "fire_hq",
				name: "Fire Headquarters",
				cost: 2600,
				unlockLevel: 10,
				maintenancePerHour: 30,
				capacity: 120,
				range: 20,
				buildSeconds: 1200
			}
		]
	},
	police: {
		id: "police",
		name: "Police",
		demandPerResident: 0,
		buildings: [
			{
				id: "police_kiosk",
				name: "Police Kiosk",
				cost: 500,
				unlockLevel: 3,
				maintenancePerHour: 5,
				capacity: 12,
				range: 8,
				buildSeconds: 240
			},
			{
				id: "police_station",
				name: "Police Station",
				cost: 1200,
				unlockLevel: 6,
				maintenancePerHour: 12,
				capacity: 30,
				range: 14,
				buildSeconds: 600
			},
			{
				id: "police_hq",
				name: "Police Headquarters",
				cost: 3e3,
				unlockLevel: 11,
				maintenancePerHour: 32,
				capacity: 120,
				range: 20,
				buildSeconds: 1200
			}
		]
	},
	health: {
		id: "health",
		name: "Health",
		demandPerResident: 0,
		buildings: [
			{
				id: "first_aid_post",
				name: "First Aid Post",
				cost: 450,
				unlockLevel: 3,
				maintenancePerHour: 5,
				capacity: 12,
				range: 10,
				buildSeconds: 240
			},
			{
				id: "clinic",
				name: "Clinic",
				cost: 1e3,
				unlockLevel: 7,
				maintenancePerHour: 12,
				capacity: 40,
				range: 16,
				buildSeconds: 600
			},
			{
				id: "hospital",
				name: "Hospital",
				cost: 3200,
				unlockLevel: 11,
				maintenancePerHour: 35,
				capacity: 140,
				range: 22,
				buildSeconds: 1500
			}
		]
	},
	education: {
		id: "education",
		name: "Education",
		demandPerResident: 0,
		buildings: [
			{
				id: "kindergarten",
				name: "Kindergarten",
				cost: 600,
				unlockLevel: 4,
				maintenancePerHour: 6,
				capacity: 12,
				range: 10,
				buildSeconds: 300
			},
			{
				id: "school",
				name: "School",
				cost: 1500,
				unlockLevel: 8,
				maintenancePerHour: 15,
				capacity: 40,
				range: 16,
				buildSeconds: 900
			},
			{
				id: "college",
				name: "College",
				cost: 3500,
				unlockLevel: 12,
				maintenancePerHour: 38,
				capacity: 140,
				range: 22,
				buildSeconds: 1500
			}
		]
	},
	transport: {
		id: "transport",
		name: "Transport",
		demandPerResident: 0,
		buildings: [{
			id: "bus_stop",
			name: "Bus Stop",
			cost: 500,
			unlockLevel: 4,
			maintenancePerHour: 5,
			capacity: 30,
			range: 10,
			buildSeconds: 180
		}, {
			id: "train_station",
			name: "Train Station",
			cost: 3e3,
			unlockLevel: 12,
			maintenancePerHour: 25,
			capacity: 150,
			range: 22,
			buildSeconds: 1200
		}]
	},
	control: {
		id: "control",
		name: "Control Grid",
		demandPerResident: 0,
		buildings: [{
			id: "control_hub",
			name: "Control Hub",
			cost: 2e4,
			unlockLevel: 30,
			maintenancePerHour: 40,
			capacity: 60,
			range: 20,
			buildSeconds: 2400
		}]
	}
};
/** Penalties while a zone is unserved by a network (Req 12.4). Power and water are handled by occupancy and abandonment. */
var SERVICE_PENALTIES = {
	sewage: {
		taxMultiplier: .8,
		happiness: 5
	},
	garbage: {
		taxMultiplier: .85,
		happiness: 4
	},
	fire: {
		taxMultiplier: 1,
		happiness: 3
	},
	police: {
		taxMultiplier: 1,
		happiness: 5
	},
	health: {
		taxMultiplier: 1,
		happiness: 4
	},
	education: {
		taxMultiplier: 1,
		happiness: 3
	}
};
/** The eight Essential_Services (Req 12.1), mapped to the coverage net each is computed on. */
var ESSENTIAL_SERVICES = [
	{
		id: "power",
		net: "power",
		group: "basic"
	},
	{
		id: "water",
		net: "water",
		group: "basic"
	},
	{
		id: "sewage",
		net: "sewage",
		group: "basic"
	},
	{
		id: "garbage",
		net: "garbage",
		group: "basic"
	},
	{
		id: "fire",
		net: "fire",
		group: "emergency"
	},
	{
		id: "police",
		net: "police",
		group: "emergency"
	},
	{
		id: "health",
		net: "clinic",
		group: "emergency"
	},
	{
		id: "education",
		net: "school",
		group: "specialization"
	}
];
function extraSpecBuildings(spec) {
	return EXTRA_SPEC_ROWS.filter((r) => r.spec === spec).map((r) => r.def);
}
var SPECIALIZATIONS = {
	parks: {
		id: "parks",
		name: "Parks",
		unlockPopulation: 1,
		buildings: [
			{
				id: "spec_flower_garden",
				name: "Flower Garden",
				unlockLevel: 2,
				cost: 300,
				buildSeconds: 120,
				bonusType: "happiness",
				bonusValue: 2,
				radius: 6
			},
			{
				id: "spec_fountain_park",
				name: "Fountain Park",
				unlockLevel: 6,
				cost: 1200,
				buildSeconds: 480,
				bonusType: "happiness",
				bonusValue: 5,
				radius: 10
			},
			...extraSpecBuildings("parks")
		]
	},
	education: {
		id: "education",
		name: "Education",
		unlockPopulation: 500,
		buildings: [
			{
				id: "spec_library",
				name: "Library",
				unlockLevel: 8,
				cost: 2e3,
				buildSeconds: 900,
				bonusType: "happiness",
				bonusValue: 4,
				radius: 12
			},
			{
				id: "spec_university",
				name: "University",
				unlockLevel: 14,
				cost: 6e3,
				buildSeconds: 3600,
				bonusType: "taxMultiplier",
				bonusValue: .05,
				radius: 16
			},
			...extraSpecBuildings("education")
		]
	},
	entertainment: {
		id: "entertainment",
		name: "Entertainment",
		unlockPopulation: 2e3,
		buildings: [
			{
				id: "spec_cinema",
				name: "Cinema",
				unlockLevel: 10,
				cost: 3e3,
				buildSeconds: 1200,
				bonusType: "happiness",
				bonusValue: 6,
				radius: 14
			},
			{
				id: "spec_stadium",
				name: "Stadium",
				unlockLevel: 18,
				cost: 12e3,
				buildSeconds: 5400,
				bonusType: "populationCapacity",
				bonusValue: 200,
				radius: 0
			},
			...extraSpecBuildings("entertainment")
		]
	},
	gambling: {
		id: "gambling",
		name: "Gambling",
		unlockPopulation: 5e3,
		buildings: [{
			id: "spec_casino",
			name: "Casino",
			unlockLevel: 20,
			cost: 2e4,
			buildSeconds: 7200,
			bonusType: "taxMultiplier",
			bonusValue: .1,
			radius: 20
		}, ...extraSpecBuildings("gambling")]
	},
	landmarks: {
		id: "landmarks",
		name: "Landmarks",
		unlockPopulation: 3e3,
		buildings: [
			{
				id: "spec_statue",
				name: "Grand Statue",
				unlockLevel: 12,
				cost: 8e3,
				buildSeconds: 3600,
				bonusType: "happiness",
				bonusValue: 8,
				radius: 18
			},
			{
				id: "spec_monument",
				name: "Monument",
				unlockLevel: 22,
				cost: 3e4,
				buildSeconds: 10800,
				bonusType: "populationCapacity",
				bonusValue: 500,
				radius: 0
			},
			...extraSpecBuildings("landmarks")
		]
	},
	transportation: {
		id: "transportation",
		name: "Transportation",
		unlockPopulation: 1e3,
		buildings: [
			{
				id: "spec_bus_depot",
				name: "Bus Depot",
				unlockLevel: 9,
				cost: 2500,
				buildSeconds: 900,
				bonusType: "happiness",
				bonusValue: 2,
				radius: 14,
				trafficReduction: .2
			},
			{
				id: "spec_subway",
				name: "Subway Station",
				unlockLevel: 16,
				cost: 9e3,
				buildSeconds: 3600,
				bonusType: "happiness",
				bonusValue: 3,
				radius: 18,
				trafficReduction: .4
			},
			...extraSpecBuildings("transportation")
		]
	},
	worship: {
		id: "worship",
		name: "Worship",
		unlockPopulation: 1500,
		buildings: extraSpecBuildings("worship")
	},
	hot_spots: {
		id: "hot_spots",
		name: "Hot Spots",
		unlockPopulation: 1e3,
		buildings: extraSpecBuildings("hot_spots")
	}
};
/** Maximum total additive bonus per bonus type per zone. */
var SPECIALIZATION_CAPS = {
	happiness: 20,
	taxMultiplier: .5,
	populationCapacity: 5e3
};
SPECIALIZATIONS.landmarks.buildings.map((b) => ({
	...b,
	unlockPopulation: SPECIALIZATIONS.landmarks.unlockPopulation
}));
var COMPLAINT_SETTINGS = {
	/** Max Opinion_Bubbles rendered per zone. */
	displayCap: 3,
	/** Tax multiplier for zones with zero complaints. */
	happyResidentTaxMultiplier: 1.1
};
var ABANDONMENT = {
	/** Seconds a complaint may stay unresolved before abandonment. */
	gracePeriodSeconds: 21600,
	offlineLimitSeconds: OFFLINE_LIMIT_SECONDS
};
ABANDONMENT.gracePeriodSeconds;
var TRAFFIC = {
	loadPerResident: .1,
	loadPerCommercialActivity: 2,
	/** Parts each zone's trip is split into when routed; later parts avoid loaded segments (M10). */
	assignmentChunks: 2
};
/** Route-based Vehicle simulation tuning (Req 19). */
var VEHICLES = {
	/** Hard cap on simultaneously simulated Vehicles (Req 19.6). */
	maxVehicles: 60,
	/** Residents represented by one simulated Vehicle before the cap applies. */
	residentsPerVehicle: 10,
	/** Route cost added per unit of Congestion on a segment (cost = 1 + penalty * congestion). */
	congestionPenalty: 4,
	/** Congestion above which Vehicles that have not entered a segment may reroute (Req 19.3). */
	rerouteCongestion: 1,
	/** Segments travelled per second at zero Congestion. */
	baseSpeed: .5,
	/** Minimum fraction of base speed on a fully jammed segment. */
	minSpeedFraction: .1
};
var ROAD_TYPES = {
	dirt: {
		id: "dirt",
		name: "Dirt Road",
		buildingId: "dirt_road",
		cost: 5,
		upgradeCost: 0,
		trafficCapacity: 10,
		unlockLevel: 1,
		bulldozeRefundFraction: .5
	},
	street: {
		id: "street",
		name: "Street",
		buildingId: "street",
		cost: 10,
		upgradeCost: 10,
		trafficCapacity: 30,
		unlockLevel: 1,
		bulldozeRefundFraction: .5
	},
	avenue: {
		id: "avenue",
		name: "Avenue",
		buildingId: "avenue",
		cost: 30,
		upgradeCost: 30,
		trafficCapacity: 80,
		unlockLevel: 6,
		bulldozeRefundFraction: .5
	},
	highway: {
		id: "highway",
		name: "Highway",
		buildingId: "highway",
		cost: 80,
		upgradeCost: 80,
		trafficCapacity: 200,
		unlockLevel: 14,
		bulldozeRefundFraction: .5
	}
};
/** Refund fraction when bulldozing a non-road building. */
var BULLDOZE_REFUND_FRACTION = .5;
var SPECIAL_ITEMS = Object.fromEntries([
	{
		id: "shovel",
		name: "Shovel",
		maxHeld: 99,
		sources: [
			"level_up",
			"achievement",
			"event",
			"global_trade"
		],
		tradePrice: 800,
		unlockLevel: 1,
		category: "tool",
		description: "Breaks ground when expanding land.",
		use: "expand_plot"
	},
	{
		id: "plot_marker",
		name: "Plot Marker",
		maxHeld: 99,
		sources: [
			"objective",
			"achievement",
			"event",
			"global_trade"
		],
		tradePrice: 600,
		unlockLevel: 1,
		category: "tool",
		description: "Marks a new plot for expansion.",
		use: "expand_plot"
	},
	{
		id: "key",
		name: "Key",
		maxHeld: 20,
		sources: ["objective", "event"],
		unlockLevel: 5,
		category: "key",
		description: "Opens locked plots and projects.",
		use: "none"
	},
	{
		id: "blueprint",
		name: "Blueprint",
		maxHeld: 20,
		sources: ["achievement", "event"],
		unlockLevel: 8,
		category: "tool",
		description: "Plans for specialised buildings.",
		use: "none"
	},
	{
		id: "platinum_key",
		name: "Platinum Key",
		maxHeld: 50,
		sources: [
			"mayors_pass",
			"store",
			"event"
		],
		unlockLevel: 1,
		category: "key",
		description: "Opens a platinum reward chest.",
		use: "open_keyed_reward"
	},
	{
		id: "golden_key",
		name: "Golden Key",
		maxHeld: 99,
		sources: [
			"mayors_pass",
			"store",
			"objective",
			"event"
		],
		unlockLevel: 1,
		category: "key",
		description: "Opens a golden reward chest.",
		use: "open_keyed_reward"
	},
	{
		id: "storage_expansion",
		name: "Storage Expansion",
		maxHeld: 50,
		sources: [
			"mayors_pass",
			"store",
			"achievement"
		],
		unlockLevel: 1,
		category: "expansion",
		description: "Raises storage capacity of one city.",
		use: "expand_storage"
	},
	{
		id: "land_expansion",
		name: "Land Expansion Deed",
		maxHeld: 20,
		sources: [
			"mayors_pass",
			"store",
			"achievement"
		],
		unlockLevel: 1,
		category: "expansion",
		description: "Unlocks one plot next to your land.",
		use: "expand_land"
	},
	{
		id: "lucky_coin",
		name: "Lucky Coin",
		maxHeld: 99,
		sources: ["event", "keyed_reward"],
		unlockLevel: 1,
		category: "collectible",
		description: "A keepsake from a lucky draw."
	},
	{
		id: "builders_hammer",
		name: "Builder's Hammer",
		maxHeld: 99,
		sources: ["level_up", "keyed_reward"],
		unlockLevel: 3,
		category: "tool",
		description: "A sturdy tool for construction crews."
	},
	{
		id: "surveyors_lens",
		name: "Surveyor's Lens",
		maxHeld: 99,
		sources: ["objective", "keyed_reward"],
		unlockLevel: 3,
		category: "tool",
		description: "Helps plan new districts."
	},
	{
		id: "paint_bucket",
		name: "Paint Bucket",
		maxHeld: 99,
		sources: ["objective", "event"],
		unlockLevel: 2,
		category: "tool",
		description: "Fresh paint for tired facades."
	},
	{
		id: "trade_voucher",
		name: "Trade Voucher",
		maxHeld: 99,
		sources: ["mayors_pass", "event"],
		unlockLevel: 4,
		category: "boost",
		description: "A voucher for trade fees."
	},
	{
		id: "express_ticket",
		name: "Express Ticket",
		maxHeld: 99,
		sources: ["mayors_pass", "event"],
		unlockLevel: 4,
		category: "boost",
		description: "Skips the queue at the depot."
	},
	{
		id: "harvest_charm",
		name: "Harvest Charm",
		maxHeld: 99,
		sources: ["event", "keyed_reward"],
		unlockLevel: 2,
		category: "collectible",
		description: "Said to bring a good harvest."
	},
	{
		id: "foundry_gear",
		name: "Foundry Gear",
		maxHeld: 99,
		sources: ["objective", "keyed_reward"],
		unlockLevel: 5,
		category: "tool",
		description: "A spare gear for heavy industry."
	},
	{
		id: "festival_ribbon",
		name: "Festival Ribbon",
		maxHeld: 99,
		sources: ["event", "mayors_pass"],
		unlockLevel: 2,
		category: "collectible",
		description: "Worn at city festivals."
	},
	{
		id: "lantern_token",
		name: "Lantern Token",
		maxHeld: 99,
		sources: ["event", "mayors_pass"],
		unlockLevel: 2,
		category: "collectible",
		description: "Lights the way on festival nights."
	},
	{
		id: "compass_charm",
		name: "Compass Charm",
		maxHeld: 99,
		sources: ["achievement", "keyed_reward"],
		unlockLevel: 6,
		category: "collectible",
		description: "Points toward new regions."
	},
	{
		id: "mason_chisel",
		name: "Mason's Chisel",
		maxHeld: 99,
		sources: ["objective", "keyed_reward"],
		unlockLevel: 6,
		category: "tool",
		description: "Carves fine stonework."
	},
	{
		id: "garden_seed_pack",
		name: "Garden Seed Pack",
		maxHeld: 99,
		sources: ["objective", "store"],
		unlockLevel: 2,
		category: "boost",
		description: "Seeds for park planting."
	},
	{
		id: "signal_flag",
		name: "Signal Flag",
		maxHeld: 99,
		sources: ["achievement", "event"],
		unlockLevel: 5,
		category: "collectible",
		description: "Used by harbor crews."
	},
	{
		id: "crate_stamp",
		name: "Crate Stamp",
		maxHeld: 99,
		sources: ["objective", "store"],
		unlockLevel: 7,
		category: "tool",
		description: "Marks crates for the port."
	},
	{
		id: "design_pencil",
		name: "Design Pencil",
		maxHeld: 99,
		sources: ["achievement", "event"],
		unlockLevel: 8,
		category: "tool",
		description: "For sketching design ideas."
	},
	{
		id: "monument_chip",
		name: "Monument Chip",
		maxHeld: 99,
		sources: ["achievement", "keyed_reward"],
		unlockLevel: 10,
		category: "collectible",
		description: "A chip from a grand monument."
	},
	{
		id: "season_badge",
		name: "Season Badge",
		maxHeld: 99,
		sources: ["mayors_pass"],
		unlockLevel: 1,
		category: "collectible",
		description: "Proof of a season well played."
	},
	{
		id: "tide_pearl",
		name: "Tide Pearl",
		maxHeld: 99,
		sources: ["keyed_reward", "store"],
		unlockLevel: 9,
		category: "collectible",
		description: "A pearl from the far isles."
	},
	{
		id: "city_banner",
		name: "City Banner",
		maxHeld: 99,
		sources: ["mayors_pass", "store"],
		unlockLevel: 3,
		category: "collectible",
		description: "Flies over your city hall."
	},
	{
		id: "atlas_page",
		name: "Atlas Page",
		maxHeld: 99,
		sources: ["achievement", "keyed_reward"],
		unlockLevel: 12,
		category: "collectible",
		description: "A page from a travelling atlas."
	},
	{
		id: "vu_circuit",
		name: "Vu Circuit",
		maxHeld: 99,
		sources: ["keyed_reward"],
		unlockLevel: 1,
		category: "tool",
		description: "Powers the Vu Tower's basic disasters."
	},
	{
		id: "vu_coil",
		name: "Vu Coil",
		maxHeld: 99,
		sources: ["keyed_reward"],
		unlockLevel: 1,
		category: "tool",
		description: "Charges the Vu Tower's stronger disasters."
	},
	{
		id: "vu_lens",
		name: "Vu Lens",
		maxHeld: 99,
		sources: ["keyed_reward"],
		unlockLevel: 1,
		category: "tool",
		description: "Focuses the Vu Tower's most severe disasters."
	},
	{
		id: "epic_turtle_part",
		name: "Turtle Speed-Up Token Part",
		maxHeld: 99,
		sources: ["epic_project"],
		unlockLevel: 24,
		category: "boost",
		description: "A part that assembles into a Turtle Speed-Up Token."
	},
	{
		id: "epic_llama_part",
		name: "Llama Speed-Up Token Part",
		maxHeld: 99,
		sources: ["epic_project"],
		unlockLevel: 24,
		category: "boost",
		description: "A part that assembles into a Llama Speed-Up Token."
	},
	{
		id: "epic_cheetah_part",
		name: "Cheetah Speed-Up Token Part",
		maxHeld: 99,
		sources: ["epic_project"],
		unlockLevel: 24,
		category: "boost",
		description: "A part that assembles into a Cheetah Speed-Up Token."
	}
].map((d) => [d.id, d]));
var STORAGE_EXPANSION = {
	/** Capacity added by each use of a `storage_expansion` item (Req 16.5). */
	amountPerUse: 50,
	/** Upper bound on uses per City. */
	maxUses: 40
};
var KEYED_REWARD_TABLES = {
	golden_key: [
		{
			id: "golden_coins",
			weight: 5,
			simoleons: 2e3
		},
		{
			id: "golden_cash",
			weight: 2,
			cityCash: 3
		},
		{
			id: "golden_lucky",
			weight: 3,
			specialItems: { lucky_coin: 2 }
		},
		{
			id: "golden_hammer",
			weight: 3,
			specialItems: { builders_hammer: 1 }
		},
		{
			id: "golden_storage",
			weight: 1,
			specialItems: { storage_expansion: 1 }
		},
		{
			id: "golden_vu_circuit",
			weight: 2,
			specialItems: { vu_circuit: 1 }
		}
	],
	platinum_key: [
		{
			id: "platinum_coins",
			weight: 4,
			simoleons: 1e4
		},
		{
			id: "platinum_cash",
			weight: 3,
			cityCash: 10
		},
		{
			id: "platinum_storage",
			weight: 2,
			specialItems: { storage_expansion: 2 }
		},
		{
			id: "platinum_land",
			weight: 1,
			specialItems: { land_expansion: 1 }
		},
		{
			id: "platinum_monument",
			weight: 2,
			specialItems: { monument_chip: 1 }
		},
		{
			id: "platinum_vu_coil",
			weight: 2,
			specialItems: { vu_coil: 1 }
		},
		{
			id: "platinum_vu_lens",
			weight: 1,
			specialItems: { vu_lens: 1 }
		}
	]
};
var PASS_TRACKS = [
	"free",
	"premium",
	"premium_plus"
];
/**
* Cumulative points needed to reach tier i (1-based); explicit and strictly increasing (Req 15.2, gap-closure 12.8).
* Sourced: the 48 per-tier values of https://simcity-buildit.fandom.com/wiki/Mayor%E2%80%99s_Pass_Season_56:_Vibrant_Chicago
* (5,000 for tier 1, 8,920 for tiers 2-15, 16,250 for tiers 16-27, 28,500 for tiers 28-35, 32,330 for tiers 36-38,
* 15,000 for tiers 39-48; cumulative 649,870 at tier 38 and 799,870 at tier 48).
*/
var MAYORS_PASS_THRESHOLDS = [
	5e3,
	13920,
	22840,
	31760,
	40680,
	49600,
	58520,
	67440,
	76360,
	85280,
	94200,
	103120,
	112040,
	120960,
	129880,
	146130,
	162380,
	178630,
	194880,
	211130,
	227380,
	243630,
	259880,
	276130,
	292380,
	308630,
	324880,
	353380,
	381880,
	410380,
	438880,
	467380,
	495880,
	524380,
	552880,
	585210,
	617540,
	649870,
	664870,
	679870,
	694870,
	709870,
	724870,
	739870,
	754870,
	769870,
	784870,
	799870
];
/** Explicit per-tier, per-track rewards; index 0 is tier 1 (gap-closure 12.9). */
var MAYORS_PASS_REWARDS = {
	free: [
		{ simoleons: 500 },
		{ materials: {
			metal: 5,
			wood: 5
		} },
		{ cityCash: 1 },
		{ specialItems: { storage_expansion: 1 } },
		{ specialItems: { golden_key: 1 } },
		{ simoleons: 3e3 },
		{ materials: {
			metal: 5,
			wood: 5
		} },
		{ cityCash: 1 },
		{ specialItems: { trade_voucher: 1 } },
		{ specialItems: { golden_key: 1 } },
		{ simoleons: 5500 },
		{ materials: {
			metal: 5,
			wood: 5
		} },
		{ cityCash: 1 },
		{ specialItems: { storage_expansion: 1 } },
		{ specialItems: { golden_key: 1 } },
		{ simoleons: 8e3 },
		{ materials: {
			metal: 5,
			wood: 5
		} },
		{ cityCash: 1 },
		{ specialItems: { trade_voucher: 1 } },
		{ specialItems: { golden_key: 1 } },
		{ simoleons: 10500 },
		{ materials: {
			metal: 5,
			wood: 5
		} },
		{ cityCash: 1 },
		{ specialItems: { storage_expansion: 1 } },
		{ specialItems: { golden_key: 1 } },
		{ simoleons: 13e3 },
		{ materials: {
			metal: 5,
			wood: 5
		} },
		{ cityCash: 1 },
		{ specialItems: { trade_voucher: 1 } },
		{ simoleons: 15e3 },
		{ simoleons: 15500 },
		{ materials: {
			metal: 5,
			wood: 5
		} },
		{ cityCash: 1 },
		{ specialItems: { storage_expansion: 1 } },
		{ specialItems: { golden_key: 1 } },
		{ simoleons: 18e3 },
		{ materials: {
			metal: 5,
			wood: 5
		} },
		{ cityCash: 1 },
		{ specialItems: { trade_voucher: 1 } },
		{ specialItems: { golden_key: 1 } },
		{ simoleons: 20500 },
		{ materials: {
			metal: 5,
			wood: 5
		} },
		{ cityCash: 1 },
		{ specialItems: { storage_expansion: 1 } },
		{ specialItems: { golden_key: 1 } },
		{ simoleons: 23e3 },
		{ materials: {
			metal: 5,
			wood: 5
		} },
		{ cityCash: 1 }
	],
	premium: [
		{ simoleons: 1e3 },
		{ materials: {
			metal: 10,
			wood: 10
		} },
		{ cityCash: 2 },
		{ specialItems: { storage_expansion: 1 } },
		{ specialItems: { golden_key: 1 } },
		{ simoleons: 6e3 },
		{ materials: {
			metal: 10,
			wood: 10
		} },
		{ cityCash: 2 },
		{ specialItems: { trade_voucher: 2 } },
		{ specialItems: { golden_key: 1 } },
		{ simoleons: 11e3 },
		{ materials: {
			metal: 10,
			wood: 10
		} },
		{ cityCash: 2 },
		{ specialItems: { storage_expansion: 1 } },
		{ specialItems: { golden_key: 1 } },
		{ simoleons: 16e3 },
		{ materials: {
			metal: 10,
			wood: 10
		} },
		{ cityCash: 2 },
		{ specialItems: { trade_voucher: 2 } },
		{ specialItems: { golden_key: 1 } },
		{ simoleons: 21e3 },
		{ materials: {
			metal: 10,
			wood: 10
		} },
		{ cityCash: 2 },
		{ specialItems: { storage_expansion: 1 } },
		{ specialItems: { golden_key: 1 } },
		{ simoleons: 26e3 },
		{ materials: {
			metal: 10,
			wood: 10
		} },
		{ cityCash: 2 },
		{ specialItems: { trade_voucher: 2 } },
		{ simoleons: 3e4 },
		{ simoleons: 31e3 },
		{ materials: {
			metal: 10,
			wood: 10
		} },
		{ cityCash: 2 },
		{ specialItems: { storage_expansion: 1 } },
		{ specialItems: { golden_key: 1 } },
		{ simoleons: 36e3 },
		{ materials: {
			metal: 10,
			wood: 10
		} },
		{ cityCash: 2 },
		{ specialItems: { trade_voucher: 2 } },
		{ specialItems: { golden_key: 1 } },
		{ simoleons: 41e3 },
		{ materials: {
			metal: 10,
			wood: 10
		} },
		{ cityCash: 2 },
		{ specialItems: { storage_expansion: 1 } },
		{ specialItems: { golden_key: 1 } },
		{ simoleons: 46e3 },
		{ materials: {
			metal: 10,
			wood: 10
		} },
		{ cityCash: 2 }
	],
	premium_plus: [
		{ simoleons: 2e3 },
		{ materials: {
			metal: 20,
			wood: 20
		} },
		{ cityCash: 4 },
		{ specialItems: { storage_expansion: 1 } },
		{ specialItems: { platinum_key: 1 } },
		{ simoleons: 12e3 },
		{ materials: {
			metal: 20,
			wood: 20
		} },
		{ cityCash: 4 },
		{ specialItems: { trade_voucher: 4 } },
		{ specialItems: { platinum_key: 1 } },
		{ simoleons: 22e3 },
		{ materials: {
			metal: 20,
			wood: 20
		} },
		{ cityCash: 4 },
		{ specialItems: { storage_expansion: 1 } },
		{ specialItems: { platinum_key: 1 } },
		{ simoleons: 32e3 },
		{ materials: {
			metal: 20,
			wood: 20
		} },
		{ cityCash: 4 },
		{ specialItems: { trade_voucher: 4 } },
		{ specialItems: { platinum_key: 1 } },
		{ simoleons: 42e3 },
		{ materials: {
			metal: 20,
			wood: 20
		} },
		{ cityCash: 4 },
		{ specialItems: { storage_expansion: 1 } },
		{ specialItems: { platinum_key: 1 } },
		{ simoleons: 52e3 },
		{ materials: {
			metal: 20,
			wood: 20
		} },
		{ cityCash: 4 },
		{ specialItems: { trade_voucher: 4 } },
		{ simoleons: 6e4 },
		{ simoleons: 62e3 },
		{ materials: {
			metal: 20,
			wood: 20
		} },
		{ cityCash: 4 },
		{ specialItems: { storage_expansion: 1 } },
		{ specialItems: { platinum_key: 1 } },
		{ simoleons: 72e3 },
		{ materials: {
			metal: 20,
			wood: 20
		} },
		{ cityCash: 4 },
		{ specialItems: { trade_voucher: 4 } },
		{ specialItems: { platinum_key: 1 } },
		{ simoleons: 82e3 },
		{ materials: {
			metal: 20,
			wood: 20
		} },
		{ cityCash: 4 },
		{ specialItems: { storage_expansion: 1 } },
		{ specialItems: { platinum_key: 1 } },
		{ simoleons: 92e3 },
		{ materials: {
			metal: 20,
			wood: 20
		} },
		{ cityCash: 4 }
	]
};
var BASE_STORE_ITEMS = [
	{
		id: "golden_key_1",
		name: "Golden Key",
		section: "keys",
		currency: "cityCash",
		price: 5,
		specialItems: { golden_key: 1 }
	},
	{
		id: "golden_key_5",
		name: "Golden Key x5",
		section: "keys",
		currency: "cityCash",
		price: 22,
		specialItems: { golden_key: 5 }
	},
	{
		id: "platinum_key_1",
		name: "Platinum Key",
		section: "keys",
		currency: "cityCash",
		price: 15,
		specialItems: { platinum_key: 1 }
	},
	{
		id: "platinum_key_5",
		name: "Platinum Key x5",
		section: "keys",
		currency: "cityCash",
		price: 65,
		specialItems: { platinum_key: 5 }
	},
	{
		id: "storage_expansion_1",
		name: "Storage Expansion",
		section: "storage",
		currency: "cityCash",
		price: 10,
		specialItems: { storage_expansion: 1 }
	},
	{
		id: "storage_expansion_5",
		name: "Storage Expansion x5",
		section: "storage",
		currency: "cityCash",
		price: 45,
		specialItems: { storage_expansion: 5 }
	},
	{
		id: "land_expansion_1",
		name: "Land Expansion Deed",
		section: "land",
		currency: "cityCash",
		price: 20,
		specialItems: { land_expansion: 1 }
	},
	{
		id: "pass_premium",
		name: "Mayor's Pass: Premium",
		section: "passes",
		currency: "cityCash",
		price: MAYORS_PASS.price.premium,
		passTrack: "premium"
	},
	{
		id: "pass_premium_plus",
		name: "Mayor's Pass: Premium Plus",
		section: "passes",
		currency: "cityCash",
		price: MAYORS_PASS.price.premium_plus,
		passTrack: "premium_plus"
	},
	{
		id: "bundle_starter",
		name: "Starter Bundle",
		section: "bundles",
		currency: "cityCash",
		price: 30,
		specialItems: {
			golden_key: 3,
			storage_expansion: 2,
			land_expansion: 1
		}
	},
	{
		id: "bundle_explorer",
		name: "Explorer Bundle",
		section: "bundles",
		currency: "cityCash",
		price: 60,
		specialItems: {
			platinum_key: 3,
			land_expansion: 2,
			storage_expansion: 3
		}
	}
];
/** Regional_Currency to Simoleons exchange (Req 17.8). */
var REGIONAL_EXCHANGE = {
	/** Simoleons per 1 unit of Regional_Currency. */
	simoleonsPerUnit: 25,
	/** Maximum Regional_Currency units exchanged per Account, per region, per UTC day. */
	dailyLimit: 200
};
var ACHIEVEMENTS = [
	{
		id: "ach_population",
		name: "Growing City",
		metric: "population",
		tiers: [
			100,
			500,
			2e3,
			1e4
		],
		rewards: [
			{ simoleons: 500 },
			{
				simoleons: 1500,
				cityCash: 2
			},
			{
				cityCash: 5,
				xp: 200
			},
			{
				cityCash: 10,
				specialItems: { shovel: 2 }
			}
		],
		unlockLevel: 1
	},
	{
		id: "ach_builder",
		name: "Master Builder",
		metric: "buildings_placed",
		tiers: [
			10,
			50,
			150
		],
		rewards: [
			{ simoleons: 400 },
			{
				simoleons: 1500,
				xp: 100
			},
			{
				cityCash: 5,
				specialItems: { plot_marker: 2 }
			}
		],
		unlockLevel: 1
	},
	{
		id: "ach_crafter",
		name: "Crafty Mayor",
		metric: "items_crafted",
		tiers: [
			20,
			100,
			500
		],
		rewards: [
			{ simoleons: 500 },
			{
				simoleons: 1500,
				cityCash: 2
			},
			{
				cityCash: 5,
				specialItems: { blueprint: 1 }
			}
		],
		unlockLevel: 1
	},
	{
		id: "ach_trader",
		name: "Savvy Trader",
		metric: "trades_completed",
		tiers: [
			5,
			25,
			100
		],
		rewards: [
			{ simoleons: 400 },
			{
				simoleons: 1200,
				cityCash: 2
			},
			{
				cityCash: 4,
				specialItems: { key: 1 }
			}
		],
		unlockLevel: 1
	},
	{
		id: "ach_roads",
		name: "Road Warrior",
		metric: "roads_built",
		tiers: [
			20,
			100,
			400
		],
		rewards: [
			{ simoleons: 300 },
			{
				simoleons: 1e3,
				xp: 80
			},
			{ cityCash: 4 }
		],
		unlockLevel: 1
	},
	{
		id: "ach_land",
		name: "Land Baron",
		metric: "plots_unlocked",
		tiers: [
			1,
			5,
			15
		],
		rewards: [
			{ simoleons: 500 },
			{
				cityCash: 3,
				specialItems: { shovel: 1 }
			},
			{
				cityCash: 8,
				specialItems: { shovel: 3 }
			}
		],
		unlockLevel: 1
	},
	{
		id: "ach_citizen",
		name: "Helping Hand",
		metric: "citizen_deals",
		tiers: [
			5,
			25,
			100
		],
		rewards: [
			{ simoleons: 400 },
			{
				simoleons: 1200,
				cityCash: 2
			},
			{
				cityCash: 5,
				xp: 150
			}
		],
		unlockLevel: 1
	}
];
/** Metric increase per qualifying action. */
var ACHIEVEMENT_ACTION_AMOUNTS = {
	population: 1,
	buildings_placed: 1,
	items_crafted: 1,
	trades_completed: 1,
	roads_built: 1,
	plots_unlocked: 1,
	citizen_deals: 1
};
var CRAFT_SLOTS = {
	baseSlots: 3,
	maxSlots: 11,
	simCashPerSlot: 10
};
var CITIZEN_DEALS = {
	/** Deals offered per generation slot. */
	perSlot: 3,
	slotMs: 24 * HOUR_MS$1,
	minItems: 1,
	maxItems: 3,
	baseMaxQty: 1,
	levelsPerQty: 4,
	maxQtyCap: 10,
	rewardMultiplier: 1.25,
	/** XP per reference-value unit. */
	xpPerValue: .2
};
/** Fixed UTC epoch for deriving event windows (2024-01-01T00:00:00Z). */
var EVENT_EPOCH_MS$1 = Date.UTC(2024, 0, 1);
var EVENT_TEMPLATES$1 = [{
	id: "weekend_builders",
	name: "Weekend Builders",
	durationHours: 48,
	periodHours: 168,
	offsetHours: 120,
	tasks: [{
		id: "place",
		description: "Place buildings",
		action: "place_building",
		target: 10
	}, {
		id: "deliver",
		description: "Deliver materials",
		action: "deliver_material",
		target: 15
	}],
	reward: {
		simoleons: 2e3,
		cityCash: 5,
		specialItems: { shovel: 1 }
	},
	unlockLevel: 1
}, {
	id: "trade_festival",
	name: "Trade Festival",
	durationHours: 72,
	periodHours: 336,
	offsetHours: 24,
	tasks: [{
		id: "craft",
		description: "Craft items",
		action: "craft_item",
		target: 25
	}, {
		id: "trade",
		description: "Complete trades",
		action: "complete_trade",
		target: 10
	}],
	reward: {
		simoleons: 3e3,
		cityCash: 8,
		specialItems: { plot_marker: 2 }
	},
	unlockLevel: 3
}];
var OBJECTIVE_TEMPLATES = [
	...[
		"timber",
		"food",
		"stone",
		"planks",
		"bricks",
		"metal"
	].map((r) => ({
		kind: "produce_resource",
		target: r,
		description: `Collect 30 ${r}`,
		goal: 30,
		unlockLevel: 1
	})),
	{
		kind: "collect_taxes",
		target: "taxes",
		description: "Collect 400 coins in taxes",
		goal: 400,
		unlockLevel: 1
	},
	{
		kind: "collect_goods",
		target: "goods",
		description: "Collect 40 units of goods",
		goal: 40,
		unlockLevel: 1
	},
	{
		kind: "upgrade_house",
		target: "house",
		description: "Upgrade a house",
		goal: 1,
		unlockLevel: 1
	},
	{
		kind: "place_building",
		target: "building",
		description: "Place 3 buildings",
		goal: 3,
		unlockLevel: 1
	},
	{
		kind: "reach_population",
		target: "population",
		description: "Reach 25 residents",
		goal: 25,
		unlockLevel: 1
	},
	{
		kind: "deliver_material",
		target: "material",
		description: "Deliver 10 materials to a building plan",
		goal: 10,
		unlockLevel: 1
	},
	{
		kind: "craft_item",
		target: "item",
		description: "Craft 5 items",
		goal: 5,
		unlockLevel: 2
	},
	{
		kind: "complete_trade",
		target: "trade",
		description: "Sell 3 items in the Trade Depot",
		goal: 3,
		unlockLevel: 4
	},
	{
		kind: "unlock_plot",
		target: "plot",
		description: "Unlock a plot of land",
		goal: 1,
		unlockLevel: 3
	}
];
var TRADE = {
	/** Trade_Listing slots per Trade_Depot before purchased expansions (community reference). */
	depotSlots: 6,
	/** Maximum listing slots per Trade_Depot after expansions. */
	maxDepotSlots: 32,
	/** SimCash price per additional listing slot. */
	additionalSlotSimCash: 10,
	/** Advertisement duration per listing in hours (community reference: 12). */
	advertisementHours: 12,
	/** Legacy listing window kept only to settle listings written before the advertisement model. */
	listingDurationHours: 24,
	/** Fraction of listing price band relative to reference (reuses MARKET.priceBandFraction). */
	priceBandFraction: MARKET.priceBandFraction,
	/** Max units a single listing can sell per hour at the reference price. */
	baseSalesPerHour: 4,
	/** Global_Trade_HQ */
	hq: {
		offerCount: 20,
		refreshIntervalMinutes: .5,
		unlockLevel: 5
	},
	depotUnlockLevel: 3
};
function currentConfigContent() {
	return {
		buildings: BUILDINGS,
		addedBuildingIds: ADDED_BUILDING_IDS,
		addedItems: ADDED_ITEMS,
		rawMaterials: MATERIAL_IDS,
		baseItems: ITEM_IDS.filter((id) => !ADDED_ITEMS.some((a) => a.id === id)),
		craftDefs: ITEM_RECIPES,
		maxLevel: 99
	};
}
var isInt = (n) => typeof n === "number" && Number.isInteger(n);
/** Returns a list of human-readable problems; empty means the Config is valid. */
function validateConfigContent(c) {
	const errors = [];
	const inLevel = (n) => isInt(n) && n >= 1 && n <= c.maxLevel;
	for (const id of c.addedBuildingIds) {
		const b = c.buildings.find((x) => x.id === id);
		if (!b) {
			errors.push(`building ${id}: not defined`);
			continue;
		}
		if (!inLevel(b.unlockLevel)) errors.push(`building ${id}: unlockLevel must be an integer 1..${c.maxLevel}`);
		const coins = b.cost.coins ?? 0;
		if (!isInt(coins) || coins <= 0) errors.push(`building ${id}: cost must be an integer > 0`);
		for (const [dim, v] of [["width", b.width], ["height", b.height]]) if (!isInt(v) || v < 1 || v > 6) errors.push(`building ${id}: ${dim} must be an integer 1..6`);
		if (typeof b.category !== "string" || !b.category) errors.push(`building ${id}: exactly one category required`);
	}
	const ids = new Set(c.baseItems);
	for (const item of c.addedItems) {
		if (ids.has(item.id)) errors.push(`item ${item.id}: duplicate identifier`);
		ids.add(item.id);
		if (!inLevel(item.unlockLevel)) errors.push(`item ${item.id}: unlockLevel must be an integer 1..${c.maxLevel}`);
	}
	const storable = /* @__PURE__ */ new Set([...c.rawMaterials, ...c.baseItems]);
	for (const item of c.addedItems) if (item.storable) storable.add(item.id);
	const recipes = [];
	for (const def of Object.values(c.craftDefs)) for (const recipe of def.recipes) {
		const outputs = recipe.outputs ?? { [recipe.output]: recipe.outputQty };
		recipes.push({
			buildingId: def.buildingId,
			recipe,
			outputs
		});
	}
	const added = new Set(c.addedBuildingIds);
	const addedItemIds = new Set(c.addedItems.map((i) => i.id));
	const seenBuildings = /* @__PURE__ */ new Set();
	for (const b of c.buildings) {
		if (seenBuildings.has(b.id)) errors.push(`building ${b.id}: duplicate id`);
		seenBuildings.add(b.id);
	}
	const seenRecipes = /* @__PURE__ */ new Set();
	for (const def of Object.values(c.craftDefs)) {
		if (!seenBuildings.has(def.buildingId)) errors.push(`craft def ${def.buildingId}: building is not defined`);
		for (const recipe of def.recipes) {
			if (seenRecipes.has(recipe.id)) errors.push(`recipe ${recipe.id}: duplicate id`);
			seenRecipes.add(recipe.id);
		}
	}
	for (const { buildingId, recipe, outputs } of recipes) {
		const inputs = recipe.inputs;
		if (!(added.has(buildingId) || Object.keys(inputs).some((i) => addedItemIds.has(i)) || Object.keys(outputs).some((o) => addedItemIds.has(o)))) continue;
		const inKeys = Object.keys(inputs);
		const outKeys = Object.keys(outputs);
		if (inKeys.length < 1 || inKeys.length > 5) errors.push(`recipe ${recipe.id}: needs 1..5 distinct inputs`);
		if (outKeys.length < 1 || outKeys.length > 3) errors.push(`recipe ${recipe.id}: needs 1..3 distinct outputs`);
		for (const [k, q] of [...Object.entries(inputs), ...Object.entries(outputs)]) if (!isInt(q) || q <= 0) errors.push(`recipe ${recipe.id}: quantity of ${k} must be a positive integer`);
		if (!isInt(recipe.durationSeconds) || recipe.durationSeconds < 1 || recipe.durationSeconds > 86400) errors.push(`recipe ${recipe.id}: duration must be 1..86400 seconds`);
		if (!c.buildings.some((b) => b.id === buildingId)) errors.push(`recipe ${recipe.id}: producing building ${buildingId} is not defined`);
		for (const k of [...inKeys, ...outKeys]) if (!storable.has(k)) errors.push(`recipe ${recipe.id}: item ${k} is not storable`);
	}
	const depth = new Map(c.rawMaterials.map((m) => [m, 0]));
	for (let pass = 0; pass <= recipes.length; pass++) {
		let changed = false;
		for (const { recipe, outputs } of recipes) {
			const ds = Object.keys(recipe.inputs).map((i) => depth.get(i));
			if (ds.some((d) => d === void 0)) continue;
			const d = Math.max(0, ...ds) + 1;
			for (const o of Object.keys(outputs)) if (d < (depth.get(o) ?? 1e400)) {
				depth.set(o, d);
				changed = true;
			}
		}
		if (!changed) break;
	}
	for (const { buildingId, recipe, outputs } of recipes) {
		if (!added.has(buildingId) && !Object.keys(outputs).some((o) => addedItemIds.has(o))) continue;
		for (const o of Object.keys(outputs)) {
			const d = depth.get(o);
			if (d === void 0 || d > 10) errors.push(`recipe ${recipe.id}: output ${o} is unreachable from raw materials within 10 recipe steps`);
		}
	}
	return errors;
}
/** Throws when the Config is invalid, so an invalid Config can never be loaded. */
function assertConfigValid(c = currentConfigContent()) {
	const errors = validateConfigContent(c);
	if (errors.length > 0) throw new Error(`Invalid Config:\n${errors.join("\n")}`);
}
assertConfigValid();
/**
* Production multipliers and scene layout per Official_Region id. Custom, unsourced presentation values carried over
* from the previous custom regions; the ladder itself reads `OFFICIAL_REGIONS`.
*/
var OFFICIAL_REGION_PRESENTATION = {
	green_valley: {
		outputMultipliers: {
			wood: 2,
			planks: 2,
			seeds: 2,
			timber: 2
		},
		mapLayout: {
			width: 40,
			height: 40,
			terrain: "forest",
			palette: {
				ground: "#4f7a45",
				accent: "#8b5a2b",
				water: "#4a8aa0"
			},
			props: [
				"pine_tree",
				"log_pile",
				"cabin"
			]
		}
	},
	cactus_canyon: {
		outputMultipliers: {
			glass: 2,
			cement: 2,
			bricks: 2
		},
		mapLayout: {
			width: 40,
			height: 40,
			terrain: "desert",
			palette: {
				ground: "#d8b172",
				accent: "#b5532f",
				water: "#5fa8b5"
			},
			props: [
				"cactus",
				"mesa_rock",
				"adobe_wall"
			]
		}
	},
	limestone_cliffs: {
		outputMultipliers: {
			metal: 2,
			minerals: 2,
			bricks: 2,
			cement: 2
		},
		mapLayout: {
			width: 40,
			height: 40,
			terrain: "coast",
			palette: {
				ground: "#8a8f98",
				accent: "#c0722c",
				water: "#3b6f9c"
			},
			props: [
				"crane",
				"container_stack",
				"smokestack"
			]
		}
	},
	frosty_fjords: {
		outputMultipliers: {
			metal: 2,
			minerals: 2,
			chemicals: 2
		},
		mapLayout: {
			width: 40,
			height: 40,
			terrain: "tundra",
			palette: {
				ground: "#dfe9f2",
				accent: "#4b6a8c",
				water: "#8ec5e0"
			},
			props: [
				"snow_pine",
				"ice_block",
				"steam_vent"
			]
		}
	},
	sunny_isles: {
		outputMultipliers: {
			seeds: 2,
			plastic: 2,
			vegetables: 2
		},
		mapLayout: {
			width: 40,
			height: 40,
			terrain: "island",
			palette: {
				ground: "#e6d9a8",
				accent: "#e0627a",
				water: "#2fa7c4"
			},
			props: [
				"palm_tree",
				"pier",
				"beach_hut"
			]
		}
	}
};
/** Regions that can no longer be founded but still resolve for existing cities (Req 4.10-4.12). */
var RETIRED_REGIONS = [{
	id: "tech",
	name: "Tech Highlands",
	theme: "Research campuses and glass towers on high ground",
	outputMultipliers: {
		plastic: 2,
		chemicals: 2,
		circuit: 2,
		phone: 2,
		glass: 2
	},
	mapLayout: {
		width: 40,
		height: 40,
		terrain: "highland",
		palette: {
			ground: "#9aa7b4",
			accent: "#3fb6c9",
			water: "#5a86b8"
		},
		props: [
			"antenna",
			"solar_panel",
			"glass_tower"
		]
	},
	regionalCurrency: {
		id: "highland_bits",
		name: "Highland Bits"
	},
	retired: true
}];
/** Every region definition for lookups of existing cities and currencies: the Official_Regions, then the retired ones. */
var ALL_REGION_DEFS = [...OFFICIAL_REGIONS.map((o) => ({
	id: o.id,
	name: o.name,
	theme: o.theme,
	regionalCurrency: {
		id: o.currency.id,
		name: o.currency.name
	},
	...OFFICIAL_REGION_PRESENTATION[o.id]
})), ...RETIRED_REGIONS];
var DISASTERS = {
	/** Schedule time slot length; one Disaster is rolled per slot. */
	slotMs: 6 * HOUR_MS$1,
	/** Chance that a slot holds a Disaster. */
	chancePerSlot: .2,
	/** Most slots a single settle looks back over. */
	maxCatchUpSlots: 8,
	/** Inclusive Disaster radius range in tiles. */
	radiusRange: [3, 8],
	/** Repair cost as a fraction of a building's coin cost (min 1 Simoleon) unless overridden. */
	repairCostFraction: .25,
	/** Per-building repair cost overrides in Simoleons (integer, at least 1). */
	repairCostOverrides: {},
	/** Service_Network kinds whose coverage discounts repair. */
	discountNetworks: ["fire", "police"],
	/** Fraction (0 to 1) taken off the repair cost when a discount network covers the building. */
	serviceRepairDiscount: .5
};
/** Regional goods: five per region, each priced only in that region's currency (Req 17.7). */
var REGIONAL_GOOD_SPECS = [
	{
		suffix: "keys",
		name: "Key Cache",
		price: 40,
		item: "golden_key",
		qty: 1
	},
	{
		suffix: "storage",
		name: "Storage Crate",
		price: 60,
		item: "storage_expansion",
		qty: 1
	},
	{
		suffix: "banner",
		name: "Regional Banner",
		price: 25,
		item: "city_banner",
		qty: 1
	},
	{
		suffix: "charm",
		name: "Regional Charm",
		price: 30,
		item: "lucky_coin",
		qty: 3
	},
	{
		suffix: "atlas",
		name: "Atlas Leaf",
		price: 80,
		item: "atlas_page",
		qty: 1
	}
];
var REGIONAL_STORE_ITEMS = ALL_REGION_DEFS.flatMap((r) => REGIONAL_GOOD_SPECS.map((g) => ({
	id: `${r.id}_${g.suffix}`,
	name: `${r.name} ${g.name}`,
	section: "regional",
	currency: "regional",
	price: g.price,
	regionId: r.id,
	specialItems: { [g.item]: g.qty }
})));
var STORE_ITEMS = [...BASE_STORE_ITEMS, ...REGIONAL_STORE_ITEMS];
// lib/game/plots.ts
var PLOT_BY_ID = new Map(PLOTS.map((p) => [p.id, p]));
function plotById(plotId) {
	return PLOT_BY_ID.get(plotId);
}
/** Id of the plot containing tile (x, y). Tiles outside the grid yield an id that is never unlocked. */
function plotIdForTile(x, y) {
	return `plot-${Math.floor(x / 8)}-${Math.floor(y / 8)}`;
}
function isPlotUnlocked(city, plotId) {
	return city.unlockedPlots.includes(plotId);
}
/** True when `plotId` shares an edge (not just a corner) with at least one unlocked plot. */
function adjacentUnlockedPlot(city, plotId) {
	const plot = PLOT_BY_ID.get(plotId);
	if (!plot) return false;
	return [
		[1, 0],
		[-1, 0],
		[0, 1],
		[0, -1]
	].some(([dx, dy]) => isPlotUnlocked(city, `plot-${plot.gx + dx}-${plot.gy + dy}`));
}
/** True when any tile lies on a locked plot. */
function touchesLockedPlot(city, tiles) {
	return tiles.some((t) => !isPlotUnlocked(city, plotIdForTile(t.x, t.y)));
}
/** Number of expansions already performed (unlocked plots beyond the starting set). */
function expansionsDone(city) {
	const starting = new Set(PLOTS.filter((p) => p.startsUnlocked).map((p) => p.id));
	return city.unlockedPlots.filter((id) => !starting.has(id)).length;
}
/**
* Cost of the NEXT expansion. Charged by the number of expansions already
* done (the Nth expansion costs what the plot of rank N costs), not by which
* plot is chosen, so the Nth expansion is always dearer than the first
* (Req 1.8) regardless of unlock order.
*/
function nextExpansionCost(city) {
	const nth = expansionsDone(city) + 1;
	return PLOTS.find((p) => p.rank === nth)?.expansionCost ?? PLOTS.reduce((a, b) => b.rank > a.rank ? b : a).expansionCost;
}
// lib/game/store.ts
function fail$27(code, message) {
	return {
		ok: false,
		error: {
			code,
			message
		}
	};
}
function storeItemById(id) {
	return STORE_ITEMS.find((i) => i.id === id);
}
function regionalCurrencyBalance(city, regionId) {
	return Math.max(0, Math.floor(city.regionalCurrency?.[regionId] ?? 0));
}
/** A region id of the founding ladder, a retired region or an Official_Region. */
function isKnownRegionId(regionId) {
	return ALL_REGION_DEFS.some((r) => r.id === regionId) || OFFICIAL_REGIONS.some((r) => r.id === regionId);
}
/** Credit Regional_Currency to the earning region only; other regions are untouched. */
function creditRegionalCurrency(city, regionId, amount) {
	if (!isKnownRegionId(regionId)) return fail$27("not_found", "Unknown region.");
	if (!Number.isInteger(amount) || amount < 1) return fail$27("invalid_state", "Amount must be a whole number of at least 1.");
	const next = {
		...city.regionalCurrency ?? {},
		[regionId]: regionalCurrencyBalance(city, regionId) + amount
	};
	return {
		ok: true,
		state: {
			...city,
			regionalCurrency: next
		},
		lines: [{
			resource: `regional:${regionId}`,
			delta: amount
		}]
	};
}
/** Debit Regional_Currency from one region only; rejects (unchanged) when the balance is below `amount`. A balance equal to `amount` leaves 0. */
function debitRegionalCurrency(city, regionId, amount) {
	if (!isKnownRegionId(regionId)) return fail$27("not_found", "Unknown region.");
	if (!Number.isInteger(amount) || amount < 1) return fail$27("invalid_state", "Amount must be a whole number of at least 1.");
	const balance = regionalCurrencyBalance(city, regionId);
	if (balance < amount) return fail$27("unaffordable", "Not enough Regional Currency.");
	const next = {
		...city.regionalCurrency ?? {},
		[regionId]: balance - amount
	};
	return {
		ok: true,
		state: {
			...city,
			regionalCurrency: next
		},
		lines: [{
			resource: `regional:${regionId}`,
			delta: -amount
		}]
	};
}
/** Units of `regionId` currency that can still be exchanged today, given units already exchanged today. */
function exchangeRemainingToday(exchangedToday) {
	return Math.max(0, REGIONAL_EXCHANGE.dailyLimit - Math.max(0, Math.floor(exchangedToday)));
}
/**
* Exchange Regional_Currency for Simoleons at REGIONAL_EXCHANGE.simoleonsPerUnit (Req 17.8).
* `exchangedToday` is the account's units already exchanged for this region on the current UTC day.
*/
function exchangeRegionalCurrency(city, regionId, amount, exchangedToday, now, idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate && duplicate.ok) return {
		ok: true,
		state: duplicate.state,
		lines: [],
		simoleonsGranted: 0
	};
	if (!isKnownRegionId(regionId)) return fail$27("not_found", "Unknown region.");
	if (!Number.isInteger(amount) || amount < 1) return fail$27("invalid_state", "Amount must be a whole number of at least 1.");
	if (amount > exchangeRemainingToday(exchangedToday)) return fail$27("limit_reached", "That is more than today's exchange limit allows.");
	const balance = regionalCurrencyBalance(city, regionId);
	if (balance < amount) return fail$27("insufficient_funds", "Not enough Regional Currency.");
	const granted = amount * REGIONAL_EXCHANGE.simoleonsPerUnit;
	const credited = addCurrency({
		...city,
		regionalCurrency: {
			...city.regionalCurrency ?? {},
			[regionId]: balance - amount
		}
	}, "simoleons", granted, `Exchanged ${amount} ${regionId} currency`, now, idempotencyKey, "regional_exchange");
	if (credited.entry.delta !== granted) return fail$27("limit_reached", "That exchange would exceed the Simoleon cap.");
	return {
		ok: true,
		state: withIdempotencyKey(credited.state, idempotencyKey),
		lines: [{
			resource: `regional:${regionId}`,
			delta: -amount
		}, {
			resource: "simoleons",
			delta: granted
		}],
		simoleonsGranted: granted
	};
}
function storePrice(item) {
	return {
		resource: item.currency === "regional" ? `regional:${item.regionId}` : item.currency,
		amount: item.price
	};
}
/**
* Buy a store item with in-game currency only. Rejects (state unchanged) when the
* balance is below the price or a granted Special_Item would exceed its holding cap.
* Pass-track items return `passTrack` for the caller to unlock; the price is still charged here.
*/
function purchaseStoreItem(city, itemId, now, idempotencyKey) {
	const item = storeItemById(itemId);
	if (!item) return fail$27("not_found", "Unknown store item.");
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate && duplicate.ok) return {
		ok: true,
		state: duplicate.state,
		lines: [],
		item
	};
	for (const [id, qty] of Object.entries(item.specialItems ?? {})) if ((city.specialItems[id] ?? 0) + qty > SPECIAL_ITEMS[id].maxHeld) return fail$27("limit_reached", `You can hold at most ${SPECIAL_ITEMS[id].maxHeld} ${SPECIAL_ITEMS[id].name}.`);
	let state = city;
	const lines = [];
	if (item.currency === "regional") {
		const region = item.regionId ?? "";
		const balance = regionalCurrencyBalance(city, region);
		if (balance < item.price) return fail$27("insufficient_funds", "Not enough Regional Currency.");
		state = {
			...state,
			regionalCurrency: {
				...state.regionalCurrency ?? {},
				[region]: balance - item.price
			}
		};
		lines.push({
			resource: `regional:${region}`,
			delta: -item.price
		});
	} else {
		const spent = spendCurrency(state, item.currency, item.price, "store_purchase", `Bought ${item.name} (Simulated)`, now, idempotencyKey);
		if (!spent.ok) return spent;
		state = spent.state;
		lines.push({
			resource: item.currency,
			delta: -item.price
		});
	}
	for (const [id, qty] of Object.entries(item.specialItems ?? {})) {
		state = addSpecialItem(state, id, qty, `Bought ${item.name} (Simulated)`, now, idempotencyKey).state;
		lines.push({
			resource: id,
			delta: qty
		});
	}
	return {
		ok: true,
		state: withIdempotencyKey(state, idempotencyKey),
		lines,
		item,
		passTrack: item.passTrack
	};
}
function hashString$5(text) {
	let h = 0x811c9dc5;
	for (let i = 0; i < text.length; i++) {
		h ^= text.charCodeAt(i);
		h = Math.imul(h, 16777619);
	}
	return h >>> 0;
}
/** Deterministic weighted draw from a tier's reward table. */
function drawKeyedReward(tier, seed) {
	const table = KEYED_REWARD_TABLES[tier];
	const total = table.reduce((sum, r) => sum + r.weight, 0);
	let roll = hashString$5(`${tier}:${seed}`) % total;
	for (const reward of table) {
		if (roll < reward.weight) return reward;
		roll -= reward.weight;
	}
	return table[table.length - 1];
}
/**
* Spend one key of `tier` and grant a reward from that tier's table. Without a key the
* request is rejected and nothing changes (all-or-nothing).
*/
function spendKey(city, tier, seed, now, idempotencyKey) {
	if (!(tier in KEYED_REWARD_TABLES)) return fail$27("not_found", "Unknown key.");
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate && duplicate.ok) return {
		ok: true,
		state: duplicate.state,
		lines: [],
		reward: KEYED_REWARD_TABLES[tier][0]
	};
	const reward = drawKeyedReward(tier, seed);
	for (const [id, qty] of Object.entries(reward.specialItems ?? {})) {
		const freed = id === tier ? 1 : 0;
		if ((city.specialItems[id] ?? 0) - freed + qty > SPECIAL_ITEMS[id].maxHeld) return fail$27("limit_reached", `You can hold at most ${SPECIAL_ITEMS[id].maxHeld} ${SPECIAL_ITEMS[id].name}.`);
	}
	const spent = spendSpecialItem(city, tier, 1, `Opened ${SPECIAL_ITEMS[tier].name}`, now, idempotencyKey, "keyed_reward");
	if (!spent.ok) return spent;
	let state = spent.state;
	const lines = [{
		resource: tier,
		delta: -1
	}];
	if (reward.simoleons) {
		state = addCurrency(state, "simoleons", reward.simoleons, `Keyed reward ${reward.id}`, now, idempotencyKey, "keyed_reward").state;
		lines.push({
			resource: "simoleons",
			delta: reward.simoleons
		});
	}
	if (reward.cityCash) {
		state = addCurrency(state, "cityCash", reward.cityCash, `Keyed reward ${reward.id}`, now, idempotencyKey, "keyed_reward").state;
		lines.push({
			resource: "cityCash",
			delta: reward.cityCash
		});
	}
	for (const [id, qty] of Object.entries(reward.specialItems ?? {})) {
		state = addSpecialItem(state, id, qty, `Keyed reward ${reward.id}`, now, idempotencyKey).state;
		lines.push({
			resource: id,
			delta: qty
		});
	}
	return {
		ok: true,
		state: withIdempotencyKey(state, idempotencyKey),
		lines,
		reward
	};
}
/** Use one Storage_Expansion_Item: deducts it and adds STORAGE_EXPANSION.amountPerUse capacity. */
function useStorageExpansion(city, now, idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate && duplicate.ok) return {
		ok: true,
		state: duplicate.state,
		lines: [],
		capacityAdded: 0
	};
	const used = Math.max(0, Math.floor(city.storageExpansionsUsed ?? 0));
	if (used >= STORAGE_EXPANSION.maxUses) return fail$27("limit_reached", "This city cannot take more storage expansions.");
	const spent = spendSpecialItem(city, "storage_expansion", 1, "Used Storage Expansion", now, idempotencyKey);
	if (!spent.ok) return spent;
	return {
		ok: true,
		state: withIdempotencyKey({
			...spent.state,
			storageExpansionsUsed: used + 1
		}, idempotencyKey),
		lines: [{
			resource: "storage_expansion",
			delta: -1
		}],
		capacityAdded: STORAGE_EXPANSION.amountPerUse
	};
}
/** Use one Land_Expansion_Item on a locked Plot that is adjacent to an unlocked Plot. */
function useLandExpansion(city, plotId, now, idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate && duplicate.ok) return {
		ok: true,
		state: duplicate.state,
		lines: []
	};
	if (!plotById(plotId)) return fail$27("not_found", "Unknown plot.");
	if (isPlotUnlocked(city, plotId)) return fail$27("invalid_state", "That plot is already unlocked.");
	if (!adjacentUnlockedPlot(city, plotId)) return fail$27("invalid_state", "Choose a plot that shares an edge with your unlocked land.");
	const spent = spendSpecialItem(city, "land_expansion", 1, `Unlocked ${plotId}`, now, idempotencyKey);
	if (!spent.ok) return spent;
	return {
		ok: true,
		state: withIdempotencyKey({
			...spent.state,
			unlockedPlots: [...spent.state.unlockedPlots, plotId]
		}, idempotencyKey),
		lines: [{
			resource: "land_expansion",
			delta: -1
		}]
	};
}
// lib/game/regions.ts
/**
* Pure Region assignment and change rules (Req 19.1, 19.2, 19.6, 19.7, 19.8).
* The server (`lib/server/regions.ts`) applies the same functions to rows it
* has locked, so the cap holds under both.
*/
/** Minimum time between two Region changes of one City (Req 19.6). */
var REGION_CHANGE_COOLDOWN_MS = 2592e6;
/**
* Residential population standing in `regionId` within this City, summed over
* the residents of its housing buildings. A Satellite_City counts only for its
* own themed region (legacy ids are mapped to Official_Region ids first); the
* Capital City (no `satelliteTheme`) counts toward every region.
*/
function regionPopulation(city, regionId) {
	const theme = city.satelliteTheme;
	if (theme !== void 0) {
		if ((RETIRED_REGION_MAP[theme] ?? theme) !== (RETIRED_REGION_MAP[regionId] ?? regionId)) return 0;
	}
	return city.buildings.reduce((sum, b) => {
		if (!isTierZone(b) || b.abandoned || BUILDING_BY_ID.get(b.type)?.category !== "housing") return sum;
		return sum + (b.residents ?? 0);
	}, 0);
}
/**
* Whether a City may move to the target Region now (Req 19.6, 19.7).
* `lastChangedAt` is null when the City never changed Region.
* `target` is null when the target Region does not exist.
*/
function checkRegionChange(input) {
	const { currentRegionId, target, lastChangedAt, now, max = MARKET.regionMaxCities } = input;
	if (!target) return {
		ok: false,
		error: "not_found"
	};
	if (target.id === currentRegionId) return {
		ok: false,
		error: "same_region"
	};
	if (lastChangedAt !== null && now - lastChangedAt < 2592e6) return {
		ok: false,
		error: "region_cooldown"
	};
	if (target.cityCount >= max) return {
		ok: false,
		error: "region_full"
	};
	return { ok: true };
}
function officialRegionById(id) {
	return activeCatalogue.find((r) => r.id === id);
}
/** True for a previous custom region that has no Official_Region; it stays resolvable by its old id (Req 2.5). */
function isRetiredRegion(id) {
	return Object.prototype.hasOwnProperty.call(RETIRED_REGION_MAP, id) && RETIRED_REGION_MAP[id] === null;
}
var hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
/** The Official_Region id for a legacy id, the id itself when it is not a legacy id, or null when the legacy id has no counterpart. */
function officialRegionId(id) {
	return hasOwn(RETIRED_REGION_MAP, id) ? RETIRED_REGION_MAP[id] : id;
}
/** Re-keys a record whose keys are region ids. Legacy keys with a counterpart move to the official id (summed with an existing value); unmapped keys stay as they are. */
function rekeyRegions(rec, merge) {
	const out = {};
	const renamed = [];
	for (const [k, v] of Object.entries(rec)) {
		const target = hasOwn(RETIRED_REGION_MAP, k) ? RETIRED_REGION_MAP[k] : null;
		const key = target ?? k;
		if (target !== null) renamed.push([k, target]);
		out[key] = hasOwn(out, key) ? merge(out[key], v) : v;
	}
	return {
		rec: out,
		renamed
	};
}
/**
* Remaps a city's legacy region ids to Official_Region ids, once (Req 2.4; audit-remediation Req 3.4).
* Covers `satelliteTheme`, the `regionalCurrency` balance keys and the `regionTimeSettings` keys, then sets the
* `regionMigratedAt` marker. A legacy id with no counterpart (`tech`, Req 3.5) is left as it is: the city is not
* modified for it and the caller reports the id. A city with nothing to remap, or with the marker set, is returned
* as the same object with no entry. The entry names the first conversion (the theme, else a currency or time key).
*/
function migrateRegion(city, now = Date.now()) {
	if (city.regionMigratedAt !== void 0) return { city };
	const renamed = [];
	let next = city;
	const previous = city.satelliteTheme;
	if (previous !== void 0 && hasOwn(RETIRED_REGION_MAP, previous) && RETIRED_REGION_MAP[previous] !== null) {
		renamed.push([previous, RETIRED_REGION_MAP[previous]]);
		next = {
			...next,
			satelliteTheme: RETIRED_REGION_MAP[previous]
		};
	}
	if (city.regionalCurrency) {
		const r = rekeyRegions(city.regionalCurrency, (a, b) => a + b);
		if (r.renamed.length > 0) {
			renamed.push(...r.renamed);
			next = {
				...next,
				regionalCurrency: r.rec
			};
		}
	}
	if (city.regionTimeSettings) {
		const r = rekeyRegions(city.regionTimeSettings, (a) => a);
		if (r.renamed.length > 0) {
			renamed.push(...r.renamed);
			next = {
				...next,
				regionTimeSettings: r.rec
			};
		}
	}
	if (renamed.length === 0) return { city };
	const [previousRegionId, mappedRegionId] = renamed[0];
	return {
		city: {
			...next,
			regionMigratedAt: now
		},
		changeLogEntry: {
			previousRegionId,
			mappedRegionId
		}
	};
}
var activeCatalogue = OFFICIAL_REGIONS;
var EXPORT_HQ_SUFFIX = "_export_hq";
/** Region id when `type` is that region's Export HQ building id, else null. */
function exportHqRegionId(type) {
	if (!type.endsWith(EXPORT_HQ_SUFFIX)) return null;
	const regionId = type.slice(0, -10);
	return OFFICIAL_REGIONS.some((r) => r.id === regionId) ? regionId : null;
}
/**
* Sells `qty` units of the region's Regional_Good at the Export HQ for the
* region's Regional_Currency (per-unit price from the region catalogue; goods
* with a null price cannot be exported). The
* HQ must be active and the City must be that region's Satellite_City. The
* Regional_Good leaves the inventory and the currency is credited in the same
* state transition; rejections leave the city untouched.
*/
function exportRegionalGood(city, buildingId, qty = 1, idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate && duplicate.ok) return {
		ok: true,
		state: duplicate.state,
		lines: []
	};
	const building = city.buildings.find((b) => b.id === buildingId);
	if (!building) return {
		ok: false,
		error: {
			code: "not_found",
			message: "Building not found."
		}
	};
	const regionId = exportHqRegionId(building.type);
	if (!regionId) return {
		ok: false,
		error: {
			code: "invalid_state",
			message: "That building is not an Export HQ."
		}
	};
	if (building.status !== "active") return {
		ok: false,
		error: {
			code: "under_construction",
			message: "The Export HQ is still under construction."
		}
	};
	if (city.satelliteTheme !== regionId) return {
		ok: false,
		error: {
			code: "invalid_state",
			message: "The Export HQ only operates in its own region."
		}
	};
	const good = officialRegionById(regionId).regionalGoods[0];
	if (!good) return {
		ok: false,
		error: {
			code: "invalid_state",
			message: "This region has no Regional Good."
		}
	};
	if (!Number.isInteger(qty) || qty < 1) return {
		ok: false,
		error: {
			code: "invalid_state",
			message: "Quantity must be a whole number of at least 1."
		}
	};
	const held = city.inventory[good.id] ?? 0;
	if (held < qty) return {
		ok: false,
		error: {
			code: "insufficient_input",
			message: `Not enough ${good.id}.`
		}
	};
	const inventory = {
		...city.inventory,
		[good.id]: held - qty
	};
	if (good.price === null) return {
		ok: false,
		error: {
			code: "invalid_state",
			message: "That Regional Good has no published price."
		}
	};
	const credited = creditRegionalCurrency({
		...city,
		inventory
	}, regionId, good.price * qty);
	if (!credited.ok) return credited;
	return {
		ok: true,
		state: withIdempotencyKey(credited.state, idempotencyKey),
		lines: credited.lines
	};
}
// lib/game/specializations.ts
var SPEC_BY_BUILDING = /* @__PURE__ */ new Map();
for (const spec of Object.values(SPECIALIZATIONS)) for (const def of spec.buildings) SPEC_BY_BUILDING.set(def.id, {
	spec,
	def
});
/**
* Hot_Spot boost multiplier for a building level: 1 + the sourced Boost fraction
* (`HOT_SPOT_BOOST_BY_LEVEL`), so level 1 is 1.15 and level 10 is 1.80. Strictly increasing,
* held at the max level. The multiplier is applied to the bonus of specialization buildings
* inside the Hot_Spot's Area — a Hot_Spot is an area booster, not a bonus source itself.
*/
function hotSpotBonusFactor(level) {
	return 1 + HOT_SPOT_BOOST_BY_LEVEL[Math.min(Math.max(1, Math.floor(level)), HOT_SPOT_BOOST_BY_LEVEL.length) - 1];
}
/** Boost fraction (0.15 to 0.80) a Hot_Spot building grants at its current level. */
function hotSpotBoost(b) {
	return hotSpotBonusFactor(b.level) - 1;
}
/**
* Rectangular Hot_Spot effect area in tile coordinates at the building's
* current level, centred on the Hot_Spot's footprint. 2x2 Hot_Spots use the
* `square` table; any other footprint uses the `wide` (2x3/3x2) table, oriented
* along the footprint's long axis. Source: `HOT_SPOT_AREA_BY_LEVEL`.
*/
function hotSpotAreaRect(b) {
	const def = BUILDING_BY_ID.get(b.type);
	const cls = def.width === 2 && def.height === 2 ? "square" : "wide";
	const table = HOT_SPOT_AREA_BY_LEVEL[cls];
	const a = table[Math.min(Math.max(1, Math.floor(b.level)), table.length) - 1];
	const wideAlongX = def.width >= def.height;
	const w = cls === "wide" && !wideAlongX ? a.h : a.w;
	const h = cls === "wide" && !wideAlongX ? a.w : a.h;
	const cx = b.x + def.width / 2;
	const cy = b.y + def.height / 2;
	return {
		x0: cx - w / 2,
		x1: cx + w / 2,
		y0: cy - h / 2,
		y1: cy + h / 2
	};
}
/** True when any tile of `target`'s footprint overlaps the Hot_Spot's Area rectangle. */
function inHotSpotArea(spec, target) {
	const r = hotSpotAreaRect(spec);
	return tilesOf$2(target).some((t) => t.x + 1 > r.x0 && t.x < r.x1 && t.y + 1 > r.y0 && t.y < r.y1);
}
/** Largest boost fraction among operational Hot_Spots whose Area covers `target`. */
function hotSpotBoostFor(target, hotSpots) {
	let best = 0;
	for (const { b } of hotSpots) if (inHotSpotArea(b, target)) best = Math.max(best, hotSpotBoost(b));
	return best;
}
/** Specialization and bonus definition for a building type, if it is a Specialization building. */
function specializationFor(buildingType) {
	return SPEC_BY_BUILDING.get(buildingType);
}
/** Req 7.2: a Specialization is unlocked once Population reaches its threshold. */
function isSpecializationUnlocked(population, spec) {
	return population >= spec.unlockPopulation;
}
/**
* Placement gating in the order of Req 7.3 (Population), 7.4 (level), 7.5
* (affordability). Returns null for non-Specialization buildings.
*/
function validateSpecializationPlacement(city, buildingType) {
	const found = SPEC_BY_BUILDING.get(buildingType);
	if (!found) return null;
	const { spec, def } = found;
	if (def.retired) return {
		code: "locked",
		message: `${def.name} is retired and can no longer be placed.`
	};
	if (!isSpecializationUnlocked(city.population, spec)) return {
		code: "locked",
		message: `${spec.name} unlocks at population ${spec.unlockPopulation} (current ${Math.floor(city.population)}).`
	};
	if (city.level < def.unlockLevel) return {
		code: "locked",
		message: `${def.name} unlocks at city level ${def.unlockLevel}.`
	};
	if (def.hotSpot) {
		const region = def.nativeRegion ?? "";
		const regionalCost = def.regionalCost ?? def.cost;
		if (Math.max(0, Math.floor(city.regionalCurrency?.[region] ?? 0)) < regionalCost) return {
			code: "unaffordable",
			message: `${def.name} costs ${regionalCost} ${region} Regional Currency.`
		};
		return null;
	}
	if (city.simoleons < def.cost) return {
		code: "unaffordable",
		message: "You can't afford that yet."
	};
	return null;
}
/** Req 7.7: complete, connected to a road, and not suspended for unpaid maintenance. */
function isSpecializationOperational(b) {
	return b.status === "active" && b.connected && !b.suspended;
}
function tilesOf$2(b) {
	const def = BUILDING_BY_ID.get(b.type);
	return def ? footprintTiles(def, b.x, b.y, b.rotation) : [];
}
/** Smallest tile-to-tile Euclidean distance between two footprints. */
function minTileDistance(a, b) {
	let best = 1e400;
	for (const p of a) for (const q of b) best = Math.min(best, Math.hypot(p.x - q.x, p.y - q.y));
	return best;
}
function inRadius(spec, target, radius) {
	if (radius <= 0) return false;
	return minTileDistance(tilesOf$2(spec), tilesOf$2(target)) <= radius;
}
/** Operational Specialization buildings (regardless of Population unlock; they could only be placed once unlocked). */
function operationalSpecs(buildings) {
	const out = [];
	for (const b of buildings) {
		const found = SPEC_BY_BUILDING.get(b.type);
		if (found && isSpecializationOperational(b)) out.push({
			b,
			def: found.def
		});
	}
	return out;
}
/**
* Additive happiness or tax-multiplier bonus applied to `zone` by operational
* Specialization buildings whose radius covers it (Req 7.8, 7.10), capped at
* SPECIALIZATION_CAPS. Only complete Residential zones/houses receive it.
*/
function specializationBonusFor(zone, buildings, type) {
	if (zone.status !== "active") return 0;
	const specs = operationalSpecs(buildings);
	const hotSpots = specs.filter(({ b }) => isHotSpotType(b.type));
	let sum = 0;
	for (const { b, def } of specs) {
		if (isHotSpotType(b.type)) continue;
		if (def.bonusType !== type || def.radius <= 0) continue;
		if (!inRadius(b, zone, def.radius)) continue;
		sum += def.bonusValue * (1 + hotSpotBoostFor(b, hotSpots));
	}
	return Math.min(sum, SPECIALIZATION_CAPS[type]);
}
/** Req 7.9: Population capacity bonus, once per operational building, independent of zones in range. */
function specializationPopulationCapacity(buildings) {
	const specs = operationalSpecs(buildings);
	const hotSpots = specs.filter(({ b }) => isHotSpotType(b.type));
	let sum = 0;
	for (const { b, def } of specs) {
		if (isHotSpotType(b.type)) continue;
		if (def.bonusType === "populationCapacity") sum += def.bonusValue * (1 + hotSpotBoostFor(b, hotSpots));
	}
	return Math.min(sum, SPECIALIZATION_CAPS.populationCapacity);
}
/**
* Operational Specialization buildings whose coverage radius reaches `zone`,
* with their Specialization and building defs. Used by Epic Projects to find
* the Specializations that can sponsor a residential zone.
*/
function coveringSpecializationBuildings(zone, buildings) {
	const out = [];
	for (const b of buildings) {
		const found = SPEC_BY_BUILDING.get(b.type);
		if (!found || !isSpecializationOperational(b)) continue;
		if (found.def.radius <= 0) continue;
		if (inRadius(b, zone, found.def.radius)) out.push({
			b,
			spec: found.spec,
			def: found.def
		});
	}
	return out;
}
/**
* Req 7.11: multiplier (0..1) applied to a road segment's traffic load. Only
* applies once the Transportation Specialization is unlocked; reductions from
* several buildings add and the result never falls below zero.
*/
function trafficReductionMultiplier(road, buildings, population) {
	if (!isSpecializationUnlocked(population, SPECIALIZATIONS.transportation)) return 1;
	let reduction = 0;
	for (const { b, def } of operationalSpecs(buildings)) {
		if (!def.trafficReduction || def.radius <= 0) continue;
		if (inRadius(b, road, def.radius)) reduction += def.trafficReduction;
	}
	return Math.max(0, 1 - reduction);
}
// lib/game/hotspots.ts
function fail$26(code, message) {
	return {
		ok: false,
		error: {
			code,
			message
		}
	};
}
/**
* Regional_Currency cost to raise a Hot_Spot from `level` to `level + 1`; the last entry holds
* past the table. `wide` selects the sourced 2x3/3x2 table (roster entries whose footprint is
* not 2x2); every other Hot_Spot uses the 2x2 table.
*/
function hotSpotUpgradeCost(level, wide = false) {
	const t = wide ? HOT_SPOT_UPGRADE_COST_2X3_BY_LEVEL : HOT_SPOT_UPGRADE_COST_BY_LEVEL;
	return t[Math.min(Math.max(1, Math.floor(level)), t.length) - 1];
}
/** Maps a legacy region id (`forest`) and an Official_Region id (`green_valley`) to one comparable id. */
function canonicalRegionId(id) {
	return RETIRED_REGION_MAP[id] ?? id;
}
/**
* Pure placement predicate (Req 16.2). `regionId` is the Region the Hot_Spot is placed in; `undefined` means the
* Capital City. Non-Hot_Spot types are always allowed. Under the sourced `any_region` rule every placement is
* allowed; under `native_only` only the native region and nothing else is.
*/
function hotSpotPlacementAllowed(buildingType, regionId, rule = HOT_SPOT_PLACEMENT_RULE) {
	if (!isHotSpotType(buildingType)) return true;
	if (rule === "any_region") return true;
	const native = specializationFor(buildingType)?.def.nativeRegion;
	if (!native || regionId === void 0) return false;
	return canonicalRegionId(regionId) === canonicalRegionId(native);
}
/** Error text for a rejected Hot_Spot placement (Req 16.3). */
function hotSpotPlacementError() {
	return {
		code: "invalid_state",
		message: "This Hot Spot is not allowed in this Region."
	};
}
/** Debit the native-region currency, raise the level by exactly 1, all or nothing (Req 16.4, 16.5). */
function upgradeHotSpot(city, buildingId, now = Date.now(), idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate) return duplicate;
	const building = city.buildings.find((b) => b.id === buildingId);
	if (!building) return fail$26("not_found", "Building not found.");
	if (!isHotSpotType(building.type)) return fail$26("invalid_state", "Only a Hot Spot can be upgraded.");
	const { nativeRegion, maxLevel } = specializationFor(building.type)?.def ?? {};
	if (!nativeRegion || !maxLevel) return fail$26("invalid_state", "This Hot Spot cannot be upgraded.");
	const level = Math.max(1, Math.floor(building.level));
	if (level >= maxLevel) return fail$26("max_level", "Maximum level reached: that Hot Spot cannot be upgraded further.");
	const entry = HOT_SPOT_ROSTER.find((h) => h.id === building.type);
	if (!entry) return fail$26("invalid_state", "Unknown Hot Spot.");
	const wide = entry.width * entry.height === 6;
	const needPop = HOT_SPOT_UPGRADE_POPULATION[entry.specialization][level];
	const pop = regionPopulation(city, nativeRegion);
	if (needPop !== void 0 && pop < needPop) return fail$26("invalid_state", `Needs ${needPop} population in the native region.`);
	const debited = debitRegionalCurrency(city, nativeRegion, hotSpotUpgradeCost(level, wide));
	if (!debited.ok) return {
		ok: false,
		error: debited.error
	};
	return {
		ok: true,
		state: withIdempotencyKey({
			...debited.state,
			buildings: debited.state.buildings.map((b) => b.id === buildingId ? {
				...b,
				level: level + 1
			} : b)
		}, idempotencyKey)
	};
}
// lib/game/economy.catalogue.ts
var FOCUS_IDS = [
	"agriculture",
	"manufacturing",
	"commerce",
	"logistics"
];
var ECONOMY = {
	focusUnlockLevel: 10,
	focusChangeCooldownMs: 6048e5,
	/** Simoleons charged for switching focus (the first choice is free). */
	focusChangeFee: 5e3,
	techUnlockLevel: 12,
	maxCraftTimeReduction: .5,
	maxMaintenanceReduction: .5,
	/** The sell fee never drops below this fraction, however many reductions stack. */
	minSellFee: .02
};
var FOCUS_DEFS = {
	agriculture: {
		id: "agriculture",
		name: "Agriculture",
		blurb: "Seed, Grain, Sugar and Cotton factories work 25% faster.",
		effects: { speed: {
			seeds: .25,
			grain: .25,
			sugar: .25,
			cotton: .25
		} }
	},
	manufacturing: {
		id: "manufacturing",
		name: "Manufacturing",
		blurb: "Every factory and craft shop works 15% faster.",
		effects: { craftTime: .15 }
	},
	commerce: {
		id: "commerce",
		name: "Commerce",
		blurb: "+10% taxes and 1.5 points off the market fee.",
		effects: {
			tax: .1,
			feeReduction: .015
		}
	},
	logistics: {
		id: "logistics",
		name: "Logistics",
		blurb: "Metal, Wood, Plastic and Minerals factories work 15% faster, 1 point off the market fee, 25% cheaper Region links and 2 extra link slots.",
		effects: {
			speed: {
				metal: .15,
				wood: .15,
				plastic: .15,
				minerals: .15
			},
			feeReduction: .01,
			linkCost: .25,
			linkSlots: 2
		}
	}
};
var TECH_BRANCHES = [
	"agriculture",
	"manufacturing",
	"transportation",
	"utilities",
	"commercial",
	"environmental"
];
var TECH_BRANCH_LABELS = {
	agriculture: {
		name: "Agriculture",
		perTier: "Seed, Grain, Sugar and Cotton factories work 10% faster per tier"
	},
	manufacturing: {
		name: "Manufacturing",
		perTier: "Every factory and craft shop works 5% faster per tier"
	},
	transportation: {
		name: "Transportation",
		perTier: "Metal, Wood, Plastic and Minerals factories work 8% faster per tier"
	},
	utilities: {
		name: "Utilities",
		perTier: "8% lower maintenance per tier"
	},
	commercial: {
		name: "Commercial economy",
		perTier: "+2% taxes and 0.5 points off the market fee per tier"
	},
	environmental: {
		name: "Environmental technology",
		perTier: "+4% taxes per tier (cleaner city, happier taxpayers)"
	}
};
var BRANCH_EFFECTS = {
	agriculture: { speed: {
		seeds: .1,
		grain: .1,
		sugar: .1,
		cotton: .1
	} },
	manufacturing: { craftTime: .05 },
	transportation: { speed: {
		metal: .08,
		wood: .08,
		plastic: .08,
		minerals: .08
	} },
	utilities: { maintenance: .08 },
	commercial: {
		tax: .02,
		feeReduction: .005
	},
	environmental: { tax: .04 }
};
var TIER_COST = [
	2e3,
	8e3,
	25e3
];
var TIER_DURATION_MS = [
	18e5,
	72e5,
	288e5
];
var TIER_NAMES = [
	"I",
	"II",
	"III"
];
var TECH_DEFS = Object.fromEntries(TECH_BRANCHES.flatMap((branch) => Array.from({ length: 3 }, (_, i) => {
	const def = {
		id: `${branch}_${i + 1}`,
		branch,
		tier: i + 1,
		name: `${TECH_BRANCH_LABELS[branch].name} ${TIER_NAMES[i]}`,
		cost: TIER_COST[i],
		durationMs: TIER_DURATION_MS[i],
		minLevel: ECONOMY.techUnlockLevel + i * 2,
		effects: BRANCH_EFFECTS[branch]
	};
	return [def.id, def];
})));
var TECH_IDS = Object.keys(TECH_DEFS);
/** Municipal exchange: a guaranteed but unattractive buyer and seller of ordinary goods. */
var MUNICIPAL = {
	/** Extra fee on what the exchange pays the player, on top of the price spread. */
	sellFee: .1,
	/** Daily gross value (Simoleons, buying + selling) per player; resets at 00:00 UTC. */
	dailyCapBase: 2e3,
	dailyCapPerLevel: 250
};
// lib/game/economyModifiers.ts
/** Technologies that count as researched at `now` (the active one counts once its timer has run out). */
function completedTechIds(city, now) {
	const done = city.tech?.done ?? [];
	const active = city.tech?.active;
	return active && active.endsAt <= now && !done.includes(active.id) ? [...done, active.id] : [...done];
}
function economyModifiers(city, now) {
	const sources = [];
	if (city.economicFocus && FOCUS_DEFS[city.economicFocus]) sources.push(FOCUS_DEFS[city.economicFocus].effects);
	for (const id of completedTechIds(city, now)) if (TECH_DEFS[id]) sources.push(TECH_DEFS[id].effects);
	const mods = {
		speed: {},
		craftTime: 0,
		tax: 0,
		feeReduction: 0,
		maintenance: 0,
		linkCost: 0,
		linkSlots: 0
	};
	for (const e of sources) {
		for (const [r, v] of Object.entries(e.speed ?? {})) mods.speed[r] = (mods.speed[r] ?? 0) + v;
		mods.craftTime += e.craftTime ?? 0;
		mods.tax += e.tax ?? 0;
		mods.feeReduction += e.feeReduction ?? 0;
		mods.maintenance += e.maintenance ?? 0;
		mods.linkCost += e.linkCost ?? 0;
		mods.linkSlots += e.linkSlots ?? 0;
	}
	mods.craftTime = Math.min(ECONOMY.maxCraftTimeReduction, mods.craftTime);
	mods.maintenance = Math.min(ECONOMY.maxMaintenanceReduction, mods.maintenance);
	mods.linkCost = Math.min(.9, mods.linkCost);
	return mods;
}
/** The seller fee fraction for a City with these modifiers (never below ECONOMY.minSellFee). */
function sellFeeFractionFor(mods) {
	return Math.max(ECONOMY.minSellFee, MARKET.sellFeeFraction - mods.feeReduction);
}
// lib/game/coverage.ts
var NET_KINDS = [
	"power",
	"water",
	"sewage",
	"garbage",
	"fire",
	"police",
	"clinic",
	"school",
	"transport",
	"control"
];
/** Networks whose providers serve whole Residential_Zones by tile range, nearest first. */
var ZONE_NETS = /* @__PURE__ */ new Set([
	"sewage",
	"garbage",
	"transport"
]);
/** Maintenance cost per connected hour, by building type id (from SERVICE_NETWORKS). */
function maintenancePerHourFor(type) {
	for (const net of Object.values(SERVICE_NETWORKS)) {
		const spec = net.buildings.find((x) => x.id === type);
		if (spec) return spec.maintenancePerHour;
	}
	return 0;
}
/** Residential definition id driving a zone building, if it is one. */
function zoneDefinitionId(b) {
	if (b.tier !== void 0 && residentialDefinition(b.tier)) return b.tier;
	if (b.plan !== void 0 || b.residents !== void 0) return residentialDefinitionForType(b.type)?.id;
}
/** Service-demand units a residential zone requires from each service network (1/2/5). */
function zoneServiceDemandUnits(b) {
	const defId = zoneDefinitionId(b);
	if (!defId) return 0;
	return RESIDENTIAL_SERVICE_DEMAND_UNITS[residentialDefinition(defId).serviceDemand];
}
/** Residents a Residential_Zone (or legacy house) can hold at its current stage/level. */
function zoneCapacityPeople(b, def) {
	const defId = zoneDefinitionId(b);
	if (defId) return residentialStageCapacity(defId, b.evolutionStage ?? 0);
	return (HOUSING_CAPACITY[def.id] ?? def.needs?.power ?? 1) * Math.pow(HOUSING_UPGRADES.capacityMultiplierPerLevel, b.level - 1);
}
/** Capacity units a zone demands from a sewage/garbage/transport network. */
function zoneNetDemand(b, def, kind) {
	const zoneUnits = zoneServiceDemandUnits(b);
	if (zoneUnits > 0) return zoneUnits;
	const per = kind === "sewage" || kind === "garbage" ? SERVICE_NETWORKS[kind].demandPerResident : 0;
	if (per > 0) return Math.max(1, Math.ceil(zoneCapacityPeople(b, def) * per));
	return Math.max(1, Math.ceil(zoneCapacityPeople(b, def) / 4));
}
/** Tax multiplier and happiness reduction a zone suffers from unserved sewage/garbage. */
function unservedPenalty(cov, id) {
	let taxMultiplier = 1;
	let happiness = 0;
	for (const svc of ESSENTIAL_SERVICES) {
		if (svc.id === "power" || svc.id === "water" || svc.id === "police") continue;
		const p = SERVICE_PENALTIES[svc.id];
		if (p && cov.unserved[svc.net].includes(id)) {
			taxMultiplier *= p.taxMultiplier;
			happiness += p.happiness;
		}
	}
	return {
		taxMultiplier,
		happiness
	};
}
function emptyCoverage() {
	const served = {};
	const unserved = {};
	for (const k of NET_KINDS) {
		served[k] = /* @__PURE__ */ new Set();
		unserved[k] = [];
	}
	return {
		served,
		unserved,
		load: {}
	};
}
function isFinishedConnected(b) {
	return b.status === "active" && b.connected && !b.damage;
}
/** Zones that take part in sewage/garbage/transport allocation. */
function isAllocatableZone(b, def) {
	return def.category === "housing";
}
/** Capacity a legacy (non-zone) housing building demands on a utility network, in households. */
function houseDemandUnits(b, def) {
	const capacity = (HOUSING_CAPACITY[def.id] ?? def.needs?.power ?? 1) * Math.pow(HOUSING_UPGRADES.capacityMultiplierPerLevel, b.level - 1);
	return Math.max(1, Math.ceil(capacity / 4));
}
/** Demand a building places on power/water, in units. 0 = doesn't consume. */
function utilityDemand(b, def, kind) {
	if (def.category === "road" || def.category === "park") return 0;
	if (def.category === "housing") {
		const zoneUnits = zoneServiceDemandUnits(b);
		return zoneUnits > 0 ? zoneUnits : houseDemandUnits(b, def);
	}
	return def.needs?.[kind] ?? 0;
}
function center(b, def) {
	const swap = b.rotation === 1 || b.rotation === 3;
	const w = swap ? def.height : def.width;
	const h = swap ? def.width : def.height;
	return {
		x: b.x + (w - 1) / 2,
		y: b.y + (h - 1) / 2
	};
}
function dist(a, b) {
	return Math.hypot(a.x - b.x, a.y - b.y);
}
function footprintOrigin(b, def) {
	const swap = b.rotation === 1 || b.rotation === 3;
	return {
		x: b.x,
		y: b.y,
		w: swap ? def.height : def.width,
		h: swap ? def.width : def.height
	};
}
/** Distance from a point to the nearest tile of a building's footprint. */
function distToFootprint(p, b, def) {
	const f = footprintOrigin(b, def);
	const dx = Math.max(f.x - p.x, 0, p.x - (f.x + f.w - 1));
	const dy = Math.max(f.y - p.y, 0, p.y - (f.y + f.h - 1));
	return Math.hypot(dx, dy);
}
/**
* Assign every consumer to the nearest provider with spare capacity.
* Power is resolved before water so providers that need power (Pump Station)
* only count once the power network is known.
*/
function computeCoverage(buildings) {
	const cov = emptyCoverage();
	const defs = /* @__PURE__ */ new Map();
	const finished = buildings.filter(isFinishedConnected);
	for (const b of finished) {
		const d = defFor(b);
		if (d) defs.set(b.id, d);
	}
	const resolveZoneNet = (kind) => {
		const providers = [];
		const zones = [];
		for (const b of finished) {
			const def = defs.get(b.id);
			if (!def) continue;
			const svc = serviceOf(def, kind);
			if (svc?.capacity && !b.suspended) {
				const c = center(b, def);
				providers.push({
					id: b.id,
					kind,
					capacity: svc.capacity,
					used: 0,
					range: svc.radius,
					x: c.x,
					y: c.y
				});
			}
			if (isAllocatableZone(b, def)) zones.push({
				b,
				def,
				demand: zoneNetDemand(b, def, kind),
				c: center(b, def)
			});
		}
		providers.sort((a, b2) => a.id < b2.id ? -1 : a.id > b2.id ? 1 : 0);
		const served = /* @__PURE__ */ new Set();
		for (const p of providers) {
			const inRange = zones.filter((z) => !served.has(z.b.id) && distToFootprint(p, z.b, z.def) <= p.range).map((z) => ({
				z,
				d: dist(p, z.c)
			})).sort((a, b2) => a.d - b2.d || (a.z.b.id < b2.z.b.id ? -1 : a.z.b.id > b2.z.b.id ? 1 : 0));
			for (const { z } of inRange) {
				if (p.used + z.demand > p.capacity) continue;
				p.used += z.demand;
				served.add(z.b.id);
			}
			cov.load[p.id] = {
				kind,
				capacity: p.capacity,
				used: p.used,
				range: p.range
			};
		}
		const ordered = [...zones].sort((a, b2) => a.b.id < b2.b.id ? -1 : a.b.id > b2.b.id ? 1 : 0);
		for (const z of ordered) if (served.has(z.b.id)) cov.served[kind].add(z.b.id);
		else cov.unserved[kind].push(z.b.id);
	};
	const resolveNet = (kind) => {
		const providers = [];
		const consumers = [];
		for (const b of finished) {
			const def = defs.get(b.id);
			if (!def) continue;
			const c = center(b, def);
			if (kind === "power" || kind === "water") {
				const amount = b.suspended ? 0 : def.provides?.[kind] ?? 0;
				if (amount > 0) providers.push({
					id: b.id,
					kind,
					capacity: amount,
					used: 0,
					range: def.provides.range,
					x: c.x,
					y: c.y
				});
			} else {
				const svc = serviceOf(def, kind);
				if (svc?.capacity && !b.suspended) providers.push({
					id: b.id,
					kind,
					capacity: svc.capacity,
					used: 0,
					range: svc.radius,
					x: c.x,
					y: c.y
				});
			}
			if (kind === "power" || kind === "water") {
				const demand = utilityDemand(b, def, kind);
				if (demand > 0) {
					const priority = def.category === "service" || b.type === "city_hall" ? 0 : def.category === "housing" ? 1 : def.category === "commercial" ? 2 : 3;
					consumers.push({
						id: b.id,
						kind,
						demand,
						priority,
						x: c.x,
						y: c.y
					});
				}
			} else if (kind === "control") {
				if (OMEGA_BUILDING_TYPES.includes(b.type)) consumers.push({
					id: b.id,
					kind,
					demand: 1,
					priority: 0,
					x: c.x,
					y: c.y
				});
			} else if (def.category === "housing") consumers.push({
				id: b.id,
				kind,
				demand: zoneServiceDemandUnits(b) || houseDemandUnits(b, def),
				priority: 0,
				x: c.x,
				y: c.y
			});
		}
		const activeProviders = providers.filter((p) => {
			const b = buildings.find((x) => x.id === p.id);
			const def = b ? defs.get(b.id) : void 0;
			if (!b || !def) return false;
			if (kind === "water" && def.needs?.power && !cov.served.power.has(b.id)) return false;
			if (kind === "power" && def.needs?.water && !cov.served.water.has(b.id)) return false;
			if (kind === "control" && def.needs?.power && !cov.served.power.has(b.id)) return false;
			return true;
		});
		consumers.sort((a, b2) => a.priority - b2.priority || a.id.localeCompare(b2.id));
		for (const consumer of consumers) {
			let best = null;
			let bestDist = 1e400;
			for (const p of activeProviders) {
				if (p.used + consumer.demand > p.capacity) continue;
				const d = dist(consumer, p);
				if (d <= p.range && d < bestDist) {
					best = p;
					bestDist = d;
				}
			}
			if (best) {
				best.used += consumer.demand;
				cov.served[kind].add(consumer.id);
				cov.load[best.id] = {
					kind,
					capacity: best.capacity,
					used: best.used,
					range: best.range
				};
			} else cov.unserved[kind].push(consumer.id);
		}
		for (const p of activeProviders) if (!cov.load[p.id]) cov.load[p.id] = {
			kind,
			capacity: p.capacity,
			used: p.used,
			range: p.range
		};
	};
	resolveNet("power");
	resolveNet("water");
	resolveNet("fire");
	resolveNet("police");
	resolveNet("clinic");
	resolveNet("school");
	resolveNet("control");
	for (const k of NET_KINDS) if (ZONE_NETS.has(k)) resolveZoneNet(k);
	return cov;
}
/** True when the building may actually work this tick. */
function isOperational(b, def, cov) {
	if (b.status !== "active" || !b.connected) return false;
	if (b.suspended || b.damage) return false;
	if (def.needs?.power && !cov.served.power.has(b.id)) return false;
	if (def.needs?.water && !cov.served.water.has(b.id)) return false;
	return true;
}
// lib/game/omega.ts
function fail$25(code, message, missing) {
	return {
		ok: false,
		error: {
			code,
			message
		},
		...missing ? { missing } : {}
	};
}
/** The city's OMEGA state, with defaults when it has none yet. */
function omegaOf(city) {
	return city.omega ?? {
		buildings: {},
		neoSimoleons: 0,
		neoBankAccrual: 0,
		skyBridges: [],
		drones: []
	};
}
function withOmega(city, omega) {
	return {
		...city,
		omega
	};
}
function isOmegaResidential(type) {
	return OMEGA_RESIDENTIAL_TYPES.includes(type);
}
/** Current OMEGA level of a building: the registry value, else the building's own level. */
function omegaLevelOf(city, building) {
	return omegaOf(city).buildings[building.id]?.level ?? building.level;
}
/**
* Place an OMEGA building in the main city at level 1 and deduct its Simoleon cost
* (Req 6.1). Occupied or locked tiles and low balances are rejected with the city unchanged (Req 6.2).
*/
function placeOmegaBuilding(city, type, x, y, now, idempotencyKey) {
	if (!OMEGA_BUILDING_TYPES.includes(type)) return fail$25("not_found", "That is not an OMEGA building.");
	if (type === "omega_lab") {
		if (city.buildings.filter((b) => b.type === "omega_lab").length >= 6) return fail$25("limit_reached", `Maximum of 6 OMEGA Labs per city.`);
	}
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate && duplicate.ok) return {
		ok: true,
		state: duplicate.state
	};
	const known = new Set(city.buildings.map((b) => b.id));
	const placed = placeBuilding(city, {
		type,
		x,
		y
	}, now, idempotencyKey);
	if (!placed.ok) return placed;
	const created = placed.state.buildings.find((b) => !known.has(b.id));
	if (!created) return {
		ok: true,
		state: placed.state
	};
	const omega = omegaOf(placed.state);
	return {
		ok: true,
		state: withOmega(placed.state, {
			...omega,
			buildings: {
				...omega.buildings,
				[created.id]: { level: 1 }
			}
		})
	};
}
function held(record, id) {
	return record?.[id] ?? 0;
}
function subtract(record, need) {
	const out = { ...record ?? {} };
	for (const [id, qty] of Object.entries(need)) {
		const left = (out[id] ?? 0) - qty;
		if (left > 0) out[id] = left;
		else delete out[id];
	}
	return out;
}
/** Total held research items of one container tier (named items and legacy `omega_item_N` ids). */
function omegaResearchTierHeld(research, tier) {
	let total = 0;
	for (const [id, qty] of Object.entries(research ?? {})) if (omegaResearchItemTier(id) === tier) total += qty ?? 0;
	return total;
}
/** Consume `qty` held items of one research tier, taking ids in sorted order so the result is deterministic. */
function subtractResearchTier(record, tier, qty) {
	const out = { ...record ?? {} };
	for (const id of Object.keys(out).sort()) {
		if (qty <= 0) break;
		if (omegaResearchItemTier(id) !== tier) continue;
		const take = Math.min(out[id] ?? 0, qty);
		const left = (out[id] ?? 0) - take;
		if (left > 0) out[id] = left;
		else delete out[id];
		qty -= take;
	}
	return out;
}
/**
* Raise an OMEGA residence by exactly one level, consuming its Simoleons, components and
* research items together (Req 6.4). When anything is missing, nothing changes and every
* shortfall is returned with its required and held quantity (Req 6.7).
*/
function upgradeOmegaBuilding(city, buildingId, now, idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate && duplicate.ok) return {
		ok: true,
		state: duplicate.state
	};
	const building = city.buildings.find((b) => b.id === buildingId);
	if (!building) return fail$25("not_found", "Building not found.");
	if (!isOmegaResidential(building.type)) return fail$25("invalid_state", "Only OMEGA residences can be upgraded.");
	if (building.status !== "active") return fail$25("under_construction", "Wait for construction to finish.");
	const level = omegaLevelOf(city, building);
	const next = OMEGA_UPGRADE_LEVELS.find((l) => l.level === level + 1);
	if (level >= 6 || !next) return fail$25("limit_reached", "This building is at its highest level.");
	const omega = omegaOf(city);
	const missing = [];
	if (city.simoleons < next.simoleonCost) missing.push({
		itemId: "simoleons",
		required: next.simoleonCost,
		held: city.simoleons
	});
	for (const [id, qty] of Object.entries(next.components)) if (held(omega.components, id) < qty) missing.push({
		itemId: id,
		required: qty,
		held: held(omega.components, id)
	});
	for (const [key, qty] of Object.entries(next.researchTiers)) {
		if (qty === void 0) continue;
		const tier = Number(key);
		const heldCount = omegaResearchTierHeld(omega.research, tier);
		if (heldCount < qty) missing.push({
			itemId: OMEGA_RESEARCH_TIER_ITEM_IDS[tier],
			required: qty,
			held: heldCount
		});
	}
	if (missing.length) return fail$25("unaffordable", "Missing resources for this OMEGA upgrade.", missing);
	let research = { ...omega.research ?? {} };
	for (const [key, qty] of Object.entries(next.researchTiers)) if (qty !== void 0) research = subtractResearchTier(research, Number(key), qty);
	const spent = spendCurrency(city, "simoleons", next.simoleonCost, "upgrade_cost", `Upgraded OMEGA building to level ${next.level}`, now, idempotencyKey);
	if (!spent.ok) return fail$25(spent.error.code, spent.error.message);
	return {
		ok: true,
		state: withIdempotencyKey(withOmega({
			...spent.state,
			buildings: spent.state.buildings.map((b) => b.id === buildingId ? {
				...b,
				level: next.level
			} : b)
		}, {
			...omega,
			buildings: {
				...omega.buildings,
				[buildingId]: { level: next.level }
			},
			components: subtract(omega.components, next.components),
			research
		}), idempotencyKey)
	};
}
function productionBuilding(city, buildingId, type, label) {
	const building = city.buildings.find((b) => b.id === buildingId);
	if (!building || building.type !== type) return {
		ok: false,
		result: fail$25("not_found", `${label} not found.`)
	};
	if (building.status !== "active") return {
		ok: false,
		result: fail$25("under_construction", `${label} is still under construction.`)
	};
	return {
		ok: true,
		building
	};
}
function freeSlotIndex(slots, buildingId, count) {
	const used = new Set(slots.filter((s) => s.buildingId === buildingId).map((s) => s.index));
	for (let i = 0; i < count; i++) if (!used.has(i)) return i;
	return null;
}
function slotId(buildingId, index, now) {
	return `omega-slot-${buildingId}-${index}-${now}`;
}
/** Start one OMEGA component in a free OMEGA_Lab slot for the Lab production cost (Req 6.5). */
function startLabProduction(city, buildingId, componentId, now, idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate && duplicate.ok) return {
		ok: true,
		state: duplicate.state
	};
	const found = productionBuilding(city, buildingId, OMEGA_LAB_TYPE, "OMEGA Lab");
	if (!found.ok) return found.result;
	const seconds = OMEGA_LAB_DURATION_SECONDS[componentId];
	if (seconds === void 0) return fail$25("invalid_recipe", "Unknown OMEGA component.");
	const omega = omegaOf(city);
	const slots = omega.slots ?? [];
	const index = freeSlotIndex(slots, buildingId, 1);
	if (index === null) return fail$25("slots_full", "Every OMEGA Lab slot is busy.");
	const spent = spendCurrency(city, "simoleons", OMEGA_LAB_PRODUCTION_COST, "production_input", "OMEGA Lab production", now, idempotencyKey);
	if (!spent.ok) return fail$25(spent.error.code, spent.error.message);
	const slot = {
		id: slotId(buildingId, index, now),
		buildingId,
		kind: "lab",
		index,
		outputId: componentId,
		startedAt: now,
		endsAt: now + seconds * 1e3
	};
	return {
		ok: true,
		state: withIdempotencyKey(withOmega(spent.state, {
			...omega,
			slots: [...slots, slot]
		}), idempotencyKey)
	};
}
/** Start one research item in a free OMEGA_Research_Center slot, consuming one component (Req 6.6). */
function startResearch(city, buildingId, componentId, now, idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate && duplicate.ok) return {
		ok: true,
		state: duplicate.state
	};
	const found = productionBuilding(city, buildingId, OMEGA_RESEARCH_CENTER_TYPE, "OMEGA Research Center");
	if (!found.ok) return found.result;
	const recipe = OMEGA_RESEARCH_RECIPES[componentId];
	if (!recipe) return fail$25("invalid_recipe", "Unknown OMEGA component.");
	const omega = omegaOf(city);
	const slots = omega.slots ?? [];
	const index = freeSlotIndex(slots, buildingId, 4);
	if (index === null) return fail$25("slots_full", "Every OMEGA Research Center slot is busy.");
	if (held(omega.components, componentId) < 1) return fail$25("insufficient_input", "Not enough OMEGA components.", [{
		itemId: componentId,
		required: 1,
		held: held(omega.components, componentId)
	}]);
	const slotIdValue = slotId(buildingId, index, now);
	const slot = {
		id: slotIdValue,
		buildingId,
		kind: "research",
		index,
		outputId: selectOmegaResearchItem(`${slotIdValue}:${componentId}`),
		startedAt: now,
		endsAt: now + recipe.durationSeconds * 1e3,
		approximate: !omegaResearchWeightsKnown()
	};
	return {
		ok: true,
		state: withIdempotencyKey(withOmega(city, {
			...omega,
			components: subtract(omega.components, { [componentId]: 1 }),
			slots: [...slots, slot]
		}), idempotencyKey)
	};
}
/**
* Deliver finished slots to the inventory (Req 6.11). A finished slot with no free storage
* is marked blocked and keeps its item; it delivers on a later settle once capacity frees up (Req 6.12).
*/
function settleOmegaSlots(city, now) {
	const omega = city.omega;
	if (!omega?.slots?.length) return city;
	const finished = omega.slots.filter((s) => s.endsAt <= now).sort((a, b) => a.endsAt - b.endsAt);
	if (!finished.length) return city;
	let state = city;
	const done = /* @__PURE__ */ new Set();
	const blocked = /* @__PURE__ */ new Set();
	let components = { ...omega.components ?? {} };
	let research = { ...omega.research ?? {} };
	for (const slot of finished) {
		const working = {
			...state,
			omega: {
				...omega,
				components,
				research
			}
		};
		if (storageFree(working, now) < 1) {
			blocked.add(slot.id);
			continue;
		}
		if (slot.kind === "lab") components = {
			...components,
			[slot.outputId]: (components[slot.outputId] ?? 0) + 1
		};
		else research = {
			...research,
			[slot.outputId]: (research[slot.outputId] ?? 0) + 1
		};
		done.add(slot.id);
		state = working;
	}
	const slots = omega.slots.filter((s) => !done.has(s.id)).map((s) => {
		if (blocked.has(s.id)) return s.blocked ? s : {
			...s,
			blocked: true
		};
		return s;
	});
	return {
		...state,
		omega: {
			...omega,
			components,
			research,
			slots
		}
	};
}
/** NeoSimoleons paid for one unit of a good (whole units, at least 1). */
function neoMallUnitPrice(goodId) {
	const reference = SIMULATED_SIMULATED_RESOURCE_REFERENCE_PRICES[goodId];
	if (reference === void 0) return null;
	return Math.max(1, Math.floor(reference * 1));
}
/**
* Sell `qty` units of a good at a finished NeoMall. The goods leave the inventory and the
* whole-unit price is added to the NeoBank accrual in one update, capped at NEO_BANK_CAPACITY;
* any excess is discarded (Req 7.1, 7.2, 7.5).
*/
function sellToNeoMall(city, buildingId, goodId, qty, now, idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate && duplicate.ok) return {
		ok: true,
		state: duplicate.state
	};
	const mall = city.buildings.find((b) => b.id === buildingId);
	if (!mall || mall.type !== "neomall") return fail$25("not_found", "NeoMall not found.");
	if (mall.status !== "active") return fail$25("under_construction", "Wait for construction to finish.");
	const price = neoMallUnitPrice(goodId);
	if (price === null) return fail$25("not_found", "The NeoMall does not buy that good.");
	if (!Number.isInteger(qty) || qty < 1) return fail$25("invalid_state", "Quantity must be a whole number of at least 1.");
	const stock = city.inventory[goodId] ?? 0;
	if (stock < qty) return fail$25("insufficient_input", "Not enough of that good to sell.", [{
		itemId: goodId,
		required: qty,
		held: stock
	}]);
	const omega = omegaOf(city);
	const accrual = Math.min(NEO_BANK_CAPACITY, Math.max(0, omega.neoBankAccrual) + price * qty);
	return {
		ok: true,
		state: withIdempotencyKey(withOmega({
			...city,
			inventory: {
				...city.inventory,
				[goodId]: stock - qty
			}
		}, {
			...omega,
			neoBankAccrual: accrual
		}), idempotencyKey)
	};
}
/**
* Move the full NeoBank accrual into the NeoSimoleons balance (Req 7.3). A zero accrual is
* rejected (Req 7.4). A key already used for a collection replays the original amount without
* changing anything (Req 7.9).
*/
function collectNeoBank(city, now, idempotencyKey) {
	const omega = omegaOf(city);
	if (idempotencyKey) {
		const original = omega.neoBankCollections?.[idempotencyKey];
		if (original !== void 0) return {
			ok: true,
			state: city,
			collected: original
		};
		const duplicate = duplicateAction(city, idempotencyKey);
		if (duplicate && duplicate.ok) return {
			ok: true,
			state: duplicate.state,
			collected: 0
		};
	}
	const accrued = Math.floor(omega.neoBankAccrual);
	if (accrued <= 0) return fail$25("invalid_state", "Nothing to collect.");
	const collections = idempotencyKey ? Object.fromEntries(Object.entries({
		...omega.neoBankCollections,
		[idempotencyKey]: accrued
	}).slice(-50)) : omega.neoBankCollections;
	const neoSimoleons = Math.min(CURRENCY.cap, omega.neoSimoleons + accrued);
	return {
		ok: true,
		state: withIdempotencyKey(withOmega(city, {
			...omega,
			neoSimoleons,
			neoBankAccrual: 0,
			...collections ? { neoBankCollections: collections } : {}
		}), idempotencyKey),
		collected: accrued
	};
}
// lib/game/omegaServices.ts
function centreOf$2(b) {
	const def = defFor(b);
	const swap = b.rotation === 1 || b.rotation === 3;
	const w = def ? swap ? def.height : def.width : 1;
	const h = def ? swap ? def.width : def.height : 1;
	return {
		x: b.x + (w - 1) / 2,
		y: b.y + (h - 1) / 2
	};
}
/**
* True when the tile lies within range of an operating ControlNet provider, or within
* SKY_BRIDGE_MAX_SPAN tiles of the far end (`toBuildingId`) of an existing Sky_Bridge (Req 6.7).
* The bridge extends coverage from its `fromBuildingId` anchor to its `toBuildingId` anchor. A
* bridge whose anchor building is gone (demolished) extends nothing (Req 6.8).
*/
function tileInControlNetCoverage(city, tile, cov) {
	for (const bridge of city.omega?.skyBridges ?? []) {
		const from = city.buildings.find((b) => b.id === bridge.fromBuildingId);
		const to = city.buildings.find((b) => b.id === bridge.toBuildingId);
		if (!from || !to) continue;
		const c = centreOf$2(to);
		if (Math.hypot(c.x - tile.x, c.y - tile.y) <= 12) return true;
	}
	cov = cov ?? computeCoverage([...city.buildings]);
	for (const [id, load] of Object.entries(cov.load)) {
		if (load.kind !== "control") continue;
		const provider = city.buildings.find((b) => b.id === id);
		if (!provider) continue;
		const c = centreOf$2(provider);
		if (Math.hypot(c.x - tile.x, c.y - tile.y) <= load.range) return true;
	}
	return false;
}
/** The drone fleet: stored drones plus any the active OMEGA buildings entitle the city to. */
function fleetOf(city) {
	const stored = [...omegaOf(city).drones];
	const active = city.buildings.filter((b) => b.status === "active" && OMEGA_BUILDING_TYPES.includes(b.type)).length;
	const size = Math.min(8, active * 1);
	for (let i = stored.length; i < size; i++) stored.push({ id: `drone-${i + 1}` });
	return stored;
}
/**
* Called when a fire, crime or health event starts on `eventTile`. Dispatches one idle drone
* when the tile is inside ControlNet coverage; the drone is busy for DRONE_RESPONSE_SECONDS
* and the event resolves successfully. With no coverage or no idle drone the city is returned
* unchanged, so the event keeps its standard duration and outcome (Req 8.2).
*/
function dispatchDroneIfAvailable(city, eventId, eventTile, now, cov) {
	if (omegaOf(city).drones.some((d) => d.targetEventId === eventId)) return city;
	const fleet = fleetOf(city);
	const idle = fleet.findIndex((d) => (d.busyUntil ?? 0) <= now);
	if (idle < 0) return city;
	if (!tileInControlNetCoverage(city, eventTile, cov)) return city;
	fleet[idle] = {
		id: fleet[idle].id,
		busyUntil: now + 3e4,
		targetEventId: eventId,
		targetTile: {
			x: eventTile.x,
			y: eventTile.y
		},
		dispatchedAt: now
	};
	return {
		...city,
		omega: {
			...omegaOf(city),
			drones: fleet
		}
	};
}
function reject$2(code, message, extra = {}) {
	return {
		ok: false,
		error: {
			code,
			message
		},
		...extra
	};
}
function skyBridgeId(anchorA, anchorB) {
	return anchorA < anchorB ? `skybridge-${anchorA}-${anchorB}` : `skybridge-${anchorB}-${anchorA}`;
}
function bridgeBetween(bridges, a, b) {
	return bridges.some((x) => x.fromBuildingId === a && x.toBuildingId === b || x.fromBuildingId === b && x.toBuildingId === a);
}
/**
* Build a Sky_Bridge between two OMEGA buildings. Checks run in this order and each rejection
* leaves the city unchanged: distinct anchors and no existing pair, both anchors at the
* qualifying level, span within the maximum, then balance. The debit and the bridge are one
* state change; a repeated idempotency key creates and debits once.
*/
function requestSkyBridge(city, anchorA, anchorB, now, idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate) return duplicate;
	if (anchorA === anchorB) return reject$2("rule_violation", "A Sky Bridge needs two different buildings.");
	const omega = omegaOf(city);
	if (bridgeBetween(omega.skyBridges, anchorA, anchorB)) return reject$2("rule_violation", "These buildings already have a Sky Bridge.");
	const a = city.buildings.find((b) => b.id === anchorA);
	const b = city.buildings.find((x) => x.id === anchorB);
	if (!a || !b) return reject$2("not_found", "Building not found.");
	if (!OMEGA_BUILDING_TYPES.includes(a.type) || !OMEGA_BUILDING_TYPES.includes(b.type)) return reject$2("invalid_state", "Sky Bridges link OMEGA buildings only.");
	const failing = [a, b].map((x) => ({
		buildingId: x.id,
		level: omegaLevelOf(city, x),
		requiredLevel: 3
	})).filter((x) => x.level < x.requiredLevel);
	if (failing.length) return reject$2("not_reached", `Both buildings must be level 3 or higher.`, { failing });
	const ca = centreOf$2(a);
	const cb = centreOf$2(b);
	const distance = Math.hypot(ca.x - cb.x, ca.y - cb.y);
	if (distance > 12) return reject$2("rule_violation", `The buildings are ${distance.toFixed(1)} tiles apart; the maximum span is 12.`, {
		distance,
		maxSpan: 12
	});
	const spent = spendCurrency(city, "simoleons", SKY_BRIDGE_COST, "upgrade_cost", "Built a Sky Bridge", now, idempotencyKey);
	if (!spent.ok) return reject$2(spent.error.code, spent.error.message);
	const bridge = {
		id: skyBridgeId(anchorA, anchorB),
		fromBuildingId: anchorA,
		toBuildingId: anchorB,
		createdAt: now
	};
	return {
		ok: true,
		state: withIdempotencyKey({
			...spent.state,
			omega: {
				...omega,
				skyBridges: [...omega.skyBridges, bridge]
			}
		}, idempotencyKey)
	};
}
/**
* Remove every Sky_Bridge anchored to `buildingId` and refund SKY_BRIDGE_REFUND for each
* (Req 8.6). Returns the same city and 0 when the building anchors none. Called by the
* demolish and bulldoze paths so the removal is part of the same state change.
*/
function removeSkyBridgesAnchoredTo(city, buildingId, now = Date.now()) {
	const omega = city.omega;
	if (!omega) return {
		city,
		refunded: 0
	};
	const kept = omega.skyBridges.filter((x) => x.fromBuildingId !== buildingId && x.toBuildingId !== buildingId);
	const removed = omega.skyBridges.length - kept.length;
	if (removed === 0) return {
		city,
		refunded: 0
	};
	let state = {
		...city,
		omega: {
			...omega,
			skyBridges: kept
		}
	};
	const refund = removed * 0;
	if (refund > 0) state = addCurrency(state, "simoleons", refund, "Sky Bridge removed", now, void 0, "adjustment").state;
	return {
		city: state,
		refunded: refund
	};
}
// lib/game/streetcars.ts
function cmp$2(a, b) {
	return a < b ? -1 : a > b ? 1 : 0;
}
function footprint$1(def, b) {
	const swap = b.rotation === 1 || b.rotation === 3;
	const w = swap ? def.height : def.width;
	const h = swap ? def.width : def.height;
	const tiles = [];
	for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) tiles.push({
		x: b.x + dx,
		y: b.y + dy
	});
	return tiles;
}
function centreOf$1(b) {
	const def = BUILDING_BY_ID.get(b.type);
	const swap = b.rotation === 1 || b.rotation === 3;
	const w = def ? swap ? def.height : def.width : 1;
	const h = def ? swap ? def.width : def.height : 1;
	return {
		x: b.x + w / 2,
		y: b.y + h / 2
	};
}
function isStreetcarStop(b) {
	return b.type === STREETCARS.stopBuildingId;
}
function isStreetcarTrack(b) {
	return b.type === STREETCARS.trackBuildingId;
}
function isActivePiece$1(b) {
	return (isStreetcarStop(b) || isStreetcarTrack(b)) && b.status === "active" && !b.abandoned && !b.suspended;
}
/** Pieces whose footprints touch (including diagonally) are connected. */
function buildAdjacency$1(pieces) {
	const byTile = /* @__PURE__ */ new Map();
	for (const p of pieces) {
		const def = BUILDING_BY_ID.get(p.type);
		if (!def) continue;
		for (const t of footprint$1(def, p)) byTile.set(`${t.x}:${t.y}`, p.id);
	}
	const adj = /* @__PURE__ */ new Map();
	for (const p of pieces) {
		const def = BUILDING_BY_ID.get(p.type);
		const set = /* @__PURE__ */ new Set();
		if (def) for (const t of footprint$1(def, p)) for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
			const other = byTile.get(`${t.x + dx}:${t.y + dy}`);
			if (other && other !== p.id) set.add(other);
		}
		adj.set(p.id, [...set].sort(cmp$2));
	}
	return adj;
}
function bfs$1(start, adj) {
	const dist = /* @__PURE__ */ new Map([[start, 0]]);
	const queue = [start];
	for (let i = 0; i < queue.length; i++) {
		const cur = queue[i];
		for (const n of adj.get(cur) ?? []) if (!dist.has(n)) {
			dist.set(n, dist.get(cur) + 1);
			queue.push(n);
		}
	}
	return dist;
}
/** Streetcar_Lines in a city: connected track/stop groups with at least two stops (Req 20.2). */
function findStreetcarLines(buildings) {
	const pieces = buildings.filter(isActivePiece$1).sort((a, b) => cmp$2(a.id, b.id));
	const byId = new Map(pieces.map((p) => [p.id, p]));
	const adj = buildAdjacency$1(pieces);
	const seen = /* @__PURE__ */ new Set();
	const lines = [];
	for (const p of pieces) {
		if (seen.has(p.id)) continue;
		const comp = bfs$1(p.id, adj);
		const ids = [...comp.keys()].sort(cmp$2);
		for (const id of ids) seen.add(id);
		const stops = ids.filter((id) => isStreetcarStop(byId.get(id)));
		if (stops.length < 2) continue;
		let endA = ids[0];
		let best = -1;
		for (const [id, d] of comp) if (d > best || d === best && id < endA) best = d, endA = id;
		const fromEnd = bfs$1(endA, adj);
		const stopIds = [...stops].sort((a, b) => fromEnd.get(a) - fromEnd.get(b) || cmp$2(a, b));
		const path = stopIds.map((id) => centreOf$1(byId.get(id)));
		let length = 0;
		for (let i = 1; i < path.length; i++) length += Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
		lines.push({
			id: `line-${ids[0]}`,
			pieceIds: ids,
			stopIds,
			path,
			length
		});
	}
	return lines;
}
/** True when the zone's nearest Streetcar_Stop is on an active line and within the service radius (Req 20.3). */
function isServedByStreetcar(zone, buildings, lines = findStreetcarLines(buildings)) {
	const stopToLine = new Set(lines.flatMap((l) => l.stopIds));
	if (stopToLine.size === 0) return false;
	const c = centreOf$1(zone);
	let nearest = null;
	for (const b of buildings) {
		if (!isStreetcarStop(b) || b.status !== "active" || b.abandoned || b.suspended) continue;
		const p = centreOf$1(b);
		const d = Math.hypot(p.x - c.x, p.y - c.y);
		if (!nearest || d < nearest.d || d === nearest.d && b.id < nearest.id) nearest = {
			id: b.id,
			d
		};
	}
	return nearest !== null && stopToLine.has(nearest.id) && nearest.d <= STREETCARS.serviceRadius;
}
/** A zone's road demand: the unserved demand scaled by the configured factor when served (Req 20.3). */
function zoneRoadDemand(unservedDemand, served) {
	return served ? unservedDemand * STREETCARS.demandReductionFactor : unservedDemand;
}
/**
* Multiplier (0..1] on resident road demand: residents of served Residential_Zones
* count at the reduction factor, everyone else at full weight.
*/
function streetcarDemandMultiplier(buildings) {
	const lines = findStreetcarLines(buildings);
	if (lines.length === 0) return 1;
	let total = 0;
	let demand = 0;
	for (const b of buildings) {
		if (BUILDING_BY_ID.get(b.type)?.category !== "housing" || b.abandoned) continue;
		const residents = Math.max(0, b.residents ?? 0);
		if (residents === 0) continue;
		total += residents;
		demand += zoneRoadDemand(residents, isServedByStreetcar(b, buildings, lines));
	}
	return total > 0 ? demand / total : 1;
}
// lib/game/vehicles.ts
function tileKey(x, y) {
	return `${x}:${y}`;
}
function cmp$1(a, b) {
	return a < b ? -1 : a > b ? 1 : 0;
}
function isRoad(b) {
	return BUILDING_BY_ID.get(b.type)?.category === "road";
}
function roadCapacityOf(b) {
	return ROAD_TYPES[ROAD_TYPE_ORDER.find((t) => ROAD_TYPES[t].buildingId === b.type) ?? "street"].trafficCapacity;
}
function tilesOf$1(b) {
	const def = BUILDING_BY_ID.get(b.type);
	return def ? footprintTiles(def, b.x, b.y, b.rotation) : [];
}
var DELTAS = [
	[1, 0],
	[-1, 0],
	[0, 1],
	[0, -1],
	[1, 1],
	[1, -1],
	[-1, 1],
	[-1, -1]
];
/** Cost of travelling one road segment at the given Congestion (length 1 + penalty). */
function segmentCost(congestion) {
	return 1 + VEHICLES.congestionPenalty * Math.max(0, congestion);
}
/** Road graph over connected, active road segments only (Req 19.9). */
function buildRoadGraph(buildings) {
	const roads = buildings.filter((b) => isRoad(b) && b.connected && b.status === "active").sort((a, b) => cmp$1(a.id, b.id));
	const byTile = /* @__PURE__ */ new Map();
	const capacity = /* @__PURE__ */ new Map();
	for (const r of roads) {
		capacity.set(r.id, roadCapacityOf(r));
		for (const t of tilesOf$1(r)) {
			const k = tileKey(t.x, t.y);
			const list = byTile.get(k);
			if (list) list.push(r.id);
			else byTile.set(k, [r.id]);
		}
	}
	const neighbours = /* @__PURE__ */ new Map();
	for (const r of roads) {
		const set = /* @__PURE__ */ new Set();
		for (const t of tilesOf$1(r)) for (const [dx, dy] of DELTAS) for (const id of byTile.get(tileKey(t.x + dx, t.y + dy)) ?? []) if (id !== r.id) set.add(id);
		neighbours.set(r.id, [...set].sort(cmp$1));
	}
	return {
		nodes: roads.map((r) => r.id),
		neighbours,
		capacity
	};
}
/** Road segments a building can enter from (touching its footprint). */
function accessRoads(building, graph, buildings) {
	const roadsByTile = /* @__PURE__ */ new Map();
	const ids = new Set(graph.nodes);
	for (const r of buildings) {
		if (!ids.has(r.id)) continue;
		for (const t of tilesOf$1(r)) {
			const k = tileKey(t.x, t.y);
			const list = roadsByTile.get(k);
			if (list) list.push(r.id);
			else roadsByTile.set(k, [r.id]);
		}
	}
	const out = /* @__PURE__ */ new Set();
	for (const t of tilesOf$1(building)) for (const [dx, dy] of DELTAS) for (const id of roadsByTile.get(tileKey(t.x + dx, t.y + dy)) ?? []) out.add(id);
	return [...out].sort(cmp$1);
}
/**
* Lowest-cost Route from any of `from` to any of `to` (Dijkstra, node-weighted,
* ties broken by segment id). Returns null when no connected path exists.
*/
function findRoute(graph, congestion, from, to) {
	const targets = new Set(to);
	const dist = /* @__PURE__ */ new Map();
	const prev = /* @__PURE__ */ new Map();
	const done = /* @__PURE__ */ new Set();
	for (const s of from) {
		if (!graph.capacity.has(s)) continue;
		dist.set(s, segmentCost(congestion[s] ?? 0));
	}
	for (;;) {
		let best = null;
		let bestD = 1e400;
		for (const [id, d] of dist) {
			if (done.has(id)) continue;
			if (d < bestD || d === bestD && best !== null && id < best) {
				best = id;
				bestD = d;
			}
		}
		if (best === null) return null;
		done.add(best);
		if (targets.has(best)) {
			const segments = [best];
			let cur = best;
			while (prev.has(cur)) {
				cur = prev.get(cur);
				segments.unshift(cur);
			}
			return {
				segments,
				cost: bestD
			};
		}
		for (const n of graph.neighbours.get(best) ?? []) {
			if (done.has(n)) continue;
			const nd = bestD + segmentCost(congestion[n] ?? 0);
			const cur = dist.get(n);
			if (cur === void 0 || nd < cur) {
				dist.set(n, nd);
				prev.set(n, best);
			}
		}
	}
}
// lib/game/traffic.ts
/** Capacity used for road pieces without a ROAD_TYPES entry (e.g. roundabout). */
var FALLBACK_ROAD_TYPE = "street";
function roadCapacity(b) {
	return ROAD_TYPES[ROAD_TYPE_ORDER.find((t) => ROAD_TYPES[t].buildingId === b.type) ?? FALLBACK_ROAD_TYPE].trafficCapacity;
}
/** Congested if and only if load is strictly greater than capacity. */
function isCongested(load, capacity) {
	return load > capacity;
}
function byId(a, b) {
	return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}
var isLive = (b) => b.connected && b.status === "active" && !b.abandoned && !b.suspended;
function computeTraffic(buildings, population) {
	const roads = buildings.filter((b) => b.connected && BUILDING_BY_ID.get(b.type)?.category === "road");
	if (roads.length === 0) return {
		load: {},
		congested: {}
	};
	const pop = Math.max(0, population);
	const graph = buildRoadGraph(buildings);
	const homes = buildings.filter((b) => isLive(b) && BUILDING_BY_ID.get(b.type)?.category === "housing").sort(byId);
	const shops = buildings.filter((b) => isLive(b) && BUILDING_BY_ID.get(b.type)?.category === "commercial");
	const destinations = buildings.filter((b) => {
		const c = BUILDING_BY_ID.get(b.type)?.category;
		return isLive(b) && (c === "commercial" || c === "industry");
	}).sort(byId);
	const accessCache = /* @__PURE__ */ new Map();
	const access = (b) => {
		let a = accessCache.get(b.id);
		if (!a) {
			a = accessRoads(b, graph, buildings);
			accessCache.set(b.id, a);
		}
		return a;
	};
	const destRoads = [...new Set(destinations.flatMap(access))].sort();
	const weightOf = (h) => Math.max(0, h.residents ?? (HOUSING_CAPACITY[h.type] ?? 1) * Math.max(1, h.level));
	const totalWeight = homes.reduce((s, h) => s + weightOf(h), 0);
	const commercialLoad = shops.length * TRAFFIC.loadPerCommercialActivity;
	const groups = /* @__PURE__ */ new Map();
	if (totalWeight > 0 && destRoads.length > 0) for (const h of homes) {
		const from = access(h);
		if (from.length === 0) continue;
		const frac = weightOf(h) / totalWeight;
		const load = (pop * TRAFFIC.loadPerResident * streetcarDemandMultiplier(buildings) + commercialLoad) * frac;
		const key = from.join("|");
		const g = groups.get(key);
		if (g) g.load += load;
		else groups.set(key, {
			from,
			load
		});
	}
	const raw = {};
	const chunks = Math.max(1, TRAFFIC.assignmentChunks);
	const congestion = {};
	for (const g of groups.values()) for (let c = 0; c < chunks; c++) {
		const route = findRoute(graph, congestion, g.from, destRoads);
		if (!route) break;
		const part = g.load / chunks;
		for (const id of route.segments) {
			raw[id] = (raw[id] ?? 0) + part;
			congestion[id] = raw[id] / (graph.capacity.get(id) || 1);
		}
	}
	const load = {};
	const congested = {};
	for (const r of roads) {
		const segmentLoad = Math.max(0, (raw[r.id] ?? 0) * trafficReductionMultiplier(r, buildings, population));
		load[r.id] = segmentLoad;
		congested[r.id] = isCongested(segmentLoad, roadCapacity(r));
	}
	return {
		load,
		congested
	};
}
// lib/game/complaints.ts
/** Needs evaluated from network coverage, in a stable order. */
var COVERAGE_NEEDS = [
	{
		type: "no_power",
		unmet: (cov, id) => !cov.served.power.has(id)
	},
	{
		type: "no_water",
		unmet: (cov, id) => !cov.served.water.has(id)
	},
	{
		type: "no_sewage",
		unmet: (cov, id) => !cov.served.sewage.has(id)
	},
	{
		type: "no_garbage",
		unmet: (cov, id) => !cov.served.garbage.has(id)
	},
	{
		type: "no_fire",
		unmet: (cov, id) => !cov.served.fire.has(id)
	},
	{
		type: "no_police",
		unmet: (cov, id) => !cov.served.police.has(id)
	},
	{
		type: "no_health",
		unmet: (cov, id) => !cov.served.clinic.has(id)
	},
	{
		type: "no_education",
		unmet: (cov, id) => !cov.served.school.has(id)
	}
];
/** A Residential_Zone whose Building Plan has completed at least once. */
function isCompleteZone(b) {
	return b.status === "active" && b.residents !== void 0;
}
function tilesOf(b) {
	const def = defFor(b);
	return def ? footprintTiles(def, b.x, b.y, b.rotation) : [];
}
/** True when any congested road segment shares an edge with the zone's footprint. */
function touchesCongestedRoad(zone, traffic, buildings) {
	const congestedIds = Object.keys(traffic.congested).filter((id) => traffic.congested[id]);
	if (congestedIds.length === 0) return false;
	const zoneTiles = tilesOf(zone);
	if (zoneTiles.length === 0) return false;
	const byId = new Map(buildings.map((b) => [b.id, b]));
	for (const id of congestedIds) {
		const road = byId.get(id);
		if (!road) continue;
		for (const rt of tilesOf(road)) if (zoneTiles.some((zt) => Math.abs(zt.x - rt.x) + Math.abs(zt.y - rt.y) === 1)) return true;
	}
	return false;
}
/**
* Complaint types a zone currently has cause for. Returns [] for zones that are
* incomplete or not connected (nothing can serve them, and no road means no
* traffic). `buildings` supplies road footprints for high-traffic adjacency.
*
* Not evaluated: no_park and pollution (no park-range or pollution rules in
* the engine yet to derive them from).
*/
function evaluateNeeds(zone, cov, traffic, buildings = []) {
	if (!isCompleteZone(zone) || !zone.connected) return [];
	const needs = [];
	for (const n of COVERAGE_NEEDS) if (n.unmet(cov, zone.id)) needs.push(n.type);
	if (touchesCongestedRoad(zone, traffic, buildings)) needs.push("high_traffic");
	return needs;
}
/**
* Diff active Complaints against current needs at time `at`: keep (with their
* original timestamps) those still needed, drop resolved ones, create missing
* ones. Every Complaint is kept regardless of the display cap. An abandoned
* zone whose Complaints are all gone is restored to its tier's capacity.
*/
function reconcileComplaints(zone, needs, at) {
	const wanted = new Set(needs);
	const seen = /* @__PURE__ */ new Set();
	const kept = [];
	for (const c of zone.complaints ?? []) {
		if (!wanted.has(c.type) || seen.has(c.type)) continue;
		seen.add(c.type);
		kept.push(c);
	}
	for (const type of needs) {
		if (seen.has(type)) continue;
		seen.add(type);
		kept.push({
			id: `${zone.id}:${type}:${at}`,
			type,
			buildingId: zone.id,
			createdAt: at
		});
	}
	let next = {
		...zone,
		complaints: kept
	};
	if (next.abandoned && kept.length === 0) {
		const defId = next.tier;
		const { abandoned: _a, ...rest } = next;
		next = {
			...rest,
			residents: defId ? residentialStageCapacity(defId, residentialDefinition(defId).stages.length - 1) : next.residents ?? 0
		};
	}
	return next;
}
/** Mark a zone abandoned (residents 0) once a Complaint has been open longer than the grace period. */
function applyAbandonment(zone, at) {
	if (zone.abandoned || !isCompleteZone(zone)) return zone;
	const graceMs = ABANDONMENT.gracePeriodSeconds * 1e3;
	if (!(zone.complaints ?? []).some((c) => at - c.createdAt > graceMs)) return zone;
	return {
		...zone,
		abandoned: true,
		residents: 0
	};
}
/** Tax multiplier for a zone: the happy-resident bonus when it has no Complaints. */
function happyMultiplier(zone) {
	if (!isCompleteZone(zone) || zone.abandoned || !zone.connected) return 1;
	return (zone.complaints ?? []).length === 0 ? COMPLAINT_SETTINGS.happyResidentTaxMultiplier : 1;
}
/**
* Shift Complaint timestamps forward by the part of an offline gap that exceeds
* the abandonment offline limit, so at most that limit counts toward the grace
* period.
*/
function capOfflineComplaintAge(zone, gapMs) {
	const excess = gapMs - ABANDONMENT.offlineLimitSeconds * 1e3;
	if (excess <= 0 || !zone.complaints?.length) return zone;
	return {
		...zone,
		complaints: zone.complaints.map((c) => ({
			...c,
			createdAt: c.createdAt + excess
		}))
	};
}
// lib/game/achievements.ts
function progressOf$1(state, id) {
	return state.achievements[id] ?? {
		id,
		metric: 0,
		claimedTiers: []
	};
}
/**
* Raise every Achievement tracking `metric`. Adds `count` times the Config's
* per-action amount. Non-positive or non-finite amounts are ignored, so a
* metric never decreases. All crossed tiers become claimable implicitly
* (metric >= threshold).
*/
function bumpAchievement(state, metric, count = 1) {
	const amount = Math.floor(count * ACHIEVEMENT_ACTION_AMOUNTS[metric]);
	if (!Number.isFinite(amount) || amount <= 0) return state;
	let achievements = state.achievements;
	for (const def of ACHIEVEMENTS) {
		if (def.metric !== metric) continue;
		const current = progressOf$1(state, def.id);
		achievements = {
			...achievements,
			[def.id]: {
				...current,
				metric: current.metric + amount
			}
		};
	}
	return achievements === state.achievements ? state : {
		...state,
		achievements
	};
}
/** Raise a metric to at least `value` (for derived metrics such as Population). Never lowers it. */
function raiseAchievementMetric(state, metric, value) {
	if (!Number.isFinite(value)) return state;
	let achievements = state.achievements;
	for (const def of ACHIEVEMENTS) {
		if (def.metric !== metric) continue;
		const current = progressOf$1(state, def.id);
		const next = Math.floor(value);
		if (next <= current.metric) continue;
		achievements = {
			...achievements,
			[def.id]: {
				...current,
				metric: next
			}
		};
	}
	return achievements === state.achievements ? state : {
		...state,
		achievements
	};
}
function claimAchievementTier(city, achievementId, tierIndex, now = Date.now(), idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate) return duplicate;
	const def = ACHIEVEMENTS.find((a) => a.id === achievementId);
	if (!def) return {
		ok: false,
		error: {
			code: "not_found",
			message: "Achievement not found."
		}
	};
	if (!Number.isInteger(tierIndex) || tierIndex < 0 || tierIndex >= def.tiers.length) return {
		ok: false,
		error: {
			code: "not_found",
			message: "Achievement tier not found."
		}
	};
	const progress = progressOf$1(city, def.id);
	if (progress.claimedTiers.includes(tierIndex)) return {
		ok: false,
		error: {
			code: "already_settled",
			message: "Reward already claimed."
		}
	};
	if (progress.metric < def.tiers[tierIndex]) return {
		ok: false,
		error: {
			code: "invalid_state",
			message: "That tier hasn't been reached yet."
		}
	};
	const reward = def.rewards[tierIndex] ?? {};
	const items = Object.entries(reward.specialItems ?? {});
	for (const [id, qty] of items) if ((city.specialItems[id] ?? 0) + qty > SPECIAL_ITEMS[id].maxHeld) return {
		ok: false,
		error: {
			code: "storage_full",
			message: `No room for ${SPECIAL_ITEMS[id].name}.`
		}
	};
	const reason = `Achievement: ${def.name} tier ${tierIndex + 1}`;
	let state = {
		...city,
		achievements: {
			...city.achievements,
			[def.id]: {
				...progress,
				claimedTiers: [...progress.claimedTiers, tierIndex].sort((a, b) => a - b)
			}
		}
	};
	if (reward.simoleons) state = addCurrency(state, "simoleons", reward.simoleons, reason, now, idempotencyKey, "currency_award").state;
	const cityCash = (reward.cityCash ?? 0) + CITY_CASH_REWARDS.achievementTier;
	if (cityCash > 0) state = addCurrency(state, "cityCash", cityCash, reason, now, idempotencyKey, "currency_award").state;
	for (const [id, qty] of items) if (qty > 0) state = addSpecialItem(state, id, qty, reason, now, idempotencyKey).state;
	const { state: xpState, events } = gainXp(state, reward.xp ?? 0, now);
	return {
		ok: true,
		state: withIdempotencyKey(xpState, idempotencyKey),
		events
	};
}
// lib/game/events.ts
var HOUR_MS = 36e5;
function templateById(templateId) {
	return EVENT_TEMPLATES$1.find((t) => t.id === templateId);
}
/** Start time of the latest window of `t` that began at or before `now` (may already be closed). */
function latestStart(t, now) {
	const first = EVENT_EPOCH_MS$1 + t.offsetHours * HOUR_MS;
	const period = t.periodHours * HOUR_MS;
	return first + Math.floor((now - first) / period) * period;
}
/**
* The window of a template at `now`: the one containing `now` when an Event is
* running, otherwise the next upcoming window. Deterministic in (templateId, now).
* Throws for an unknown template id.
*/
function currentEventWindow(templateId, now) {
	const t = templateById(templateId);
	if (!t) throw new Error(`Unknown event template: ${templateId}`);
	const start = latestStart(t, now);
	const duration = t.durationHours * HOUR_MS;
	if (now < start + duration) return {
		startsAt: start,
		endsAt: start + duration
	};
	const next = start + t.periodHours * HOUR_MS;
	return {
		startsAt: next,
		endsAt: next + duration
	};
}
function openInstance(t, w) {
	return {
		templateId: t.id,
		startsAt: w.startsAt,
		endsAt: w.endsAt,
		tasks: t.tasks.map((task) => ({
			id: task.id,
			progress: 0,
			target: task.target
		})),
		claimed: false,
		claimable: false
	};
}
/** Mark unfinished tasks expired and discard their progress; keeps an already-claimable reward. */
function closeInstance(event) {
	if (event.tasks.every((t) => t.expired || t.progress >= t.target)) return event;
	return {
		...event,
		tasks: event.tasks.map((t) => t.progress >= t.target || t.expired ? t : {
			...t,
			progress: 0,
			expired: true
		})
	};
}
/**
* Settle hook: opens the active window, closes a finished one, and forfeits an
* unclaimed reward once a later Event has started. At most one instance exists.
*/
function settleEvents(city, now) {
	let event = city.event;
	let lastEventEndedAt = city.lastEventEndedAt;
	const eligible = EVENT_TEMPLATES$1.filter((t) => t.unlockLevel <= city.level);
	if (event && now >= event.endsAt) {
		event = closeInstance(event);
		lastEventEndedAt = Math.max(lastEventEndedAt, event.endsAt);
	}
	if (event) {
		const prev = event;
		if (now >= prev.endsAt && eligible.some((t) => latestStart(t, now) > prev.startsAt)) event = null;
	}
	let active = null;
	for (const t of eligible) {
		const w = currentEventWindow(t.id, now);
		if (!(w.startsAt <= now && now < w.endsAt)) continue;
		if (!active || w.startsAt < active.w.startsAt) active = {
			t,
			w
		};
	}
	if (active && (!event || event.templateId !== active.t.id || event.startsAt !== active.w.startsAt)) {
		if (!event || now >= event.endsAt) event = openInstance(active.t, active.w);
	}
	if (event === city.event && lastEventEndedAt === city.lastEventEndedAt) return city;
	return {
		...city,
		event,
		lastEventEndedAt
	};
}
/**
* Advance matching tasks of the active Event by `count` (default 1), capped at
* each target. Ignores actions outside the Event's window. Completing every task
* makes the reward claimable.
*/
function bumpEventTask(city, actionKind, now, count = 1) {
	const event = city.event;
	if (!event || event.claimed) return city;
	if (now < event.startsAt || now >= event.endsAt) return city;
	if (!Number.isFinite(count) || count <= 0) return city;
	const template = templateById(event.templateId);
	if (!template) return city;
	const amount = Math.floor(count);
	if (amount <= 0) return city;
	const matching = new Set(template.tasks.filter((t) => t.action === actionKind).map((t) => t.id));
	if (!matching.size) return city;
	let changed = false;
	const tasks = event.tasks.map((t) => {
		if (!matching.has(t.id) || t.expired || t.progress >= t.target) return t;
		changed = true;
		return {
			...t,
			progress: Math.min(t.target, t.progress + amount)
		};
	});
	if (!changed) return city;
	const claimable = event.claimable || tasks.every((t) => !t.expired && t.progress >= t.target);
	return {
		...city,
		event: {
			...event,
			tasks,
			claimable
		}
	};
}
function claimEventReward(city, now = Date.now(), idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate) return duplicate;
	const event = city.event;
	if (!event) return {
		ok: false,
		error: {
			code: "invalid_state",
			message: "There is no Event reward to claim."
		}
	};
	if (event.claimed) return {
		ok: false,
		error: {
			code: "already_settled",
			message: "Reward already claimed."
		}
	};
	if (!event.claimable) return {
		ok: false,
		error: {
			code: "invalid_state",
			message: "The Event isn't complete yet."
		}
	};
	const template = templateById(event.templateId);
	if (!template) return {
		ok: false,
		error: {
			code: "not_found",
			message: "Event not found."
		}
	};
	const reward = template.reward;
	const items = Object.entries(reward.specialItems ?? {});
	for (const [id, qty] of items) if ((city.specialItems[id] ?? 0) + qty > SPECIAL_ITEMS[id].maxHeld) return {
		ok: false,
		error: {
			code: "storage_full",
			message: `No room for ${SPECIAL_ITEMS[id].name}.`
		}
	};
	const reason = `Event: ${template.name}`;
	let state = {
		...city,
		event: {
			...event,
			claimed: true
		}
	};
	if (reward.simoleons) state = addCurrency(state, "simoleons", reward.simoleons, reason, now, idempotencyKey, "currency_award").state;
	const cityCash = (reward.cityCash ?? 0) + CITY_CASH_REWARDS.event;
	if (cityCash > 0) state = addCurrency(state, "cityCash", cityCash, reason, now, idempotencyKey, "currency_award").state;
	for (const [id, qty] of items) if (qty > 0) state = addSpecialItem(state, id, qty, reason, now, idempotencyKey).state;
	return {
		ok: true,
		state: withIdempotencyKey(state, idempotencyKey)
	};
}
// lib/game/rng.ts
function hashString$4(text) {
	let h = 0x811c9dc5;
	for (let i = 0; i < text.length; i++) {
		h ^= text.charCodeAt(i);
		h = Math.imul(h, 16777619);
	}
	return h >>> 0;
}
function rngFor$5(seed) {
	let a = hashString$4(seed);
	return () => {
		a = a + 0x6d2b79f5 | 0;
		let t = Math.imul(a ^ a >>> 15, 1 | a);
		t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
		return ((t ^ t >>> 14) >>> 0) / 4294967296;
	};
}
function randInt$3(rng, min, max) {
	return min + Math.floor(rng() * (max - min + 1));
}
// lib/game/disasters.ts
/** Disaster time slot containing Server_Time `at`. */
function disasterSlot(at) {
	return Math.floor(at / DISASTERS.slotMs);
}
/**
* The Disaster scheduled in `slot` for this Account, or null. Pure: the same
* Account id and slot always give the same occurrence, location, radius and time.
*/
function disasterForSlot(accountId, slot) {
	const rng = rngFor$5(`disaster|${accountId}|${slot}`);
	if (rng() >= DISASTERS.chancePerSlot) return null;
	const lo = 2;
	return {
		id: `disaster-${slot}`,
		slot,
		at: slot * DISASTERS.slotMs + Math.floor(rng() * DISASTERS.slotMs),
		x: randInt$3(rng, lo, GRID.width - 2 - 1),
		y: randInt$3(rng, lo, GRID.height - 2 - 1),
		radius: randInt$3(rng, DISASTERS.radiusRange[0], DISASTERS.radiusRange[1])
	};
}
/** Repair cost in Simoleons for a building type, from the Config (integer, at least 1). */
function repairCostFor(type) {
	const override = DISASTERS.repairCostOverrides[type];
	if (override !== void 0) return Math.max(1, Math.floor(override));
	const coins = BUILDING_BY_ID.get(type)?.cost.coins ?? 0;
	return Math.max(1, Math.floor(coins * DISASTERS.repairCostFraction));
}
/** True when the building's position lies within the Disaster radius, boundary included. */
function withinDisaster(b, e) {
	const dx = b.x - e.x;
	const dy = b.y - e.y;
	return dx * dx + dy * dy <= e.radius * e.radius;
}
/**
* Puts every undamaged building inside the Disaster radius into the repair
* state. Roads are never damaged, so the road network stays intact. Returns
* the same object when no building is hit. Pure.
*/
function applyDisaster(city, e) {
	let changed = false;
	const buildings = city.buildings.map((b) => {
		if (b.damage || defFor(b)?.category === "road" || !withinDisaster(b, e)) return b;
		changed = true;
		const damage = {
			disasterId: e.id,
			repairCost: repairCostFor(b.type)
		};
		return {
			...b,
			damage
		};
	});
	return changed ? {
		...city,
		buildings
	} : city;
}
/**
* Applies the Disasters that have occurred up to Server_Time `now` and were not
* applied before. Called from `settle`. Does nothing while Disasters are disabled.
*/
function applyScheduledDisasters(city, now) {
	if (!city.disastersEnabled) return city;
	const current = disasterSlot(now);
	const last = city.lastDisasterSlot ?? disasterSlot(city.lastSettledAt);
	const from = Math.max(last + 1, current - DISASTERS.maxCatchUpSlots + 1);
	let state = city;
	let processed = last;
	for (let s = from; s <= current; s++) {
		const e = disasterForSlot(city.id, s);
		if (e && e.at > now) break;
		if (e) state = applyDisaster(state, e);
		processed = s;
	}
	return processed === city.lastDisasterSlot ? state : {
		...state,
		lastDisasterSlot: processed
	};
}
/** True when an operational fire or police provider's radius reaches the building. */
function coveredByServiceNetwork(city, b) {
	const def = defFor(b);
	if (!def) return false;
	const connected = computeConnected(city.buildings);
	const centerOf = (x, d) => {
		const swap = x.rotation === 1 || x.rotation === 3;
		return {
			x: x.x + ((swap ? d.height : d.width) - 1) / 2,
			y: x.y + ((swap ? d.width : d.height) - 1) / 2
		};
	};
	const target = centerOf(b, def);
	return city.buildings.some((p) => {
		const pd = defFor(p);
		const kind = pd?.service?.kind;
		if (!pd || !kind || !DISASTERS.discountNetworks.includes(kind)) return false;
		if (p.id === b.id || p.damage || p.suspended || p.status !== "active" || !connected.has(p.id)) return false;
		const c = centerOf(p, pd);
		return Math.hypot(c.x - target.x, c.y - target.y) <= pd.service.radius;
	});
}
/** Simoleons needed to repair `b` now: stored cost minus the service-network discount, rounded down. */
function repairCostNow(city, b) {
	if (!b.damage) return 0;
	const base = b.damage.repairCost;
	if (!coveredByServiceNetwork(city, b)) return base;
	const fraction = Math.min(1, Math.max(0, DISASTERS.serviceRepairDiscount));
	return base - Math.floor(base * fraction);
}
function fail$24(code, message) {
	return {
		ok: false,
		error: {
			code,
			message
		}
	};
}
/** Removes the repair state from a building, leaving every other field untouched. */
function undamaged(b) {
	const { damage: _damage, ...rest } = b;
	return rest;
}
/** Pays the repair cost of one damaged building and restores it (Req 28.8, 28.9). */
function repairBuilding$1(city, buildingId, now = Date.now(), idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate) return duplicate;
	const target = city.buildings.find((b) => b.id === buildingId);
	if (!target) return fail$24("not_found", "Building not found.");
	if (!target.damage) return fail$24("invalid_state", "That building is not damaged.");
	const cost = repairCostNow(city, target);
	if (city.simoleons < cost) return fail$24("insufficient_funds", "Not enough Simoleons to repair this building.");
	const paid = spendCurrency(city, "simoleons", cost, "adjustment", `Repair ${target.type}`, now, idempotencyKey);
	if (!paid.ok) return fail$24("insufficient_funds", "Not enough Simoleons to repair this building.");
	return {
		ok: true,
		state: withIdempotencyKey({
			...paid.state,
			buildings: paid.state.buildings.map((b) => b.id === buildingId ? undamaged(b) : b)
		}, idempotencyKey)
	};
}
/** Turns Disasters on or off. Enabling starts the schedule at the current slot. */
function setDisastersEnabled(city, enabled, now = Date.now(), idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate) return duplicate;
	if (!!city.disastersEnabled === enabled) return {
		ok: true,
		state: withIdempotencyKey(city, idempotencyKey)
	};
	return {
		ok: true,
		state: withIdempotencyKey(enabled ? {
			...city,
			disastersEnabled: true,
			lastDisasterSlot: disasterSlot(now)
		} : {
			...city,
			disastersEnabled: false
		}, idempotencyKey)
	};
}
// lib/game/serviceEvents.ts
/** Length of one Service_Event time slot. An uncovered building raises at most one event of a kind per slot. */
var SERVICE_EVENT_SLOT_MS = 3e5;
/** Coverage network that protects against each kind of Service_Event (same mapping as the no_fire/no_police/no_health Complaints). */
var NET_FOR_KIND = {
	fire: "fire",
	crime: "police",
	health: "clinic"
};
function serviceEventSlot(at) {
	return Math.floor(at / SERVICE_EVENT_SLOT_MS);
}
/** True when the building is a finished residential building that the matching service does not cover. */
function lacksServiceCoverage(cov, city, kind, buildingId) {
	const b = city.buildings.find((x) => x.id === buildingId);
	if (!b || b.status !== "active" || defFor(b)?.category !== "housing") return false;
	return !cov.served[NET_FOR_KIND[kind]].has(buildingId);
}
/**
* Raises a Service_Event of `kind` for `buildingId` at Server_Time `now` when the
* building lacks that coverage. Returns the same object when the building is
* missing, covered, or already has an event of this kind that is unhandled or
* was raised in the same slot. Pure and deterministic.
*/
function raiseServiceEvent(city, kind, buildingId, now, cov) {
	if (!lacksServiceCoverage(cov ?? computeCoverage(city.buildings), city, kind, buildingId)) return city;
	const slot = serviceEventSlot(now);
	const events = city.serviceEvents ?? [];
	if (events.some((e) => e.kind === kind && e.buildingId === buildingId && (e.handledAt === void 0 || serviceEventSlot(e.startedAt) === slot))) return city;
	const rng = rngFor$5(`service-event|${city.id}|${kind}|${buildingId}|${slot}`);
	const event = {
		id: `service-${kind}-${slot}-${buildingId}-${Math.floor(rng() * 65535).toString(16)}`,
		kind,
		buildingId,
		startedAt: now
	};
	return {
		...city,
		serviceEvents: [...events, event]
	};
}
var SERVICE_EVENT_KINDS = [
	"fire",
	"crime",
	"health"
];
/** Handled events kept for the same-slot de-duplication in `raiseServiceEvent`. */
var HANDLED_EVENTS_KEPT = 100;
/**
* One `settle` pass over Service_Events (Req 6.1 to 6.9, 6.13):
* 1. Resolve: a drone response whose `busyUntil` has passed marks its event handled at that time
*    (the drone is idle from then on, as availability is `busyUntil <= now`). A response is never
*    cancelled, so demolishing the Sky_Bridge that gave coverage does not interrupt it.
*    Events without a drone follow the existing non-drone handling: they run for one slot.
* 2. Raise events for uncovered housing, one per building and kind per slot.
* 3. Call `dispatchDroneIfAvailable` once for each event raised in this pass. With no idle drone or
*    no ControlNet coverage the city is unchanged and the event keeps standard handling.
* Re-running with the same `now` changes nothing, because raising is keyed by slot and only
* events new to this pass are dispatched.
*/
function settleServiceEvents(city, now) {
	let state = city;
	if ((state.serviceEvents ?? []).filter((e) => e.handledAt === void 0).length > 0) {
		const drones = state.omega?.drones ?? [];
		let changed = false;
		const next = (state.serviceEvents ?? []).map((e) => {
			if (e.handledAt !== void 0) return e;
			if (e.droneId) {
				const d = drones.find((x) => x.id === e.droneId);
				if (d && d.targetEventId === e.id) {
					if ((d.busyUntil ?? 0) > now) return e;
					changed = true;
					return {
						...e,
						handledAt: d.busyUntil ?? now
					};
				}
				changed = true;
				return {
					...e,
					handledAt: now
				};
			}
			if (now - e.startedAt < 3e5) return e;
			changed = true;
			return {
				...e,
				handledAt: e.startedAt + SERVICE_EVENT_SLOT_MS
			};
		});
		if (changed) state = {
			...state,
			serviceEvents: next
		};
	}
	const known = new Set((state.serviceEvents ?? []).map((e) => e.id));
	const cov = computeCoverage(state.buildings);
	for (const b of state.buildings) for (const kind of SERVICE_EVENT_KINDS) if (lacksServiceCoverage(cov, state, kind, b.id)) state = raiseServiceEvent(state, kind, b.id, now, cov);
	for (const e of state.serviceEvents ?? []) {
		if (known.has(e.id)) continue;
		const b = state.buildings.find((x) => x.id === e.buildingId);
		if (!b) continue;
		const dispatched = dispatchDroneIfAvailable(state, e.id, centreOf$2(b), now, cov);
		if (dispatched === state) continue;
		const drone = dispatched.omega?.drones.find((d) => d.targetEventId === e.id);
		state = {
			...dispatched,
			serviceEvents: (dispatched.serviceEvents ?? []).map((x) => x.id === e.id && drone ? {
				...x,
				droneId: drone.id
			} : x)
		};
	}
	const events = state.serviceEvents;
	if (events && events.filter((e) => e.handledAt !== void 0).length > HANDLED_EVENTS_KEPT) {
		let excess = events.filter((e) => e.handledAt !== void 0).length - HANDLED_EVENTS_KEPT;
		state = {
			...state,
			serviceEvents: events.filter((e) => e.handledAt === void 0 || excess-- <= 0)
		};
	}
	return state;
}
// lib/game/epicProjects.catalogue.ts
/** Maximum project duration (sourced: "no longer than 24 hours"). */
var EPIC_PROJECT_DURATION_MS = 864e5;
/** Epic Building population multiplier over the finished zone (sourced: +31%). */
var EPIC_POPULATION_MULTIPLIER = 1.31;
/** Simoleons for the first project in each Specialization (sourced). */
var EPIC_FIRST_START_COST = 1e3;
/** Cooldown after a finished project before another can start (UNSOURCED: "a cooldown", length not published). */
var EPIC_COOLDOWN_MS = 864e5;
/** Daily period between Speed-Up Token Part drops on an Epic Building (sourced: daily). */
var EPIC_TOKEN_PERIOD_MS = 864e5;
/**
* Specialization ids whose buildings can cover an Epic-capable zone and
* offer Epic Tasks. Sourced list minus Beach, Mountain and Space, which this
* build does not implement.
*/
var EPIC_CAPABLE_SPECIALIZATIONS = [
	"education",
	"transportation",
	"entertainment",
	"gambling",
	"landmarks"
];
/** Project tiers in order; `pointsRequired` is cumulative Epic Points to reach the tier. */
var EPIC_TIERS = [
	{
		id: "turtle",
		name: "Turtle",
		pointsRequired: 40,
		tokenItemId: "epic_turtle_part"
	},
	{
		id: "llama",
		name: "Llama",
		pointsRequired: 100,
		tokenItemId: "epic_llama_part"
	},
	{
		id: "cheetah",
		name: "Cheetah",
		pointsRequired: 200,
		tokenItemId: "epic_cheetah_part"
	}
];
// lib/game/epicProjects.ts
function fail$23(code, message, extra = {}) {
	return {
		ok: false,
		error: {
			code,
			message,
			...extra
		}
	};
}
function withEntry$1(state, entry) {
	return {
		...state,
		ledger: [...state.ledger, entry].slice(-300)
	};
}
/** True when a finished Department of Epic Projects stands in the city. */
function epicDepartmentBuilt(city) {
	return city.buildings.some((b) => b.type === "epic_department" && b.status === "active");
}
/** Residential definition id of a zone building, or undefined for non-zones. */
function zoneTierOf(b) {
	if (b.tier && residentialDefinition(b.tier)) return b.tier;
	const byType = residentialDefinitionForType(b.type);
	return byType && (b.plan !== void 0 || b.residents !== void 0) ? byType.id : void 0;
}
/**
* A "regular fully upgraded residential zone": a residential zone with no
* active plan, no pending upgrade, no damage and every evolution stage of its
* definition complete. Approximation — the exact in-game definition is unsourced.
*/
function isEpicEligibleZone(b) {
	if (b.epic) return false;
	if (b.status !== "active" || b.abandoned || b.plan || b.pendingLevel !== void 0 || b.damage) return false;
	if (b.residents === void 0) return false;
	const defId = zoneTierOf(b);
	if (!defId) return false;
	const stageCount = residentialDefinition(defId).stages.length;
	return (b.evolutionStage ?? 0) >= stageCount - 1;
}
var CAPABLE = new Set(EPIC_CAPABLE_SPECIALIZATIONS);
/**
* Residential zones that can host an Epic Project right now: fully upgraded,
* not already Epic, and covered by at least one operational Epic-capable
* Specialization building.
*/
function epicEligibleTargets(city) {
	const out = [];
	for (const b of city.buildings) {
		if (!isEpicEligibleZone(b)) continue;
		const covering = coveringSpecializationBuildings(b, city.buildings);
		const ids = [...new Set(covering.filter((c) => CAPABLE.has(c.spec.id)).map((c) => c.spec.id))];
		if (ids.length > 0) out.push({
			buildingId: b.id,
			specializationIds: ids
		});
	}
	return out;
}
/** Simoleons charged to move the helmet onto a different target. */
function epicHatMoveCost(moves) {
	return moves < 12 ? 120 : 80;
}
/**
* Places or moves the winged helmet onto `buildingId` under `specializationId`.
* The first selection is free; each relocation charges `epicHatMoveCost`.
* The move counter resets when an Epic Project completes.
*/
function selectEpicTarget(city, buildingId, specializationId, now = Date.now(), idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate) return duplicate;
	if (!CAPABLE.has(specializationId)) return fail$23("invalid_state", "That Specialization cannot host Epic Projects.");
	const target = city.buildings.find((b) => b.id === buildingId);
	if (!target) return fail$23("not_found", "Building not found.");
	if (!isEpicEligibleZone(target)) return fail$23("invalid_state", "The helmet only lands on a fully upgraded residential zone.");
	if (!coveringSpecializationBuildings(target, city.buildings).some((c) => c.spec.id === specializationId)) return fail$23("invalid_state", "That Specialization does not cover the zone.");
	const prev = city.epic?.selection;
	if (prev && prev.buildingId === buildingId && prev.specializationId === specializationId) return {
		ok: true,
		state: city
	};
	const moves = prev ? prev.moves + 1 : 0;
	const cost = prev ? epicHatMoveCost(prev.moves) : 0;
	let state = city;
	if (cost > 0) {
		const spent = spendCurrency(city, "simoleons", cost, "construction_cost", "Moved the Epic Project helmet", now, idempotencyKey);
		if (!spent.ok) return {
			ok: false,
			error: spent.error
		};
		state = spent.state;
	}
	state = {
		...state,
		epic: {
			...state.epic ?? {},
			selection: {
				buildingId,
				specializationId,
				moves
			}
		}
	};
	return {
		ok: true,
		state: withIdempotencyKey(state, idempotencyKey)
	};
}
function activeProject(city) {
	const p = city.epic?.project;
	return p && p.upgradedAt === void 0 ? p : void 0;
}
/** Simoleons to start a project in `specializationId` given past starts. */
function epicStartCost(specializationStarts, specializationId) {
	const starts = specializationStarts[specializationId] ?? 0;
	return starts === 0 ? EPIC_FIRST_START_COST : EPIC_FIRST_START_COST + 500 * starts;
}
function hashSeed$2(key) {
	let h = 0x811c9dc5;
	for (let i = 0; i < key.length; i++) {
		h ^= key.charCodeAt(i);
		h = Math.imul(h, 16777619) >>> 0;
	}
	return h >>> 0;
}
function mulberry32$2(seed) {
	let a = seed >>> 0;
	return () => {
		a = a + 0x6d2b79f5 | 0;
		let t = Math.imul(a ^ a >>> 15, 1 | a);
		t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
		return ((t ^ t >>> 14) >>> 0) / 4294967296;
	};
}
/** Epic Points a task pays: derived from the offering building's cost (approximation). */
function epicTaskPoints(def) {
	const raw = Math.round(def.cost / 5e3);
	return Math.min(6, Math.max(1, raw));
}
/** Storable, non-special, non-OMEGA items Epic Tasks may ask for. */
var EPIC_TASK_ITEM_POOL = ITEM_IDS.filter((id) => !String(id).startsWith("omega"));
/**
* Generate the Epic Tasks offered by the Epic-capable Specialization
* buildings covering `zone`. Deterministic per (zone, specialization,
* startedAt) so saves replay identically. Quantities and points are
* approximations pending in-game capture.
*/
function generateEpicTasks(zone, buildings, specializationId, startedAt) {
	const covering = coveringSpecializationBuildings(zone, buildings).filter((c) => c.spec.id === specializationId);
	const rand = mulberry32$2(hashSeed$2(`${zone.id}:${specializationId}:${startedAt}`));
	const tasks = [];
	let n = 0;
	for (const { b, def } of covering) for (let i = 0; i < 6; i++) {
		const itemId = EPIC_TASK_ITEM_POOL[Math.floor(rand() * EPIC_TASK_ITEM_POOL.length)];
		tasks.push({
			id: `epic-task-${zone.id}-${n++}`,
			buildingId: b.id,
			specializationId,
			itemId,
			quantity: 1 + Math.floor(rand() * 5),
			points: epicTaskPoints(def)
		});
	}
	return tasks;
}
/** Tier index (0-3) reached at `points`. */
function epicTierForPoints(points) {
	let tier = 0;
	for (let i = 0; i < EPIC_TIERS.length; i++) if (points >= EPIC_TIERS[i].pointsRequired) tier = i + 1;
	return tier;
}
/**
* Starts an Epic Project on `buildingId` sponsored by `specializationId`.
* Requires the Department of Epic Projects, city level 24, no active project,
* no running cooldown, an eligible zone and coverage by the chosen
* Specialization. Charges the per-Specialization start cost.
*/
function startEpicProject(city, buildingId, specializationId, now = Date.now(), idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate) return duplicate;
	if (!epicDepartmentBuilt(city)) return fail$23("locked", "Build the Department of Epic Projects first.");
	if (city.level < 24) return fail$23("locked", `Epic Projects unlock at city level 24.`, { details: {
		requiredLevel: 24,
		currentLevel: city.level
	} });
	if (activeProject(city)) return fail$23("invalid_state", "An Epic Project is already running.");
	const cooldownUntil = city.epic?.cooldownUntil ?? 0;
	if (now < cooldownUntil) return fail$23("invalid_state", "The city is still on Epic Project cooldown.", { details: { cooldownUntil } });
	if (!CAPABLE.has(specializationId)) return fail$23("invalid_state", "That Specialization cannot host Epic Projects.");
	const target = city.buildings.find((b) => b.id === buildingId);
	if (!target) return fail$23("not_found", "Building not found.");
	if (!isEpicEligibleZone(target)) return fail$23("invalid_state", "Epic Projects need a fully upgraded residential zone.");
	if (!coveringSpecializationBuildings(target, city.buildings).some((c) => c.spec.id === specializationId)) return fail$23("invalid_state", "That Specialization does not cover the zone.");
	const starts = city.epic?.specializationStarts ?? {};
	const spent = spendCurrency(city, "simoleons", epicStartCost(starts, specializationId), "construction_cost", `Started an Epic Project (${specializationId})`, now, idempotencyKey);
	if (!spent.ok) return {
		ok: false,
		error: spent.error
	};
	const project = {
		buildingId,
		specializationId,
		startedAt: now,
		endsAt: now + EPIC_PROJECT_DURATION_MS,
		points: 0,
		tier: 0,
		tasks: generateEpicTasks(target, city.buildings, specializationId, now)
	};
	return {
		ok: true,
		state: withIdempotencyKey({
			...spent.state,
			epic: {
				...spent.state.epic ?? {},
				project,
				specializationStarts: {
					...starts,
					[specializationId]: (starts[specializationId] ?? 0) + 1
				}
			}
		}, idempotencyKey)
	};
}
/**
* Completes one Epic Task: deducts the requested item quantity from the
* Inventory and awards the task's Epic Points. Reaching the Cheetah tier
* finishes the project early.
*/
function completeEpicTask(city, taskId, now = Date.now(), idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate) return duplicate;
	const project = activeProject(city);
	if (!project) return fail$23("invalid_state", "No Epic Project is running.");
	if (project.finishedAt !== void 0 || now >= project.endsAt) return fail$23("invalid_state", "The Epic Project has ended.");
	const task = project.tasks.find((t) => t.id === taskId);
	if (!task) return fail$23("not_found", "Epic Task not found.");
	if (task.completedAt !== void 0) return fail$23("invalid_state", "That Epic Task is already done.");
	const itemId = task.itemId;
	const held = city.inventory[itemId] ?? 0;
	if (held < task.quantity) return fail$23("unaffordable", "Not enough materials.", { details: { shortfall: task.quantity - held } });
	const points = project.points + task.points;
	const tier = epicTierForPoints(points);
	const finishedAt = tier >= EPIC_TIERS.length ? now : project.finishedAt;
	const nextProject = {
		...project,
		points,
		tier,
		finishedAt,
		tasks: project.tasks.map((t) => t.id === taskId ? {
			...t,
			completedAt: now
		} : t)
	};
	return {
		ok: true,
		state: withIdempotencyKey(withEntry$1({
			...city,
			inventory: {
				...city.inventory,
				[itemId]: held - task.quantity
			},
			epic: {
				...city.epic ?? {},
				project: nextProject
			}
		}, {
			id: `led-epic-${now.toString(36)}-${(city.ledger.length + 1).toString(36)}`,
			at: now,
			kind: "production_input",
			resource: task.itemId,
			delta: -task.quantity,
			reason: `Epic Task ${taskId}`,
			balance: held - task.quantity,
			idempotencyKey
		}), idempotencyKey)
	};
}
/**
* Settle hook: ends projects whose 24-hour timer ran out and accrues daily
* Speed-Up Token Parts on every Epic Building. Called from engine `settle`.
*/
function settleEpic(city, now) {
	let state = city;
	const project = state.epic?.project;
	if (project && project.upgradedAt === void 0 && project.finishedAt === void 0 && now >= project.endsAt) state = {
		...state,
		epic: {
			...state.epic ?? {},
			project: {
				...project,
				finishedAt: project.endsAt
			}
		}
	};
	let buildingsChanged = false;
	const buildings = state.buildings.map((b) => {
		const epic = b.epic;
		if (!epic || epic.tier <= 0) return b;
		const periods = Math.floor(Math.max(0, now - epic.lastTokenAt) / EPIC_TOKEN_PERIOD_MS);
		if (periods <= 0) return b;
		const tierId = EPIC_TIERS[epic.tier - 1]?.id;
		if (!tierId) return b;
		buildingsChanged = true;
		const pendingParts = {
			...epic.pendingParts,
			[tierId]: (epic.pendingParts[tierId] ?? 0) + periods
		};
		return {
			...b,
			epic: {
				...epic,
				lastTokenAt: epic.lastTokenAt + periods * EPIC_TOKEN_PERIOD_MS,
				pendingParts
			}
		};
	});
	if (buildingsChanged) state = {
		...state,
		buildings
	};
	return state;
}
/**
* Converts the project's residential zone into an Epic Building once the
* project has finished (timer ended or Cheetah reached). Grants +31%
* population, starts daily Token Part generation and opens the cooldown.
*/
function upgradeEpicProject(city, now = Date.now(), idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate) return duplicate;
	const project = city.epic?.project;
	if (!project || project.upgradedAt !== void 0) return fail$23("invalid_state", "No finished Epic Project is waiting.");
	if (project.finishedAt === void 0) return fail$23("invalid_state", "The Epic Project is still running.");
	const target = city.buildings.find((b) => b.id === project.buildingId);
	if (!target) return fail$23("not_found", "The residential zone is gone.");
	if (target.epic) return fail$23("invalid_state", "That zone is already an Epic Building.");
	const epic = {
		tier: project.tier,
		specializationId: project.specializationId,
		lastTokenAt: now,
		pendingParts: {}
	};
	const residents = target.residents === void 0 ? void 0 : Math.ceil(target.residents * EPIC_POPULATION_MULTIPLIER);
	const buildings = city.buildings.map((b) => b.id === project.buildingId ? {
		...b,
		epic,
		...residents !== void 0 ? { residents } : {}
	} : b);
	const selection = city.epic?.selection;
	return {
		ok: true,
		state: withIdempotencyKey({
			...city,
			buildings,
			epic: {
				...city.epic ?? {},
				project: {
					...project,
					upgradedAt: now
				},
				cooldownUntil: now + EPIC_COOLDOWN_MS,
				selection: selection ? {
					...selection,
					moves: 0
				} : selection
			}
		}, idempotencyKey)
	};
}
/**
* Collects the Speed-Up Token Parts waiting on an Epic Building into the
* Special_Item inventory (capped at each item's maxHeld; the overflow stays
* on the building).
*/
function collectEpicTokens(city, buildingId, now = Date.now(), idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate) return duplicate;
	const target = city.buildings.find((b) => b.id === buildingId);
	if (!target?.epic) return fail$23("not_found", "That building is not an Epic Building.");
	const pending = target.epic.pendingParts;
	if (Object.values(pending).reduce((s, n) => s + (n ?? 0), 0) <= 0) return fail$23("invalid_state", "No Speed-Up Token Parts are ready.");
	let state = city;
	const remaining = {};
	for (const [tierId, qty] of Object.entries(pending)) {
		if (!qty) continue;
		const tier = EPIC_TIERS.find((t) => t.id === tierId);
		if (!tier) continue;
		const itemId = tier.tokenItemId;
		const held = state.specialItems[itemId] ?? 0;
		const room = Math.max(0, SPECIAL_ITEMS[itemId].maxHeld - held);
		const moved = Math.min(qty, room);
		if (moved > 0) state = addSpecialItem(state, itemId, moved, `Collected ${tier.name} Speed-Up Token Parts`, now, idempotencyKey).state;
		const left = qty - moved;
		if (left > 0) remaining[tierId] = left;
	}
	state = {
		...state,
		buildings: state.buildings.map((b) => b.id === buildingId && b.epic ? {
			...b,
			epic: {
				...b.epic,
				pendingParts: remaining
			}
		} : b)
	};
	return {
		ok: true,
		state: withIdempotencyKey(state, idempotencyKey)
	};
}
/** SimCash cost of the first four Manors, index 0 = first (single community source). */
var MAXIS_MANOR_SIMCASH_COSTS = [
	1e3,
	2e3,
	4e3,
	8e3
];
// lib/game/themes.ts
/** Region by id (official or retired), or undefined when unknown (Req 26.1, gap-closure 8.2). */
function themedRegionById(id) {
	if (!id) return void 0;
	const direct = ALL_REGION_DEFS.find((t) => t.id === id);
	if (direct) return direct;
	const mapped = Object.prototype.hasOwnProperty.call(RETIRED_REGION_MAP, id) ? RETIRED_REGION_MAP[id] : null;
	return mapped ? ALL_REGION_DEFS.find((t) => t.id === mapped) : void 0;
}
/**
* The Themed_Region's production changes, applied to a production run's outputs
* (Req 26.5). A City without `satelliteTheme` (the Account's main City) is
* returned unchanged, so themes never reach the main City.
*/
function themedOutputs(city, outputs) {
	const theme = themedRegionById(city.satelliteTheme);
	if (!theme) return outputs;
	const out = {};
	for (const [id, qty] of Object.entries(outputs)) {
		if (typeof qty !== "number") continue;
		const m = theme.outputMultipliers[id];
		out[id] = m !== void 0 && qty > 0 ? Math.max(1, Math.floor(qty * m)) : qty;
	}
	return out;
}
var GLOBAL_TRADE_HQ_ID = "global_trade_hq";
var MINUTE_MS = 6e4;
var marketplaceEnabled = false;
/**
* While the online Marketplace is enabled (the Game_Server turns it on), no
* simulated purchase touches a Listing, Global_Trade_HQ offers are not
* generated, and new simulated Trade_Listings cannot be created. The offline
* engine keeps the simulated behaviour.
*/
function setMarketplaceEnabled(enabled) {
	marketplaceEnabled = enabled;
}
function fail$22(code, message) {
	return {
		ok: false,
		error: {
			code,
			message
		}
	};
}
var listingCounter = 0;
function listingId(now) {
	listingCounter = (listingCounter + 1) % 65535;
	return `lst-${now.toString(36)}-${listingCounter.toString(36)}${Math.floor(Math.random() * 65535).toString(36)}`;
}
function isStorableId(id) {
	return STORABLE_IDS.includes(id);
}
/** Reference (price band centre) per unit. */
function referencePrice(itemId) {
	return SIMULATED_SIMULATED_RESOURCE_REFERENCE_PRICES[itemId];
}
/**
* Simulated buyer demand multiplier (1 at or below the reference price, falling
* to 0.1 at the top of the band, 0 above the band). Non-increasing in price.
*/
function saleRateMultiplier(price, reference) {
	if (reference <= 0 || price > reference * (1 + MARKET.priceBandFraction)) return 0;
	const ratio = price / reference;
	if (ratio <= 1) return 1;
	return Math.max(.1, 1 - .9 * (ratio - 1) / MARKET.priceBandFraction);
}
/** Simoleons kept from a sale of `sale` after the market fee, rounded down. */
function netOfFee(sale) {
	return Math.floor(sale * (1 - MARKET.sellFeeFraction));
}
/**
* Listing slots one Trade Depot offers: the base count plus any SimCash
* expansions purchased for that depot, capped at TRADE.maxDepotSlots.
*/
function depotSlotLimit(city, buildingId) {
	const extra = city.depotSlotPurchases?.[buildingId] ?? 0;
	return Math.min(TRADE.maxDepotSlots, TRADE.depotSlots + Math.max(0, extra));
}
/** Total listing slots across all active Trade Depots in the city. */
function totalDepotSlots(city) {
	return city.buildings.filter((b) => b.type === "trade_depot" && b.status === "active").reduce((n, b) => n + depotSlotLimit(city, b.id), 0);
}
/**
* Buys one additional listing slot for a Trade Depot (10 SimCash each,
* community reference; unverified pending in-game captures).
*/
function purchaseDepotSlot(city, buildingId, now = Date.now(), idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate) return duplicate;
	const depot = city.buildings.find((b) => b.id === buildingId);
	if (!depot) return fail$22("not_found", "Trade Depot not found.");
	if (depot.type !== "trade_depot") return fail$22("invalid_state", "Slots can only be expanded on a Trade Depot.");
	if (depot.status !== "active") return fail$22("under_construction", "The Trade Depot is still under construction.");
	if (depotSlotLimit(city, buildingId) >= TRADE.maxDepotSlots) return fail$22("limit_reached", `A Trade Depot holds at most ${TRADE.maxDepotSlots} listings.`);
	const spent = spendCurrency(city, "cityCash", TRADE.additionalSlotSimCash, "market_trade", `Expanded ${depot.type} listing slots`, now, idempotencyKey);
	if (!spent.ok) return {
		ok: false,
		error: spent.error
	};
	const extra = (spent.state.depotSlotPurchases?.[buildingId] ?? 0) + 1;
	return {
		ok: true,
		state: withIdempotencyKey({
			...spent.state,
			depotSlotPurchases: {
				...spent.state.depotSlotPurchases ?? {},
				[buildingId]: extra
			}
		}, idempotencyKey)
	};
}
function isActive$1(l) {
	return l.qty > 0;
}
function createListing(city, buildingId, itemId, qty, price, now = Date.now(), idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate) return duplicate;
	const depot = city.buildings.find((b) => b.id === buildingId);
	if (!depot) return fail$22("not_found", "Trade Depot not found.");
	if (depot.type !== "trade_depot") return fail$22("invalid_state", "Listings can only be created in a Trade Depot.");
	if (depot.status !== "active") return fail$22("under_construction", "The Trade Depot is still under construction.");
	if (!isStorableId(itemId)) return fail$22("not_found", "Unknown item.");
	if (!Number.isInteger(price) || price < 1) return fail$22("invalid_state", "Choose a whole price of at least 1 Simoleon per unit.");
	const depotMax = tradeDepotMaxPrice(itemId);
	if (depotMax === null) return fail$22("invalid_state", "No verified maximum price exists for this item, so it cannot be listed.");
	if (price > depotMax) return fail$22("invalid_state", `The maximum listing price for this item is ${depotMax} Simoleons per unit.`);
	const held = city.inventory[itemId] ?? 0;
	if (!Number.isInteger(qty) || qty < 1 || qty > held) return fail$22("insufficient_input", "Choose a whole quantity between 1 and the amount you hold.");
	if (city.tradeListings.filter((l) => l.buildingId === buildingId && isActive$1(l)).length >= depotSlotLimit(city, buildingId)) return fail$22("slots_full", "Every listing slot is in use.");
	if (marketplaceEnabled) return fail$22("invalid_state", "Listings are created on the Marketplace.");
	const advertisedUntil = now + TRADE.advertisementHours * HOUR_MS$1;
	const listing = {
		id: listingId(now),
		buildingId,
		itemId,
		qty,
		price,
		expiresAt: advertisedUntil,
		advertisedUntil,
		proceeds: 0
	};
	return {
		ok: true,
		state: withIdempotencyKey({
			...city,
			inventory: {
				...city.inventory,
				[itemId]: held - qty
			},
			tradeListings: [...city.tradeListings, listing]
		}, idempotencyKey)
	};
}
function collectListingProceeds(city, id, now = Date.now(), idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate) return duplicate;
	const listing = city.tradeListings.find((l) => l.id === id);
	if (!listing) return fail$22("not_found", "Listing not found.");
	if (listing.proceeds <= 0) return fail$22("invalid_state", "There are no proceeds to collect.");
	const credit = addCurrency(city, "simoleons", listing.proceeds, `Collected ${listing.itemId} sales`, now, idempotencyKey, "market_trade");
	const left = listing.proceeds - credit.entry.delta;
	const tradeListings = city.tradeListings.flatMap((l) => {
		if (l.id !== id) return [l];
		return !isActive$1(l) && left <= 0 ? [] : [{
			...l,
			proceeds: left
		}];
	});
	return {
		ok: true,
		state: withIdempotencyKey(bumpEventTask(bumpAchievement(bumpObjective({
			...credit.state,
			tradeListings
		}, "complete_trade", 1), "trades_completed", 1), "complete_trade", now), idempotencyKey)
	};
}
function cancelListing(city, id, now = Date.now(), idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate) return duplicate;
	const listing = city.tradeListings.find((l) => l.id === id);
	if (!listing) return fail$22("not_found", "Listing not found.");
	if (!isActive$1(listing)) return fail$22("invalid_state", "That listing is no longer active.");
	const added = tryAddToInventory(city, listing.itemId, listing.qty);
	if (!added.ok) return {
		ok: false,
		error: added.error
	};
	const tradeListings = added.state.tradeListings.flatMap((l) => {
		if (l.id !== id) return [l];
		return l.proceeds > 0 ? [{
			...l,
			qty: 0,
			saleCarry: 0
		}] : [];
	});
	return {
		ok: true,
		state: withIdempotencyKey({
			...added.state,
			tradeListings
		}, idempotencyKey)
	};
}
/** Moves a queued (expired, unsold) quantity into the Inventory once it fits. */
function collectReturnQueue(city, itemId, now = Date.now(), idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate) return duplicate;
	const queued = city.tradeReturnQueue[itemId] ?? 0;
	if (queued <= 0) return fail$22("invalid_state", "Nothing is waiting in the return queue.");
	const added = tryAddToInventory(city, itemId, queued);
	if (!added.ok) return {
		ok: false,
		error: added.error
	};
	const { [itemId]: _gone, ...rest } = added.state.tradeReturnQueue;
	return {
		ok: true,
		state: withIdempotencyKey({
			...added.state,
			tradeReturnQueue: rest
		}, idempotencyKey)
	};
}
function mulberry32$1(seed) {
	let a = seed >>> 0;
	return () => {
		a = a + 0x6d2b79f5 >>> 0;
		let t = a;
		t = Math.imul(t ^ t >>> 15, t | 1);
		t ^= t + Math.imul(t ^ t >>> 7, t | 61);
		return ((t ^ t >>> 14) >>> 0) / 4294967296;
	};
}
/** Deterministic offer list for the refresh that happened at `at`. */
function generateOffers(at) {
	const rand = mulberry32$1(Math.floor(at / 1e3));
	const pool = [...SPECIAL_ITEM_IDS.filter((id) => SPECIAL_ITEMS[id].tradePrice !== void 0), ...STORABLE_IDS];
	for (let i = pool.length - 1; i > 0; i--) {
		const j = Math.floor(rand() * (i + 1));
		[pool[i], pool[j]] = [pool[j], pool[i]];
	}
	return pool.slice(0, TRADE.hq.offerCount).map((itemId, i) => {
		const special = SPECIAL_ITEM_IDS.includes(itemId);
		const qty = special ? 1 : 1 + Math.floor(rand() * 5);
		const unit = special ? SPECIAL_ITEMS[itemId].tradePrice : Math.max(1, Math.round(referencePrice(itemId) * (1 + MARKET.municipalExchangeSpread)));
		return {
			id: `offer-${at}-${i}`,
			itemId,
			qty,
			price: unit * qty,
			sold: false
		};
	});
}
function hasGlobalTradeHQ(city) {
	return city.buildings.some((b) => b.type === GLOBAL_TRADE_HQ_ID);
}
/**
* Generates offers when none were ever generated, and replaces them once per
* elapsed refresh interval. A gap spanning several intervals yields the list of
* the latest elapsed boundary, so repeated calls are idempotent.
*/
function refreshGlobalOffers(city, now) {
	if (!hasGlobalTradeHQ(city)) return city;
	if (marketplaceEnabled) return city;
	const interval = TRADE.hq.refreshIntervalMinutes * MINUTE_MS;
	const last = city.globalOffersRefreshedAt;
	if (last <= 0) return {
		...city,
		globalOffers: generateOffers(now),
		globalOffersRefreshedAt: now
	};
	const elapsed = Math.floor((now - last) / interval);
	if (elapsed < 1) return city;
	const boundary = last + elapsed * interval;
	return {
		...city,
		globalOffers: generateOffers(boundary),
		globalOffersRefreshedAt: boundary
	};
}
function buyGlobalOffer(city, offerId, now = Date.now(), idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate) return duplicate;
	if (marketplaceEnabled) return fail$22("invalid_state", "Global Trade HQ listings are handled by the Marketplace.");
	const offer = city.globalOffers.find((o) => o.id === offerId);
	if (!offer || offer.sold || offer.expired) return fail$22("already_settled", "That offer is no longer available.");
	if (city.simoleons < offer.price) return fail$22("unaffordable", "Not enough Simoleons.");
	const isSpecial = SPECIAL_ITEM_IDS.includes(offer.itemId);
	let state = city;
	if (isSpecial) {
		const id = offer.itemId;
		if ((city.specialItems[id] ?? 0) + offer.qty > SPECIAL_ITEMS[id].maxHeld) return fail$22("limit_reached", `You can hold at most ${SPECIAL_ITEMS[id].maxHeld} ${SPECIAL_ITEMS[id].name}.`);
	} else {
		const added = tryAddToInventory(city, offer.itemId, offer.qty);
		if (!added.ok) return {
			ok: false,
			error: added.error
		};
		state = added.state;
	}
	const spent = spendCurrency(state, "simoleons", offer.price, "market_trade", `Bought ${offer.qty} ${offer.itemId}`, now, idempotencyKey);
	if (!spent.ok) return {
		ok: false,
		error: spent.error
	};
	state = spent.state;
	if (isSpecial) state = addSpecialItem(state, offer.itemId, offer.qty, `Bought ${offer.itemId}`, now, idempotencyKey).state;
	state = {
		...state,
		globalOffers: state.globalOffers.map((o) => o.id === offerId ? {
			...o,
			sold: true
		} : o)
	};
	state = bumpObjective(state, "complete_trade", 1);
	state = bumpAchievement(state, "trades_completed", 1);
	state = bumpEventTask(state, "complete_trade", now);
	return {
		ok: true,
		state: withIdempotencyKey(state, idempotencyKey)
	};
}
/**
* Advances trade over [from, to]: simulated buyers purchase from active
* listings, expired listings return their unsold units (to the Inventory, or
* the return queue when storage is full), and Global_Trade_HQ offers refresh.
*/
function settleTrade(city, from, to) {
	if (marketplaceEnabled) return city;
	let state = city;
	if (state.tradeListings.length > 0) {
		let working = state;
		const kept = [];
		const ordered = [...state.tradeListings].sort((a, b) => a.expiresAt - b.expiresAt);
		const replaced = /* @__PURE__ */ new Map();
		for (const l of ordered) {
			if (!isActive$1(l)) {
				replaced.set(l.id, l);
				continue;
			}
			const windowHours = l.advertisedUntil !== void 0 ? TRADE.advertisementHours : TRADE.listingDurationHours;
			const start = Math.max(from, l.expiresAt - windowHours * HOUR_MS$1);
			const end = Math.min(to, l.expiresAt);
			let next = l;
			if (end > start) {
				const rate = TRADE.baseSalesPerHour * saleRateMultiplier(l.price, referencePrice(l.itemId));
				if (rate > 0) {
					const total = (l.saleCarry ?? 0) + rate * (end - start) / HOUR_MS$1;
					const units = Math.min(l.qty, Math.floor(total + 1e-9));
					const left = l.qty - units;
					next = {
						...l,
						qty: left,
						proceeds: l.proceeds + (units > 0 ? netOfFee(units * l.price) : 0),
						saleCarry: left > 0 ? Math.max(0, total - units) : 0
					};
				}
			}
			if (l.expiresAt <= to && next.qty > 0) {
				const added = tryAddToInventory(working, next.itemId, next.qty);
				if (added.ok) working = added.state;
				else working = {
					...working,
					tradeReturnQueue: {
						...working.tradeReturnQueue,
						[next.itemId]: (working.tradeReturnQueue[next.itemId] ?? 0) + next.qty
					}
				};
				next = {
					...next,
					qty: 0,
					saleCarry: 0
				};
			}
			replaced.set(l.id, next);
		}
		for (const l of state.tradeListings) {
			const r = replaced.get(l.id);
			if (r && (isActive$1(r) || r.proceeds > 0)) kept.push(r);
		}
		state = {
			...working,
			tradeListings: kept
		};
	}
	return refreshGlobalOffers(state, to);
}
/** Special_Items the municipal exchange sells (those with a reference trade price). */
var MUNICIPAL_SPECIAL_IDS = SPECIAL_ITEM_IDS.filter((id) => SPECIAL_ITEMS[id].tradePrice !== void 0);
/** Price per unit: the reference price adjusted by `MARKET.municipalExchangeSpread`. */
function municipalSpecialPrice(id) {
	const ref = SPECIAL_ITEMS[id].tradePrice;
	if (ref === void 0) throw new Error(`${id} has no reference price`);
	return Math.max(1, Math.round(ref * (1 + MARKET.municipalExchangeSpread)));
}
/** Buys `qty` of a Special_Item from the municipal exchange. */
function buyMunicipalSpecial(city, itemId, qty, now = Date.now(), idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate) return duplicate;
	if (!MUNICIPAL_SPECIAL_IDS.includes(itemId)) return fail$22("not_found", "The municipal exchange does not sell that item.");
	if (!Number.isInteger(qty) || qty < 1) return fail$22("insufficient_input", "Choose a whole quantity of at least 1.");
	const def = SPECIAL_ITEMS[itemId];
	if ((city.specialItems[itemId] ?? 0) + qty > def.maxHeld) return fail$22("limit_reached", `You can hold at most ${def.maxHeld} ${def.name}.`);
	const price = municipalSpecialPrice(itemId) * qty;
	if (city.simoleons < price) return fail$22("unaffordable", "Not enough Simoleons.");
	const spent = spendCurrency(city, "simoleons", price, "market_trade", `Bought ${qty} ${itemId}`, now, idempotencyKey);
	if (!spent.ok) return {
		ok: false,
		error: spent.error
	};
	let state = addSpecialItem(spent.state, itemId, qty, `Bought ${itemId}`, now, idempotencyKey).state;
	state = bumpObjective(state, "complete_trade", 1);
	state = bumpAchievement(state, "trades_completed", 1);
	state = bumpEventTask(state, "complete_trade", now);
	return {
		ok: true,
		state: withIdempotencyKey(state, idempotencyKey)
	};
}
// lib/game/unlocks.ts
/** Human-readable reason a condition is not met, for lock labels in the UI. */
function unlockConditionReason(account, city, condition, now = Date.now()) {
	return isUnlockConditionSatisfied(account, city, condition, now) ? void 0 : describeUnlockCondition(condition, city);
}
function describeUnlockCondition(condition, city) {
	switch (condition.type) {
		case "city_level": return `City level ${condition.level} (now ${city.level})`;
		case "population": return `Population ${condition.threshold} (now ${Math.floor(city.population)})`;
		case "airport_built": return "Airport built";
		case "airport_delivery_count": {
			const have = airportDeliveries(city, condition.destinationId);
			return `Airport deliveries${condition.destinationId ? ` to ${condition.destinationId}` : ""} ${have}/${condition.count}`;
		}
		case "region_owned": return `Region ${condition.regionId} unlocked`;
		case "building_completed": return `Complete ${condition.buildingId}`;
		case "event_reward": return `Event reward ${condition.rewardId}`;
		case "mayors_pass_reward": return `Mayor's Pass reward ${condition.rewardId}`;
	}
}
function airportComplete$1(city, now) {
	const airport = city.airport;
	if (!airport) return false;
	return airport.built || airport.buildEndsAt !== void 0 && now >= airport.buildEndsAt;
}
function airportDeliveries(city, destinationId) {
	const done = city.airport?.deliveriesCompleted ?? {};
	if (destinationId !== void 0) return done[destinationId] ?? 0;
	return Object.values(done).reduce((a, b) => a + b, 0);
}
/**
* Whether `condition` holds for this account/city at `now`.
* Account-scoped conditions (`event_reward`, `mayors_pass_reward`) need the
* account record; pass `null`/`undefined` when only city state is available,
* which evaluates them as unmet.
*/
function isUnlockConditionSatisfied(account, city, condition, now = Date.now()) {
	switch (condition.type) {
		case "city_level": return city.level >= condition.level;
		case "population": return city.population >= condition.threshold;
		case "airport_built": return airportComplete$1(city, now);
		case "airport_delivery_count": return airportDeliveries(city, condition.destinationId) >= condition.count;
		case "region_owned": return city.satelliteTheme === condition.regionId;
		case "building_completed": return city.buildings.some((b) => b.type === condition.buildingId && b.status === "active");
		case "event_reward": return account?.eventRewardIds?.includes(condition.rewardId) ?? false;
		case "mayors_pass_reward": return account?.mayorsPassRewardIds?.includes(condition.rewardId) ?? false;
	}
}
// lib/game/engine.ts
var idCounter = 0;
function uid(prefix) {
	idCounter = (idCounter + 1) % 65535;
	return `${prefix}-${Date.now().toString(36)}-${idCounter.toString(36)}${Math.floor(Math.random() * 65535).toString(36)}`;
}
function makeEntry(kind, resource, delta, reason, at, idempotencyKey) {
	return {
		id: uid("led"),
		at,
		kind,
		resource,
		delta: delta + 0,
		reason,
		idempotencyKey
	};
}
function ledger(state, kind, resource, delta, reason, at, idempotencyKey) {
	return [...state.ledger, makeEntry(kind, resource, delta, reason, at, idempotencyKey)].slice(-300);
}
function hasIdempotencyKey(state, key) {
	return Boolean(key && state.idempotencyKeys?.includes(key));
}
function withIdempotencyKey(state, key) {
	if (!key) return state;
	const keys = [...state.idempotencyKeys ?? [], key];
	return {
		...state,
		idempotencyKeys: keys.slice(-500)
	};
}
function duplicateAction(city, key) {
	return hasIdempotencyKey(city, key) ? {
		ok: true,
		state: city
	} : null;
}
function fail$21(error) {
	return {
		ok: false,
		error
	};
}
function err(code, message) {
	return {
		code,
		message
	};
}
function withEntry(state, entry) {
	return {
		...state,
		ledger: [...state.ledger, entry].slice(-300)
	};
}
/**
* Credit a currency, clamped at CURRENCY.cap. Writes one Ledger entry whose
* delta is the amount actually credited and whose balance is the new balance.
*/
function addCurrency(city, currency, amount, reason, now, idempotencyKey, kind = "currency_award") {
	const award = Number.isFinite(amount) ? Math.max(0, Math.floor(amount)) : 0;
	const balance = city[currency];
	const credited = Math.min(award, Math.max(0, CURRENCY.cap - balance));
	const entry = {
		...makeEntry(kind, currency, credited, reason, now, idempotencyKey),
		balance: balance + credited
	};
	return {
		state: withEntry({
			...city,
			[currency]: balance + credited
		}, entry),
		entry
	};
}
/**
* Debit a currency. Rejects with `unaffordable` (no state change, no Ledger
* entry) when the balance is below the cost.
*/
function spendCurrency(city, currency, cost, kind, reason, now, idempotencyKey) {
	if (!Number.isInteger(cost) || cost < 0) return {
		ok: false,
		error: err("invalid_state", "Invalid cost.")
	};
	if (city[currency] < cost) return {
		ok: false,
		error: err("unaffordable", `Not enough ${currency === "cityCash" ? CURRENCY_LABELS.cityCash : CURRENCY_LABELS.simoleons}.`)
	};
	const balance = city[currency] - cost;
	const entry = {
		...makeEntry(kind, currency, -cost, reason, now, idempotencyKey),
		balance
	};
	return {
		ok: true,
		state: withEntry({
			...city,
			[currency]: balance
		}, entry),
		entry
	};
}
/** Award Special_Items, capped at SPECIAL_ITEMS[id].maxHeld. Ledger records the amount credited. */
function addSpecialItem(city, id, qty, reason, now, idempotencyKey) {
	const award = Number.isFinite(qty) ? Math.max(0, Math.floor(qty)) : 0;
	const held = city.specialItems[id] ?? 0;
	const credited = Math.min(award, Math.max(0, SPECIAL_ITEMS[id].maxHeld - held));
	const entry = {
		...makeEntry("special_item", id, credited, reason, now, idempotencyKey),
		balance: held + credited
	};
	return {
		state: withEntry({
			...city,
			specialItems: {
				...city.specialItems,
				[id]: held + credited
			}
		}, entry),
		entry
	};
}
/** Consume Special_Items; rejects without change when fewer than `qty` are held. */
function spendSpecialItem(city, id, qty, reason, now, idempotencyKey, kind = "special_item") {
	if (!Number.isInteger(qty) || qty < 1) return {
		ok: false,
		error: err("invalid_state", "Invalid quantity.")
	};
	const held = city.specialItems[id] ?? 0;
	if (held < qty) return {
		ok: false,
		error: err("unaffordable", `Not enough ${SPECIAL_ITEMS[id].name}.`)
	};
	const entry = {
		...makeEntry(kind, id, -qty, reason, now, idempotencyKey),
		balance: held - qty
	};
	return {
		ok: true,
		state: withEntry({
			...city,
			specialItems: {
				...city.specialItems,
				[id]: held - qty
			}
		}, entry),
		entry
	};
}
/** Units counted against Storage_Capacity (materials + items; never Special_Items). */
function storageUsed(inventory) {
	let total = 0;
	for (const qty of Object.values(inventory)) total += qty ?? 0;
	return total;
}
/** OMEGA components and research items held; they count against Storage_Capacity (Req 6.11, 6.12). */
function omegaUnitsHeld(city) {
	let total = 0;
	for (const qty of Object.values(city.omega?.components ?? {})) total += qty ?? 0;
	for (const qty of Object.values(city.omega?.research ?? {})) total += qty ?? 0;
	return total;
}
/** Storage_Capacity: starting capacity plus every connected, finished storage building. */
function storageCapacity(city, now = Date.now()) {
	const connected = computeConnected(city.buildings);
	const bonus = city.buildings.reduce((sum, b) => {
		if (b.status !== "active" || !connected.has(b.id)) return sum;
		return sum + (defFor(b)?.storageCapacity ?? 0);
	}, 0);
	const boost = city.tempStorage && now < city.tempStorage.until ? city.tempStorage.amount : 0;
	return STORAGE.startingCapacity + bonus + Math.max(0, Math.floor(city.storageExpansionsUsed ?? 0)) * STORAGE_EXPANSION.amountPerUse + boost;
}
/** Whole units that can still be added before hitting Storage_Capacity. */
function storageFree(city, now = Date.now()) {
	return Math.max(0, Math.floor(storageCapacity(city, now) - storageUsed(city.inventory) - omegaUnitsHeld(city)));
}
/**
* The single `storage_full` enforcement point. All-or-nothing: adds `qty`
* whole units of `id` to the Inventory, or rejects and leaves it unchanged.
*/
function tryAddToInventory(city, id, qty) {
	if (!Number.isInteger(qty) || qty < 1) return {
		ok: false,
		error: err("invalid_state", "Quantity must be a whole number of at least 1.")
	};
	if (!(id in city.inventory || MATERIAL_IDS.includes(id) || ITEM_IDS.includes(id))) return {
		ok: false,
		error: err("not_found", "Unknown item.")
	};
	if (qty > storageFree(city)) return {
		ok: false,
		error: err("storage_full", "Storage is full — make room first.")
	};
	return {
		ok: true,
		state: {
			...city,
			inventory: {
				...city.inventory,
				[id]: (city.inventory[id] ?? 0) + qty
			}
		}
	};
}
/** True when `extra` more units fit under `capacity` given the (possibly mutable) inventory. */
function fitsStorage(inventory, capacity, extra) {
	return storageUsed(inventory) + extra <= capacity;
}
/** Discard 1..held units of a stored item (or Special_Item). */
function discardItem(city, itemId, qty, now = Date.now(), idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate) return duplicate;
	const isSpecial = SPECIAL_ITEM_IDS.includes(itemId);
	const isStored = RESOURCES.includes(itemId);
	if (!isSpecial && !isStored) return fail$21(err("not_found", "Unknown item."));
	const held = isSpecial ? city.specialItems[itemId] ?? 0 : city.inventory[itemId];
	if (!Number.isInteger(qty) || qty < 1 || qty > held) return fail$21(err("invalid_state", "Discard a whole quantity between 1 and the amount you hold."));
	const left = held - qty;
	let state = isSpecial ? {
		...city,
		specialItems: {
			...city.specialItems,
			[itemId]: left
		}
	} : {
		...city,
		inventory: {
			...city.inventory,
			[itemId]: left
		}
	};
	state = withEntry(state, {
		...makeEntry("discard", itemId, -qty, `Discarded ${itemId}`, now, idempotencyKey),
		balance: left
	});
	return {
		ok: true,
		state: withIdempotencyKey(state, idempotencyKey)
	};
}
/** City_Cash needed to finish a timer with `remainingMs` left (per started hour, at least minCost). */
function speedupCost(remainingMs) {
	const hours = Math.ceil(Math.max(0, remainingMs) / HOUR_MS$1);
	return Math.max(SPEEDUP.minCost, hours * SPEEDUP.cityCashPerHour);
}
/** Milliseconds left on a building's timer, or null when that timer is not running (Req 12.5). */
function timerRemainingMs(b, timer, now) {
	if (timer.kind === "building") return b.endsAt !== null && b.endsAt > now ? b.endsAt - now : null;
	if (timer.kind === "plan") {
		const stage = b.plan?.stages[b.plan.stage - 1];
		if (!stage || stage.startedAt === null) return null;
		const left = stage.endsAt !== null ? stage.endsAt - now : stage.remainingMs ?? 0;
		return left > 0 ? left : null;
	}
	const job = b.jobs.find((j) => j.id === timer.jobId);
	return job && job.status === "running" && job.endsAt > now ? job.endsAt - now : null;
}
/** Spend City_Cash to finish a construction/upgrade, Building_Plan stage or production job timer immediately. */
function spendCityCashSpeedup(city, buildingId, now = Date.now(), idempotencyKey, timer = { kind: "building" }) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate) return duplicate;
	const target = city.buildings.find((b) => b.id === buildingId);
	if (!target) return fail$21(err("not_found", "Building not found."));
	const remaining = timerRemainingMs(target, timer, now);
	if (remaining === null) return fail$21(err("invalid_state", "There is no running timer to speed up."));
	const spent = spendCurrency(city, "cityCash", speedupCost(remaining), "speedup", `Sped up ${target.type}`, now, idempotencyKey);
	if (!spent.ok) return fail$21(spent.error);
	const finish = (b) => {
		if (timer.kind === "building") return buildingStateAt({
			...b,
			endsAt: now
		}, now);
		if (timer.kind === "plan") {
			const plan = b.plan;
			return {
				...b,
				plan: {
					...plan,
					stages: plan.stages.map((s, i) => i === plan.stage - 1 ? {
						...s,
						endsAt: now,
						remainingMs: null
					} : s)
				}
			};
		}
		return {
			...b,
			jobs: b.jobs.map((j) => j.id === timer.jobId ? {
				...j,
				status: "ready",
				endsAt: now,
				workDone: Math.max(1, j.endsAt - j.startedAt)
			} : j)
		};
	};
	let state = {
		...spent.state,
		buildings: spent.state.buildings.map((b) => b.id === buildingId ? finish(b) : b)
	};
	state = withConnectivity(state);
	const event = timer.kind === "job" ? {
		type: "job_ready",
		buildingId
	} : {
		type: "construction_complete",
		buildingId
	};
	return {
		ok: true,
		state: withIdempotencyKey(state, idempotencyKey),
		events: [event]
	};
}
function defFor(building) {
	return BUILDING_BY_ID.get(building.type);
}
/** Effective footprint in tiles, accounting for rotation (1|3 swaps w/h). */
function footprintTiles(def, x, y, rotation) {
	const swap = rotation === 1 || rotation === 3;
	const w = swap ? def.height : def.width;
	const h = swap ? def.width : def.height;
	const tiles = [];
	for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) tiles.push({
		x: x + dx,
		y: y + dy
	});
	return tiles;
}
function key(x, y) {
	return `${x}:${y}`;
}
/**
* 8-way neighbor offsets. Buildings are chunky sprites on a tile grid, so
* edge OR corner contact counts as "touching" — otherwise diagonally painted
* road runs look connected but fail the network check.
*/
var TOUCH_DELTAS = [
	[1, 0],
	[-1, 0],
	[0, 1],
	[0, -1],
	[1, 1],
	[1, -1],
	[-1, 1],
	[-1, -1]
];
/** True when a tile is inside the buildable area (excludes the wild border). */
function inBuildable(x, y) {
	return x >= 2 && y >= 2 && x < GRID.width - 2 && y < GRID.height - 2;
}
function footprintInBounds(tiles) {
	return tiles.every((t) => inBuildable(t.x, t.y));
}
/** Tiles occupied by a building's footprint. */
function occupiedTiles(buildings) {
	const map = /* @__PURE__ */ new Map();
	for (const b of buildings) {
		const def = defFor(b);
		if (!def) continue;
		for (const t of footprintTiles(def, b.x, b.y, b.rotation)) map.set(key(t.x, t.y), b);
	}
	return map;
}
var CITY_HALL_ID = "city_hall";
/**
* Road network flood fill seeded from the City Hall footprint.
* Returns the set of building ids that are "connected": City Hall, roads that
* touch the network, and non-road buildings adjacent to a network tile.
*/
function computeConnected(buildings) {
	const network = /* @__PURE__ */ new Set();
	const connected = /* @__PURE__ */ new Set();
	const hall = buildings.find((b) => b.type === CITY_HALL_ID);
	const hallTiles = [];
	if (hall) {
		const def = defFor(hall);
		if (def) {
			connected.add(hall.id);
			for (const t of footprintTiles(def, hall.x, hall.y, hall.rotation)) {
				network.add(key(t.x, t.y));
				hallTiles.push(t);
			}
		}
	}
	let grew = true;
	while (grew) {
		grew = false;
		for (const b of buildings) {
			if (connected.has(b.id)) continue;
			const def = defFor(b);
			if (!def || def.category !== "road" || b.status !== "active") continue;
			if (footprintTiles(def, b.x, b.y, b.rotation).some((t) => TOUCH_DELTAS.some(([dx, dy]) => network.has(key(t.x + dx, t.y + dy)) || network.has(key(t.x, t.y))))) {
				connected.add(b.id);
				for (const t of footprintTiles(def, b.x, b.y, b.rotation)) {
					network.add(key(t.x, t.y));
					grew = true;
				}
			}
		}
	}
	for (const t of hallTiles) network.delete(key(t.x, t.y));
	for (const b of buildings) {
		if (connected.has(b.id)) continue;
		const def = defFor(b);
		if (!def || def.category === "road") continue;
		if (footprintTiles(def, b.x, b.y, b.rotation).some((t) => TOUCH_DELTAS.some(([dx, dy]) => network.has(key(t.x + dx, t.y + dy))))) connected.add(b.id);
	}
	return connected;
}
function withConnectivityBuildings(buildings) {
	const connected = computeConnected(buildings);
	return buildings.map((b) => ({
		...b,
		connected: connected.has(b.id)
	}));
}
function withConnectivity(state) {
	const buildings = withConnectivityBuildings(state.buildings);
	return buildings.some((b, i) => b.connected !== state.buildings[i]?.connected) ? {
		...state,
		buildings
	} : state;
}
/** Residential definition whose placed building type is `type`, if any. */
function residentialDefinitionIdForType(type) {
	return residentialDefinitionForType(type)?.id;
}
/** True for zones driven by Building Plans (as opposed to legacy timer-built houses). */
function isTierZone(b) {
	return b.plan !== void 0 || b.residents !== void 0;
}
function zoneTier(b) {
	if (b.tier !== void 0) return residentialDefinition(b.tier) ? b.tier : void 0;
	return residentialDefinitionIdForType(b.type);
}
/** Simoleons per hour (unrounded) a complete, non-abandoned zone currently yields. */
function zoneTaxPerHour(b) {
	if (b.abandoned || b.damage) return 0;
	const residents = b.residents ?? 0;
	const tier = zoneTier(b);
	if (residents <= 0 || !tier) return 0;
	const def = residentialDefinition(tier);
	return def.taxPerResidentPerHour * residents * def.taxMultiplier;
}
/**
* Build the plan stages for a zone upgrade: every evolution stage after
* `fromStage` (the last completed stage), each stamped with its absolute
* `stageIndex` in the definition's ladder.
*/
function createBuildingPlan(defId, fromStage, now = Date.now()) {
	return {
		tier: defId,
		stage: 1,
		refreshedAt: now,
		expiresAt: null,
		stages: residentialDefinition(defId).stages.slice(fromStage + 1).map((s) => ({
			materials: { ...s.materials },
			delivered: {},
			durationSeconds: s.constructionSeconds,
			startedAt: null,
			endsAt: null,
			remainingMs: null,
			populationCapacity: s.populationCapacity,
			coinsCost: s.simoleonCost,
			unlockLevel: s.unlockLevel,
			unlockCondition: s.unlockCondition,
			appearanceId: s.appearanceId,
			styleId: s.regionalStyleId,
			stageIndex: s.stage
		}))
	};
}
function stageFull(stage) {
	return Object.entries(stage.materials).every(([m, need]) => (stage.delivered[m] ?? 0) >= need);
}
/**
* Deliver Materials from the Inventory to the active stage of a zone's
* Building Plan. Delivery is clamped to what the stage still needs; only the
* transferred quantity leaves the Inventory. Starts the stage timer once every
* required Material is delivered.
*/
function deliverMaterial(city, buildingId, material, qty, now = Date.now(), idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate) return duplicate;
	const base = withConnectivity(city);
	const target = base.buildings.find((b) => b.id === buildingId);
	if (!target) return fail$21(err("not_found", "Building not found."));
	const plan = target.plan;
	if (!plan) return fail$21(err("invalid_state", "That zone has no active Building Plan."));
	const stage = plan.stages[plan.stage - 1];
	if (!stage) return fail$21(err("invalid_state", "That zone has no active Building Plan."));
	if (stage.startedAt !== null) return fail$21(err("invalid_state", "This stage is already under construction."));
	if (!Number.isInteger(qty) || qty < 1) return fail$21(err("invalid_state", "Deliver a whole quantity of at least 1."));
	if (stage.unlockCondition) {
		if (!isUnlockConditionSatisfied(void 0, city, stage.unlockCondition, now)) return fail$21(err("locked", `This stage is locked — ${unlockConditionReason(void 0, city, stage.unlockCondition, now) ?? "requirement not met"}.`));
	} else if (stage.unlockLevel !== void 0 && city.level < stage.unlockLevel) return fail$21(err("locked", `This stage unlocks at city level ${stage.unlockLevel}.`));
	const required = stage.materials[material] ?? 0;
	if (required <= 0) return fail$21(err("invalid_state", "This stage doesn't need that material."));
	const delivered = stage.delivered[material] ?? 0;
	if (delivered >= required) return fail$21(err("invalid_state", "That material is already fully delivered."));
	const held = base.inventory[material] ?? 0;
	if (qty > held) return fail$21(err("insufficient_input", `Not enough ${material}.`));
	const transfer = Math.min(qty, required - delivered);
	const coinsCost = Object.entries(stage.materials).every(([m, need]) => {
		return (m === material ? delivered + transfer : stage.delivered[m] ?? 0) >= need;
	}) ? stage.coinsCost ?? 0 : 0;
	if (coinsCost > 0 && !canAfford(city, { coins: coinsCost })) return fail$21(err("unaffordable", `This stage needs ${coinsCost} Simoleons to start construction.`));
	let nextStage = {
		...stage,
		delivered: {
			...stage.delivered,
			[material]: delivered + transfer
		}
	};
	if (stageFull(nextStage)) {
		const durationMs = nextStage.durationSeconds * 1e3;
		nextStage = target.connected ? {
			...nextStage,
			startedAt: now,
			endsAt: now + durationMs,
			remainingMs: null
		} : {
			...nextStage,
			startedAt: now,
			endsAt: null,
			remainingMs: durationMs
		};
	}
	const nextPlan = {
		...plan,
		stages: plan.stages.map((s, i) => i === plan.stage - 1 ? nextStage : s)
	};
	let state = {
		...base,
		inventory: {
			...base.inventory,
			[material]: held - transfer
		},
		buildings: base.buildings.map((b) => b.id === buildingId ? {
			...b,
			plan: nextPlan
		} : b)
	};
	if (coinsCost > 0) state = payCost(state, { coins: coinsCost }, "construction_cost", `Started ${target.type} stage ${plan.stage} construction`, now, idempotencyKey);
	state = withEntry(state, makeEntry("production_input", material, -transfer, `Delivered ${material} to ${target.type}`, now, idempotencyKey));
	state = bumpObjective(state, "deliver_material", transfer);
	state = bumpEventTask(state, "deliver_material", now, transfer);
	return {
		ok: true,
		state: withIdempotencyKey(state, idempotencyKey)
	};
}
/**
* Start an upgrade of a complete, non-abandoned residential zone: attaches a
* Building Plan for the next tier. The zone keeps its current Resident
* capacity, tier and tax output until the new plan completes.
*/
function requestResidentialUpgrade(city, buildingId, now = Date.now(), idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate) return duplicate;
	const target = city.buildings.find((b) => b.id === buildingId);
	if (!target) return fail$21(err("not_found", "Building not found."));
	const defId = zoneTier(target);
	if (!defId || !isTierZone(target)) return fail$21(err("invalid_state", "That building is not a residential zone."));
	if (target.abandoned) return fail$21(err("invalid_state", "Abandoned zones can't be upgraded."));
	if (target.epic) return fail$21(err("invalid_state", "Epic Buildings are already fully upgraded."));
	if (target.plan || target.status !== "active" || target.residents === void 0) return fail$21(err("invalid_state", "Finish the current Building Plan before upgrading."));
	const zoneDef = residentialDefinition(defId);
	const nextStage = Math.max(0, Math.floor(target.evolutionStage ?? 0)) + 1;
	const nextDef = zoneDef.stages[nextStage];
	if (!nextDef) return fail$21(err("invalid_state", "This zone is already at the highest stage."));
	if (nextDef.unlockCondition) {
		if (!isUnlockConditionSatisfied(void 0, city, nextDef.unlockCondition, now)) return fail$21(err("locked", `${zoneDef.name} stage ${nextStage + 1} is locked — ${unlockConditionReason(void 0, city, nextDef.unlockCondition, now) ?? "requirement not met"}.`));
	} else if (city.level < nextDef.unlockLevel) return fail$21(err("locked", `${zoneDef.name} stage ${nextStage + 1} unlocks at city level ${nextDef.unlockLevel}.`));
	return {
		ok: true,
		state: withIdempotencyKey({
			...city,
			buildings: city.buildings.map((b) => b.id === buildingId ? {
				...b,
				tier: defId,
				plan: createBuildingPlan(defId, nextStage - 1, now)
			} : b)
		}, idempotencyKey)
	};
}
/**
* Advance one zone through [segStart, segEnd] with constant connectivity.
* Returns the updated zone and the unrounded Simoleon tax earned in the segment.
*/
function stepZone(zone, connected, segStart, segEnd, taxMultiplier = 1) {
	let z = {
		...zone,
		connected
	};
	let cursor = segStart;
	let tax = 0;
	let completed = false;
	const earn = (until) => {
		const hours = (until - cursor) / HOUR_MS$1;
		if (hours > 0) tax += zoneTaxPerHour(z) * taxMultiplier * hours;
	};
	for (let guard = 0; guard < 64; guard++) {
		const plan = z.plan;
		if (!plan) {
			earn(segEnd);
			break;
		}
		let stage = plan.stages[plan.stage - 1];
		if (!stage) break;
		const setStage = (next) => {
			stage = next;
			z = {
				...z,
				plan: {
					...plan,
					stages: plan.stages.map((s, i) => i === plan.stage - 1 ? next : s)
				}
			};
		};
		if (stage.startedAt !== null && stage.endsAt === null && connected) setStage({
			...stage,
			endsAt: cursor + Math.max(0, stage.remainingMs ?? 0),
			remainingMs: null
		});
		if (stage.startedAt === null && stageFull(stage)) {
			const durationMs = stage.durationSeconds * 1e3;
			setStage(connected ? {
				...stage,
				startedAt: cursor,
				endsAt: cursor + durationMs,
				remainingMs: null
			} : {
				...stage,
				startedAt: cursor,
				endsAt: null,
				remainingMs: durationMs
			});
		}
		if (stage.endsAt === null) {
			earn(segEnd);
			break;
		}
		if (stage.endsAt > cursor) {
			if (!connected) {
				setStage({
					...stage,
					endsAt: null,
					remainingMs: stage.endsAt - cursor
				});
				earn(segEnd);
				break;
			}
			if (stage.endsAt > segEnd) {
				earn(segEnd);
				break;
			}
		}
		const finishedAt = Math.max(stage.endsAt, cursor);
		earn(finishedAt);
		cursor = finishedAt;
		const completedStage = plan.stages[plan.stage - 1];
		const completedIndex = completedStage?.stageIndex ?? plan.stage - 1;
		const stageCapacity = completedStage?.populationCapacity ?? residentialStage(plan.tier, completedIndex)?.populationCapacity ?? residentialDefinition(plan.tier)?.stages.at(-1)?.populationCapacity ?? 0;
		const grownResidents = Math.max(z.residents ?? 0, stageCapacity);
		const lastStageIndex = plan.stages[plan.stages.length - 1]?.stageIndex ?? plan.stages.length - 1;
		const finalCapacity = residentialDefinition(plan.tier)?.stages.at(-1)?.populationCapacity ?? stageCapacity;
		if (plan.stage < plan.stages.length) z = {
			...z,
			residents: grownResidents,
			evolutionStage: completedIndex,
			plan: {
				...plan,
				stage: plan.stage + 1,
				stages: plan.stages.map((s, i) => i === plan.stage ? {
					...s,
					delivered: {},
					startedAt: null,
					endsAt: null,
					remainingMs: null
				} : s)
			}
		};
		else {
			const { plan: _done, ...rest } = z;
			z = {
				...rest,
				status: "active",
				endsAt: null,
				tier: plan.tier,
				residents: Math.max(grownResidents, finalCapacity),
				evolutionStage: lastStageIndex
			};
			completed = true;
		}
	}
	return {
		zone: z,
		tax,
		completed
	};
}
function buildingCenter(b, def) {
	const swap = b.rotation === 1 || b.rotation === 3;
	const w = swap ? def.height : def.width;
	const h = swap ? def.width : def.height;
	return {
		x: b.x + (w - 1) / 2,
		y: b.y + (h - 1) / 2
	};
}
function distance(a, b) {
	return Math.hypot(a.x - b.x, a.y - b.y);
}
/** A building is "working" when finished and connected to the road network. */
function isWorking(b) {
	return b.status === "active" && b.connected && !b.damage;
}
/** Housing capacity in people at the building's current effective level. */
function houseCapacity(b, def) {
	return (HOUSING_CAPACITY[def.id] ?? 0) * Math.pow(HOUSING_UPGRADES.capacityMultiplierPerLevel, b.level - 1);
}
/** Municipal service kinds are coverage nets, not happiness bonuses. */
var MUNICIPAL_KINDS = /* @__PURE__ */ new Set([
	"fire",
	"police",
	"clinic",
	"school",
	"sewage",
	"garbage",
	"transport",
	"control"
]);
function simulateBuildings(buildings) {
	const connected = withConnectivityBuildings(buildings);
	const cov = computeCoverage(connected);
	const defs = connected.filter(isWorking).map((b) => ({
		b,
		def: defFor(b)
	})).filter((e) => Boolean(e.def));
	const houses = defs.filter((e) => e.def.category === "housing" && !isTierZone(e.b));
	const zoneResidents = defs.reduce((sum, e) => e.def.category === "housing" && isTierZone(e.b) && !e.b.abandoned ? sum + (e.b.residents ?? 0) : sum, 0);
	const services = defs.flatMap((e) => serviceEntries(e.def).filter((svc) => !MUNICIPAL_KINDS.has(svc.kind)).map((svc) => ({
		b: e.b,
		def: e.def,
		svc
	})));
	const serviceBonusFor = (b, def) => {
		const c = buildingCenter(b, def);
		let bonus = 0;
		const kinds = /* @__PURE__ */ new Set();
		for (const s of services) {
			if (kinds.has(s.svc.kind)) continue;
			if (distance(c, buildingCenter(s.b, s.def)) <= s.svc.radius) {
				kinds.add(s.svc.kind);
				bonus += SIMULATION.serviceHappinessPerType;
			}
		}
		return Math.min(bonus, SIMULATION.serviceHappinessMax);
	};
	const pollutionFor = (b, def) => {
		const c = buildingCenter(b, def);
		let penalty = 0;
		for (const p of defs) {
			if (!p.def.pollution) continue;
			if (distance(c, buildingCenter(p.b, p.def)) <= SIMULATION.pollutionRadius) penalty += p.def.pollution * SIMULATION.pollutionPenaltyPerPointNearHouse;
		}
		return penalty;
	};
	const housingDemandUnits = (b, def) => {
		const zoneUnits = zoneServiceDemandUnits(b);
		return zoneUnits > 0 ? zoneUnits : Math.ceil(houseCapacity(b, def) / 4);
	};
	const powerDemand = defs.reduce((sum, e) => {
		if (e.def.category === "road" || e.def.category === "park") return sum;
		if (e.def.category === "housing") return sum + housingDemandUnits(e.b, e.def);
		return sum + (e.def.needs?.power ?? 0);
	}, 0);
	const waterDemand = defs.reduce((sum, e) => {
		if (e.def.category === "road" || e.def.category === "park") return sum;
		if (e.def.category === "housing") return sum + housingDemandUnits(e.b, e.def);
		return sum + (e.def.needs?.water ?? 0);
	}, 0);
	const powerSupply = defs.reduce((sum, e) => sum + (e.def.provides?.power ?? 0), 0);
	const waterSupply = defs.reduce((sum, e) => sum + (e.def.provides?.water ?? 0), 0);
	const jobs = defs.reduce((sum, e) => sum + (e.def.jobs ?? 0), 0);
	const houseRows = houses.map((e) => {
		const capacity = houseCapacity(e.b, e.def);
		const serviceBonus = serviceBonusFor(e.b, e.def);
		const pollutionPenalty = pollutionFor(e.b, e.def);
		const noPolice = !cov.served.police.has(e.b.id);
		const penalty = unservedPenalty(cov, e.b.id);
		const happiness = Math.min(SIMULATION.happinessMax, Math.max(SIMULATION.happinessMin, SIMULATION.happinessBase + serviceBonus + specializationBonusFor(e.b, connected, "happiness") - pollutionPenalty - (noPolice ? SIMULATION.noPoliceHappinessPenalty : 0) - penalty.happiness));
		return {
			b: e.b,
			def: e.def,
			capacity,
			happiness,
			utilitiesServed: true,
			occupancy: 0,
			population: 0,
			taxMultiplier: penalty.taxMultiplier * (1 + specializationBonusFor(e.b, connected, "taxMultiplier"))
		};
	});
	const workforce = houseRows.reduce((sum, h) => {
		const occ = SIMULATION.occupancyBase + (1 - SIMULATION.occupancyBase) * (h.happiness / 100);
		return sum + h.capacity * occ;
	}, 0) * SIMULATION.workforceFraction;
	const employment = workforce <= 0 ? 1 : Math.min(1, jobs / workforce);
	const employmentPenalty = SIMULATION.employmentHappinessPenalty * (1 - employment);
	let population = 0;
	let taxPopulation = 0;
	let happinessSum = 0;
	let capacitySum = 0;
	for (const h of houseRows) {
		const powered = cov.served.power.has(h.b.id);
		const watered = cov.served.water.has(h.b.id);
		const served = powered && watered;
		const happiness = Math.max(SIMULATION.happinessMin, h.happiness - employmentPenalty);
		const occ = served ? SIMULATION.occupancyBase + (1 - SIMULATION.occupancyBase) * (happiness / 100) : SIMULATION.unservedOccupancy;
		const pop = h.capacity * occ;
		h.utilitiesServed = served;
		h.occupancy = occ;
		h.population = pop;
		h.happiness = happiness;
		population += pop;
		if (served) taxPopulation += pop * h.taxMultiplier;
		happinessSum += happiness * h.capacity;
		capacitySum += h.capacity;
	}
	const happiness = capacitySum > 0 ? Math.round(happinessSum / capacitySum) : SIMULATION.happinessBase;
	const taxBonus = defs.reduce((sum, e) => sum + (e.def.taxBonus ?? 0), 0);
	const taxPerHour = taxPopulation * SIMULATION.taxCoinsPerPersonPerHour * (SIMULATION.taxHappinessFactorBase + happiness / SIMULATION.taxHappinessFactorDivisor) * (1 + taxBonus);
	const ratio = (served, demand) => demand <= 0 ? 1 : Math.min(1, served / demand);
	const powerServedUnits = [...cov.served.power].reduce((sum, id) => {
		const e = defs.find((x) => x.b.id === id);
		if (!e) return sum;
		return sum + (e.def.category === "housing" ? housingDemandUnits(e.b, e.def) : e.def.needs?.power ?? 0);
	}, 0);
	const waterServedUnits = [...cov.served.water].reduce((sum, id) => {
		const e = defs.find((x) => x.b.id === id);
		if (!e) return sum;
		return sum + (e.def.category === "housing" ? housingDemandUnits(e.b, e.def) : e.def.needs?.water ?? 0);
	}, 0);
	const powerRatio = ratio(powerServedUnits, powerDemand);
	const waterRatio = ratio(waterServedUnits, waterDemand);
	const coverageSummary = {};
	for (const k of Object.keys(cov.served)) {
		const total = cov.served[k].size + cov.unserved[k].length;
		coverageSummary[k] = {
			served: cov.served[k].size,
			total
		};
	}
	return {
		population: Math.round(population + zoneResidents),
		housingCapacity: Math.round(houseRows.reduce((sum, h) => sum + h.capacity, 0) + specializationPopulationCapacity(connected)),
		occupancy: population > 0 ? Math.round(population / Math.max(1, houseRows.reduce((s, h) => s + h.capacity, 0)) * 100) / 100 : 0,
		jobs,
		workforce: Math.round(workforce),
		employment: Math.round(employment * 100) / 100,
		powerDemand,
		powerSupply,
		waterDemand,
		waterSupply,
		powerRatio: Math.round(powerRatio * 100) / 100,
		waterRatio: Math.round(waterRatio * 100) / 100,
		utilityRatio: Math.round(Math.min(powerRatio, waterRatio) * 100) / 100,
		happiness,
		taxPerHour,
		connectedBuildings: connected.filter((b) => b.connected).length,
		totalBuildings: connected.length,
		coverage: coverageSummary,
		unservedHouses: houseRows.filter((h) => !h.utilitiesServed).length
	};
}
function simulate(city) {
	return simulateBuildings(city.buildings);
}
/** Start a craft job: deducts the recipe inputs from the Inventory. */
function startCraftJob(city, buildingId, recipeId, now = Date.now(), idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate) return duplicate;
	const target = city.buildings.find((b) => b.id === buildingId);
	if (!target) return fail$21(err("not_found", "Building not found."));
	const cdef = ITEM_RECIPES[target.type];
	if (!cdef) return fail$21(err("invalid_recipe", "That building doesn't craft items."));
	if (cdef.retired) return fail$21(err("invalid_state", `${cdef.name} is no longer in production.`));
	const recipe = cdef.recipes.find((r) => r.id === recipeId);
	if (!recipe) return fail$21(err("invalid_recipe", "Unknown recipe."));
	if (target.status !== "active") return fail$21(err("invalid_state", "That shop isn't finished yet."));
	if (city.level < recipe.unlockLevel) return fail$21(err("locked", `That recipe unlocks at city level ${recipe.unlockLevel}.`));
	if ((recipe.requiredShopLevel ?? 1) > target.level) return fail$21(err("locked", `That recipe needs a higher-star ${cdef.name}.`));
	const craftStats = craftProductionStats(target);
	if (target.jobs.length >= craftStats.slots) return fail$21(err("slots_full", "All job slots are busy."));
	const inputs = Object.entries(recipe.inputs);
	const missingInputs = {};
	for (const [id, qty] of inputs) {
		const short = qty - (city.inventory[id] ?? 0);
		if (qty > 0 && short > 0) missingInputs[id] = short;
	}
	if (Object.keys(missingInputs).length > 0) return fail$21({
		...err("insufficient_input", "Not enough materials for that recipe."),
		missingInputs
	});
	const recipeOutputs = themedOutputs(city, recipe.outputs ?? { [recipe.output]: recipe.outputQty });
	if (recipe.outputs) {
		const consumed = inputs.reduce((n, [, q]) => n + Math.max(0, q), 0);
		if (Object.values(recipeOutputs).reduce((n, q) => n + Math.max(0, q ?? 0), 0) > storageFree(city) + consumed) return fail$21(err("storage_full", "Storage is full — make room first."));
	}
	let state = city;
	const jobInputs = {};
	for (const [id, qty] of inputs) {
		if (qty <= 0) continue;
		state = {
			...state,
			inventory: {
				...state.inventory,
				[id]: (state.inventory[id] ?? 0) - qty
			},
			ledger: ledger(state, "production_input", id, -qty, `Started ${cdef.name} craft`, now, idempotencyKey)
		};
		jobInputs[id] = qty;
	}
	const job = {
		id: uid("job"),
		buildingId,
		recipeId: recipe.id,
		inputs: jobInputs,
		outputs: recipeOutputs,
		startedAt: now,
		endsAt: now + Math.max(1, Math.round(recipe.durationSeconds * (1 - Math.min(.9, craftStats.timeReduction + economyModifiers(city, now).craftTime)))) * 1e3,
		status: "running",
		workDone: 0
	};
	state = {
		...state,
		buildings: state.buildings.map((b) => b.id === buildingId ? {
			...b,
			activeRecipeId: recipe.id,
			jobs: [...b.jobs, job]
		} : b)
	};
	return {
		ok: true,
		state: withIdempotencyKey(state, idempotencyKey)
	};
}
/**
* Production stats a commercial shop's star level grants to new craft jobs:
* the highest purchased upgrade tier supplies `productionSlotCount` and
* `productionTimeReduction` (community reference, unverified). Level 1 is
* unstarred; upgrades[0] takes the shop to level 2, so tier index is
* `level - 2`.
*/
function craftProductionStats(b) {
	const cdef = ITEM_RECIPES[b.type];
	if (!cdef) return {
		slots: 0,
		timeReduction: 0
	};
	const cb = COMMERCIAL_BUILDINGS.find((c) => c.id === b.type);
	const tier = cb && b.level >= 2 ? cb.upgrades[Math.min(b.level - 2, cb.upgrades.length - 1)] : void 0;
	return {
		slots: Math.min(CRAFT_SLOTS.maxSlots, Math.max(1, (tier?.productionSlotCount ?? cdef.slots) + (b.craftSlotPurchases ?? 0))),
		timeReduction: Math.min(.9, Math.max(0, tier?.productionTimeReduction ?? 0))
	};
}
/**
* Buys one additional production slot for a commercial craft shop
* (CRAFT_SLOTS.simCashPerSlot SimCash; prices are an unsourced placeholder
* pending in-game captures).
*/
function purchaseCraftSlot(city, buildingId, now = Date.now(), idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate) return duplicate;
	const target = city.buildings.find((b) => b.id === buildingId);
	if (!target) return fail$21(err("not_found", "Building not found."));
	const cdef = ITEM_RECIPES[target.type];
	if (!cdef) return fail$21(err("invalid_state", "That building doesn't craft items."));
	if (cdef.retired) return fail$21(err("invalid_state", `${cdef.name} is no longer in production.`));
	if (target.status !== "active") return fail$21(err("under_construction", "The shop is still under construction."));
	if (craftProductionStats(target).slots >= CRAFT_SLOTS.maxSlots) return fail$21(err("limit_reached", `A shop holds at most ${CRAFT_SLOTS.maxSlots} production slots.`));
	const spent = spendCurrency(city, "cityCash", CRAFT_SLOTS.simCashPerSlot, "speedup", `Expanded ${cdef.name} production slots`, now, idempotencyKey);
	if (!spent.ok) return {
		ok: false,
		error: spent.error
	};
	return {
		ok: true,
		state: withIdempotencyKey({
			...spent.state,
			buildings: spent.state.buildings.map((b) => b.id === buildingId ? {
				...b,
				craftSlotPurchases: (b.craftSlotPurchases ?? 0) + 1
			} : b)
		}, idempotencyKey)
	};
}
/** Move a finished craft job's output into the Inventory and award job-collection XP. */
function collectCraftJob(city, buildingId, jobId, now = Date.now(), idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate) return duplicate;
	const owner = city.buildings.find((b) => b.id === buildingId);
	if (!owner) return fail$21(err("not_found", "Building not found."));
	if (!ITEM_RECIPES[owner.type]) return fail$21(err("invalid_recipe", "That building doesn't craft items."));
	const job = owner.jobs.find((j) => j.id === jobId);
	if (!job) return fail$21(err("not_found", "Job not found."));
	if (job.status !== "ready") return fail$21(err("invalid_state", "That job isn't finished yet."));
	const outputs = Object.entries(job.outputs);
	const total = outputs.reduce((sum, [, n]) => sum + Math.max(0, n), 0);
	if (total > storageFree(city)) return fail$21(err("storage_full", "Storage is full — make room first."));
	let state = city;
	for (const [id, qty] of outputs) {
		if (qty <= 0) continue;
		const added = tryAddToInventory(state, id, qty);
		if (!added.ok) return fail$21(added.error);
		state = withEntry(added.state, makeEntry("production_output", id, qty, `Collected ${owner.type} craft`, now, idempotencyKey));
	}
	state = {
		...state,
		buildings: state.buildings.map((b) => b.id === buildingId ? {
			...b,
			jobs: b.jobs.filter((j) => j.id !== jobId)
		} : b)
	};
	const { state: xpState, events } = gainXp(state, XP_AWARDS.jobCollect, now);
	state = xpState;
	for (const [id, qty] of outputs) if (qty > 0) state = bumpObjective(state, "produce_resource", qty, id);
	state = bumpObjective(state, "craft_item", total);
	state = bumpAchievement(state, "items_crafted", total);
	state = bumpEventTask(state, "craft_item", now, total);
	state = bumpEventTask(state, "collect_job", now);
	return {
		ok: true,
		state: withIdempotencyKey(state, idempotencyKey),
		events
	};
}
/** Cancel a running craft job: refunds floor(input * cancelRefundFraction) of each input, no XP. */
function cancelCraftJob(city, buildingId, jobId, now = Date.now(), idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate) return duplicate;
	const owner = city.buildings.find((b) => b.id === buildingId);
	if (!owner) return fail$21(err("not_found", "Building not found."));
	if (!ITEM_RECIPES[owner.type]) return fail$21(err("invalid_recipe", "That building doesn't craft items."));
	const job = owner.jobs.find((j) => j.id === jobId);
	if (!job) return fail$21(err("not_found", "Job not found."));
	if (job.status !== "running") return fail$21(err("invalid_state", "That job is already finished — collect it instead."));
	let state = city;
	for (const [id, qty] of Object.entries(job.inputs)) {
		const refund = Math.floor(qty * JOBS.cancelRefundFraction);
		if (refund <= 0) continue;
		const added = tryAddToInventory(state, id, refund);
		if (!added.ok) continue;
		state = withEntry(added.state, makeEntry("adjustment", id, refund, `Cancelled ${owner.type} craft (refund)`, now, idempotencyKey));
	}
	state = {
		...state,
		buildings: state.buildings.map((b) => b.id === buildingId ? {
			...b,
			jobs: b.jobs.filter((j) => j.id !== jobId)
		} : b)
	};
	return {
		ok: true,
		state: withIdempotencyKey(state, idempotencyKey)
	};
}
function utcDate(now) {
	return new Date(now).toISOString().slice(0, 10);
}
function hashSeed$1(input) {
	let hash = 0x811c9dc5;
	for (let i = 0; i < input.length; i++) {
		hash ^= input.charCodeAt(i);
		hash = Math.imul(hash, 16777619);
	}
	return hash >>> 0;
}
function mulberry32(seed) {
	let state = seed >>> 0;
	return () => {
		state = state + 0x6d2b79f5 >>> 0;
		let t = state;
		t = Math.imul(t ^ t >>> 15, t | 1);
		t ^= t + Math.imul(t ^ t >>> 7, t | 61);
		return ((t ^ t >>> 14) >>> 0) / 4294967296;
	};
}
function objectiveFromTemplate(spec, id, random) {
	return {
		id,
		kind: spec.kind,
		target: spec.target,
		description: spec.description,
		progress: 0,
		goal: spec.goal,
		rewardCoins: PROGRESSION.objectiveCoinRewardMin + Math.floor(random() * (PROGRESSION.objectiveCoinRewardMax - PROGRESSION.objectiveCoinRewardMin + 1)),
		rewardXp: PROGRESSION.xpObjectiveMin + Math.floor(random() * (PROGRESSION.xpObjectiveMax - PROGRESSION.xpObjectiveMin + 1)),
		completed: false,
		claimed: false
	};
}
/** Templates available at a City level, falling back to all when too few are unlocked. */
function objectivePool(level) {
	const unlocked = OBJECTIVE_TEMPLATES.filter((t) => t.unlockLevel <= level);
	return unlocked.length >= PROGRESSION.dailyObjectiveCount ? [...unlocked] : [...OBJECTIVE_TEMPLATES];
}
function rollObjectives(now, seed, level = STARTING_CITY.level) {
	const random = mulberry32(hashSeed$1(seed));
	const pool = objectivePool(level);
	const picked = [];
	const date = utcDate(now);
	for (let i = 0; i < PROGRESSION.dailyObjectiveCount && pool.length; i++) {
		const index = Math.floor(random() * pool.length);
		const spec = pool.splice(index, 1)[0];
		picked.push(objectiveFromTemplate(spec, `obj-${date}-${i}`, random));
	}
	return picked;
}
function ensureObjectives(state, now) {
	const date = utcDate(now);
	if (state.objectivesDate === date && state.objectives.length > 0) return state;
	return {
		...state,
		objectives: rollObjectives(now, `${state.id}:${date}:daily`, state.level),
		objectivesDate: date,
		rerollsUsed: 0
	};
}
function bumpObjective(state, kind, amount, target) {
	let changed = false;
	const objectives = state.objectives.map((o) => {
		if (o.claimed || o.kind !== kind) return o;
		if (kind === "produce_resource" && o.target !== target) return o;
		const progress = o.progress + amount;
		const completed = progress >= o.goal;
		if (progress === o.progress && completed === o.completed) return o;
		changed = true;
		return {
			...o,
			progress,
			completed
		};
	});
	return changed ? {
		...state,
		objectives
	} : state;
}
function gainXp(state, amount, now) {
	if (amount <= 0) return {
		state,
		events: []
	};
	let { xp, level } = state;
	xp += amount;
	const events = [];
	while (level < 99 && xp >= xpNeededForLevel(level)) {
		xp -= xpNeededForLevel(level);
		level += 1;
		const unlocked = BUILDINGS.filter((b) => b.unlockLevel === level && !b.fixed).map((b) => b.id);
		events.push({
			type: "level_up",
			level,
			unlocked
		});
	}
	if (!events.length) return {
		state: {
			...state,
			xp
		},
		events
	};
	let next = {
		...state,
		xp,
		level
	};
	for (const e of events) {
		const reason = `Reached level ${e.level}`;
		next = addCurrency(next, "simoleons", LEVEL_REWARD.simoleons, reason, now).state;
		next = addCurrency(next, "cityCash", LEVEL_REWARD.cityCash, reason, now).state;
	}
	return {
		state: next,
		events
	};
}
function canAfford(state, cost) {
	if ((cost.coins ?? 0) > state.simoleons) return false;
	for (const r of RESOURCES) {
		const need = cost[r] ?? 0;
		if (need > 0 && state.inventory[r] < need) return false;
	}
	return true;
}
function payCost(state, cost, kind, reason, at, idempotencyKey) {
	const simoleons = state.simoleons - (cost.coins ?? 0);
	const inventory = { ...state.inventory };
	for (const r of RESOURCES) inventory[r] -= cost[r] ?? 0;
	let ledgerEntries = [...state.ledger, {
		...makeEntry(kind, "simoleons", -(cost.coins ?? 0), reason, at, idempotencyKey),
		balance: simoleons
	}].slice(-300);
	for (const r of RESOURCES) {
		const amount = cost[r] ?? 0;
		if (amount > 0) ledgerEntries = [...ledgerEntries, makeEntry(kind, r, -amount, reason, at, idempotencyKey)].slice(-300);
	}
	return {
		...state,
		simoleons,
		inventory,
		ledger: ledgerEntries
	};
}
function createInitialCity(id, now = Date.now()) {
	const hallDef = BUILDING_BY_ID.get(CITY_HALL_ID);
	const buildings = [{
		id: uid("b"),
		type: CITY_HALL_ID,
		x: Math.floor((GRID.width - hallDef.width) / 2),
		y: Math.floor((GRID.height - hallDef.height) / 2),
		rotation: 0,
		level: 1,
		status: "active",
		endsAt: null,
		buffer: 0,
		connected: false,
		jobs: []
	}];
	let state = {
		id,
		level: STARTING_CITY.level,
		xp: 0,
		simoleons: CURRENCY.startingSimoleons,
		cityCash: CURRENCY.startingCityCash,
		inventory: {
			timber: STARTING_CITY.resources.timber,
			stone: STARTING_CITY.resources.stone,
			planks: STARTING_CITY.resources.planks,
			bricks: 0,
			food: 0,
			metal: 0,
			goods: 0
		},
		warehouseCapacity: STORAGE.startingCapacity,
		buildings,
		pendingTaxes: 0,
		lastSettledAt: now,
		objectives: [],
		objectivesDate: "",
		rerollsUsed: 0,
		ledger: [],
		idempotencyKeys: [],
		schemaVersion: 5,
		specialItems: Object.fromEntries(SPECIAL_ITEM_IDS.map((id) => [id, 0])),
		unlockedPlots: PLOTS.filter((p) => p.startsUnlocked).map((p) => p.id),
		tradeListings: [],
		tradeReturnQueue: {},
		globalOffers: [],
		globalOffersRefreshedAt: 0,
		achievements: {},
		event: null,
		lastEventEndedAt: 0,
		population: 0,
		manualProductionMigratedAt: now
	};
	state = withConnectivity(state);
	state = ensureObjectives(state, now);
	return state;
}
function buildingStateAt(building, at) {
	if (building.plan) return building;
	if (building.pendingLevel !== void 0 && building.endsAt !== null && building.endsAt <= at) {
		const { pendingLevel, ...rest } = building;
		return {
			...rest,
			level: pendingLevel,
			endsAt: null
		};
	}
	if (building.status === "under_construction" && building.endsAt === null) return {
		...building,
		status: "active"
	};
	if (building.status === "under_construction" && building.endsAt !== null && building.endsAt <= at) return {
		...building,
		status: "active",
		endsAt: null
	};
	return building;
}
function connectedBuildingsAt(buildings, at) {
	return withConnectivityBuildings(buildings.map((b) => buildingStateAt(b, at)));
}
/** Coin buffer cap for shops (resource buffers use produces.bufferSize). */
var SHOP_BUFFER_CAP = 2e3;
/** Max event-loop iterations per building per segment (safety bound). */
var MAX_JOB_EVENTS = 500;
function warehouseCapFor(buildings) {
	let cap = STORAGE.startingCapacity;
	for (const b of buildings) {
		if (b.status !== "active" || !b.connected) continue;
		cap += defFor(b)?.storageCapacity ?? 0;
	}
	return cap;
}
function buildingCenterOf(b, def) {
	return buildingCenter(b, def);
}
/** Residents (people) living in houses within `radius` cells of `center`. */
function residentsNear(center, radius, buildings, occupancy) {
	let people = 0;
	for (const b of buildings) {
		const def = defFor(b);
		if (!def || def.category !== "housing" || !isWorking(b)) continue;
		if (distance(center, buildingCenterOf(b, def)) > radius) continue;
		people += isTierZone(b) ? b.abandoned ? 0 : b.residents ?? 0 : houseCapacity(b, def) * occupancy;
	}
	return people;
}
/**
* Shops sell warehouse stock to residents living nearby. Demand is
* per-capita consumption × residents in range, capped by maxPerHour and by
* whatever the warehouse actually holds. Proceeds accumulate in the shop's
* coin buffer for manual collection.
*/
function settleShopSales(b, def, segmentBuildings, occupancy, hours, inventory, bufferDelta, soldTotals) {
	const sells = def.sells;
	if (!sells) return;
	const customers = residentsNear(buildingCenterOf(b, def), sells.customerRadius, segmentBuildings, occupancy);
	if (customers <= 0) return;
	const wants = sells.resources.map((r) => ({
		r,
		want: customers * (sells.consumptionPerHour[r] ?? 0) * hours
	}));
	const totalWant = wants.reduce((s, w) => s + w.want, 0);
	if (totalWant <= 0) return;
	const scale = Math.min(1, sells.maxPerHour * hours / totalWant);
	let coins = 0;
	for (const { r, want } of wants) {
		const amount = Math.min(want * scale, Math.max(0, inventory[r]));
		if (amount <= 0) continue;
		inventory[r] -= amount;
		coins += amount * sells.pricePerUnit;
		soldTotals[r] = (soldTotals[r] ?? 0) + amount;
	}
	if (coins > 0) bufferDelta.set(b.id, (bufferDelta.get(b.id) ?? 0) + coins);
}
function canAffordInputs(inventory, inputs) {
	for (const r of RESOURCES) if ((inputs[r] ?? 0) > inventory[r]) return false;
	return true;
}
function deductInputs(inventory, inputs, entries, at, def) {
	for (const r of RESOURCES) {
		const amount = inputs[r] ?? 0;
		if (amount <= 0) continue;
		inventory[r] -= amount;
		entries.push(makeEntry("production_input", r, -amount, `Auto-ran ${def.name} job`, at));
	}
}
/**
* Deliver a finished job's outputs straight into the warehouse.
* All-or-nothing per job: if any output won't fit, the job stalls as "ready".
*/
function deliverOutputs(job, def, inventory, warehouseCap, entries, at, deliveredTotals) {
	if (!fitsStorage(inventory, warehouseCap, Object.values(job.outputs).reduce((sum, n) => sum + Math.max(0, n), 0))) return false;
	for (const [r, amount] of Object.entries(job.outputs)) {
		if (amount <= 0) continue;
		inventory[r] += amount;
		deliveredTotals[r] = (deliveredTotals[r] ?? 0) + amount;
		entries.push(makeEntry("production_output", r, amount, `Auto-delivered ${def.name} output`, at));
	}
	return true;
}
/**
* Advance one recipe building through a settle segment. Auto-run factories
* deliver outputs to the warehouse and immediately restart when inputs are
* available; manual buildings just accrue work (marked ready by the caller).
*/
function advanceBuildingJobs(b, def, segmentStart, segmentEnd, inventory, warehouseCap, entries, jobWork, jobsByBuilding, deliveredTotals, satelliteTheme) {
	const recipe = def.recipe;
	if (!recipe) return;
	const autoRun = b.autoRun ?? def.autoRun ?? false;
	const jobs = jobsByBuilding.get(b.id);
	if (!jobs) return;
	const durationMs = recipe.durationSeconds * 1e3;
	if (!autoRun) {
		for (const job of jobs) {
			if (job.status !== "running") continue;
			const progress = jobWork.get(job.id);
			if (!progress) continue;
			const left = Math.max(0, progress.durationMs - progress.work);
			progress.work += Math.min(left, segmentEnd - segmentStart);
		}
		return;
	}
	for (let i = jobs.length - 1; i >= 0; i--) {
		const job = jobs[i];
		if (job.status !== "ready") continue;
		if (deliverOutputs(job, def, inventory, warehouseCap, entries, segmentStart, deliveredTotals)) {
			jobs.splice(i, 1);
			jobWork.delete(job.id);
		}
	}
	let cursor = segmentStart;
	for (let guard = 0; guard < MAX_JOB_EVENTS; guard++) {
		for (;;) {
			if (jobs.filter((j) => j.status === "running").length >= recipe.jobSlots || !canAffordInputs(inventory, recipe.inputs)) break;
			deductInputs(inventory, recipe.inputs, entries, cursor, def);
			const job = {
				id: uid("job"),
				buildingId: b.id,
				inputs: { ...recipe.inputs },
				outputs: themedOutputs({ satelliteTheme }, { ...recipe.outputs }),
				startedAt: cursor,
				endsAt: cursor + durationMs,
				status: "running",
				workDone: 0
			};
			jobs.push(job);
			jobWork.set(job.id, {
				work: 0,
				durationMs
			});
		}
		const running = jobs.filter((j) => j.status === "running");
		if (!running.length) break;
		let earliest = 1e400;
		for (const job of running) {
			const p = jobWork.get(job.id);
			if (!p) continue;
			earliest = Math.min(earliest, cursor + Math.max(0, p.durationMs - p.work));
		}
		if (earliest === 1e400) break;
		if (earliest > segmentEnd) {
			const dt = segmentEnd - cursor;
			for (const job of running) {
				const p = jobWork.get(job.id);
				if (p) p.work += dt;
			}
			cursor = segmentEnd;
			break;
		}
		const dt = earliest - cursor;
		for (const job of running) {
			const p = jobWork.get(job.id);
			if (p) p.work += dt;
		}
		cursor = earliest;
		for (let i = jobs.length - 1; i >= 0; i--) {
			const job = jobs[i];
			if (job.status !== "running") continue;
			const p = jobWork.get(job.id);
			if (!p || p.work < p.durationMs) continue;
			jobWork.delete(job.id);
			if (deliverOutputs(job, def, inventory, warehouseCap, entries, cursor, deliveredTotals)) jobs.splice(i, 1);
			else jobs[i] = {
				...job,
				status: "ready",
				workDone: p.durationMs
			};
		}
	}
}
function objectiveCompletionEvents(before, after) {
	const prior = new Map(before.objectives.map((o) => [o.id, o.completed]));
	return after.objectives.filter((o) => o.completed && !o.claimed && prior.get(o.id) === false).map((o) => ({
		type: "objective_complete",
		objectiveId: o.id
	}));
}
/**
* Suspend (or resume) every complete maintained building according to whether
* the Simoleon balance covers its hourly maintenance cost (Req 6.11, 6.12).
*/
function syncSuspension(buildings, balance) {
	let changed = false;
	const next = buildings.map((b) => {
		const cost = maintenancePerHourFor(b.type);
		if (cost <= 0 || b.status !== "active") return b;
		const shouldSuspend = balance < cost;
		if (shouldSuspend && !b.suspended) {
			changed = true;
			return {
				...b,
				suspended: true
			};
		}
		if (!shouldSuspend && b.suspended) {
			changed = true;
			return {
				...b,
				suspended: false
			};
		}
		return b;
	});
	return changed ? next : buildings;
}
/**
* Deduct hourly maintenance for every connected, complete service/utility
* building (one Ledger entry per deduction). A building whose cost exceeds the
* balance is suspended and charged nothing (Req 6.10, 6.11).
*/
function settleMaintenance(state, prev, now, windowMs) {
	if (windowMs <= 0) return state;
	const total = (prev.maintenanceCarryMs ?? 0) + windowMs;
	const fullHours = Math.floor(total / HOUR_MS$1);
	let next = {
		...state,
		maintenanceCarryMs: total - fullHours * HOUR_MS$1
	};
	const prevById = new Map(prev.buildings.map((b) => [b.id, b]));
	const maintained = next.buildings.filter((b) => b.status === "active" && b.connected && maintenancePerHourFor(b.type) > 0).sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
	const suspended = /* @__PURE__ */ new Set();
	const paidHours = (b) => {
		const before = prevById.get(b.id);
		if (before?.status === "under_construction" && before.endsAt !== null) return Math.max(0, Math.min(fullHours, Math.floor((now - before.endsAt) / HOUR_MS$1)));
		return fullHours;
	};
	const maintenanceCut = economyModifiers(prev, now).maintenance;
	const hoursFor = new Map(maintained.map((b) => [b.id, paidHours(b)]));
	for (let hour = 1; hour <= fullHours; hour++) for (const b of maintained) {
		if (suspended.has(b.id) || hour <= fullHours - (hoursFor.get(b.id) ?? 0)) continue;
		const cost = Math.max(1, Math.round(maintenancePerHourFor(b.type) * (1 - maintenanceCut)));
		const spent = spendCurrency(next, "simoleons", cost, "maintenance", `${defFor(b)?.name ?? b.type} maintenance`, now);
		if (spent.ok) next = spent.state;
		else suspended.add(b.id);
	}
	const balance = next.simoleons;
	const flagged = next.buildings.map((b) => {
		const cost = maintenancePerHourFor(b.type);
		if (cost <= 0 || b.status !== "active") return b;
		const shouldSuspend = suspended.has(b.id) || balance < cost;
		if (shouldSuspend && !b.suspended) return {
			...b,
			suspended: true
		};
		if (!shouldSuspend && b.suspended) return {
			...b,
			suspended: false
		};
		return b;
	});
	return {
		...next,
		buildings: flagged
	};
}
function settle(city, now) {
	const events = [];
	const capMs = SIMULATION.settleCapHours * HOUR_MS$1;
	const settleStart = Math.max(city.lastSettledAt, now - capMs);
	const windowMs = Math.max(0, now - settleStart);
	const eco = economyModifiers(city, now);
	let buildings = city.buildings.map((b) => {
		if (b.endsAt === null || b.endsAt > now) return b;
		if (b.pendingLevel !== void 0) {
			events.push({
				type: "construction_complete",
				buildingId: b.id
			});
			const { pendingLevel, ...rest } = b;
			return {
				...rest,
				level: pendingLevel,
				endsAt: null
			};
		}
		if (b.status === "under_construction") {
			events.push({
				type: "construction_complete",
				buildingId: b.id
			});
			return {
				...b,
				status: "active",
				endsAt: null
			};
		}
		return {
			...b,
			endsAt: null
		};
	});
	buildings = syncSuspension(buildings, city.simoleons);
	const simBuildings = syncSuspension(city.buildings, city.simoleons);
	const bufferDelta = /* @__PURE__ */ new Map();
	const deliveredTotals = {};
	const soldTotals = {};
	let taxAccrual = 0;
	let inventory = { ...city.inventory };
	const ledgerEntries = [];
	const jobWork = /* @__PURE__ */ new Map();
	const jobsByBuilding = /* @__PURE__ */ new Map();
	for (const b of city.buildings) {
		jobsByBuilding.set(b.id, [...b.jobs]);
		const def = defFor(b);
		const isFactory = FACTORY_RECIPES[b.type] !== void 0 || ITEM_RECIPES[b.type] !== void 0;
		if (!def?.recipe && !isFactory) continue;
		for (const job of b.jobs) {
			if (job.status !== "running") continue;
			const durationMs = isFactory ? Math.max(1, job.endsAt - job.startedAt) : def.recipe.durationSeconds * 1e3;
			let work = job.workDone;
			if (work === void 0) {
				const total = Math.max(1, job.endsAt - job.startedAt || durationMs);
				const beforeWindow = Math.min(Math.max(0, settleStart - job.startedAt), total);
				work = durationMs * Math.min(1, beforeWindow / total);
			}
			jobWork.set(job.id, {
				work,
				durationMs
			});
		}
	}
	const zones = /* @__PURE__ */ new Map();
	const offlineGapMs = Math.max(0, now - city.lastSettledAt);
	for (const b of city.buildings) if (isTierZone(b)) zones.set(b.id, capOfflineComplaintAge(b, offlineGapMs));
	let zoneTaxRaw = 0;
	let traffic = {
		load: {},
		congested: {}
	};
	/** Segment buildings with the live zone state (abandonment, residents) laid over them. */
	const overlayZones = (list) => zones.size === 0 ? list : list.map((b) => {
		const z = zones.get(b.id);
		return z ? {
			...b,
			residents: z.residents,
			abandoned: z.abandoned
		} : b;
	});
	const stepZones = (segmentBuildings, segStart, segEnd, cov, segTraffic) => {
		const connectedIds = new Set(segmentBuildings.filter((x) => x.connected).map((x) => x.id));
		for (const [id, zone] of zones) {
			const connected = connectedIds.has(id);
			let current = {
				...zone,
				connected
			};
			if (connected && isCompleteZone(current)) current = reconcileComplaints(current, evaluateNeeds(current, cov, segTraffic, segmentBuildings), segStart);
			const taxMultiplier = unservedPenalty(cov, id).taxMultiplier * happyMultiplier(current) * (1 + specializationBonusFor(current, segmentBuildings, "taxMultiplier"));
			const step = stepZone(current, connected, segStart, segEnd, taxMultiplier);
			const next = connected ? applyAbandonment(step.zone, segEnd) : step.zone;
			zones.set(id, next);
			zoneTaxRaw += step.tax;
			if (step.completed) events.push({
				type: "construction_complete",
				buildingId: id
			});
		}
	};
	if (windowMs <= 0 && zones.size > 0) {
		const segmentBuildings = overlayZones(connectedBuildingsAt(simBuildings, now));
		const segTraffic = computeTraffic(segmentBuildings, simulateBuildings(segmentBuildings).population);
		stepZones(segmentBuildings, now, now, computeCoverage(segmentBuildings), segTraffic);
	}
	if (windowMs > 0) {
		const boundaries = /* @__PURE__ */ new Set([settleStart, now]);
		for (const b of city.buildings) if (b.endsAt !== null && b.endsAt > settleStart && b.endsAt < now) boundaries.add(b.endsAt);
		const times = [...boundaries].sort((a, b) => a - b);
		for (let i = 0; i < times.length - 1; i++) {
			const segmentStart = times[i];
			const segmentEnd = times[i + 1];
			if (segmentEnd <= segmentStart) continue;
			const hours = (segmentEnd - segmentStart) / HOUR_MS$1;
			const segmentBuildings = overlayZones(connectedBuildingsAt(simBuildings, segmentStart));
			const cov = computeCoverage(segmentBuildings);
			const stats = simulateBuildings(segmentBuildings);
			traffic = computeTraffic(segmentBuildings, stats.population);
			taxAccrual += stats.taxPerHour * hours;
			stepZones(segmentBuildings, segmentStart, segmentEnd, cov, traffic);
			const warehouseCap = Math.max(0, warehouseCapFor(segmentBuildings) - omegaUnitsHeld(city));
			for (const b of segmentBuildings) {
				const def = defFor(b);
				if (!def) continue;
				if (!isOperational(b, def, cov)) continue;
				if (def.produces) bufferDelta.set(b.id, (bufferDelta.get(b.id) ?? 0) + def.produces.perHour * hours);
				if (def.sells) settleShopSales(b, def, segmentBuildings, stats.occupancy, hours, inventory, bufferDelta, soldTotals);
				if (FACTORY_RECIPES[b.type] || ITEM_RECIPES[b.type]) for (const job of jobsByBuilding.get(b.id) ?? []) {
					if (job.status !== "running") continue;
					const progress = jobWork.get(job.id);
					if (!progress) continue;
					const elapsed = Math.max(0, segmentEnd - Math.max(segmentStart, job.startedAt));
					progress.work += Math.min(Math.max(0, progress.durationMs - progress.work), elapsed);
				}
				else if (def.recipe) advanceBuildingJobs(b, def, segmentStart, segmentEnd, inventory, warehouseCap, ledgerEntries, jobWork, jobsByBuilding, deliveredTotals, city.satelliteTheme);
			}
		}
	}
	buildings = buildings.map((b) => {
		const gain = bufferDelta.get(b.id);
		const def = defFor(b);
		const jobs = jobsByBuilding.get(b.id);
		let next = b;
		if (gain && (def?.produces || def?.sells)) {
			const cap = def.produces?.bufferSize ?? SHOP_BUFFER_CAP;
			next = {
				...next,
				buffer: Math.min(cap, next.buffer + gain)
			};
		}
		if (jobs) next = {
			...next,
			jobs
		};
		return next;
	});
	buildings = buildings.map((b) => {
		const jobs = jobsByBuilding.get(b.id);
		if (!jobs?.length) return b;
		let changed = false;
		const nextJobs = jobs.map((job) => {
			if (job.status !== "running") return job;
			const progress = jobWork.get(job.id);
			if (!progress) return job;
			const work = Math.min(progress.durationMs, progress.work);
			if (work >= progress.durationMs) {
				changed = true;
				events.push({
					type: "job_ready",
					buildingId: b.id
				});
				return {
					...job,
					status: "ready",
					workDone: progress.durationMs
				};
			}
			if (job.workDone === work) return job;
			changed = true;
			return {
				...job,
				workDone: work
			};
		});
		return changed || nextJobs.some((j, idx) => j !== jobs[idx]) ? {
			...b,
			jobs: nextJobs
		} : b;
	});
	if (zones.size > 0) buildings = buildings.map((b) => {
		const z = zones.get(b.id);
		if (!z) return b;
		const { plan: _plan, abandoned: _abandoned, complaints: _complaints, ...rest } = b;
		return {
			...rest,
			status: z.status,
			endsAt: z.endsAt,
			residents: z.residents,
			tier: z.tier,
			evolutionStage: z.evolutionStage,
			...z.plan ? { plan: z.plan } : {},
			...z.abandoned ? { abandoned: true } : {},
			...z.complaints ? { complaints: z.complaints } : {}
		};
	});
	let state = {
		...city,
		buildings,
		inventory,
		ledger: [...city.ledger, ...ledgerEntries].slice(-300),
		lastSettledAt: Math.max(city.lastSettledAt, now)
	};
	if (state.tempStorage && now >= state.tempStorage.until) {
		const { tempStorage: _expired, ...rest } = state;
		state = rest;
	}
	state = withConnectivity(state);
	if (!state.timeControlUnlocked && buildings.some((b) => b.type === "meteorology_center" && b.status === "active")) state = {
		...state,
		timeControlUnlocked: true
	};
	state = settleOmegaSlots(state, now);
	state = settleMaintenance(state, city, now, windowMs);
	state = settleTrade(state, settleStart, now);
	state = applyScheduledDisasters(state, now);
	state = settleServiceEvents(state, now);
	state = settleEpic(state, now);
	if (windowMs > 0) {
		const stats = simulate(state);
		const residentialRate = state.buildings.reduce((sum, b) => sum + zoneTaxPerHour(b), 0);
		const taxMult = 1 + eco.tax;
		const cap = (stats.taxPerHour + residentialRate) * SIMULATION.pendingTaxesCapHours * taxMult;
		const exact = (city.taxCarry ?? 0) + zoneTaxRaw * taxMult;
		const whole = Math.floor(exact);
		state = {
			...state,
			taxCarry: exact - whole,
			pendingTaxes: Math.min(cap, state.pendingTaxes + taxAccrual * taxMult + whole)
		};
	}
	state = ensureObjectives(state, now);
	state = settleEvents(state, now);
	for (const [r, amount] of Object.entries(deliveredTotals)) if (amount > 0) state = bumpObjective(state, "produce_resource", amount, r);
	for (const [r, amount] of Object.entries(soldTotals)) {
		if (amount <= 0) continue;
		state = bumpObjective(state, "produce_resource", amount, r);
		if (r === "goods") state = bumpObjective(state, "collect_goods", amount);
	}
	const stats = simulate(state);
	const zoneSum = (onlyWorking) => state.buildings.reduce((sum, b) => isTierZone(b) && !b.abandoned && (!onlyWorking || isWorking(b)) && defFor(b)?.category === "housing" ? sum + (b.residents ?? 0) : sum, 0);
	state = {
		...state,
		population: stats.population - zoneSum(true) + zoneSum(false)
	};
	state = raiseAchievementMetric(state, "population", state.population);
	state = {
		...state,
		objectives: state.objectives.map((o) => {
			if (o.kind !== "reach_population" || o.claimed) return o;
			const progress = Math.min(stats.population, o.goal);
			const completed = progress >= o.goal;
			return progress === o.progress && completed === o.completed ? o : {
				...o,
				progress,
				completed
			};
		})
	};
	events.push(...objectiveCompletionEvents(city, state));
	return {
		state,
		events,
		traffic
	};
}
/** Roads are 2 cells wide — snap placement to even coordinates. */
function snapRequest(req) {
	const def = BUILDING_BY_ID.get(req.type);
	if (!def || def.category !== "road") return req;
	const even = (n) => n - (n % 2 + 2) % 2;
	return {
		...req,
		x: even(req.x),
		y: even(req.y)
	};
}
function validatePlacement(city, req, grantedDesignBuildings, now = Date.now()) {
	req = snapRequest(req);
	const def = BUILDING_BY_ID.get(req.type);
	if (!def) return err("not_found", "Unknown building type.");
	if (def.fixed) return err("locked", `${def.name} is part of your starting city.`);
	if (def.seasonal) {
		const seasonProblem = seasonalPlacementError(def, now);
		if (seasonProblem) return seasonProblem;
	}
	if (def.designReward && grantedDesignBuildings && !grantedDesignBuildings.has(def.id)) return err("locked", `${def.name} has not been unlocked from the Design Challenge reward track.`);
	if (req.type === CITY_HALL_ID && city.buildings.some((b) => b.type === CITY_HALL_ID)) return err("occupied", "Your city already has a City Hall.");
	if (def.unlockPopulation !== void 0 && city.population < def.unlockPopulation) return err("locked", `${def.name} unlocks at population ${def.unlockPopulation} (current ${Math.floor(city.population)}).`);
	if (req.type === VU_TOWER.buildingId && city.buildings.some((b) => b.type === VU_TOWER.buildingId)) return err("occupied", "Your city already has a Vu Tower.");
	if (def.maxPerCity !== void 0 && city.buildings.filter((b) => b.type === def.id).length >= def.maxPerCity) return err("occupied", `Your city already has the maximum number of ${def.name} (${def.maxPerCity}).`);
	const factorySpec = FACTORY_BUILDINGS.find((f) => f.id === def.id);
	if (factorySpec) {
		const cityRegion = city.satelliteTheme ?? "capital";
		if (factorySpec.regionId !== cityRegion) return err("locked", `${def.name} is not available in this city.`);
		const maxFactories = [...FACTORY_COUNT_BY_LEVEL].reverse().find((b) => city.level >= b.cityLevel)?.maxFactories ?? FACTORY_COUNT_BY_LEVEL[0].maxFactories;
		const regionFactoryIds = new Set(FACTORY_BUILDINGS.filter((f) => f.regionId === cityRegion).map((f) => f.id));
		if (city.buildings.filter((b) => regionFactoryIds.has(b.type)).length >= maxFactories) return err("occupied", `Your city already has the maximum number of factories (${maxFactories}).`);
	}
	if (req.type === "maxis_manor") {
		const owned = city.maxisManor?.level ?? 0;
		if (city.buildings.filter((b) => b.type === "maxis_manor").length >= owned) return err("locked", "Buy a Manor with SimCash before placing it.");
		if (!(city.level >= 22 && city.buildings.some((b) => b.type === "vu_tower" && b.status === "active"))) return err("locked", `Manor is locked. Requires level 22 and a completed Vu Tower.`);
	}
	const specProblem = validateSpecializationPlacement(city, def.id);
	if (specProblem) return specProblem;
	if (city.level < def.unlockLevel) return err("locked", `${def.name} unlocks at city level ${def.unlockLevel}.`);
	if (def.unlockCondition && !isUnlockConditionSatisfied(void 0, city, def.unlockCondition, now)) return err("locked", `${def.name} is locked — ${unlockConditionReason(void 0, city, def.unlockCondition, now) ?? "requirement not met"}.`);
	const rotation = req.rotation ?? 0;
	const tiles = footprintTiles(def, req.x, req.y, rotation);
	if (!footprintInBounds(tiles)) return err("out_of_bounds", "That footprint hangs off the buildable area.");
	if (touchesLockedPlot(city, tiles)) return err("locked", "That land is locked — expand to a new plot first.");
	const occupied = occupiedTiles(city.buildings);
	if (tiles.some((t) => occupied.has(key(t.x, t.y)))) return err("occupied", "Part of that footprint is already occupied.");
	if (!canAfford(city, def.cost)) return err("unaffordable", "You can't afford that yet.");
	if (def.category !== "road" && def.id !== CITY_HALL_ID) {
		const networkTiles = roadNetworkTiles(city.buildings);
		if (!tiles.some((t) => TOUCH_DELTAS.some(([dx, dy]) => networkTiles.has(key(t.x + dx, t.y + dy))))) return err("no_road", city.buildings.some((b) => b.type === CITY_HALL_ID) ? `${def.name} must touch a road connected to City Hall.` : "Place your City Hall first — it anchors the road network.");
	}
	const providesUtility = (def.provides?.power ?? 0) > 0 || (def.provides?.water ?? 0) > 0;
	if (def.category !== "road" && !providesUtility) {
		const stats = simulateBuildings(withConnectivityBuildings(city.buildings));
		if (stats.powerDemand > 0 && stats.powerSupply <= 0) return err("no_power", `${def.name} needs power — build a Power Plant first.`);
		if (stats.waterDemand > 0 && stats.waterSupply <= 0) return err("no_water", `${def.name} needs water — build a Water Tower first.`);
	}
	return null;
}
function placeBuilding(city, req, now = Date.now(), idempotencyKey, grantedDesignBuildings) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate) return duplicate;
	req = snapRequest(req);
	const problem = validatePlacement(city, req, grantedDesignBuildings, now);
	if (problem) return fail$21(problem);
	if (!hotSpotPlacementAllowed(req.type, void 0)) return fail$21(hotSpotPlacementError());
	const def = BUILDING_BY_ID.get(req.type);
	const rotation = req.rotation ?? 0;
	let state = ensureObjectives(city, now);
	const specDef = specializationFor(req.type)?.def;
	if (specDef?.hotSpot && specDef.nativeRegion && specDef.regionalCost !== void 0) {
		const debited = debitRegionalCurrency(state, specDef.nativeRegion, specDef.regionalCost);
		if (!debited.ok) return fail$21(debited.error);
		state = debited.state;
	} else state = payCost(state, def.cost, "construction_cost", `Built ${def.name}`, now, idempotencyKey);
	const residentialDefId = def.category === "housing" ? residentialDefinitionIdForType(def.id) : void 0;
	const residentialDef = residentialDefId ? residentialDefinition(residentialDefId) : void 0;
	const building = residentialDef ? {
		id: uid("b"),
		type: def.id,
		x: req.x,
		y: req.y,
		rotation,
		level: 1,
		status: "active",
		endsAt: null,
		buffer: 0,
		connected: false,
		jobs: [],
		residents: residentialDef.stages[0]?.populationCapacity ?? 0,
		tier: residentialDefId,
		evolutionStage: 0
	} : {
		id: uid("b"),
		type: def.id,
		x: req.x,
		y: req.y,
		rotation,
		level: 1,
		status: def.buildSeconds > 0 ? "under_construction" : "active",
		endsAt: def.buildSeconds > 0 ? now + def.buildSeconds * 1e3 : null,
		buffer: 0,
		connected: false,
		jobs: [],
		autoRun: def.autoRun
	};
	state = {
		...state,
		buildings: [...state.buildings, building]
	};
	state = withConnectivity(state);
	if (def.id === "global_trade_hq") state = refreshGlobalOffers(state, now);
	if (def.id === "meteorology_center") state = {
		...state,
		timeControlUnlocked: true
	};
	state = bumpObjective(state, "place_building", 1);
	state = bumpAchievement(state, def.category === "road" ? "roads_built" : "buildings_placed", 1);
	state = bumpEventTask(state, "place_building", now);
	return {
		ok: true,
		state: withIdempotencyKey(state, idempotencyKey),
		events: []
	};
}
function expandPlot(city, plotId, now = Date.now(), idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate) return duplicate;
	if (!plotById(plotId)) return fail$21(err("not_found", "Unknown plot."));
	if (isPlotUnlocked(city, plotId)) return fail$21(err("invalid_state", "That plot is already unlocked."));
	if (!adjacentUnlockedPlot(city, plotId)) return fail$21(err("invalid_state", "Expand a plot that shares an edge with your unlocked land."));
	const cost = nextExpansionCost(city);
	const missing = {};
	for (const id of SPECIAL_ITEM_IDS) {
		const need = cost[id] ?? 0;
		const short = need - (city.specialItems[id] ?? 0);
		if (need > 0 && short > 0) missing[id] = short;
	}
	if (Object.keys(missing).length > 0) return fail$21({
		...err("unaffordable", "You don't have the items needed to expand."),
		missing
	});
	let state = ensureObjectives(city, now);
	const specialItems = { ...state.specialItems };
	let entries = state.ledger;
	for (const id of SPECIAL_ITEM_IDS) {
		const need = cost[id] ?? 0;
		if (need <= 0) continue;
		specialItems[id] = (specialItems[id] ?? 0) - need;
		entries = [...entries, {
			...makeEntry("special_item", id, -need, `Expanded ${plotId}`, now, idempotencyKey),
			balance: specialItems[id]
		}].slice(-300);
	}
	state = {
		...state,
		specialItems,
		ledger: entries,
		unlockedPlots: [...state.unlockedPlots, plotId]
	};
	state = bumpObjective(state, "unlock_plot", 1);
	state = bumpAchievement(state, "plots_unlocked", 1);
	return {
		ok: true,
		state: withIdempotencyKey(state, idempotencyKey)
	};
}
function demolishBuilding(city, buildingId, now = Date.now(), idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate) return duplicate;
	const target = city.buildings.find((b) => b.id === buildingId);
	if (!target) return fail$21(err("not_found", "Building not found."));
	if (target.type === CITY_HALL_ID) return fail$21(err("invalid_state", "The City Hall cannot be demolished."));
	let state = {
		...city,
		buildings: city.buildings.filter((b) => b.id !== buildingId)
	};
	state = removeSkyBridgesAnchoredTo(state, buildingId, now).city;
	state = withConnectivity(state);
	return {
		ok: true,
		state: withIdempotencyKey(state, idempotencyKey)
	};
}
var evenCoord = (n) => n - (n % 2 + 2) % 2;
function roadTypeOf(b) {
	return ROAD_TYPE_ORDER.find((id) => ROAD_TYPES[id].buildingId === b.type) ?? null;
}
/** Road building on a (snapped) road tile, if any. */
function roadAt(occupied, t) {
	const b = occupied.get(key(t.x, t.y));
	return b && defFor(b)?.category === "road" ? b : void 0;
}
/** Atomic: places every missing piece of the path for one Ledger entry, or nothing. */
function placeRoadPath(city, tiles, now = Date.now(), idempotencyKey, roadType = "dirt") {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate) return duplicate;
	const road = ROAD_TYPES[roadType];
	if (!road) return fail$21(err("not_found", "Unknown road type."));
	const def = BUILDING_BY_ID.get(road.buildingId);
	if (!def) return fail$21(err("not_found", "Unknown road type."));
	if (tiles.length === 0) return fail$21(err("invalid_state", "Draw a road path first."));
	const seen = /* @__PURE__ */ new Set();
	for (let i = 0; i < tiles.length; i++) {
		const t = tiles[i];
		if (!Number.isInteger(t.x) || !Number.isInteger(t.y) || evenCoord(t.x) !== t.x || evenCoord(t.y) !== t.y || seen.has(key(t.x, t.y))) return fail$21(err("invalid_state", "That road path is not valid."));
		seen.add(key(t.x, t.y));
		const prev = tiles[i - 1];
		if (prev && Math.abs(prev.x - t.x) + Math.abs(prev.y - t.y) !== 2) return fail$21(err("invalid_state", "Road pieces must form one connected line."));
	}
	if (city.level < road.unlockLevel) return fail$21(err("locked", `${road.name} unlocks at city level ${road.unlockLevel}.`));
	const occupied = occupiedTiles(city.buildings);
	const cellsOf = (t) => [
		t,
		{
			x: t.x + 1,
			y: t.y
		},
		{
			x: t.x,
			y: t.y + 1
		},
		{
			x: t.x + 1,
			y: t.y + 1
		}
	];
	if (tiles.some((t) => !footprintInBounds(cellsOf(t)))) return fail$21(err("out_of_bounds", "That road hangs off the buildable area."));
	if (tiles.some((t) => cellsOf(t).some((c) => {
		const b = occupied.get(key(c.x, c.y));
		return b !== void 0 && defFor(b)?.category !== "road";
	}))) return fail$21(err("occupied", "Part of that road path is already occupied."));
	if (tiles.some((t) => touchesLockedPlot(city, cellsOf(t)))) return fail$21(err("locked", "That land is locked — expand to a new plot first."));
	const fresh = tiles.filter((t) => !roadAt(occupied, t));
	const total = fresh.length * road.cost;
	let state = city;
	if (total > 0) {
		const spent = spendCurrency(city, "simoleons", total, "construction_cost", `Built ${fresh.length} ${road.name} piece(s)`, now, idempotencyKey);
		if (!spent.ok) return fail$21(err("unaffordable", `You need ${total - city.simoleons} more Simoleons for that road.`));
		state = spent.state;
	}
	const added = fresh.map((t) => ({
		id: uid("b"),
		type: def.id,
		x: t.x,
		y: t.y,
		rotation: 0,
		level: 1,
		status: "active",
		endsAt: null,
		buffer: 0,
		connected: false,
		jobs: [],
		autoRun: def.autoRun
	}));
	state = withConnectivity({
		...state,
		buildings: [...state.buildings, ...added]
	});
	state = bumpAchievement(state, "roads_built", added.length);
	return {
		ok: true,
		state: withIdempotencyKey(state, idempotencyKey)
	};
}
/** Replace a road piece with the next road type (dirt → street → avenue → highway). */
function upgradeRoad(city, segmentId, now = Date.now(), idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate) return duplicate;
	const target = city.buildings.find((b) => b.id === segmentId);
	if (!target) return fail$21(err("not_found", "Road not found."));
	const current = roadTypeOf(target);
	if (!current) return fail$21(err("invalid_state", "That can't be upgraded as a road."));
	const next = ROAD_TYPE_ORDER[ROAD_TYPE_ORDER.indexOf(current) + 1];
	if (!next) return fail$21(err("invalid_state", "That road is already a highway."));
	const nextDef = ROAD_TYPES[next];
	if (city.level < nextDef.unlockLevel) return fail$21(err("locked", `${nextDef.name} unlocks at city level ${nextDef.unlockLevel}.`));
	const spent = spendCurrency(city, "simoleons", nextDef.upgradeCost, "upgrade_cost", `Upgraded road to ${nextDef.name}`, now, idempotencyKey);
	if (!spent.ok) return fail$21(spent.error);
	return {
		ok: true,
		state: withIdempotencyKey(withConnectivity({
			...spent.state,
			buildings: spent.state.buildings.map((b) => b.id === segmentId ? {
				...b,
				type: nextDef.buildingId
			} : b)
		}), idempotencyKey)
	};
}
function roadRefund(b) {
	const type = roadTypeOf(b);
	if (type) return Math.floor(ROAD_TYPES[type].bulldozeRefundFraction * ROAD_TYPES[type].cost);
	return Math.floor(BULLDOZE_REFUND_FRACTION * (defFor(b)?.cost.coins ?? 0));
}
/** Remove every road piece under the path and refund each at its floored fraction. */
function bulldozeRoadPath(city, tiles, now = Date.now(), idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate) return duplicate;
	const occupied = occupiedTiles(city.buildings);
	const hit = /* @__PURE__ */ new Map();
	for (const t of tiles) for (const c of [
		t,
		{
			x: t.x + 1,
			y: t.y
		},
		{
			x: t.x,
			y: t.y + 1
		},
		{
			x: t.x + 1,
			y: t.y + 1
		}
	]) {
		const b = occupied.get(key(c.x, c.y));
		if (b && defFor(b)?.category === "road") hit.set(b.id, b);
	}
	if (hit.size === 0) return fail$21(err("not_found", "There is no road under that path."));
	const refund = [...hit.values()].reduce((sum, b) => sum + roadRefund(b), 0);
	let state = {
		...city,
		buildings: city.buildings.filter((b) => !hit.has(b.id))
	};
	state = addCurrency(state, "simoleons", refund, `Bulldozed ${hit.size} road piece(s)`, now, idempotencyKey, "adjustment").state;
	state = withConnectivity(state);
	return {
		ok: true,
		state: withIdempotencyKey(state, idempotencyKey)
	};
}
/** Remove a non-road building and refund floor(BULLDOZE_REFUND_FRACTION * cost). Confirmation is a UI concern. */
function bulldozeBuilding(city, buildingId, now = Date.now(), idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate) return duplicate;
	const target = city.buildings.find((b) => b.id === buildingId);
	if (!target) return fail$21(err("not_found", "Building not found."));
	const def = defFor(target);
	if (!def) return fail$21(err("not_found", "Unknown building type."));
	if (def.category === "road") return fail$21(err("invalid_state", "Use the road bulldozer for roads."));
	if (target.type === CITY_HALL_ID) return fail$21(err("invalid_state", "The City Hall cannot be demolished."));
	const refund = Math.floor(BULLDOZE_REFUND_FRACTION * (def.cost.coins ?? 0));
	let state = {
		...city,
		buildings: city.buildings.filter((b) => b.id !== buildingId)
	};
	state = addCurrency(state, "simoleons", refund, `Bulldozed ${def.name}`, now, idempotencyKey, "adjustment").state;
	state = removeSkyBridgesAnchoredTo(state, buildingId, now).city;
	state = withConnectivity(state);
	return {
		ok: true,
		state: withIdempotencyKey(state, idempotencyKey)
	};
}
function roadNetworkTiles(buildings, excludeId) {
	const connected = computeConnected(buildings.filter((b) => b.id !== excludeId));
	const networkTiles = /* @__PURE__ */ new Set();
	for (const b of buildings) {
		if (b.id === excludeId || !connected.has(b.id)) continue;
		const bd = defFor(b);
		if (!bd || bd.category !== "road") continue;
		for (const t of footprintTiles(bd, b.x, b.y, b.rotation)) networkTiles.add(key(t.x, t.y));
	}
	return networkTiles;
}
function validateMove(city, req) {
	const target = city.buildings.find((b) => b.id === req.buildingId);
	if (!target) return err("not_found", "Building not found.");
	const def = defFor(target);
	if (!def) return err("not_found", "Unknown building type.");
	if (target.type === CITY_HALL_ID) return err("invalid_state", "The City Hall cannot be moved.");
	if (def.category === "road") {
		const even = (n) => n - (n % 2 + 2) % 2;
		req = {
			...req,
			x: even(req.x),
			y: even(req.y)
		};
	}
	const rotation = req.rotation ?? target.rotation;
	const tiles = footprintTiles(def, req.x, req.y, rotation);
	if (!footprintInBounds(tiles)) return err("out_of_bounds", "That footprint hangs off the buildable area.");
	if (touchesLockedPlot(city, tiles)) return err("locked", "That land is locked — expand to a new plot first.");
	const occupied = occupiedTiles(city.buildings.filter((b) => b.id !== target.id));
	if (tiles.some((t) => occupied.has(key(t.x, t.y)))) return err("occupied", "Part of that footprint is already occupied.");
	if (def.category !== "road") {
		const networkTiles = roadNetworkTiles(city.buildings, target.id);
		if (!tiles.some((t) => TOUCH_DELTAS.some(([dx, dy]) => networkTiles.has(key(t.x + dx, t.y + dy))))) return err("no_road", city.buildings.some((b) => b.type === CITY_HALL_ID) ? `${def.name} must touch a road connected to City Hall.` : "Place your City Hall first — it anchors the road network.");
	}
	return null;
}
function moveBuilding(city, buildingId, x, y, rotation, now = Date.now(), idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate) return duplicate;
	const targetDef = city.buildings.find((b) => b.id === buildingId);
	if (targetDef && defFor(targetDef)?.category === "road") {
		const even = (n) => n - (n % 2 + 2) % 2;
		x = even(x);
		y = even(y);
	}
	const problem = validateMove(city, {
		buildingId,
		x,
		y,
		rotation
	});
	if (problem) return fail$21(problem);
	if (!targetDef) return fail$21(err("not_found", "Building not found."));
	if (isTierZone(targetDef) && false);
	const zoneMove = isTierZone(targetDef);
	let state = {
		...city,
		buildings: city.buildings.map((b) => b.id === buildingId ? {
			...b,
			x,
			y,
			rotation: rotation ?? b.rotation,
			...zoneMove ? { lastMovedAt: now } : {}
		} : b)
	};
	state = withConnectivity(state);
	return {
		ok: true,
		state: withIdempotencyKey(state, idempotencyKey)
	};
}
function upgradeBuilding(city, buildingId, now = Date.now(), idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate) return duplicate;
	const target = city.buildings.find((b) => b.id === buildingId);
	if (!target) return fail$21(err("not_found", "Building not found."));
	const def = defFor(target);
	if (!def) return fail$21(err("not_found", "Building not found."));
	const isHousing = def.category === "housing";
	if (isHousing && isTierZone(target)) return fail$21(err("invalid_state", "Residential zones upgrade through their Building Plan — use Request upgrade."));
	const commercialDef = !isHousing ? COMMERCIAL_BUILDINGS.find((cb) => cb.id === target.type) : void 0;
	if (!isHousing && !commercialDef) return fail$21(err("invalid_state", "Only houses and shops can be upgraded."));
	if (target.status !== "active") return fail$21(err("under_construction", "That building isn't finished yet."));
	if (target.pendingLevel !== void 0) return fail$21(err("under_construction", "An upgrade is already in progress."));
	let cost;
	let timeScale = 1;
	if (isHousing) {
		if (target.level >= HOUSING_UPGRADES.maxLevel) return fail$21(err("limit_reached", "That house is at maximum level."));
		const scale = HOUSING_UPGRADES.costScale[target.level + 1] ?? 1;
		timeScale = HOUSING_UPGRADES.timeScale[target.level + 1] ?? 1;
		cost = {};
		for (const [k, v] of Object.entries(def.cost)) {
			if (v === void 0) continue;
			cost[k] = Math.ceil(v * scale);
		}
	} else {
		const tier = commercialDef.upgrades[target.level - 1];
		if (!tier) return fail$21(err("limit_reached", "That shop is at maximum star level."));
		if (tier.price === null || tier.unlockLevel === null) return fail$21(err("invalid_state", "That shop upgrade tier is not yet verified."));
		if (city.level < tier.unlockLevel) return fail$21(err("locked", `That upgrade unlocks at city level ${tier.unlockLevel}.`));
		cost = { coins: tier.price };
	}
	if (!canAfford(city, cost)) return fail$21(err("unaffordable", "You can't afford that upgrade."));
	const targetLevel = target.level + 1;
	let state = payCost(city, cost, "upgrade_cost", `Upgraded ${def.name}`, now, idempotencyKey);
	state = {
		...state,
		buildings: state.buildings.map((b) => b.id === buildingId ? {
			...b,
			pendingLevel: targetLevel,
			endsAt: now + def.buildSeconds * timeScale * 1e3
		} : b)
	};
	state = bumpObjective(state, "upgrade_house", 1);
	return {
		ok: true,
		state: withIdempotencyKey(state, idempotencyKey),
		events: []
	};
}
function collectTaxes(city, now = Date.now(), idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate) return duplicate;
	const amount = city.pendingTaxes;
	if (amount <= 0) return fail$21(err("invalid_state", "No taxes are waiting to be collected."));
	const credit = addCurrency(city, "simoleons", Math.floor(amount), "Collected city taxes", now, idempotencyKey, "taxes");
	const coins = credit.entry.delta;
	let state = {
		...credit.state,
		pendingTaxes: city.pendingTaxes - coins
	};
	state = bumpObjective(state, "collect_taxes", coins);
	return {
		ok: true,
		state: withIdempotencyKey(state, idempotencyKey)
	};
}
/** Collect a resource building's output buffer, or a processing building's ready jobs. */
function collectBuildingOutput(city, buildingId, now = Date.now(), idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate) return duplicate;
	const target = city.buildings.find((b) => b.id === buildingId);
	if (!target) return fail$21(err("not_found", "Building not found."));
	const def = defFor(target);
	if (!def) return fail$21(err("not_found", "Unknown building type."));
	let state = city;
	let collected = 0;
	const perResource = {};
	if (def.produces) {
		const amount = Math.floor(target.buffer);
		if (amount <= 0) return fail$21(err("invalid_state", "The output buffer is empty."));
		const res = def.produces.resource;
		const take = Math.min(amount, storageFree(state));
		const added = tryAddToInventory(state, res, take);
		if (!added.ok) return fail$21(added.error);
		perResource[res] = (perResource[res] ?? 0) + take;
		state = withEntry({
			...added.state,
			buildings: added.state.buildings.map((b) => b.id === buildingId ? {
				...b,
				buffer: b.buffer - take
			} : b)
		}, makeEntry("collection", res, take, `Collected ${def.name} output`, now, idempotencyKey));
		collected = take;
	} else if (def.sells) {
		const amount = Math.floor(target.buffer);
		if (amount <= 0) return fail$21(err("invalid_state", "No sales to collect yet."));
		const credit = addCurrency(state, "simoleons", amount, `Collected ${def.name} sales`, now, idempotencyKey, "collection");
		state = {
			...credit.state,
			buildings: credit.state.buildings.map((b) => b.id === buildingId ? {
				...b,
				buffer: b.buffer - credit.entry.delta
			} : b)
		};
		collected = credit.entry.delta;
	} else if (def.recipe) {
		const ready = target.jobs.filter((j) => j.status === "ready");
		if (!ready.length) return fail$21(err("invalid_state", "No finished jobs to collect."));
		if (ready.reduce((sum, job) => sum + Object.values(job.outputs).reduce((a, c) => a + c, 0), 0) > storageFree(state)) return fail$21(err("storage_full", "Warehouse is full — make room first."));
		let working = state;
		const entries = [];
		for (const job of ready) {
			for (const [r, amount] of Object.entries(job.outputs)) {
				if (amount <= 0) continue;
				const added = tryAddToInventory(working, r, amount);
				if (!added.ok) return fail$21(added.error);
				working = added.state;
				perResource[r] = (perResource[r] ?? 0) + amount;
			}
			collected += Object.values(job.outputs).reduce((a, c) => a + c, 0);
			for (const [r, amount] of Object.entries(job.outputs)) entries.push(makeEntry("production_output", r, amount, `Collected ${def.name} job`, now, idempotencyKey));
		}
		state = {
			...working,
			buildings: working.buildings.map((b) => b.id === buildingId ? {
				...b,
				jobs: b.jobs.filter((j) => j.status !== "ready")
			} : b),
			ledger: [...state.ledger, ...entries].slice(-300)
		};
	} else return fail$21(err("invalid_recipe", "That building produces nothing."));
	state = def.sells ? state : bumpObjective(state, "collect_goods", collected);
	for (const [r, amount] of Object.entries(perResource)) if (amount > 0 && r !== "coins") state = bumpObjective(state, "produce_resource", amount, r);
	return {
		ok: true,
		state: withIdempotencyKey(state, idempotencyKey),
		events: []
	};
}
function startProductionJob(city, buildingId, now = Date.now(), idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate) return duplicate;
	const base = withConnectivity(city);
	const target = base.buildings.find((b) => b.id === buildingId);
	if (!target) return fail$21(err("not_found", "Building not found."));
	const def = defFor(target);
	const recipe = def?.recipe;
	if (!def || !recipe) return fail$21(err("invalid_recipe", "That building has no recipe."));
	if (target.status !== "active") return fail$21(err("under_construction", "That building isn't finished yet."));
	if (!target.connected) return fail$21(err("no_road", "That building isn't connected to the road network."));
	if (target.jobs.filter((j) => j.status === "running").length >= recipe.jobSlots) return fail$21(err("slots_full", "All job slots are busy."));
	for (const r of RESOURCES) {
		const need = recipe.inputs[r] ?? 0;
		if (need > 0 && base.inventory[r] < need) return fail$21(err("insufficient_input", `Not enough ${r}.`));
	}
	const cov = computeCoverage(base.buildings);
	if (def.needs?.power && !cov.served.power.has(buildingId)) return fail$21(err("no_power", "That building has no power coverage."));
	if (def.needs?.water && !cov.served.water.has(buildingId)) return fail$21(err("no_water", "That building has no water coverage."));
	const inputs = { ...recipe.inputs };
	const inventory = { ...base.inventory };
	for (const r of RESOURCES) inventory[r] -= recipe.inputs[r] ?? 0;
	let entries = base.ledger;
	for (const r of RESOURCES) {
		const amount = recipe.inputs[r] ?? 0;
		if (amount > 0) entries = [...entries, makeEntry("production_input", r, -amount, `Started ${def.name} job`, now, idempotencyKey)].slice(-300);
	}
	const durationMs = recipe.durationSeconds * 1e3;
	const job = {
		id: uid("job"),
		buildingId,
		inputs,
		outputs: themedOutputs(city, { ...recipe.outputs }),
		startedAt: now,
		endsAt: now + durationMs,
		status: "running",
		workDone: 0
	};
	return {
		ok: true,
		state: withIdempotencyKey({
			...base,
			inventory,
			ledger: entries,
			buildings: base.buildings.map((b) => b.id === buildingId ? {
				...b,
				jobs: [...b.jobs, job]
			} : b)
		}, idempotencyKey)
	};
}
/** Toggle whether a recipe building auto-starts jobs and auto-delivers output. */
function setBuildingAutoRun(city, buildingId, autoRun, now = Date.now(), idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate) return duplicate;
	const target = city.buildings.find((b) => b.id === buildingId);
	if (!target) return fail$21(err("not_found", "Building not found."));
	if (!defFor(target)?.recipe) return fail$21(err("invalid_recipe", "That building has no recipe."));
	return {
		ok: true,
		state: withIdempotencyKey({
			...city,
			buildings: city.buildings.map((b) => b.id === buildingId ? {
				...b,
				autoRun
			} : b)
		}, idempotencyKey)
	};
}
function cancelProductionJob(city, jobId, now = Date.now(), idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate) return duplicate;
	const owner = city.buildings.find((b) => b.jobs.some((j) => j.id === jobId));
	const job = owner?.jobs.find((j) => j.id === jobId);
	if (!owner || !job) return fail$21(err("not_found", "Job not found."));
	if (job.status !== "running") return fail$21(err("invalid_state", "That job is already finished — collect it instead."));
	let refunded = city;
	const entries = [];
	for (const r of RESOURCES) {
		const refund = Math.floor((job.inputs[r] ?? 0) * JOBS.cancelRefundFraction);
		if (refund <= 0) continue;
		const take = Math.min(refund, storageFree(refunded));
		const added = tryAddToInventory(refunded, r, take);
		if (!added.ok) continue;
		refunded = added.state;
		entries.push(makeEntry("adjustment", r, take, `Cancelled ${owner.type} job (50% refund)`, now, idempotencyKey));
	}
	return {
		ok: true,
		state: withIdempotencyKey({
			...refunded,
			ledger: [...city.ledger, ...entries].slice(-300),
			buildings: city.buildings.map((b) => b.id === owner.id ? {
				...b,
				jobs: b.jobs.filter((j) => j.id !== jobId)
			} : b)
		}, idempotencyKey)
	};
}
/** Upgrade tier of a Raw_Factory, clamped to the configured levels (0 = not upgraded). */
function factoryUpgrade(b, upgrades) {
	const level = Math.max(0, Math.min(Math.floor(b.factoryUpgradeLevel ?? 0), upgrades.length));
	return upgrades.find((u) => u.level === level);
}
/** Production slots of a Raw_Factory at its current upgrade level. */
function factorySlots(b) {
	const fdef = FACTORY_RECIPES[b.type];
	if (!fdef) return 0;
	return fdef.slots + (factoryUpgrade(b, fdef.upgrades)?.extraSlots ?? 0);
}
/** Start a no-cost production job from a Factory_Recipe. Upgrades apply to jobs started afterwards. */
function startFactoryJob(city, buildingId, recipeId, now = Date.now(), idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate) return duplicate;
	const target = city.buildings.find((b) => b.id === buildingId);
	if (!target) return fail$21(err("not_found", "Building not found."));
	const fdef = FACTORY_RECIPES[target.type];
	if (!fdef) return fail$21(err("invalid_recipe", "That building is not a raw factory."));
	const recipe = fdef.recipes.find((r) => r.id === recipeId);
	if (!recipe) return fail$21(err("invalid_recipe", "Unknown recipe."));
	if (target.status !== "active") return fail$21(err("invalid_state", "That factory isn't finished yet."));
	if (city.level < recipe.unlockLevel) return fail$21(err("locked", `That recipe unlocks at city level ${recipe.unlockLevel}.`));
	if (target.jobs.filter((j) => j.status === "running").length >= factorySlots(target)) return fail$21(err("slots_full", "All job slots are busy."));
	const mods = economyModifiers(city, now);
	const reduction = Math.min(.9, (factoryUpgrade(target, fdef.upgrades)?.timeReduction ?? 0) + mods.craftTime + (mods.speed[recipe.output] ?? 0));
	const durationMs = Math.max(1e3, Math.round(recipe.durationSeconds * (1 - reduction)) * 1e3);
	const job = {
		id: uid("job"),
		buildingId,
		recipeId: recipe.id,
		inputs: {},
		outputs: themedOutputs(city, { [recipe.output]: recipe.outputQty }),
		startedAt: now,
		endsAt: now + durationMs,
		status: "running",
		workDone: 0
	};
	return {
		ok: true,
		state: withIdempotencyKey({
			...city,
			buildings: city.buildings.map((b) => b.id === buildingId ? {
				...b,
				activeRecipeId: recipe.id,
				jobs: [...b.jobs, job]
			} : b)
		}, idempotencyKey)
	};
}
/** Move a finished job's output into the Inventory and award job-collection XP. */
function collectFactoryJob(city, buildingId, jobId, now = Date.now(), idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate) return duplicate;
	const owner = city.buildings.find((b) => b.id === buildingId);
	if (!owner) return fail$21(err("not_found", "Building not found."));
	if (!FACTORY_RECIPES[owner.type]) return fail$21(err("invalid_recipe", "That building is not a raw factory."));
	const job = owner.jobs.find((j) => j.id === jobId);
	if (!job) return fail$21(err("not_found", "Job not found."));
	if (job.status !== "ready") return fail$21(err("invalid_state", "That job isn't finished yet."));
	const outputs = Object.entries(job.outputs);
	if (outputs.reduce((sum, [, n]) => sum + Math.max(0, n), 0) > storageFree(city)) return fail$21(err("storage_full", "Storage is full — make room first."));
	let state = city;
	for (const [id, qty] of outputs) {
		if (qty <= 0) continue;
		const added = tryAddToInventory(state, id, qty);
		if (!added.ok) return fail$21(added.error);
		state = withEntry(added.state, makeEntry("production_output", id, qty, `Collected ${owner.type} job`, now, idempotencyKey));
	}
	state = {
		...state,
		buildings: state.buildings.map((b) => b.id === buildingId ? {
			...b,
			jobs: b.jobs.filter((j) => j.id !== jobId)
		} : b)
	};
	const { state: xpState, events } = gainXp(state, XP_AWARDS.jobCollect, now);
	state = xpState;
	for (const [id, qty] of outputs) if (qty > 0) state = bumpObjective(state, "produce_resource", qty, id);
	state = bumpEventTask(state, "collect_job", now);
	return {
		ok: true,
		state: withIdempotencyKey(state, idempotencyKey),
		events
	};
}
/** Cancel a running job. Raw_Factory recipes consume nothing, so there is nothing to refund. */
function cancelFactoryJob(city, buildingId, jobId, now = Date.now(), idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate) return duplicate;
	const owner = city.buildings.find((b) => b.id === buildingId);
	if (!owner) return fail$21(err("not_found", "Building not found."));
	if (!FACTORY_RECIPES[owner.type]) return fail$21(err("invalid_recipe", "That building is not a raw factory."));
	const job = owner.jobs.find((j) => j.id === jobId);
	if (!job) return fail$21(err("not_found", "Job not found."));
	if (job.status !== "running") return fail$21(err("invalid_state", "That job is already finished — collect it instead."));
	return {
		ok: true,
		state: withIdempotencyKey({
			...city,
			buildings: city.buildings.map((b) => b.id === buildingId ? {
				...b,
				jobs: b.jobs.filter((j) => j.id !== jobId)
			} : b)
		}, idempotencyKey)
	};
}
function claimObjective(city, objectiveId, now = Date.now(), idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate) return duplicate;
	const objective = city.objectives.find((o) => o.id === objectiveId);
	if (!objective) return fail$21(err("not_found", "Objective not found."));
	if (!objective.completed) return fail$21(err("invalid_state", "That objective isn't complete yet."));
	if (objective.claimed) return fail$21(err("already_settled", "Reward already claimed."));
	const reason = `Objective: ${objective.description}`;
	let state = {
		...city,
		objectives: city.objectives.map((o) => o.id === objectiveId ? {
			...o,
			claimed: true
		} : o)
	};
	state = addCurrency(state, "simoleons", objective.rewardCoins, reason, now, idempotencyKey, "objective_reward").state;
	state = addCurrency(state, "cityCash", CITY_CASH_REWARDS.objective, reason, now, idempotencyKey, "objective_reward").state;
	const { state: xpState, events } = gainXp(state, objective.rewardXp, now);
	state = xpState;
	return {
		ok: true,
		state: withIdempotencyKey(state, idempotencyKey),
		events
	};
}
/**
* Reroll daily objectives. With `objectiveId`, only that objective is replaced
* by a different template (progress reset to 0); without it every unclaimed
* objective is replaced. Rejected with `invalid_state` once the daily limit is used.
*/
function rerollObjectives(city, now = Date.now(), idempotencyKey, objectiveId) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate) return duplicate;
	const date = utcDate(now);
	const state = ensureObjectives(city, now);
	if (state.rerollsUsed >= PROGRESSION.freeRerollsPerDay) return fail$21(err("invalid_state", "No rerolls left today."));
	const random = mulberry32(hashSeed$1(`${state.id}:${date}:reroll:${state.rerollsUsed}`));
	const targets = state.objectives.filter((o) => !o.claimed && (objectiveId === void 0 || o.id === objectiveId));
	if (objectiveId !== void 0 && targets.length === 0) return fail$21(state.objectives.some((o) => o.id === objectiveId) ? err("already_settled", "That objective was already claimed.") : err("not_found", "Objective not found."));
	const replaced = /* @__PURE__ */ new Map();
	const taken = new Set(state.objectives.map((o) => `${o.kind}:${o.target}`));
	for (const old of targets) {
		const pool = objectivePool(state.level).filter((t) => !taken.has(`${t.kind}:${t.target}`));
		const candidates = pool.length ? pool : objectivePool(state.level).filter((t) => `${t.kind}:${t.target}` !== `${old.kind}:${old.target}`);
		if (!candidates.length) continue;
		const spec = candidates[Math.floor(random() * candidates.length)];
		taken.add(`${spec.kind}:${spec.target}`);
		replaced.set(old.id, objectiveFromTemplate(spec, `obj-${date}-r${state.rerollsUsed}-${old.id}`, random));
	}
	const objectives = state.objectives.map((o) => replaced.get(o.id) ?? o);
	return {
		ok: true,
		state: withIdempotencyKey({
			...state,
			objectives,
			rerollsUsed: state.rerollsUsed + 1
		}, idempotencyKey)
	};
}
// lib/game/airport.catalogue.ts
/** Airport cost in Simoleons (sourced: 80,000). */
var AIRPORT_COST = 8e4;
/** Airport build time in seconds (sourced: 31 h = 111,600 s). */
var AIRPORT_BUILD_SECONDS = 111600;
/** Population needed before the Airport can be built. Source: Airport guide, 120,000. */
var AIRPORT_UNLOCK_POPULATION = 12e4;
/**
* Cargo airlines (Paris, London, Tokyo are named by https://simcity.fandom.com/wiki/Airport_shipments).
* Requirements, durations and rewards are unsourced placeholders (TUNE).
*/
var AIRLINE_DESTINATIONS = [
	{
		id: "paris",
		name: "Paris",
		requirements: {
			bricks: 10,
			glass: 5
		},
		durationSeconds: 14400,
		reward: {
			resource: "simoleons",
			amount: 2e4
		}
	},
	{
		id: "london",
		name: "London",
		requirements: {
			chairs: 8,
			hammer: 4
		},
		durationSeconds: 21600,
		reward: {
			resource: "simoleons",
			amount: 3e4
		}
	},
	{
		id: "tokyo",
		name: "Tokyo",
		requirements: {
			tv: 3,
			microwave: 2
		},
		durationSeconds: 28800,
		reward: {
			resource: "simoleons",
			amount: 4e4
		}
	}
];
// lib/game/airport.ts
var AIRLINE_BY_ID = new Map(AIRLINE_DESTINATIONS.map((d) => [d.id, d]));
/** Default state for a city that never built the Airport (Req 15.15). */
var EMPTY_AIRPORT = {
	built: false,
	planes: {}
};
function fail$20(code, message, extra = {}) {
	return {
		ok: false,
		error: {
			code,
			message,
			...extra
		}
	};
}
/** Current Airport state; absent means not built. */
function airportStateOf(city) {
	return city.airport ?? EMPTY_AIRPORT;
}
/** True while the build timer is running at `now`. */
function airportUnderConstruction(airport, now) {
	return !airport.built && airport.buildEndsAt !== void 0 && now < airport.buildEndsAt;
}
/** True once the Airport is complete: skipped, or its build timer has elapsed. */
function airportComplete(airport, now) {
	return airport.built || airport.buildEndsAt !== void 0 && now >= airport.buildEndsAt;
}
/** Seconds left on a plane's dispatch timer (0 when finished or idle). */
function planeRemainingSeconds(airport, planeId, now) {
	const busyUntil = airport.planes[planeId]?.busyUntil;
	return busyUntil === void 0 ? 0 : Math.max(0, Math.ceil((busyUntil - now) / 1e3));
}
/** Checks the Airport can be started: not already started, unlocked by population, affordable. Never changes the city. */
function canBuildAirport(city) {
	const airport = airportStateOf(city);
	if (airport.built || airport.buildEndsAt !== void 0) return fail$20("invalid_state", "The Airport is already built.");
	if (city.population < 12e4) return fail$20("locked", `Requires population ${AIRPORT_UNLOCK_POPULATION}.`, { details: {
		requiredPopulation: AIRPORT_UNLOCK_POPULATION,
		currentPopulation: city.population
	} });
	if (city.simoleons < 8e4) return fail$20("unaffordable", "Not enough Simoleons.", { details: { shortfall: AIRPORT_COST - city.simoleons } });
	return {
		ok: true,
		state: city
	};
}
/** Deducts the Airport cost and starts the build timer in one transition (Req 15.3). */
function startAirportBuild(city, now = Date.now(), idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate) return duplicate;
	const check = canBuildAirport(city);
	if (!check.ok) return check;
	const paid = spendCurrency(city, "simoleons", AIRPORT_COST, "construction_cost", "Build Airport", now, idempotencyKey);
	if (!paid.ok) return {
		ok: false,
		error: paid.error
	};
	const airport = {
		built: false,
		buildEndsAt: now + AIRPORT_BUILD_SECONDS * 1e3,
		planes: {}
	};
	return {
		ok: true,
		state: withIdempotencyKey({
			...paid.state,
			airport
		}, idempotencyKey)
	};
}
/** Pays the SimCash skip price and completes the Airport (Req 15.4, 15.5). */
function skipAirportBuild(city, now = Date.now(), idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate) return duplicate;
	const airport = airportStateOf(city);
	if (!airportUnderConstruction(airport, now)) return fail$20("invalid_state", "The Airport is not under construction.");
	if (city.cityCash < 100) return fail$20("unaffordable", "Not enough SimCash to skip the Airport build timer.", { details: { shortfall: 100 - city.cityCash } });
	const paid = spendCurrency(city, "cityCash", 100, "speedup", "Skip Airport build", now, idempotencyKey);
	if (!paid.ok) return {
		ok: false,
		error: paid.error
	};
	const next = {
		...airport,
		built: true,
		buildEndsAt: now
	};
	return {
		ok: true,
		state: withIdempotencyKey({
			...paid.state,
			airport: next
		}, idempotencyKey)
	};
}
/**
* Sends `planeId` to an Airline_Destination (Req 15.6-15.8, 15.12). Checks in order: destination exists,
* Airport complete (`under_construction` while building), plane not busy (`invalid_state`), all items held
* (`unaffordable` with `missingInputs`). Items are consumed together or not at all.
*/
function dispatchCargoPlane(city, planeId, destinationId, now = Date.now(), idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate) return duplicate;
	const destination = AIRLINE_BY_ID.get(destinationId);
	if (!destination) return fail$20("not_found", "Unknown airline destination.");
	if (!planeId) return fail$20("invalid_state", "Invalid plane.");
	const airport = airportStateOf(city);
	if (airportUnderConstruction(airport, now)) return fail$20("under_construction", "The Airport is under construction.");
	if (!airportComplete(airport, now)) return fail$20("invalid_state", "Build the Airport first.");
	if (airport.planes[planeId]?.destinationId !== void 0) return fail$20("invalid_state", "That plane is busy.");
	const inventory = city.inventory;
	const missingInputs = {};
	for (const [item, qty] of Object.entries(destination.requirements)) {
		const short = qty - (inventory[item] ?? 0);
		if (short > 0) missingInputs[item] = short;
	}
	if (Object.keys(missingInputs).length > 0) return fail$20("insufficient_input", `Missing items: ${Object.keys(missingInputs).join(", ")}.`, { missingInputs });
	const nextInventory = { ...inventory };
	for (const [item, qty] of Object.entries(destination.requirements)) nextInventory[item] = (inventory[item] ?? 0) - qty;
	const planes = {
		...airport.planes,
		[planeId]: {
			destinationId,
			busyUntil: now + destination.durationSeconds * 1e3,
			rewardClaimable: false
		}
	};
	return {
		ok: true,
		state: withIdempotencyKey({
			...city,
			inventory: nextInventory,
			airport: {
				...airport,
				planes
			}
		}, idempotencyKey)
	};
}
/** Grants the reward of a finished dispatch once and frees the plane (Req 15.9-15.11, 15.13). */
function claimCargoPlaneReward(city, planeId, now = Date.now(), idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate) return duplicate;
	const airport = airportStateOf(city);
	const plane = airport.planes[planeId];
	const destination = plane?.destinationId ? AIRLINE_BY_ID.get(plane.destinationId) : void 0;
	if (!plane || !destination) return fail$20("invalid_state", "That plane has no dispatch to claim.");
	if (plane.busyUntil === void 0 || now < plane.busyUntil) return fail$20("not_reached", "The dispatch is not finished.", { details: { remainingSeconds: planeRemainingSeconds(airport, planeId, now) } });
	const { resource, amount } = destination.reward;
	let state;
	if (resource === "simoleons" || resource === "cityCash") state = addCurrency(city, resource, amount, `Cargo plane to ${destination.name}`, now, idempotencyKey).state;
	else {
		const inventory = city.inventory;
		state = {
			...city,
			inventory: {
				...inventory,
				[resource]: (inventory[resource] ?? 0) + amount
			}
		};
	}
	const planes = {
		...airport.planes,
		[planeId]: {}
	};
	const deliveriesCompleted = {
		...airport.deliveriesCompleted ?? {},
		[destination.id]: (airport.deliveriesCompleted?.[destination.id] ?? 0) + 1
	};
	return {
		ok: true,
		state: withIdempotencyKey({
			...state,
			airport: {
				...airport,
				planes,
				deliveriesCompleted
			}
		}, idempotencyKey)
	};
}
/** Region id of the Capital in `CityState.regionTimeSettings` (Req 15.2). */
var CAPITAL_REGION_ID = "capital";
/** Smallest Time_Setting increment, in hours. Unsourced placeholder; see docs/parity-sources.md. */
var TIME_SETTING_STEP = .01;
/** Highest accepted Time_Setting, in hours (Req 15.1). */
var TIME_SETTING_MAX = 23.99;
/** Fixed Time_Setting hour of each of the five modes (Req 15.8). Unsourced placeholders. */
var PRESET_HOURS = {
	cycle: 9,
	sunrise: 6,
	noon: 12,
	sunset: 18,
	midnight: 0
};
var TIME_OF_DAY_MODES = [
	"cycle",
	"sunrise",
	"noon",
	"sunset",
	"midnight"
];
/**
* Sets the mode of this city (Req 13.5, 13.6). Needs unlocked time control, else `invalid_state`. Pausing the cycle stores `pausedAt = now`.
* A repeated `key` returns the city unchanged (Idempotency_Guard).
*/
function setTimeOfDay(city, mode, paused, now, idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate) return duplicate;
	if (!TIME_OF_DAY_MODES.includes(mode) || typeof paused !== "boolean" || !Number.isFinite(now)) return {
		ok: false,
		error: {
			code: "invalid_state",
			message: "Invalid time of day."
		}
	};
	if (!timeControlUnlocked(city, now)) return {
		ok: false,
		error: {
			code: "invalid_state",
			message: LOCKED_MESSAGE
		}
	};
	const timeOfDay = paused ? {
		mode,
		paused: true,
		pausedAt: now
	} : {
		mode,
		paused: false
	};
	return {
		ok: true,
		state: withIdempotencyKey({
			...city,
			timeOfDay
		}, idempotencyKey)
	};
}
var LOCKED_MESSAGE = "Place a Meteorology_Center first.";
/** A center counts once it is active or its construction completes by `now`. */
function meteorologyCenterReady(b, now) {
	if (b.status === "active") return true;
	if (b.status !== "under_construction") return false;
	return b.endsAt === null || b.endsAt <= now;
}
/**
* Whether time control is unlocked (Req 15.3, 15.5). The persisted flag is the source of truth, so
* storing or demolishing the center keeps it. A finished (or finishing) Meteorology_Center also
* counts, which covers cities saved before the flag existed. Road connection is not required:
* per the EA announcement the unlock needs only the level-7, one-per-Region building itself.
*/
function timeControlUnlocked(city, now = Date.now()) {
	return city.timeControlUnlocked === true || city.buildings.some((b) => b.type === "meteorology_center" && meteorologyCenterReady(b, now));
}
/** Rounds to the nearest `TIME_SETTING_STEP`, free of float noise. */
function roundToTimeStep(hour) {
	return Number((Math.round(hour / TIME_SETTING_STEP) * TIME_SETTING_STEP).toFixed(2));
}
/**
* Sets one Region's Time_Setting (Req 15.1, 15.2, 15.4, 15.6-15.8).
* `value` is a precise hour or a mode id (mapped through `PRESET_HOURS`). Rejects, leaving the city
* unchanged, when time control is locked, the region is not in `ownedRegionIds`, or the hour is not
* a finite number within 0.00-23.99. One value per Region; unlock persists on success.
*/
function setRegionTimeOfDay(city, regionId, value, ownedRegionIds, idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate) return duplicate;
	if (!timeControlUnlocked(city)) return {
		ok: false,
		error: {
			code: "invalid_state",
			message: LOCKED_MESSAGE
		}
	};
	if (typeof regionId !== "string" || !ownedRegionIds.includes(regionId)) return {
		ok: false,
		error: {
			code: "rule_violation",
			message: `Invalid Region: ${String(regionId)} is not owned.`
		}
	};
	let hour;
	if (typeof value === "string") {
		if (!Object.prototype.hasOwnProperty.call(PRESET_HOURS, value)) return {
			ok: false,
			error: {
				code: "rule_violation",
				message: `Invalid time value: ${value}.`
			}
		};
		hour = PRESET_HOURS[value];
	} else if (typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 23.99) hour = roundToTimeStep(value);
	else return {
		ok: false,
		error: {
			code: "rule_violation",
			message: `Invalid time value: ${String(value)}. Use 0.00 to ${TIME_SETTING_MAX}.`
		}
	};
	return {
		ok: true,
		state: withIdempotencyKey({
			...city,
			timeControlUnlocked: true,
			regionTimeSettings: {
				...city.regionTimeSettings,
				[regionId]: hour
			}
		}, idempotencyKey)
	};
}
// lib/game/vip.catalogue.ts
/** Monthly tiers in ascending order of threshold. Points and rewards reset each UTC month. */
var VIP_MONTHLY_TIERS = [
	{
		threshold: 100,
		reward: { simoleons: 5e3 }
	},
	{
		threshold: 300,
		reward: {
			simoleons: 15e3,
			cityCash: 5
		}
	},
	{
		threshold: 800,
		reward: {
			simoleons: 4e4,
			cityCash: 10
		}
	},
	{
		threshold: 2e3,
		reward: {
			simoleons: 1e5,
			cityCash: 25
		}
	},
	{
		threshold: 5e3,
		reward: {
			simoleons: 25e4,
			cityCash: 60
		}
	}
];
/** VIP points per Eligible_Purchase, keyed by store item id. Items absent from this table earn nothing. */
var VIP_PURCHASE_POINTS = {
	pass_premium: 100,
	pass_premium_plus: 250,
	bundle_starter: 30,
	bundle_explorer: 60
};
// lib/game/vip.ts
/** The UTC VIP_Month of `now` as "YYYY-MM". */
function vipMonthKey(now) {
	const d = new Date(now);
	return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}
/** VIP points for an Eligible_Purchase; undefined when the purchase is not eligible (Req 14.2). */
function eligiblePurchasePoints(purchaseId) {
	return Object.hasOwn(VIP_PURCHASE_POINTS, purchaseId) ? VIP_PURCHASE_POINTS[purchaseId] : void 0;
}
function freshVip(month) {
	return {
		monthlyPoints: 0,
		monthKey: month,
		claimedThisMonth: [],
		lastRolloverMonth: month
	};
}
/** The tier indices whose threshold `points` reaches. */
function reachedTiers(points) {
	const out = [];
	VIP_MONTHLY_TIERS.forEach((t, i) => {
		if (points >= t.threshold) out.push(i);
	});
	return out;
}
function grant$1(city, reward, now, key) {
	let state = city;
	if (reward.simoleons) state = addCurrency(state, "simoleons", reward.simoleons, "VIP Club reward", now, key, "currency_award").state;
	if (reward.cityCash) state = addCurrency(state, "cityCash", reward.cityCash, "VIP Club reward", now, key, "currency_award").state;
	return state;
}
/**
* Ends any earlier VIP_Month: delivers each reached but unclaimed tier reward, resets points to 0 and starts the
* month of `now`. Idempotent per month: it does nothing once `lastRolloverMonth` equals the month of `now`, or when
* the stored month is not earlier than it (Req 14.3, 14.4, 14.8).
*/
function rolloverVipMonth(city, now) {
	const month = vipMonthKey(now);
	const vip = city.vip;
	if (!vip) return {
		city: {
			...city,
			vip: freshVip(month)
		},
		autoDelivered: []
	};
	if (vip.lastRolloverMonth === month || vip.monthKey >= month) return {
		city,
		autoDelivered: []
	};
	let state = city;
	const autoDelivered = [];
	for (const tier of reachedTiers(vip.monthlyPoints)) {
		if (vip.claimedThisMonth.includes(tier)) continue;
		const reward = VIP_MONTHLY_TIERS[tier].reward;
		state = grant$1(state, reward, now, `vip-rollover:${vip.monthKey}:${tier}`);
		autoDelivered.push({
			month: vip.monthKey,
			tier,
			reward
		});
	}
	return {
		city: {
			...state,
			vip: freshVip(month)
		},
		autoDelivered
	};
}
/** The city's VIP state for the month of `now`; an earlier month's points do not carry over. */
function currentVip(city, now) {
	const month = vipMonthKey(now);
	const vip = city.vip;
	return vip && vip.monthKey >= month ? vip : {
		monthlyPoints: 0,
		monthKey: month,
		claimedThisMonth: [],
		lastRolloverMonth: vip?.lastRolloverMonth
	};
}
/**
* Adds the points of an Eligible_Purchase to the current month (Req 14.1). A purchase that is not eligible leaves the
* city unchanged (Req 14.2). Any ended month is rolled over first. Returns the points added.
*/
function addEligiblePurchasePoints(city, purchaseId, now) {
	const points = eligiblePurchasePoints(purchaseId);
	if (points === void 0) return {
		city,
		autoDelivered: [],
		added: 0
	};
	const rolled = rolloverVipMonth(city, now);
	const vip = rolled.city.vip;
	return {
		city: {
			...rolled.city,
			vip: {
				...vip,
				monthlyPoints: vip.monthlyPoints + points
			}
		},
		autoDelivered: rolled.autoDelivered,
		added: points
	};
}
/** Whether tier `tier` can be claimed with `points` this month and the already claimed tier indices (Req 14.6, 14.7). */
function checkVipTierClaim(points, claimed, tier) {
	if (!Number.isInteger(tier) || tier < 0 || tier >= VIP_MONTHLY_TIERS.length) return {
		ok: false,
		code: "unknown_tier"
	};
	if (claimed.includes(tier)) return {
		ok: false,
		code: "already_claimed"
	};
	if (points < VIP_MONTHLY_TIERS[tier].threshold) return {
		ok: false,
		code: "not_reached"
	};
	return {
		ok: true,
		tier,
		reward: VIP_MONTHLY_TIERS[tier].reward
	};
}
/** Claims a tier of the current month once. A rejected claim returns no city, so balances and points stay unchanged. */
function claimVipTier(city, tier, now, idempotencyKey) {
	const rolled = rolloverVipMonth(city, now);
	const vip = rolled.city.vip;
	const check = checkVipTierClaim(vip.monthlyPoints, vip.claimedThisMonth, tier);
	if (!check.ok) return check;
	return {
		ok: true,
		city: {
			...grant$1(rolled.city, check.reward, now, idempotencyKey ?? `vip-claim:${vip.monthKey}:${tier}`),
			vip: {
				...vip,
				claimedThisMonth: [...vip.claimedThisMonth, tier]
			}
		},
		autoDelivered: rolled.autoDelivered,
		reward: check.reward
	};
}
/** The lowest tier above `points` and the points still needed; undefined at the highest tier (Req 14.9). */
function nextVipTier(points) {
	const tier = VIP_MONTHLY_TIERS.findIndex((t) => points < t.threshold);
	if (tier < 0) return void 0;
	const { threshold, reward } = VIP_MONTHLY_TIERS[tier];
	return {
		tier,
		threshold,
		reward,
		pointsNeeded: threshold - points
	};
}
/** Time until the VIP_Month of `now` ends, in whole days, hours and minutes (Req 14.9). */
function vipTimeRemaining(now) {
	const d = new Date(now);
	const ms = Math.max(0, Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) - now);
	const totalMinutes = Math.floor(ms / 6e4);
	return {
		ms,
		days: Math.floor(totalMinutes / 1440),
		hours: Math.floor(totalMinutes % 1440 / 60),
		minutes: totalMinutes % 60
	};
}
// lib/accounts.ts
/** The mechanics-parity migration steps, in the order they run. */
var MIGRATION_CHAIN_ORDER = [
	"region",
	"train",
	"future_district",
	"vip"
];
/** Audit-remediation steps (task 11.6); they run after the steps above and log only when they change something. */
var AUDIT_MIGRATION_STEPS = [
	"omega_research",
	"time_of_day",
	"manual_production",
	"residential_zones"
];
[...MIGRATION_CHAIN_ORDER, ...AUDIT_MIGRATION_STEPS];
// lib/shared/errorCodes.ts
/**
* Flat string enum of server-originated error codes, shared by the
* Game_Client and Game_Server so the client can switch on `code` without
* parsing free-text messages. Engine-originated errors (e.g.
* `insufficient_input`) flow through the API unchanged and are not listed here
* except where the server also emits them (`storage_full`).
*/
var ERROR_CODES = {
	invalidRequest: "invalid_request",
	invalidUsername: "invalid_username",
	invalidEmail: "invalid_email",
	invalidPassword: "invalid_password",
	invalidCredentials: "invalid_credentials",
	alreadyExists: "already_exists",
	rateLimited: "rate_limited",
	versionConflict: "version_conflict",
	unauthenticated: "unauthenticated",
	forbiddenOrigin: "forbidden_origin",
	cityExists: "city_exists",
	newerVersion: "newer_version",
	invalidSave: "invalid_save",
	selfTrade: "self_trade",
	priceOutOfBand: "price_out_of_band",
	slotsFull: "slots_full",
	clubFull: "club_full",
	invalidName: "invalid_name",
	alreadyInClub: "already_in_club",
	forbidden: "forbidden",
	invalidMessage: "invalid_message",
	notFound: "not_found",
	readOnly: "read_only",
	giftUnavailable: "gift_unavailable",
	limitExceeded: "limit_exceeded",
	storageFull: "storage_full",
	databaseUnavailable: "database_unavailable",
	tradeDepotRequired: "trade_depot_required",
	itemNotTradable: "item_not_tradable",
	openOrderLimit: "open_order_limit_reached",
	insufficientFunds: "insufficient_funds",
	insufficientInput: "insufficient_input",
	listingUnavailable: "listing_unavailable",
	regionCooldown: "region_cooldown",
	regionFull: "region_full"
};
Object.values(ERROR_CODES);
// lib/server/db.ts
/**
* Redis-backed persistence for the Devvit port.
*
* Replaces the former `pg` pool. Data is scoped per app installation by
* Devvit's Redis, so a subreddit is the isolation boundary (there is no
* cross-region "all" scope).
*
* Layout conventions:
*  - Documents:   `doc:{table}:{id}`        -> JSON string
*  - Tables:      `tbl:{table}`             -> HASH, field = row id, value = JSON row
*  - Sorted sets: `z:{name}`                -> leaderboards and capped logs
*  - Keys:        `key:{...}`               -> short-lived values (idempotency, rate limits)
*
* Concurrency: `updateDoc` uses WATCH/MULTI/EXEC for optimistic writes.
* `withTransaction` buffers writes and commits them with MULTI/EXEC.
*/
var db_exports = /* @__PURE__ */ __exportAll({
	docGet: () => docGet,
	docSet: () => docSet,
	tableAll: () => tableAll
});
var injected;
/** Test/local override for the Devvit Redis singleton. */
function setRedisClient(client) {
	injected = client;
}
function devvitSetOptions(seconds) {
	return seconds !== void 0 ? { expiration: new Date(Date.now() + seconds * 1e3) } : void 0;
}
var TXN_READ_ERROR = "reads are not supported inside a Devvit transaction (commands resolve to the client until exec); read via RedisLike before multi()";
function adaptTx(txn) {
	const noRead = () => Promise.reject(/* @__PURE__ */ new Error(TXN_READ_ERROR));
	return {
		multi: () => txn.multi(),
		exec: () => txn.exec(),
		discard: () => txn.discard(),
		get: noRead,
		set: (k, v, o) => txn.set(k, v, devvitSetOptions(o?.expireInSeconds)),
		del: (...k) => txn.del(...k),
		expire: (k, s) => txn.expire(k, s),
		incrBy: noRead,
		hGet: noRead,
		hSet: (k, fv) => txn.hSet(k, fv),
		hGetAll: noRead,
		hDel: (k, f) => txn.hDel(k, f),
		zAdd: (k, ...m) => txn.zAdd(k, ...m),
		zRem: (k, m) => txn.zRem(k, m),
		zRemRangeByRank: (k, s, e) => txn.zRemRangeByRank(k, s, e),
		zRemRangeByScore: (k, min, max) => txn.zRemRangeByScore(k, min, max)
	};
}
function adaptDevvit(r) {
	return {
		get: (k) => r.get(k),
		set: (k, v, o) => r.set(k, v, devvitSetOptions(o?.expireInSeconds)),
		del: (...k) => r.del(...k),
		exists: (...k) => r.exists(...k),
		expire: (k, s) => r.expire(k, s),
		incrBy: (k, v) => r.incrBy(k, v),
		mGet: async (keys) => (await r.mGet(keys)).map((v) => v ?? void 0),
		mSet: (kv) => r.mSet(kv),
		hGet: (k, f) => r.hGet(k, f),
		hSet: (k, fv) => r.hSet(k, fv),
		hGetAll: (k) => r.hGetAll(k),
		hKeys: (k) => r.hKeys(k),
		hDel: (k, f) => r.hDel(k, f),
		zAdd: (k, ...m) => r.zAdd(k, ...m),
		zScore: (k, m) => r.zScore(k, m),
		zRank: (k, m) => r.zRank(k, m),
		zIncrBy: (k, m, v) => r.zIncrBy(k, m, v),
		zRange: (k, s, e, o) => r.zRange(k, s, e, o ? {
			by: o.by ?? "rank",
			reverse: o.reverse,
			limit: o.limit
		} : void 0),
		zRem: (k, m) => r.zRem(k, m),
		zRemRangeByRank: (k, s, e) => r.zRemRangeByRank(k, s, e),
		zRemRangeByScore: (k, min, max) => r.zRemRangeByScore(k, min, max),
		zCard: (k) => r.zCard(k),
		watch: async (...keys) => adaptTx(await r.watch(...keys))
	};
}
var adapted;
function getRedis() {
	if (injected) return injected;
	if (!adapted) adapted = adaptDevvit(redis);
	return adapted;
}
function docKey$1(table, id) {
	return `doc:${table}:${id}`;
}
async function docGet(table, id, r = getRedis()) {
	const raw = await r.get(docKey$1(table, id));
	return raw === void 0 ? void 0 : JSON.parse(raw);
}
async function docSet(table, id, value, r = getRedis()) {
	await r.set(docKey$1(table, id), JSON.stringify(value));
}
function tableRedisKey(table) {
	return `tbl:${table}`;
}
async function tableAll(table, r = getRedis()) {
	const all = await r.hGetAll(tableRedisKey(table));
	return Object.values(all).map((v) => JSON.parse(v));
}
async function tableGet(table, id, r = getRedis()) {
	const raw = await r.hGet(tableRedisKey(table), id);
	return raw === void 0 ? void 0 : JSON.parse(raw);
}
async function tablePut(table, row, r = getRedis()) {
	const id = String(row.id ?? "");
	await r.hSet(tableRedisKey(table), { [id]: JSON.stringify(row) });
}
// lib/server/cities.ts
var cities_exports = /* @__PURE__ */ __exportAll({
	allCityMeta: () => allCityMeta,
	loadCity: () => loadCity
});
setMarketplaceEnabled(true);
/**
* City repository over Redis (Req 8.4, 8.5, 8.6, 8.9, 8.10).
*
* Each City is a JSON document at `doc:city:{accountId}`; a small denormalized
* row in the `citymeta` hash (`tbl:citymeta`, field = accountId) carries the
* repository metadata plus leaderboard/map fields so listings never have to
* read full City states.
*
* Writes are optimistic: `updateCity` only succeeds when the stored `version`
* equals the caller's expected version, and bumps it by exactly 1. Both keys
* are WATCHed so the document and its metadata commit atomically.
*/
/** Highest City Schema_Version this server can read (Req 8.9). */
var MAX_SUPPORTED_SCHEMA_VERSION = Math.max(5, 7);
var META_TABLE = "citymeta";
var metaKey = () => tableRedisKey(META_TABLE);
var cityDocKey = (accountId) => docKey$1("city", accountId);
function toDate(v) {
	if (v == null) return null;
	return v instanceof Date ? v : new Date(v);
}
function metaFromStored(city, username = "") {
	const s = city.state;
	const achievements = s.achievements && typeof s.achievements === "object" ? Object.values(s.achievements).reduce((n, a) => n + (Array.isArray(a?.claimedTiers) ? a.claimedTiers.length : 0), 0) : 0;
	return {
		id: city.id,
		accountId: city.accountId,
		username,
		regionId: city.regionId,
		schemaVersion: city.schemaVersion,
		version: city.version,
		level: Math.floor(Number(s.level ?? 1)),
		population: Math.floor(Number(s.population ?? 0)),
		simoleons: Math.floor(Number(s.simoleons ?? 0)),
		cityCash: Math.floor(Number(s.cityCash ?? 0)),
		buildings: Array.isArray(s.buildings) ? s.buildings.length : 0,
		achievements,
		lastSettledAt: city.lastSettledAt ? city.lastSettledAt.toISOString() : null,
		regionChangedAt: city.regionChangedAt ? city.regionChangedAt.toISOString() : null,
		updatedAt: Date.now()
	};
}
async function metaFor(accountId, r) {
	return tableGet(META_TABLE, accountId, r);
}
function storedFromParts(accountId, state, meta) {
	return {
		id: meta?.id ?? `city-${accountId}`,
		accountId,
		regionId: meta?.regionId ?? null,
		schemaVersion: state.schemaVersion ?? meta?.schemaVersion ?? 0,
		version: meta?.version ?? 0,
		state,
		lastSettledAt: toDate(meta?.lastSettledAt) ?? /* @__PURE__ */ new Date(0),
		regionChangedAt: toDate(meta?.regionChangedAt)
	};
}
/**
* Loads an Account's City. A row whose schema_version exceeds the supported
* maximum is reported as `newer_version` (Req 8.9).
*/
async function loadCity(accountId, _opts = {}) {
	const r = _opts.redis ?? getRedis();
	const raw = await r.get(cityDocKey(accountId));
	if (raw === void 0) return {
		ok: false,
		error: ERROR_CODES.notFound
	};
	const state = JSON.parse(raw);
	const meta = await metaFor(accountId, r);
	if ((state.schemaVersion ?? meta?.schemaVersion ?? 0) > MAX_SUPPORTED_SCHEMA_VERSION) return {
		ok: false,
		error: ERROR_CODES.newerVersion
	};
	return {
		ok: true,
		city: storedFromParts(accountId, state, meta)
	};
}
/** All City metadata rows (for region maps and leaderboard refresh). */
async function allCityMeta(r = getRedis()) {
	const all = await r.hGetAll(metaKey());
	return Object.values(all).map((v) => JSON.parse(v));
}
async function cityMeta(accountId, r = getRedis()) {
	return metaFor(accountId, r);
}
/**
* Creates the Account's City at version 0; returns `city_exists` if one exists.
* Writes the state document and its metadata row in one MULTI.
*/
async function createCity(accountId, state, opts = {}) {
	const r = opts.redis ?? getRedis();
	const key = cityDocKey(accountId);
	const txn = await r.watch(key, metaKey());
	if (await r.get(key) !== void 0) {
		await txn.discard().catch(() => void 0);
		return {
			ok: false,
			error: ERROR_CODES.cityExists
		};
	}
	const regionId = opts.regionId ?? null;
	const now = /* @__PURE__ */ new Date();
	const doc = {
		id: `city-${accountId}`,
		accountId,
		regionId,
		schemaVersion: state.schemaVersion,
		version: 0,
		state,
		lastSettledAt: now,
		regionChangedAt: null
	};
	const meta = metaFromStored(doc, opts.username ?? "");
	await txn.multi();
	await txn.set(key, JSON.stringify(state));
	await txn.hSet(metaKey(), { [accountId]: JSON.stringify(meta) });
	const res = await txn.exec();
	if (res === null || res === void 0) return {
		ok: false,
		error: ERROR_CODES.cityExists
	};
	return {
		ok: true,
		city: doc
	};
}
/** Sets the Region id on a City's metadata row (region lives outside the state document). */
async function setCityRegionId(accountId, regionId, r = getRedis()) {
	const meta = await metaFor(accountId, r);
	if (!meta) return;
	meta.regionId = regionId;
	meta.updatedAt = Date.now();
	await r.hSet(metaKey(), { [accountId]: JSON.stringify(meta) });
}
/**
* Atomic City commit with extra writes. Like `updateCity`, but `extra` runs
* inside the same WATCH/MULTI/EXEC as the state document and metadata row, so
* ledger entries, idempotency records and side tables commit with the City.
* `extra` receives the transaction writer.
*/
async function commitCity(accountId, state, expectedVersion, opts = {}) {
	const r = opts.redis ?? getRedis();
	const key = cityDocKey(accountId);
	for (let attempt = 0; attempt < 5; attempt++) {
		const txn = await r.watch(key, metaKey(), ...opts.watchKeys ?? []);
		if (await r.get(key) === void 0) {
			await txn.discard().catch(() => void 0);
			return {
				ok: false,
				error: ERROR_CODES.notFound
			};
		}
		const meta = await metaFor(accountId, r);
		const currentVersion = meta?.version ?? 0;
		if (currentVersion !== expectedVersion) {
			await txn.discard().catch(() => void 0);
			return {
				ok: false,
				error: ERROR_CODES.versionConflict
			};
		}
		if (opts.guard && !await opts.guard(r)) {
			await txn.discard().catch(() => void 0);
			return {
				ok: false,
				error: ERROR_CODES.versionConflict
			};
		}
		const lastSettledAt = opts.lastSettledAt ?? (meta?.lastSettledAt ? new Date(meta.lastSettledAt) : /* @__PURE__ */ new Date());
		const next = {
			id: meta?.id ?? `city-${accountId}`,
			accountId,
			regionId: meta?.regionId ?? null,
			schemaVersion: state.schemaVersion,
			version: currentVersion + 1,
			state,
			lastSettledAt,
			regionChangedAt: toDate(meta?.regionChangedAt)
		};
		const nextMeta = metaFromStored(next, meta?.username ?? "");
		await txn.multi();
		await txn.set(key, JSON.stringify(state));
		await txn.hSet(metaKey(), { [accountId]: JSON.stringify(nextMeta) });
		if (opts.extra) await opts.extra(txn);
		const res = await txn.exec();
		if (res !== null && res !== void 0) return {
			ok: true,
			city: next
		};
	}
	return {
		ok: false,
		error: ERROR_CODES.versionConflict
	};
}
// lib/server/audit.ts
function auditKey(accountId) {
	return `z:audit:${accountId ?? "_global"}`;
}
async function writeAudit(writer, accountId, eventType, details = {}, now = Date.now()) {
	const key = auditKey(accountId);
	await writer.zAdd(key, {
		member: JSON.stringify({
			accountId,
			eventType,
			details,
			at: now
		}),
		score: now
	});
	await writer.zRemRangeByRank(key, 0, -1001);
}
var RETENTION_SECONDS = Math.ceil(86400) + 3600;
/** Thrown when a key was already used by the same Account for different content (Req 10.8). */
var IdempotencyMismatchError = class extends Error {
	constructor() {
		super("Idempotency key was already used with different request content");
		this.code = "idempotency_key_reuse";
		this.name = "IdempotencyMismatchError";
	}
};
function idemKey(accountId, key) {
	return `idem:${accountId}:${key}`;
}
function canonicalize(value) {
	if (Array.isArray(value)) return value.map(canonicalize);
	if (value && typeof value === "object") {
		const out = {};
		for (const k of Object.keys(value).sort()) {
			const v = value[k];
			if (v !== void 0) out[k] = canonicalize(v);
		}
		return out;
	}
	return value;
}
/** SHA-256 over the key-order-independent JSON of the request body. */
function hashRequest(body) {
	return createHash("sha256").update(JSON.stringify(canonicalize(body) ?? null)).digest("hex");
}
/** Returns the stored record for (account, key), or null when the key was never applied. */
async function findApplied(accountId, key, store = getRedis()) {
	const raw = await store.get(idemKey(accountId, key));
	if (raw === void 0) return null;
	const parsed = JSON.parse(raw);
	return {
		requestHash: parsed.requestHash,
		result: parsed.result,
		appliedAt: parsed.appliedAt
	};
}
/**
* Looks up a key for an incoming request. Returns `null` for a new key, the
* stored record for an identical replay, and throws `IdempotencyMismatchError`
* when the key exists with a different request hash.
*/
async function checkReplay(accountId, key, requestHash, store = getRedis()) {
	const found = await findApplied(accountId, key, store);
	if (!found) return null;
	if (found.requestHash !== requestHash) throw new IdempotencyMismatchError();
	return found;
}
/**
* Records a key as applied. If the key already exists with the same hash, the
* stored result is returned and nothing is overwritten. If it exists with a
* different hash, throws `IdempotencyMismatchError`. Returns the effective
* (stored) result.
*/
async function recordApplied(accountId, key, requestHash, result, store = getRedis()) {
	idemKey(accountId, key);
	const existing = await findApplied(accountId, key, store);
	if (existing) {
		if (existing.requestHash !== requestHash) throw new IdempotencyMismatchError();
		return existing.result;
	}
	return writeApplied(accountId, key, requestHash, result, store);
}
/**
* Write-only variant of `recordApplied` for use inside a commit transaction
* (TxLike). Devvit's transaction client queues every command until EXEC and
* resolves reads to the client itself, so `findApplied` cannot run there —
* callers must have already run `checkReplay` against a RedisLike store.
*/
async function recordAppliedInTxn(accountId, key, requestHash, result, store) {
	return writeApplied(accountId, key, requestHash, result, store);
}
async function writeApplied(accountId, key, requestHash, result, store) {
	const record = {
		requestHash,
		result,
		appliedAt: Date.now()
	};
	await store.set(idemKey(accountId, key), JSON.stringify(record), { expireInSeconds: RETENTION_SECONDS });
	return result;
}
// lib/server/ledger.ts
function snapshot(city) {
	const out = /* @__PURE__ */ new Map();
	out.set("simoleons", Math.round(city.simoleons ?? 0));
	out.set("cityCash", Math.round(city.cityCash ?? 0));
	for (const [k, v] of Object.entries(city.inventory ?? {})) out.set(k, Math.round(v ?? 0));
	for (const [k, v] of Object.entries(city.specialItems ?? {})) out.set(k, Math.round(v ?? 0));
	return out;
}
/** One entry per currency or item whose (integer) quantity changed. Order is deterministic. */
function diffCity(before, after) {
	const b = snapshot(before);
	const a = snapshot(after);
	const keys = [.../* @__PURE__ */ new Set([...b.keys(), ...a.keys()])].sort();
	const drafts = [];
	for (const resource of keys) {
		const prev = b.get(resource) ?? 0;
		const next = a.get(resource) ?? 0;
		if (next !== prev) drafts.push({
			resource,
			delta: next - prev,
			balance: next
		});
	}
	return drafts;
}
function ledgerKey(accountId) {
	return `z:ledger:${accountId}`;
}
/** Appends drafts as ledger entries; returns the number written. */
async function insertLedgerEntries(writer, accountId, cityId, drafts, reason, now = Date.now()) {
	if (drafts.length === 0) return 0;
	const key = ledgerKey(accountId);
	const members = drafts.map((d, i) => ({
		member: JSON.stringify({
			accountId,
			cityId,
			resource: d.resource,
			delta: d.delta,
			balance: d.balance,
			reason,
			at: now + i / 1e3
		}),
		score: now + i / 1e3
	}));
	await writer.zAdd(key, ...members);
	await writer.zRemRangeByRank(key, 0, -2001);
	return drafts.length;
}
/** Convenience: diff and write in one call. */
async function writeLedger(writer, accountId, cityId, before, after, reason, now = Date.now()) {
	const drafts = diffCity(before, after);
	await insertLedgerEntries(writer, accountId, cityId, drafts, reason, now);
	return drafts;
}
// lib/server/store.ts
var storeFail = (error, fields) => ({
	ok: false,
	error,
	...fields ? { fields } : {}
});
/** Maps an Engine rejection to the shared error codes. */
function placementErrorOutcome(error) {
	switch (error.code) {
		case "not_found": return storeFail(ERROR_CODES.notFound, { reason: error.code });
		case "insufficient_funds":
		case "unaffordable":
		case "insufficient_input": return storeFail(ERROR_CODES.insufficientFunds, { reason: error.code });
		case "limit_reached": return storeFail(ERROR_CODES.limitExceeded, { reason: error.code });
		case "storage_full": return storeFail(ERROR_CODES.storageFull, { reason: error.code });
		default: return storeFail(ERROR_CODES.invalidRequest, { reason: error.code });
	}
}
var STORE_LEDGER_TABLE = "store_ledger";
var EXCHANGE_TABLE = "regional_exchanges";
/** Reads today's exchange total for (account, theme) from Redis. */
async function exchangedToday(db, accountId, themeId, now) {
	const raw = await db.hGet(`${EXCHANGE_TABLE}:${utcDay$2(now)}`, `${accountId}:${themeId}`);
	return raw === void 0 ? 0 : Number(raw) || 0;
}
function exchangeField(accountId, themeId) {
	return `${accountId}:${themeId}`;
}
var utcDay$2 = (now) => new Date(now).toISOString().slice(0, 10);
async function writeExchangeRow(db, accountId, themeId, amount, simoleons, now) {
	const key = `${EXCHANGE_TABLE}:${utcDay$2(now)}`;
	const field = exchangeField(accountId, themeId);
	const next = (Number(await db.hGet(key, field) ?? 0) || 0) + amount;
	await db.hSet(key, { [field]: JSON.stringify({
		amount: next,
		simoleonsGranted: simoleons
	}) });
}
/** Store ledger rows as hash fields on `tbl:store_ledger`. */
async function writeStoreRows(db, accountId, rows) {
	if (rows.length === 0) return;
	const id = `${Date.now()}:${Math.random().toString(36).slice(2, 10)}`;
	const row = {
		id,
		accountId,
		...rows[0],
		rows: JSON.stringify(rows)
	};
	await db.hSet(tableRedisKey(STORE_LEDGER_TABLE), { [id]: JSON.stringify(row) });
}
function bodyOf(stored, now, extra = {}) {
	return {
		city: stored.state,
		cityVersion: stored.version,
		serverTime: now,
		...extra
	};
}
/** Shared replay check, version check, City lock and commit for every mutating store operation. */
async function mutateStore(input, step) {
	const clock = input.clock ?? Date.now;
	const r = getRedis();
	for (let attempt = 0; attempt < 4; attempt++) {
		const loaded = await loadCity(input.accountId, { redis: r });
		if (!loaded.ok) return storeFail(loaded.error);
		const kv = r;
		let replay;
		try {
			replay = await checkReplay(input.accountId, input.idempotencyKey, input.requestHash, kv);
		} catch (e) {
			if (e instanceof IdempotencyMismatchError) return storeFail(ERROR_CODES.invalidRequest, { idempotencyKey: "key_reused_with_different_content" });
			throw e;
		}
		if (replay) return {
			ok: true,
			replayed: true,
			body: replay.result
		};
		const now = clock();
		if (loaded.city.version !== input.cityVersion) return {
			ok: false,
			error: ERROR_CODES.versionConflict,
			conflict: bodyOf(loaded.city, now)
		};
		const buffered = new BufferedStepDb(r);
		const result = await step(buffered, loaded.city, now);
		if (!result.ok) return result;
		const done = result;
		let body;
		let stepFailed;
		const committed = await commitCity(input.accountId, done.state, loaded.city.version, {
			redis: r,
			lastSettledAt: new Date(now),
			extra: async (txn) => {
				const writer = txn;
				await writeLedger(writer, input.accountId, loaded.city.id, loaded.city.state, done.state, done.reason, now);
				const drafts = [.../* @__PURE__ */ new Set([...Object.keys(loaded.city.state.regionalCurrency ?? {}), ...Object.keys(done.state.regionalCurrency ?? {})])].sort().flatMap((id) => {
					const before = regionalCurrencyBalance(loaded.city.state, id);
					const after = regionalCurrencyBalance(done.state, id);
					return before === after ? [] : [{
						resource: `regional:${id}`,
						delta: after - before,
						balance: after
					}];
				});
				await insertLedgerEntries(writer, input.accountId, loaded.city.id, drafts, done.reason, now);
				await buffered.flush(writer);
				for (const row of done.storeRows ?? []) await writeStoreRows(writer, input.accountId, [row]);
				if (done.audit) await writeAudit(writer, input.accountId, done.audit.type, done.audit.details, now);
				const storedCity = {
					...loaded.city,
					version: loaded.city.version + 1,
					state: done.state
				};
				body = bodyOf(storedCity, now, done.extra ? await done.extra(storedCity) : {});
				await recordAppliedInTxn(input.accountId, input.idempotencyKey, input.requestHash, body, txn);
			}
		});
		if (committed.ok) return {
			ok: true,
			replayed: false,
			body
		};
		if (committed.error === ERROR_CODES.versionConflict) continue;
		stepFailed = storeFail(committed.error);
		return stepFailed;
	}
	const loaded = await loadCity(input.accountId, { redis: r });
	if (!loaded.ok) return storeFail(loaded.error);
	return {
		ok: false,
		error: ERROR_CODES.versionConflict,
		conflict: bodyOf(loaded.city, clock())
	};
}
/**
* Buffered writer for store steps: reads pass through to Redis; writes are
* recorded and flushed inside the City commit transaction.
*/
var BufferedStepDb = class {
	constructor(r) {
		this.r = r;
		this.ops = [];
		this.pendingExchange = [];
		this.redis = this.r;
	}
	get(key) {
		return this.r.get(key);
	}
	incrBy(key, value) {
		return this.r.incrBy(key, value);
	}
	hGet(key, field) {
		return this.r.hGet(key, field);
	}
	hGetAll(key) {
		return this.r.hGetAll(key);
	}
	set(key, value, options) {
		this.ops.push((w) => w.set(key, value, options).then(() => void 0));
		return Promise.resolve();
	}
	del(...keys) {
		this.ops.push((w) => w.del(...keys).then(() => void 0));
		return Promise.resolve();
	}
	expire(key, seconds) {
		this.ops.push((w) => w.expire(key, seconds).then(() => void 0));
		return Promise.resolve();
	}
	hSet(key, fieldValues) {
		if (key.startsWith(`${EXCHANGE_TABLE}:`)) {
			this.ops.push((w) => w.hSet(key, fieldValues).then(() => void 0));
			return Promise.resolve();
		}
		this.ops.push((w) => w.hSet(key, fieldValues).then(() => void 0));
		return Promise.resolve();
	}
	hDel(key, fields) {
		this.ops.push((w) => w.hDel(key, fields).then(() => void 0));
		return Promise.resolve(0);
	}
	zAdd(key, ...members) {
		this.ops.push((w) => w.zAdd(key, ...members).then(() => void 0));
		return Promise.resolve();
	}
	zRem(key, members) {
		this.ops.push((w) => w.zRem(key, members).then(() => void 0));
		return Promise.resolve(0);
	}
	zRemRangeByRank(key, start, stop) {
		this.ops.push((w) => w.zRemRangeByRank(key, start, stop).then(() => void 0));
		return Promise.resolve(0);
	}
	zRemRangeByScore(key, min, max) {
		this.ops.push((w) => w.zRemRangeByScore(key, min, max).then(() => void 0));
		return Promise.resolve(0);
	}
	async flush(w) {
		for (const op of this.ops) await op(w);
		this.ops = [];
	}
};
/** Catalogue, balances and exchange limits (Req 17.1, 17.7, 17.8). */
async function getStore(accountId, clock = Date.now) {
	const r = getRedis();
	const loaded = await loadCity(accountId, { redis: r });
	if (!loaded.ok) return storeFail(loaded.error);
	const now = clock();
	const city = loaded.city.state;
	const regions = await Promise.all(ALL_REGION_DEFS.map(async (region) => ({
		regionId: region.id,
		currency: region.regionalCurrency.name,
		balance: regionalCurrencyBalance(city, region.id),
		remainingToday: exchangeRemainingToday(await exchangedToday(r, accountId, region.id, now))
	})));
	return {
		ok: true,
		replayed: false,
		body: bodyOf(loaded.city, now, {
			simulated: true,
			items: STORE_ITEMS.map((i) => ({
				...i,
				simulated: true,
				priceResource: storePrice(i).resource
			})),
			exchange: {
				simoleonsPerUnit: REGIONAL_EXCHANGE.simoleonsPerUnit,
				dailyLimit: REGIONAL_EXCHANGE.dailyLimit,
				regions
			},
			storage: {
				used: city.storageExpansionsUsed ?? 0,
				maxUses: STORAGE_EXPANSION.maxUses,
				amountPerUse: STORAGE_EXPANSION.amountPerUse,
				capacity: storageCapacity(city)
			},
			specialItems: city.specialItems
		})
	};
}
/** Simulated purchase of a store item: price and grant commit together, with ledger rows (Req 17.3, 17.4). */
function purchaseItem(input) {
	return mutateStore(input, async (_db, stored, now) => {
		const item = STORE_ITEMS.find((i) => i.id === input.itemId);
		if (!item) return storeFail(ERROR_CODES.notFound, { itemId: "unknown_item" });
		if (item.passTrack) return storeFail(ERROR_CODES.invalidRequest, { itemId: "use_mayors_pass_purchase" });
		const r = purchaseStoreItem(stored.state, item.id, now, input.idempotencyKey);
		if (!r.ok) return placementErrorOutcome(r.error);
		const price = storePrice(item);
		return {
			ok: true,
			state: addEligiblePurchasePoints(r.state, item.id, now).city,
			reason: `store_purchase:${item.id}`,
			lines: r.lines,
			storeRows: [{
				itemId: item.id,
				currency: price.resource,
				amount: price.amount
			}],
			audit: {
				type: "store_purchase",
				details: {
					itemId: item.id,
					price
				}
			},
			extra: () => ({ itemId: item.id })
		};
	});
}
/** Exchanges Regional_Currency of one region for Simoleons within the daily limit (Req 17.8). */
function exchangeCurrency(input) {
	return mutateStore(input, async (db, stored, now) => {
		const used = await exchangedToday(db, input.accountId, input.regionId, now);
		const r = exchangeRegionalCurrency(stored.state, input.regionId, input.amount, used, now, input.idempotencyKey);
		if (!r.ok) return placementErrorOutcome(r.error);
		await writeExchangeRow(db, input.accountId, input.regionId, input.amount, r.simoleonsGranted, now);
		return {
			ok: true,
			state: r.state,
			reason: `regional_exchange:${input.regionId}`,
			lines: r.lines,
			audit: {
				type: "regional_exchange",
				details: {
					regionId: input.regionId,
					amount: input.amount,
					simoleons: r.simoleonsGranted
				}
			},
			extra: () => ({
				regionId: input.regionId,
				simoleonsGranted: r.simoleonsGranted,
				remainingToday: exchangeRemainingToday(used + input.amount)
			})
		};
	});
}
/** Spends one key for a reward from its tier table; without a key nothing changes (Req 16.2, 16.3). */
function openKey(input) {
	return mutateStore(input, async (_db, stored, now) => {
		const r = spendKey(stored.state, input.tier, `${input.accountId}:${input.idempotencyKey}`, now, input.idempotencyKey);
		if (!r.ok) return placementErrorOutcome(r.error);
		return {
			ok: true,
			state: r.state,
			reason: `keyed_reward:${input.tier}`,
			lines: r.lines,
			audit: {
				type: "keyed_reward",
				details: {
					tier: input.tier,
					rewardId: r.reward.id
				}
			},
			extra: () => ({
				reward: r.reward,
				keyName: SPECIAL_ITEMS[input.tier].name
			})
		};
	});
}
/** Uses one Storage_Expansion_Item (Req 16.5, 16.6). */
function expandStorage(input) {
	return mutateStore(input, async (_db, stored, now) => {
		const r = useStorageExpansion(stored.state, now, input.idempotencyKey);
		if (!r.ok) return placementErrorOutcome(r.error);
		return {
			ok: true,
			state: r.state,
			reason: "storage_expansion",
			lines: r.lines,
			audit: {
				type: "storage_expansion",
				details: { capacityAdded: r.capacityAdded }
			},
			extra: () => ({
				capacityAdded: r.capacityAdded,
				capacity: storageCapacity(r.state)
			})
		};
	});
}
/** Uses one Land_Expansion_Item on a Plot adjacent to unlocked land (Req 16.7, 16.8). */
function expandLand(input) {
	return mutateStore(input, async (_db, stored, now) => {
		const r = useLandExpansion(stored.state, input.plotId, now, input.idempotencyKey);
		if (!r.ok) return placementErrorOutcome(r.error);
		return {
			ok: true,
			state: r.state,
			reason: `land_expansion:${input.plotId}`,
			lines: r.lines,
			audit: {
				type: "land_expansion",
				details: { plotId: input.plotId }
			},
			extra: () => ({ plotId: input.plotId })
		};
	});
}
// lib/server/airport.ts
/** Airport orchestration (Req 15.14). Airport state lives in the City JSON. */
var view = (city) => ({
	airport: airportStateOf(city),
	destinations: AIRLINE_DESTINATIONS,
	config: {
		cost: AIRPORT_COST,
		buildSeconds: AIRPORT_BUILD_SECONDS,
		skipPriceSimCash: 100,
		unlockPopulation: AIRPORT_UNLOCK_POPULATION
	}
});
function airportMutation(input, reason, audit, apply) {
	return mutateStore(input, async (_db, stored, now) => {
		const r = apply(stored.state, now);
		if (!r.ok) return placementErrorOutcome(r.error);
		return {
			ok: true,
			state: r.state,
			reason,
			lines: [],
			audit: {
				type: reason.split(":")[0],
				details: audit
			},
			extra: () => view(r.state)
		};
	});
}
async function getAirport(accountId, clock = Date.now) {
	const loaded = await loadCity(accountId, { redis: getRedis() });
	if (!loaded.ok) return storeFail(loaded.error);
	return {
		ok: true,
		replayed: false,
		body: {
			city: loaded.city.state,
			cityVersion: loaded.city.version,
			serverTime: clock(),
			...view(loaded.city.state)
		}
	};
}
function buildAirport(input) {
	return airportMutation(input, "airport_build", {}, (city, now) => startAirportBuild(city, now, input.idempotencyKey));
}
function skipAirportTimer(input) {
	return airportMutation(input, "airport_skip", {}, (city, now) => skipAirportBuild(city, now, input.idempotencyKey));
}
function dispatchPlane(input) {
	return airportMutation(input, `airport_dispatch:${input.planeId}`, {
		planeId: input.planeId,
		destinationId: input.destinationId
	}, (city, now) => dispatchCargoPlane(city, input.planeId, input.destinationId, now, input.idempotencyKey));
}
function claimPlaneReward(input) {
	return airportMutation(input, `airport_claim:${input.planeId}`, { planeId: input.planeId }, (city, now) => claimCargoPlaneReward(city, input.planeId, now, input.idempotencyKey));
}
// lib/server/rateLimit.ts
/**
* Fixed-window rate limiting backed by Redis counters.
* Each window is a key `rl:{bucket}:{windowStart}` with an expiry; INCR is
* atomic so concurrent requests are counted correctly.
*/
var ACCOUNT_ACTION_LIMIT = {
	limit: 120,
	windowSeconds: 60
};
/**
* Atomically increments the counter for `bucket` in the current window and
* reports whether the request is allowed. Rejected requests are also counted,
* which is harmless because the window expires on its own.
*/
async function checkAndIncrement(bucket, limit, windowSeconds, r = getRedis()) {
	const nowSeconds = Math.floor(Date.now() / 1e3);
	const windowStart = Math.floor(nowSeconds / windowSeconds) * windowSeconds;
	const key = `rl:${bucket}:${windowStart}`;
	const count = await r.incrBy(key, 1);
	await r.expire(key, windowSeconds * 2);
	const remaining = windowStart + windowSeconds - nowSeconds;
	return {
		allowed: count <= limit,
		count,
		retryAfterSeconds: clampRetryAfter(remaining, windowSeconds)
	};
}
function clampRetryAfter(remainingSeconds, windowSeconds) {
	return Math.min(Math.max(Math.ceil(Number.isFinite(remainingSeconds) ? remainingSeconds : windowSeconds), 1), windowSeconds);
}
// lib/server/http.ts
/**
* HTTP middleware helpers for Route Handlers (Req 7.1-7.7, 32.4).
*
* Every response is `{ ok: true, ... }` or
* `{ ok: false, error: ErrorCode, fields?: Record<string, string> }`.
*/
var MAX_BODY_BYTES = 262144;
function okResponse(body, init) {
	return Response.json({
		ok: true,
		...body
	}, init);
}
function errorResponse(status, error, fields, headers) {
	const body = fields && Object.keys(fields).length > 0 ? {
		ok: false,
		error,
		fields
	} : {
		ok: false,
		error
	};
	return Response.json(body, {
		status,
		headers
	});
}
/**
* Writes one structured log line for a rejected Action or failed
* authentication attempt (Req 32.4). Logs only the request id, the account id
* (empty when unknown) and the result code; never bodies, passwords or tokens
* (Req 7.9).
*/
function logRejection(requestId, accountId, resultCode) {
	console.warn(JSON.stringify({
		event: "rejection",
		requestId,
		accountId: accountId ?? "",
		resultCode,
		ts: (/* @__PURE__ */ new Date()).toISOString()
	}));
}
function reject$1(ctx, status, error, fields, headers) {
	logRejection(ctx.requestId, ctx.accountId, error);
	return errorResponse(status, error, fields, headers);
}
function newContext(req) {
	const incoming = req.headers.get("x-request-id");
	return {
		requestId: incoming && /^[A-Za-z0-9._-]{1,64}$/.test(incoming) ? incoming : randomUUID(),
		accountId: ""
	};
}
/**
* Next.js calls a Route Handler as `(request, { params })`. Internal callers
* (the wrappers below and the tests) call it as `(request, ctx?, route?)`.
* This resolves either shape to `[ctx, ...handlerArgs]`.
*/
function resolveCall(req, second, rest) {
	if (isRequestContext(second)) return [second, rest];
	const args = second === void 0 ? rest : [second, ...rest.slice(1)];
	return [newContext(req), args];
}
function isRequestContext(v) {
	return typeof v === "object" && v !== null && typeof v.requestId === "string";
}
var BodyTooLargeError = class extends Error {
	constructor() {
		super("request body too large");
		this.name = "BodyTooLargeError";
	}
};
/**
* Reads the raw body, rejecting with BodyTooLargeError as soon as it exceeds
* `maxBytes`. The Content-Length header is checked first so oversized bodies
* are refused before any bytes are read or parsed (Req 7.3).
*/
async function readBodyLimited(req, maxBytes = MAX_BODY_BYTES) {
	const declared = req.headers.get("content-length");
	if (declared !== null) {
		const n = Number(declared);
		if (Number.isFinite(n) && n > maxBytes) throw new BodyTooLargeError();
	}
	if (!req.body) return "";
	const reader = req.body.getReader();
	const chunks = [];
	let total = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		total += value.byteLength;
		if (total > maxBytes) {
			await reader.cancel().catch(() => void 0);
			throw new BodyTooLargeError();
		}
		chunks.push(value);
	}
	const buf = new Uint8Array(total);
	let off = 0;
	for (const c of chunks) {
		buf.set(c, off);
		off += c.byteLength;
	}
	return new TextDecoder().decode(buf);
}
/** Maps a Zod error to `{ "a.b.0": "message" }` listing every failing field. */
function zodFields(error) {
	const fields = {};
	for (const issue of error.issues) {
		const key = issue.path.length > 0 ? issue.path.map(String).join(".") : "_body";
		if (!(key in fields)) fields[key] = issue.message;
	}
	return fields;
}
/**
* Enforces the 256 KiB limit (413), parses JSON and validates it against
* `schema` before the handler runs, so no state is read or changed for
* invalid requests (Req 7.1, 7.2, 7.3).
*/
function withValidation(schema, handler) {
	return async (req, second) => {
		const [ctx] = resolveCall(req, second, []);
		let text;
		try {
			text = await readBodyLimited(req);
		} catch (e) {
			if (e instanceof BodyTooLargeError) return reject$1(ctx, 413, ERROR_CODES.invalidRequest, { _body: "too_large" });
			return reject$1(ctx, 400, ERROR_CODES.invalidRequest, { _body: "unreadable" });
		}
		let json;
		try {
			json = text.length === 0 ? {} : JSON.parse(text);
		} catch {
			return reject$1(ctx, 400, ERROR_CODES.invalidRequest, { _body: "invalid_json" });
		}
		const parsed = schema.safeParse(json);
		if (!parsed.success) return reject$1(ctx, 400, ERROR_CODES.invalidRequest, zodFields(parsed.error));
		return handler(req, parsed.data, ctx);
	};
}
function tooMany(ctx, retryAfter) {
	return reject$1(ctx, 429, ERROR_CODES.rateLimited, void 0, { "Retry-After": String(retryAfter) });
}
var devvitVerifier = async () => {
	try {
		const userId = context.userId;
		return userId ? { accountId: userId } : null;
	} catch {
		return null;
	}
};
var sessionVerifier = devvitVerifier;
function setSessionVerifier(fn) {
	sessionVerifier = fn;
}
/**
* Requires a valid Session (401 `unauthenticated` otherwise) and applies the
* per-Account limit of 120 requests per 60 s (Req 7.6, 6.9).
*/
function withAuth(handler, opts = {}) {
	const limit = opts.limit ?? ACCOUNT_ACTION_LIMIT.limit;
	const windowSeconds = opts.windowSeconds ?? ACCOUNT_ACTION_LIMIT.windowSeconds;
	return async (req, second, ...restIn) => {
		const [ctx, rest] = resolveCall(req, second, restIn);
		const session = await sessionVerifier(req);
		if (!session) return reject$1(ctx, 401, ERROR_CODES.unauthenticated);
		ctx.accountId = session.accountId;
		const r = await checkAndIncrement(`acct:${session.accountId}`, limit, windowSeconds);
		if (!r.allowed) return tooMany(ctx, r.retryAfterSeconds);
		return handler(req, ctx, ...rest);
	};
}
// lib/server/auth.ts
/** Reddit user id for the current request, or null when logged out. */
function currentUserId() {
	try {
		return context.userId ?? null;
	} catch {
		return null;
	}
}
function currentUsername() {
	try {
		return context.username ?? null;
	} catch {
		return null;
	}
}
/** Session-equivalent for the existing `withAuth` wrapper. */
async function devvitSessionVerifier() {
	const userId = currentUserId();
	return userId ? { accountId: userId } : null;
}
/**
* CSRF / Origin check. Devvit Web views are served by Reddit and call the
* server same-origin with `fetch()`, so cross-site form posts cannot reach
* the API; every state-changing request is accepted.
*/
function checkCsrf(_req, _opts = {}) {
	return true;
}
// lib/server/availability.ts
/**
* Degraded Database availability handling (Req 32.6, 32.7).
*
* Handlers wrapped in `withDatabaseGuard` answer 503 `database_unavailable`
* within 5 seconds when the Database cannot be reached, without partial work,
* and write a structured log entry.
*/
var DB_RESPONSE_DEADLINE_MS = 5e3;
var HEALTH_TIMEOUT_MS = 2e3;
var DatabaseTimeoutError = class extends Error {
	constructor(ms) {
		super(`database operation exceeded ${ms} ms`);
		this.name = "DatabaseTimeoutError";
	}
};
var CONNECTION_ERROR_CODES = /* @__PURE__ */ new Set([
	"ECONNREFUSED",
	"ECONNRESET",
	"ETIMEDOUT",
	"ENOTFOUND",
	"EAI_AGAIN",
	"EHOSTUNREACH",
	"ENETUNREACH",
	"EPIPE",
	"57P01",
	"57P02",
	"57P03",
	"08000",
	"08001",
	"08003",
	"08004",
	"08006"
]);
/** True for errors meaning the Database cannot be reached or did not respond in time. */
function isDatabaseUnavailable(err) {
	if (err instanceof DatabaseTimeoutError) return true;
	if (typeof err !== "object" || err === null) return false;
	const e = err;
	if (typeof e.code === "string" && CONNECTION_ERROR_CODES.has(e.code)) return true;
	if (Array.isArray(e.errors) && e.errors.length > 0 && e.errors.every(isDatabaseUnavailable)) return true;
	const msg = typeof e.message === "string" ? e.message : "";
	return /timeout exceeded when trying to connect|connection terminated|Connection terminated|ECONNREFUSED/i.test(msg);
}
/** Rejects with DatabaseTimeoutError if `promise` does not settle within `ms`. */
function withTimeout(promise, ms) {
	let timer;
	const timeout = new Promise((_, reject) => {
		timer = setTimeout(() => reject(new DatabaseTimeoutError(ms)), ms);
	});
	return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}
/** Logs a structured entry for an unavailable Database (Req 32.7). No request bodies or secrets. */
function logDatabaseUnavailable(requestId, err) {
	console.error(JSON.stringify({
		event: "database_unavailable",
		requestId,
		reason: err instanceof Error ? err.name : "unknown",
		code: err?.code ?? "",
		ts: (/* @__PURE__ */ new Date()).toISOString()
	}));
}
function databaseUnavailableResponse(ctx, err) {
	logDatabaseUnavailable(ctx.requestId, err);
	return errorResponse(503, ERROR_CODES.databaseUnavailable, void 0, { "Retry-After": "5" });
}
/**
* Wraps a Route Handler. The handler is raced against a 5 s deadline; a
* connection error or the deadline yields 503 `database_unavailable`.
* Other errors are rethrown unchanged.
*/
function withDatabaseGuard(handler, deadlineMs = DB_RESPONSE_DEADLINE_MS) {
	return async (req, second, ...restIn) => {
		const [ctx, rest] = resolveCall(req, second, restIn);
		try {
			return await withTimeout(Promise.resolve(handler(req, ctx, ...rest)), deadlineMs);
		} catch (err) {
			if (isDatabaseUnavailable(err)) return databaseUnavailableResponse(ctx, err);
			throw err;
		}
	};
}
// lib/server/storeHttp.ts
/** Maps a store or Mayor's Pass outcome to an HTTP response. */
function storeOutcomeResponse(r, requestId, accountId) {
	if (r.ok) return okResponse(r.body, { headers: { "Cache-Control": "no-store" } });
	logRejection(requestId, accountId, r.error);
	if (r.error === ERROR_CODES.versionConflict && r.conflict) return Response.json({
		ok: false,
		error: r.error,
		...r.conflict
	}, { status: 409 });
	return errorResponse(r.error === ERROR_CODES.notFound ? 404 : r.error === ERROR_CODES.versionConflict ? 409 : 400, r.error, r.fields);
}
/** Fields every mutating store route accepts (Req 10 idempotency, Req 8.5 versioning). */
var mutationFields = {
	cityVersion: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
	idempotencyKey: z.string().regex(/^[A-Za-z0-9._:-]{8,128}$/)
};
/** Builds a guarded, CSRF-checked, validated POST handler for a store operation. */
function storePost(schema, op, run) {
	return withDatabaseGuard(withAuth(async (req, ctx) => {
		if (!checkCsrf(req)) {
			logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin);
			return errorResponse(403, ERROR_CODES.forbiddenOrigin);
		}
		return withValidation(schema, async (_req, body) => {
			try {
				const { cityVersion, idempotencyKey, ...rest } = body;
				return storeOutcomeResponse(await run({
					accountId: ctx.accountId,
					cityVersion,
					idempotencyKey,
					requestHash: hashRequest({
						op,
						...rest
					})
				}, body), ctx.requestId, ctx.accountId);
			} catch (err) {
				if (isDatabaseUnavailable(err)) throw err;
				logRejection(ctx.requestId, ctx.accountId, `${op}_not_applied`);
				return errorResponse(503, ERROR_CODES.databaseUnavailable);
			}
		})(req, ctx);
	}));
}
/** Builds a guarded GET handler. */
function storeGet(run) {
	return withDatabaseGuard(withAuth(async (_req, ctx) => storeOutcomeResponse(await run(ctx.accountId), ctx.requestId, ctx.accountId)));
}
// app/api/airport/build/route.ts
var route_exports$78 = /* @__PURE__ */ __exportAll({
	POST: () => POST$52,
	dynamic: () => dynamic$78,
	runtime: () => runtime$76
});
var runtime$76 = "nodejs";
var dynamic$78 = "force-dynamic";
/** POST /api/airport/build: pays the cost and starts the build timer (Req 15.3, 19.3). */
var POST$52 = storePost(z.object({ ...mutationFields }).strict(), "airport_build", (base) => buildAirport(base));
// app/api/airport/claim/route.ts
var route_exports$77 = /* @__PURE__ */ __exportAll({
	POST: () => POST$51,
	dynamic: () => dynamic$77,
	runtime: () => runtime$75
});
var runtime$75 = "nodejs";
var dynamic$77 = "force-dynamic";
/** POST /api/airport/claim: grants a finished dispatch's reward once (Req 15.9 to 15.11, 19.4). */
var POST$51 = storePost(z.object({
	...mutationFields,
	planeId: z.string().min(1).max(64)
}).strict(), "airport_claim", (base, b) => claimPlaneReward({
	...base,
	planeId: b.planeId
}));
// app/api/airport/dispatch/route.ts
var route_exports$76 = /* @__PURE__ */ __exportAll({
	POST: () => POST$50,
	dynamic: () => dynamic$76,
	runtime: () => runtime$74
});
var runtime$74 = "nodejs";
var dynamic$76 = "force-dynamic";
/** POST /api/airport/dispatch: sends a plane to an Airline_Destination (Req 15.6 to 15.8, 19.4). */
var POST$50 = storePost(z.object({
	...mutationFields,
	planeId: z.string().min(1).max(64),
	destinationId: z.string().min(1).max(64)
}).strict(), "airport_dispatch", (base, b) => dispatchPlane({
	...base,
	planeId: b.planeId,
	destinationId: b.destinationId
}));
// app/api/airport/route.ts
var route_exports$75 = /* @__PURE__ */ __exportAll({
	GET: () => GET$36,
	dynamic: () => dynamic$75,
	runtime: () => runtime$73
});
var runtime$73 = "nodejs";
var dynamic$75 = "force-dynamic";
/** GET /api/airport: Airport state, plane timers and destinations (Req 15.14, 19.2). */
var GET$36 = storeGet((accountId) => getAirport(accountId));
// app/api/airport/skip/route.ts
var route_exports$74 = /* @__PURE__ */ __exportAll({
	POST: () => POST$49,
	dynamic: () => dynamic$74,
	runtime: () => runtime$72
});
var runtime$72 = "nodejs";
var dynamic$74 = "force-dynamic";
/** POST /api/airport/skip: pays SimCash to finish the build (Req 15.4, 19.3). */
var POST$49 = storePost(z.object({ ...mutationFields }).strict(), "airport_skip", (base) => skipAirportTimer(base));
// lib/game/shipments.ts
function hashString$3(text) {
	let h = 0x811c9dc5;
	for (let i = 0; i < text.length; i++) {
		h ^= text.charCodeAt(i);
		h = Math.imul(h, 16777619);
	}
	return h >>> 0;
}
/** mulberry32 seeded from a string. */
function rngFor$4(seed) {
	let a = hashString$3(seed);
	return () => {
		a = a + 0x6d2b79f5 | 0;
		let t = Math.imul(a ^ a >>> 15, 1 | a);
		t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
		return ((t ^ t >>> 14) >>> 0) / 4294967296;
	};
}
function randInt$2(rng, min, max) {
	return min + Math.floor(rng() * (max - min + 1));
}
/** Storable items available at `level` (added items unlock at their level). */
function itemPool$1(level) {
	const locked = new Set(ADDED_ITEMS.filter((i) => i.unlockLevel > level).map((i) => i.id));
	return STORABLE_IDS.filter((id) => !locked.has(id));
}
function referenceValue(items) {
	let total = 0;
	for (const [id, qty] of Object.entries(items)) total += (SIMULATED_SIMULATED_RESOURCE_REFERENCE_PRICES[id] ?? 1) * (qty ?? 0);
	return total;
}
function pickItems(rng, level, minItems, maxItems, baseMaxQty, levelsPerQty, maxQtyCap, poolOverride) {
	const pool = poolOverride ? [...poolOverride] : itemPool$1(Math.max(1, Math.floor(level)));
	const count = Math.min(randInt$2(rng, minItems, maxItems), pool.length);
	const maxQty = Math.min(maxQtyCap, baseMaxQty + Math.floor(Math.max(0, level) / levelsPerQty));
	const items = {};
	for (let i = 0; i < count; i++) {
		const at = Math.floor(rng() * pool.length);
		const [id] = pool.splice(at, 1);
		items[id] = randInt$2(rng, 1, maxQty);
	}
	return items;
}
/** Generation time slot containing Server_Time `at`. */
function dealSlot(at) {
	return Math.floor(at / CITIZEN_DEALS.slotMs);
}
/**
* DEVELOPMENT-ONLY simulation fixture for Citizen Deal rewards.
* The real reward-generation algorithm is UNKNOWN (data pack
* buildit-cityhall-citizendeals-reference-2026-11-29): there is no supported
* value × multiplier rule, and depot max prices must NOT be substituted.
* This fixture only keeps the deal loop playable until enough in-game
* captures (citizen_deal_capture_template.csv) establish a repeatable rule.
* Marked `approximation` — never treat its output as measured/verified.
*/
var DEVELOPMENT_ONLY_CITIZEN_DEAL_REWARD_FIXTURE = {
	mode: "development_simulation",
	provenance: "approximation",
	authoritative: false,
	id: "dev-citizen-deal-reward-v1",
	/** Fraction of the items' simulated market reference value paid as Simoleons. */
	fractionOfReferenceValue: 1
};
/** Region currency context for a satellite City (capital deals pay Simoleons). */
function dealCurrencyFor(city) {
	const region = OFFICIAL_REGIONS.find((r) => r.id === city.satelliteTheme);
	return region ? {
		currency: "regional_simoleons",
		regionalCurrencyId: region.currency.id
	} : {
		currency: "simoleons",
		regionalCurrencyId: null
	};
}
/** True outside production builds; deal reward fixtures are development-only until measured. */
function citizenDealFixturesEnabled() {
	return process.env.NODE_ENV !== "production";
}
/** The Citizen_Deals offered in generation slot `slot`. Pure. */
function generateDeals(accountId, level, slot, region) {
	const pay = region ?? {
		currency: "simoleons",
		regionalCurrencyId: null
	};
	const isRegional = pay.currency === "regional_simoleons";
	const dealCount = isRegional ? 1 : CITIZEN_DEALS.perSlot;
	const deals = [];
	for (let index = 0; index < dealCount; index++) {
		const items = pickItems(rngFor$4(`deal|${accountId}|${level}|${slot}|${index}`), level, CITIZEN_DEALS.minItems, CITIZEN_DEALS.maxItems, CITIZEN_DEALS.baseMaxQty, CITIZEN_DEALS.levelsPerQty, CITIZEN_DEALS.maxQtyCap, isRegional ? pay.heldItemIds : void 0);
		if (isRegional && Object.keys(items).length === 0) break;
		const value = referenceValue(items);
		const offeredAmount = citizenDealFixturesEnabled() ? Math.max(1, Math.floor(value * DEVELOPMENT_ONLY_CITIZEN_DEAL_REWARD_FIXTURE.fractionOfReferenceValue)) : void 0;
		const qty = Object.values(items).reduce((a, b) => a + (b ?? 0), 0);
		deals.push({
			id: `deal-${slot}-${index}`,
			index,
			slot,
			items,
			reward: {
				simoleons: offeredAmount ?? 0,
				xp: Math.max(1, Math.floor(value * CITIZEN_DEALS.xpPerValue))
			},
			expiresAt: (slot + 1) * CITIZEN_DEALS.slotMs,
			itemId: Object.keys(items)[0],
			quantity: qty,
			currency: pay.currency,
			offeredAmount,
			regionalCurrencyId: pay.regionalCurrencyId,
			status: "pending",
			createdAt: slot * CITIZEN_DEALS.slotMs,
			acceptedAt: null,
			declinedAt: null,
			generationProvenance: "test_fixture",
			rewardFixtureId: DEVELOPMENT_ONLY_CITIZEN_DEAL_REWARD_FIXTURE.id
		});
	}
	return deals;
}
/** Offers the Citizen_Deals of the current slot; a new slot replaces the previous deals. */
function refreshDeals(city, now) {
	const slot = dealSlot(now);
	if (city.citizenDealsSlot === slot && city.citizenDeals) return city;
	if (Object.values(city.epicProjects ?? {}).some((p) => p.startedAt != null && p.completedAt == null)) return city;
	const currency = dealCurrencyFor(city);
	const heldItemIds = Object.keys(city.inventory).filter((id) => (city.inventory[id] ?? 0) > 0);
	return {
		...city,
		citizenDealsSlot: slot,
		citizenDeals: generateDeals(city.id, city.level, slot, {
			...currency,
			heldItemIds
		})
	};
}
function fail$19(code, message, missingInputs) {
	return {
		ok: false,
		error: missingInputs ? {
			code,
			message,
			missingInputs
		} : {
			code,
			message
		}
	};
}
function missingOf(city, items) {
	const missing = {};
	for (const [id, qty] of Object.entries(items)) {
		const held = city.inventory[id] ?? 0;
		if (held < (qty ?? 0)) missing[id] = (qty ?? 0) - held;
	}
	return missing;
}
function consume(city, items) {
	const inventory = { ...city.inventory };
	for (const [id, qty] of Object.entries(items)) inventory[id] = (inventory[id] ?? 0) - (qty ?? 0);
	return {
		...city,
		inventory
	};
}
function grant(city, reward, reason, now, key) {
	let state = addCurrency(city, "simoleons", reward.simoleons, reason, now, key, "currency_award").state;
	if (reward.cityCash) state = addCurrency(state, "cityCash", reward.cityCash, reason, now, key, "currency_award").state;
	if (reward.xp) state = gainXp(state, reward.xp, now).state;
	return state;
}
/** Refreshes the Citizen_Deals of a settled City (idempotent). */
function refreshCargoAndDeals(city, now = Date.now(), idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate) return duplicate;
	return {
		ok: true,
		state: withIdempotencyKey(refreshDeals(city, now), idempotencyKey)
	};
}
function completeCitizenDeal(city, dealId, now = Date.now(), idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate) return duplicate;
	const stored = city.citizenDeals?.find((d) => d.id === dealId);
	if (stored && !stored.completed && stored.status !== "declined" && stored.expiresAt <= now) return fail$19("expired", "That deal has expired.");
	const refreshed = refreshDeals(city, now);
	const deal = refreshed.citizenDeals?.find((d) => d.id === dealId);
	if (!deal) return fail$19("not_found", "Deal not found.");
	if (deal.completed || deal.status === "accepted" || deal.status === "declined") return fail$19("already_settled", "That deal is already completed.");
	if (deal.status === "expired" || deal.expiresAt <= now) return fail$19("expired", "That deal has expired.");
	const missing = missingOf(refreshed, deal.items);
	if (Object.keys(missing).length > 0) return fail$19("insufficient_input", "Not enough items for this deal.", missing);
	let state = consume(refreshed, deal.items);
	const regional = deal.currency === "regional_simoleons" && deal.regionalCurrencyId;
	const payout = regional ? {
		...deal.reward,
		simoleons: 0
	} : deal.reward;
	state = grant(state, payout, "Citizen deal reward", now, idempotencyKey);
	if (regional) {
		const key = deal.regionalCurrencyId;
		const amount = deal.offeredAmount ?? deal.reward.simoleons;
		state = {
			...state,
			regionalCurrency: {
				...state.regionalCurrency ?? {},
				[key]: (state.regionalCurrency?.[key] ?? 0) + amount
			}
		};
	}
	state = {
		...state,
		citizenDeals: (state.citizenDeals ?? []).map((d) => d.id === dealId ? {
			...d,
			completed: true,
			status: "accepted",
			acceptedAt: now
		} : d),
		citizenDealsCompleted: (state.citizenDealsCompleted ?? 0) + 1
	};
	state = bumpAchievement(state, "citizen_deals", 1);
	state = bumpObjective(state, "complete_deal", 1);
	return {
		ok: true,
		state: withIdempotencyKey(state, idempotencyKey)
	};
}
/** Decline a pending Citizen Deal offer. Idempotent; never touches inventory or currency. */
function declineCitizenDeal(city, dealId, now = Date.now(), idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate) return duplicate;
	const refreshed = refreshDeals(city, now);
	const deal = refreshed.citizenDeals?.find((d) => d.id === dealId);
	if (!deal) return fail$19("not_found", "Deal not found.");
	if (deal.status === "declined") return {
		ok: true,
		state: city
	};
	if (deal.completed || deal.status === "accepted" || deal.status === "expired" || deal.expiresAt <= now) return fail$19("invalid_state", "That deal can no longer be declined.");
	return {
		ok: true,
		state: withIdempotencyKey({
			...refreshed,
			citizenDeals: (refreshed.citizenDeals ?? []).map((d) => d.id === dealId ? {
				...d,
				status: "declined",
				declinedAt: now
			} : d)
		}, idempotencyKey)
	};
}
// lib/game/exportHQ.catalogue.ts
var EXPORT_HQ = {
	/** Shipment grid: 3 rows, each with 3 required goods. */
	rows: 3,
	cellsPerRow: 3,
	/** Community reference: the Export HQ unlocks at 500 population in its region. */
	unlockPopulation: 500,
	/** Community reference (export_hq_reference.json): the HQ is open 24 h per cycle; the cycle repeats every 1-4 days. */
	openDurationHours: 24,
	openCycleDaysMin: 1,
	openCycleDaysMax: 4,
	/** Community reference: a truck stays at the HQ for 6 hours. */
	truckStayMs: 216e5,
	/** Community reference: the next truck arrives 2 hours after the previous departs. */
	nextTruckDelayMs: 72e5,
	/** First truck arrives shortly after the HQ becomes active. */
	firstTruckDelayMs: 18e5,
	/**
	* Required quantity range per cell, reward per unit and full-shipment bonus.
	* Unmeasured placeholders (null) pending in-game captures; development builds
	* use DEVELOPMENT_ONLY_EXPORT_HQ_REWARD_FIXTURE instead.
	*/
	quantityMin: null,
	quantityMax: null,
	rewardPerUnit: null,
	fullBonusFraction: null,
	/**
	* Community reference piggy-bank offers (rows completed -> regional currency
	* reward). Recorded for reference only; not wired into runtime rewards
	* pending in-game verification.
	*/
	piggyBanks: [
		{
			rowsCompleted: 3,
			regionalSimoleons: 2e3
		},
		{
			rowsCompleted: 6,
			regionalSimoleons: 4e3
		},
		{
			rowsCompleted: 9,
			regionalSimoleons: 8e3
		}
	]
};
/**
* DEVELOPMENT-ONLY reward fixture. The real quantity range, per-unit reward
* and full-shipment bonus are unmeasured; this approximation keeps the loop
* playable outside production builds until captures establish the values.
*/
var DEVELOPMENT_ONLY_EXPORT_HQ_REWARD_FIXTURE = {
	mode: "development_simulation",
	provenance: "approximation",
	authoritative: false,
	id: "dev-export-hq-reward-v1",
	quantityMin: 5,
	quantityMax: 25,
	rewardPerUnit: 2,
	fullBonusFraction: .5
};
/** Resolved reward constants: measured catalogue values when present, else the dev fixture. */
function exportHqRewardValues() {
	return {
		quantityMin: EXPORT_HQ.quantityMin ?? DEVELOPMENT_ONLY_EXPORT_HQ_REWARD_FIXTURE.quantityMin,
		quantityMax: EXPORT_HQ.quantityMax ?? DEVELOPMENT_ONLY_EXPORT_HQ_REWARD_FIXTURE.quantityMax,
		rewardPerUnit: EXPORT_HQ.rewardPerUnit ?? DEVELOPMENT_ONLY_EXPORT_HQ_REWARD_FIXTURE.rewardPerUnit,
		fullBonusFraction: EXPORT_HQ.fullBonusFraction ?? DEVELOPMENT_ONLY_EXPORT_HQ_REWARD_FIXTURE.fullBonusFraction
	};
}
/**
* Item ids a region's Export HQ may request: the region's resources and
* Regional_Goods (deduplicated, order preserved). Only ids that are storable
* items participate; see exportHQ.ts for the filter.
*/
function exportHqGoodsPool(regionId) {
	const region = OFFICIAL_REGIONS.find((r) => r.id === regionId);
	if (!region) return [];
	const ids = [
		...region.resources,
		...region.regionalGoods.map((g) => g.id),
		...region.commercialGoods.map((g) => g.id)
	];
	return [...new Set(ids.map(canonicalGoodId))];
}
// lib/game/exportHQ.ts
var STORABLE = /* @__PURE__ */ new Set([...MATERIAL_IDS, ...ITEM_IDS]);
function fail$18(code, message, missingInputs) {
	return {
		ok: false,
		error: missingInputs ? {
			code,
			message,
			missingInputs
		} : {
			code,
			message
		}
	};
}
function hashString$2(text) {
	let h = 0x811c9dc5;
	for (let i = 0; i < text.length; i++) {
		h ^= text.charCodeAt(i);
		h = Math.imul(h, 16777619);
	}
	return h >>> 0;
}
function rngFor$3(seed) {
	let a = hashString$2(seed);
	return () => {
		a = a + 0x6d2b79f5 | 0;
		let t = Math.imul(a ^ a >>> 15, 1 | a);
		t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
		return ((t ^ t >>> 14) >>> 0) / 4294967296;
	};
}
function randInt$1(rng, min, max) {
	return min + Math.floor(rng() * (max - min + 1));
}
/** The Export HQ building must exist, be active and belong to the city's own Satellite_Region. */
function hqContext(city, buildingId) {
	const building = city.buildings.find((b) => b.id === buildingId);
	if (!building) return {
		code: "not_found",
		message: "Export HQ not found."
	};
	const regionId = exportHqRegionId(building.type);
	if (!regionId) return {
		code: "invalid_state",
		message: "That building is not an Export HQ."
	};
	if (building.status !== "active") return {
		code: "under_construction",
		message: "The Export HQ is still under construction."
	};
	if (city.satelliteTheme !== regionId) return {
		code: "invalid_state",
		message: "The Export HQ only operates in its own region."
	};
	return {
		buildingId,
		regionId
	};
}
function isHqError(v) {
	return "message" in v;
}
var DAY_MS$1 = 24 * HOUR_MS$1;
var OPEN_WINDOW_MS = EXPORT_HQ.openDurationHours * HOUR_MS$1;
/** Deterministic draw of the closed gap (1-4 days) before the next open window. */
function drawClosedGapMs(seed) {
	const rng = rngFor$3(`exporthq-cycle|${seed}`);
	return (EXPORT_HQ.openCycleDaysMin + Math.floor(rng() * (EXPORT_HQ.openCycleDaysMax - EXPORT_HQ.openCycleDaysMin + 1))) * DAY_MS$1;
}
/** True while the HQ's open window covers `now`. States without window fields count as open. */
function exportHqOpen(state, now) {
	if (!state || state.openUntil === void 0) return true;
	return now < state.openUntil;
}
function generateShipment(accountId, buildingId, index, arrivedAt, regionId) {
	const rng = rngFor$3(`exporthq|${accountId}|${buildingId}|${regionId}|${index}`);
	const rewards = exportHqRewardValues();
	const pool = exportHqGoodsPool(regionId).filter((id) => STORABLE.has(id));
	const departsAt = arrivedAt + (index === 0 ? EXPORT_HQ.firstTruckDelayMs + EXPORT_HQ.truckStayMs : EXPORT_HQ.truckStayMs);
	const rows = Array.from({ length: EXPORT_HQ.rows }, (_, r) => {
		const cells = Array.from({ length: EXPORT_HQ.cellsPerRow }, (_, c) => {
			return {
				goodId: pool.length > 0 ? pool[Math.floor(rng() * pool.length)] : "metal",
				quantity: randInt$1(rng, rewards.quantityMin, rewards.quantityMax),
				loaded: false
			};
		});
		return {
			cells,
			reward: Math.max(1, cells.reduce((sum, cell) => sum + cell.quantity, 0) * rewards.rewardPerUnit),
			completed: false
		};
	});
	const fullBonus = Math.max(1, Math.floor(rows.reduce((sum, row) => sum + row.reward, 0) * rewards.fullBonusFraction));
	return {
		id: `exp-${buildingId}-${index}`,
		index,
		truck: {
			arrivedAt,
			departsAt,
			nextArrivalAt: departsAt + EXPORT_HQ.nextTruckDelayMs
		},
		rows,
		fullBonus,
		bonusPaid: false,
		provenance: "community_reference_unverified"
	};
}
/** True while the truck is at the HQ and cells can still be loaded. */
function truckPresent(shipment, now) {
	return now < shipment.truck.departsAt;
}
/**
* Advances every active Export HQ of the city: generates the first shipment
* when none exists and replaces an expired cycle once the next truck arrives.
* Pure; returns the same object when nothing changes.
*/
function advanceExportHq(city, now) {
	const exportHq = { ...city.exportHq ?? {} };
	let changed = false;
	for (const b of city.buildings) {
		const regionId = exportHqRegionId(b.type);
		if (!regionId || b.status !== "active" || city.satelliteTheme !== regionId) continue;
		let st = exportHq[b.id];
		if (!st) {
			const nextOpenAt = now + OPEN_WINDOW_MS + drawClosedGapMs(`${city.id}|${b.id}|init`);
			exportHq[b.id] = {
				shipment: generateShipment(city.id, b.id, 0, now, regionId),
				openUntil: now + OPEN_WINDOW_MS,
				nextOpenAt
			};
			changed = true;
			continue;
		}
		if (st.openUntil === void 0) {
			st = {
				...st,
				openUntil: now + OPEN_WINDOW_MS,
				nextOpenAt: now + OPEN_WINDOW_MS + drawClosedGapMs(`${city.id}|${b.id}|${st.shipment?.index ?? 0}`)
			};
			exportHq[b.id] = st;
			changed = true;
		}
		if (now >= (st.nextOpenAt ?? 1e400)) {
			const openUntil = now + OPEN_WINDOW_MS;
			const nextIndex = (st.shipment?.index ?? -1) + 1;
			exportHq[b.id] = {
				shipment: generateShipment(city.id, b.id, nextIndex, now, regionId),
				openUntil,
				nextOpenAt: openUntil + drawClosedGapMs(`${city.id}|${b.id}|${st.nextOpenAt}`)
			};
			changed = true;
			continue;
		}
		if (!exportHqOpen(st, now)) {
			if (st.shipment !== null) {
				exportHq[b.id] = {
					...st,
					shipment: null
				};
				changed = true;
			}
			continue;
		}
		const shipment = st.shipment;
		if (!shipment) continue;
		if (now >= shipment.truck.nextArrivalAt) {
			const arrivedAt = shipment.truck.nextArrivalAt;
			exportHq[b.id] = {
				...st,
				shipment: generateShipment(city.id, b.id, shipment.index + 1, arrivedAt, regionId)
			};
			changed = true;
		}
	}
	return changed ? {
		...city,
		exportHq
	} : city;
}
/** Refresh entry point for the panel; idempotent. */
function refreshExportHq(city, now = Date.now(), idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate) return duplicate;
	return {
		ok: true,
		state: withIdempotencyKey(advanceExportHq(city, now), idempotencyKey)
	};
}
function creditRegion(state, regionId, amount) {
	const credited = creditRegionalCurrency(state, regionId, amount);
	return credited.ok ? credited.state : state;
}
/**
* Loads one shipment cell: consumes the required goods from the Inventory and,
* when the row's three cells are all loaded, pays the row's Regional_Currency
* reward. Completing every row pays the full-shipment bonus once. All checks
* happen before any mutation, so rejections leave the city untouched.
*/
function loadExportHqCell(city, buildingId, rowIndex, cellIndex, now = Date.now(), idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate) return duplicate;
	const ctx = hqContext(city, buildingId);
	if (isHqError(ctx)) return fail$18(ctx.code, ctx.message);
	const advanced = advanceExportHq(city, now);
	const hqState = advanced.exportHq?.[buildingId];
	if (!exportHqOpen(hqState, now)) return fail$18("invalid_state", "The Export HQ is closed. Wait for its next opening.");
	const shipment = hqState?.shipment;
	if (!shipment) return fail$18("invalid_state", "No shipment is waiting at the Export HQ.");
	if (!truckPresent(shipment, now)) return fail$18("invalid_state", "The truck has departed. Wait for the next arrival.");
	const row = shipment.rows[rowIndex];
	const cell = row?.cells[cellIndex];
	if (!row || !cell) return fail$18("not_found", "Shipment slot not found.");
	if (row.completed) return fail$18("invalid_state", "That row is already completed.");
	if (cell.loaded) return fail$18("invalid_state", "That slot is already loaded.");
	const held = advanced.inventory[cell.goodId] ?? 0;
	if (held < cell.quantity) return fail$18("insufficient_input", `Not enough ${cell.goodId}.`, { [cell.goodId]: cell.quantity - held });
	const inventory = {
		...advanced.inventory,
		[cell.goodId]: held - cell.quantity
	};
	let state = {
		...advanced,
		inventory
	};
	const rows = shipment.rows.map((r) => {
		if (r !== row) return r;
		const cells = r.cells.map((c) => c === cell ? {
			...c,
			loaded: true
		} : c);
		const completed = !r.completed && cells.every((x) => x.loaded);
		return {
			...r,
			cells,
			completed
		};
	});
	const allRowsDone = rows.every((r) => r.completed);
	const nextShipment = {
		...shipment,
		rows,
		bonusPaid: shipment.bonusPaid || allRowsDone
	};
	const paidRow = rows[rowIndex];
	if (paidRow.completed && !row.completed) state = creditRegion(state, ctx.regionId, paidRow.reward);
	if (allRowsDone && !shipment.bonusPaid) state = creditRegion(state, ctx.regionId, shipment.fullBonus);
	const exportHq = {
		...state.exportHq ?? {},
		[buildingId]: { shipment: nextShipment }
	};
	state = {
		...state,
		exportHq
	};
	return {
		ok: true,
		state: withIdempotencyKey(state, idempotencyKey)
	};
}
// lib/game/rail.ts
function cmp(a, b) {
	return a < b ? -1 : a > b ? 1 : 0;
}
function footprint(def, b) {
	const swap = b.rotation === 1 || b.rotation === 3;
	const w = swap ? def.height : def.width;
	const h = swap ? def.width : def.height;
	const tiles = [];
	for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) tiles.push({
		x: b.x + dx,
		y: b.y + dy
	});
	return tiles;
}
function centreOf(b) {
	const def = BUILDING_BY_ID.get(b.type);
	const swap = b.rotation === 1 || b.rotation === 3;
	const w = def ? swap ? def.height : def.width : 1;
	const h = def ? swap ? def.width : def.height : 1;
	return {
		x: b.x + w / 2,
		y: b.y + h / 2
	};
}
function isRailStation(b) {
	return b.type === TRAINS.stationBuildingId;
}
function isRailTrack(b) {
	return b.type === TRAINS.trackBuildingId;
}
function isActivePiece(b) {
	return (isRailStation(b) || isRailTrack(b)) && b.status === "active" && !b.abandoned && !b.suspended;
}
/** Pieces whose footprints touch (including diagonally) are connected. */
function buildAdjacency(pieces) {
	const byTile = /* @__PURE__ */ new Map();
	for (const p of pieces) {
		const def = BUILDING_BY_ID.get(p.type);
		if (!def) continue;
		for (const t of footprint(def, p)) byTile.set(`${t.x}:${t.y}`, p.id);
	}
	const adj = /* @__PURE__ */ new Map();
	for (const p of pieces) {
		const def = BUILDING_BY_ID.get(p.type);
		const set = /* @__PURE__ */ new Set();
		if (def) for (const t of footprint(def, p)) for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
			const other = byTile.get(`${t.x + dx}:${t.y + dy}`);
			if (other && other !== p.id) set.add(other);
		}
		adj.set(p.id, [...set].sort(cmp));
	}
	return adj;
}
function bfs(start, adj) {
	const dist = /* @__PURE__ */ new Map([[start, 0]]);
	const queue = [start];
	for (let i = 0; i < queue.length; i++) {
		const cur = queue[i];
		for (const n of adj.get(cur) ?? []) if (!dist.has(n)) {
			dist.set(n, dist.get(cur) + 1);
			queue.push(n);
		}
	}
	return dist;
}
/** Rail_Lines in a city: connected track/station groups with at least two stations (Req 5.3, 5.4). */
function findRailLines(buildings) {
	const pieces = buildings.filter(isActivePiece).sort((a, b) => cmp(a.id, b.id));
	const byId = new Map(pieces.map((p) => [p.id, p]));
	const adj = buildAdjacency(pieces);
	const seen = /* @__PURE__ */ new Set();
	const lines = [];
	for (const p of pieces) {
		if (seen.has(p.id)) continue;
		const comp = bfs(p.id, adj);
		const ids = [...comp.keys()].sort(cmp);
		for (const id of ids) seen.add(id);
		const stations = ids.filter((id) => isRailStation(byId.get(id)));
		if (stations.length < 2) continue;
		let endA = ids[0];
		let best = -1;
		for (const [id, d] of comp) if (d > best || d === best && id < endA) best = d, endA = id;
		const fromEnd = bfs(endA, adj);
		const stationIds = [...stations].sort((a, b) => fromEnd.get(a) - fromEnd.get(b) || cmp(a, b));
		const path = stationIds.map((id) => centreOf(byId.get(id)));
		let length = 0;
		for (let i = 1; i < path.length; i++) length += Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
		lines.push({
			id: `rail-${ids[0]}`,
			pieceIds: ids,
			stationIds,
			path,
			length
		});
	}
	return lines;
}
// lib/game/trains.catalogue.ts
var rank = (n) => ({
	kind: "rank",
	rank: n
});
var TRAIN_CARS = [
	{
		id: "economy_car",
		kind: "passenger",
		capacity: 40,
		price: 2e3,
		currencyId: "simoleons",
		unlock: rank(1),
		eligibility: "economy_passengers",
		availability: "starter"
	},
	{
		id: "first_class_car",
		kind: "passenger",
		capacity: 60,
		price: 6e3,
		currencyId: "simoleons",
		unlock: rank(3),
		eligibility: "first_class_passengers",
		availability: "rank_unlock"
	},
	{
		id: "economy_sleeper_car",
		kind: "passenger",
		capacity: 90,
		price: 15e3,
		currencyId: "simoleons",
		unlock: rank(10),
		eligibility: "economy_passengers",
		availability: "rank_unlock"
	},
	{
		id: "first_class_sleeper_car",
		kind: "passenger",
		capacity: 120,
		price: 30,
		currencyId: "cityCash",
		unlock: rank(20),
		eligibility: "first_class_passengers",
		availability: "rank_unlock"
	},
	{
		id: "restaurant_car",
		kind: "passenger",
		capacity: 160,
		price: 40,
		currencyId: "railTokens",
		unlock: rank(30),
		eligibility: "economy_and_first_class_passengers",
		availability: "rank_unlock"
	},
	{
		id: "observation_car",
		kind: "passenger",
		capacity: 200,
		price: 80,
		currencyId: "railTokens",
		unlock: rank(40),
		eligibility: "economy_and_first_class_passengers",
		availability: "rank_unlock"
	},
	{
		id: "materials_car",
		kind: "cargo",
		capacity: 30,
		price: 2500,
		currencyId: "simoleons",
		unlock: rank(2),
		eligibility: "all_factory_items_including_regional",
		availability: "rank_unlock"
	},
	{
		id: "construction_car",
		kind: "cargo",
		capacity: 50,
		price: 7e3,
		currencyId: "simoleons",
		unlock: rank(5),
		eligibility: "building_supplies_hardware_bureau_of_restoration_car_parts",
		availability: "rank_unlock"
	},
	{
		id: "rustic_car",
		kind: "cargo",
		capacity: 70,
		price: 18e3,
		currencyId: "simoleons",
		unlock: rank(15),
		eligibility: "farmers_market_country_store_tropical_products_fish_marketplace",
		availability: "rank_unlock"
	},
	{
		id: "home_goods_car",
		kind: "cargo",
		capacity: 100,
		price: 25e3,
		currencyId: "simoleons",
		unlock: rank(25),
		eligibility: "furniture_gardening_home_appliances_toy_shop",
		availability: "rank_unlock"
	},
	{
		id: "refrigerated_car",
		kind: "cargo",
		capacity: 140,
		price: 40,
		currencyId: "cityCash",
		unlock: rank(35),
		eligibility: "donut_fast_food_dessert_shops",
		availability: "rank_unlock"
	},
	{
		id: "lifestyle_car",
		kind: "cargo",
		capacity: 200,
		price: 80,
		currencyId: "railTokens",
		unlock: rank(45),
		eligibility: "fashion_sports_eco_silk_store",
		availability: "rank_unlock"
	}
];
/** The purchasable Train (locomotive). */
var TRAIN_SHOP_TRAIN = {
	id: "train",
	price: 5e3,
	currencyId: "simoleons",
	unlock: rank(1)
};
// lib/game/trains.ts
var TRAIN_CARS_BY_ID = new Map(TRAIN_CARS.map((c) => [c.id, c]));
var CURRENCY_LABEL = {
	simoleons: "Simoleons",
	cityCash: "City Cash",
	railTokens: "Rail_Tokens"
};
var EMPTY_MASS_TRANSIT = {
	rankProgress: 0,
	rank: 1,
	railTokens: 0,
	passProgress: 0,
	passClaims: []
};
function fail$17(code, message) {
	return {
		ok: false,
		error: {
			code,
			message
		}
	};
}
/**
* Check a Train_Config against the shop rules: at least one car, at most
* `maxCars` cars, and every car id must be a known Train_Car.
*/
function validateTrainConfig(config, carsById, maxCars) {
	if (config.carIds.length < 1) return {
		ok: false,
		rule: "min_cars"
	};
	if (config.carIds.length > maxCars) return {
		ok: false,
		rule: "max_cars"
	};
	for (const id of config.carIds) if (!carsById.has(id)) return {
		ok: false,
		rule: "unknown_car"
	};
	return { ok: true };
}
/** True when the player's Mass_Transit_Rank (default 1) meets the unlock condition. */
function isUnlocked(city, unlock) {
	return (city.massTransit?.rank ?? EMPTY_MASS_TRANSIT.rank) >= unlock.rank;
}
function withRail(city, rail) {
	return {
		...city,
		rail
	};
}
/** Gate and debit one shop item atomically; returns the debited state or an error. */
function charge(city, item, reason, now, key) {
	if (!isUnlocked(city, item.unlock)) return {
		ok: false,
		error: {
			code: "locked",
			message: `Requires Mass Transit rank ${item.unlock.rank}.`
		}
	};
	if (item.currencyId === "railTokens") {
		const mt = city.massTransit ?? EMPTY_MASS_TRANSIT;
		if (mt.railTokens < item.price) return {
			ok: false,
			error: {
				code: "unaffordable",
				message: "Not enough Rail_Tokens."
			}
		};
		return {
			ok: true,
			state: {
				...city,
				massTransit: {
					...mt,
					railTokens: mt.railTokens - item.price
				}
			}
		};
	}
	const paid = spendCurrency(city, item.currencyId, item.price, "construction_cost", reason, now, key);
	return paid.ok ? {
		ok: true,
		state: paid.state
	} : {
		ok: false,
		error: paid.error
	};
}
/** Buy a Train for a Rail_Line; it starts with an empty Train_Config (cars are assembled with `setTrainConfig`). */
function buyTrain(city, lineId, now = Date.now(), idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate) return duplicate;
	if (!findRailLines(city.buildings).some((l) => l.id === lineId)) return fail$17("not_found", "Rail line not found.");
	const existing = city.rail?.lines[lineId];
	const trains = existing?.trains ?? [];
	if (trains.length >= TRAINS.maxTrains) return fail$17("limit_reached", "That rail line already has the maximum number of trains.");
	const paid = charge(city, TRAIN_SHOP_TRAIN, `Buy train on ${lineId}`, now, idempotencyKey);
	if (!paid.ok) return paid;
	let n = trains.length + 1;
	while (trains.some((t) => t.id === `${lineId}-train-${n}`)) n++;
	const id = `${lineId}-train-${n}`;
	const train = {
		id,
		lineId,
		level: 1,
		config: {
			trainId: id,
			carIds: []
		}
	};
	const rail = { lines: {
		...city.rail?.lines ?? {},
		[lineId]: {
			trains: [...trains, train],
			pendingRailCurrency: existing?.pendingRailCurrency ?? 0
		}
	} };
	return {
		ok: true,
		state: withIdempotencyKey(withRail(paid.state, rail), idempotencyKey)
	};
}
/** Buy one Train_Car with its listed currency (Simoleons, City Cash or Rail_Tokens); adds one to the car inventory. */
function purchaseTrainCar(city, carId, now = Date.now(), idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate) return duplicate;
	const car = TRAIN_CARS_BY_ID.get(carId);
	if (!car) return fail$17("not_found", "Train car not found.");
	const paid = charge(city, car, `Buy train car ${carId}`, now, idempotencyKey);
	if (!paid.ok) {
		if (paid.error.code === "unaffordable") paid.error.message = `Not enough ${CURRENCY_LABEL[car.currencyId]}.`;
		return paid;
	}
	const inventory = {
		...paid.state.trainCarInventory ?? {},
		[carId]: (paid.state.trainCarInventory?.[carId] ?? 0) + 1
	};
	return {
		ok: true,
		state: withIdempotencyKey({
			...paid.state,
			trainCarInventory: inventory
		}, idempotencyKey)
	};
}
/**
* Assemble a Train_Config (front-to-rear) for an owned Train. Rejects with
* `rule_violation` naming the rule when the config breaks a shop rule or uses
* more cars of a kind than the player owns (cars in other trains count as used).
*/
function setTrainConfig(city, lineId, trainId, carIds, _now = Date.now(), idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate) return duplicate;
	const line = city.rail?.lines[lineId];
	if (!line || !line.trains.some((t) => t.id === trainId)) return fail$17("not_found", "Train not found.");
	const config = {
		trainId,
		carIds: [...carIds]
	};
	const valid = validateTrainConfig(config, TRAIN_CARS_BY_ID, 6);
	if (!valid.ok) return fail$17("rule_violation", `Train configuration breaks rule: ${valid.rule}.`);
	const used = {};
	for (const l of Object.values(city.rail?.lines ?? {})) for (const t of l.trains) {
		if (t.id === trainId) continue;
		for (const id of t.config?.carIds ?? []) used[id] = (used[id] ?? 0) + 1;
	}
	for (const id of config.carIds) used[id] = (used[id] ?? 0) + 1;
	for (const [id, n] of Object.entries(used)) if (n > (city.trainCarInventory?.[id] ?? 0)) return fail$17("rule_violation", "Train configuration breaks rule: car_not_owned.");
	return {
		ok: true,
		state: withIdempotencyKey(withRail(city, { lines: {
			...city.rail.lines,
			[lineId]: {
				...line,
				trains: line.trains.map((t) => t.id === trainId ? {
					...t,
					config
				} : t)
			}
		} }), idempotencyKey)
	};
}
/** Train_Pass tiers, tier 1 first. */
var TRAIN_PASS_TIERS = [
	{
		threshold: 20,
		reward: { simoleons: 1e3 }
	},
	{
		threshold: 60,
		reward: { railTokens: 5 }
	},
	{
		threshold: 120,
		reward: { simoleons: 4e3 }
	},
	{
		threshold: 200,
		reward: { cityCash: 2 }
	},
	{
		threshold: 300,
		reward: { railTokens: 15 }
	},
	{
		threshold: 430,
		reward: { simoleons: 1e4 }
	},
	{
		threshold: 600,
		reward: { cityCash: 5 }
	},
	{
		threshold: 800,
		reward: { railTokens: 30 }
	}
];
// lib/game/massTransit.ts
var EMPTY = {
	rankProgress: 0,
	rank: 1,
	railTokens: 0,
	passProgress: 0,
	passClaims: []
};
/** Claim a Train_Pass tier reward exactly once; unavailable or already-claimed tiers leave the city unchanged. */
function claimTrainPassTier(city, tier, now = Date.now(), idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate) return duplicate;
	const def = Number.isInteger(tier) ? TRAIN_PASS_TIERS[tier - 1] : void 0;
	if (!def) return {
		ok: false,
		error: {
			code: "not_found",
			message: "Unknown Train_Pass tier."
		}
	};
	const mt = city.massTransit ?? EMPTY;
	if (mt.passClaims.includes(tier) || mt.passProgress < def.threshold) return {
		ok: false,
		error: {
			code: "invalid_state",
			message: "That Train_Pass reward is unavailable."
		}
	};
	let state = {
		...city,
		massTransit: {
			...mt,
			passClaims: [...mt.passClaims, tier].sort((a, b) => a - b),
			railTokens: mt.railTokens + (def.reward.railTokens ?? 0)
		}
	};
	const reason = `Train_Pass tier ${tier}`;
	if (def.reward.simoleons) state = addCurrency(state, "simoleons", def.reward.simoleons, reason, now).state;
	if (def.reward.cityCash) state = addCurrency(state, "cityCash", def.reward.cityCash, reason, now).state;
	return {
		ok: true,
		state: withIdempotencyKey(state, idempotencyKey)
	};
}
// lib/game/railDispatch.ts
var DELIVERY = {
	/** Delivery_Slots per Rail_Line at Mass_Transit_Rank 1 (Req 4.1: 1..6). */
	minSlots: 1,
	maxSlots: 6,
	/** One extra Delivery_Slot per this many ranks above 1. */
	ranksPerExtraSlot: 2,
	/** Minimum rank for a task to carry a second requirement. */
	secondRequirementRank: 2,
	/** Required capacity per kind: lo = base + perRank * rank, hi = lo + spreadBase + spreadPerRank * rank, clamped to maxCapacity. */
	baseCapacity: 20,
	capacityPerRank: 15,
	spreadBase: 20,
	spreadPerRank: 15,
	/** Cap on one requirement's capacity; reachable with 3 cars of the kind (<= MAX_CARS_PER_TRAIN). */
	maxCapacity: 400,
	/** Time limit bounds in seconds (Req 4.1: 60..86,400). */
	minTimeLimitSeconds: 1800,
	maxTimeLimitSeconds: 14400,
	/** Simoleons per unit of required capacity, plus a flat per-rank bonus. */
	rewardPerCapacity: 5,
	rewardPerRank: 50,
	/** Trip duration bounds in seconds (Req 4.2: 1..86,400). */
	minTripSeconds: 1,
	maxTripSeconds: 86400
};
function fail$16(code, message, details) {
	return {
		ok: false,
		error: details ? {
			code,
			message,
			details
		} : {
			code,
			message
		}
	};
}
/** Total capacity of one car kind held by a Train_Config. */
function capacityOfKind(carIds, kind) {
	let total = 0;
	for (const id of carIds) {
		const car = TRAIN_CARS_BY_ID.get(id);
		if (car && car.kind === kind) total += car.capacity;
	}
	return total;
}
/** The first requirement (in task order) the config does not meet, or null when all are met. */
function firstUnmetRequirement(carIds, requirements) {
	for (let i = 0; i < requirements.length; i++) {
		const have = capacityOfKind(carIds, requirements[i].itemId);
		if (have < requirements[i].quantity) return {
			index: i,
			requirement: requirements[i],
			have
		};
	}
	return null;
}
/** Trip duration in whole seconds: out and back along the line plus a dwell at each station. */
function tripSeconds(length, stations) {
	const s = Math.ceil(2 * length / TRAINS.speedTilesPerSecond + stations * TRAINS.dwellSeconds);
	return Math.min(DELIVERY.maxTripSeconds, Math.max(DELIVERY.minTripSeconds, s));
}
/**
* Send an available Train on a Delivery_Task. Checks in order: Train exists and is not away
* (4.8), Rail_Line connected (4.9), Train_Config meets every requirement (4.3), task still
* present and unexpired (4.7). Every rejection leaves the city unchanged.
*/
function dispatchTrain(city, lineId, trainId, slotIndex, now = Date.now(), idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate) return duplicate;
	const line = city.rail?.lines[lineId];
	const train = line?.trains.find((t) => t.id === trainId);
	if (!line || !train) return fail$16("not_found", "Train not found.");
	if (train.awayUntil !== void 0 && train.awayUntil > now) return fail$16("invalid_state", "That Train is away.", { remainingSeconds: Math.ceil((train.awayUntil - now) / 1e3) });
	const railLine = findRailLines(city.buildings).find((l) => l.id === lineId);
	if (!railLine) return fail$16("no_rail", "No connected Rail_Line.");
	const slots = city.deliverySlots?.[lineId] ?? [];
	const task = slots.find((t) => t.slotIndex === slotIndex);
	const carIds = train.config?.carIds ?? [];
	if (task) {
		const unmet = firstUnmetRequirement(carIds, task.requirements);
		if (unmet) return fail$16("rule_violation", `Train does not meet requirement ${unmet.index + 1}: ${unmet.requirement.quantity} ${unmet.requirement.itemId} capacity (has ${unmet.have}).`, {
			requirementIndex: unmet.index,
			required: unmet.requirement.quantity,
			have: unmet.have
		});
	}
	if (!task || task.dispatch || task.expiresAt <= now) return fail$16("task_unavailable", "That Delivery_Task is no longer available.");
	const returnsAt = now + tripSeconds(railLine.length, railLine.stationIds.length) * 1e3;
	const dispatched = {
		...task,
		dispatch: {
			trainId,
			dispatchedAt: now,
			returnsAt
		}
	};
	const rail = { lines: {
		...city.rail.lines,
		[lineId]: {
			...line,
			trains: line.trains.map((t) => t.id === trainId ? {
				...t,
				awayUntil: returnsAt
			} : t)
		}
	} };
	return {
		ok: true,
		state: withIdempotencyKey({
			...city,
			rail,
			deliverySlots: {
				...city.deliverySlots ?? {},
				[lineId]: slots.map((t) => t === task ? dispatched : t)
			}
		}, idempotencyKey)
	};
}
// lib/game/omegaAdvisors.ts
/** Advisor offers regenerate on this cadence (approximation; real cadence unpublished). */
var OMEGA_ADVISOR_SLOT_MS = 12 * HOUR_MS$1;
/**
* DEVELOPMENT-ONLY price fixture. Real advisor prices are unpublished; this
* approximation pays a flat NeoSimoleon rate per container tier so the sale
* loop is playable until captures establish the real curve.
*/
var DEVELOPMENT_ONLY_OMEGA_ADVISOR_PRICE_FIXTURE = {
	mode: "development_simulation",
	provenance: "approximation",
	authoritative: false,
	id: "dev-omega-advisor-price-v1",
	unitPriceByTier: {
		1: 2e3,
		2: 6e3,
		3: 18e3
	}
};
function hashString$1(text) {
	let h = 0x811c9dc5;
	for (let i = 0; i < text.length; i++) {
		h ^= text.charCodeAt(i);
		h = Math.imul(h, 16777619);
	}
	return h >>> 0;
}
/** mulberry32 seeded from a string (same generator as Citizen_Deals). */
function rngFor$2(seed) {
	let a = hashString$1(seed);
	return () => {
		a = a + 0x6d2b79f5 | 0;
		let t = Math.imul(a ^ a >>> 15, 1 | a);
		t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
		return ((t ^ t >>> 14) >>> 0) / 4294967296;
	};
}
/** Generation slot containing Server_Time `at`. */
function omegaAdvisorSlot(at) {
	return Math.floor(at / OMEGA_ADVISOR_SLOT_MS);
}
/** Research items the city holds that an advisor could ask for (named or legacy). */
function sellableOmegaItems(city) {
	const research = omegaOf(city).research ?? {};
	const out = [];
	for (const [itemId, held] of Object.entries(research)) if (held > 0 && omegaResearchItemTier(itemId) !== null) out.push({
		itemId,
		held
	});
	return out.sort((a, b) => a.itemId.localeCompare(b.itemId));
}
/** True outside production builds; advisor price fixtures are development-only until measured. */
function advisorFixturesEnabled() {
	return process.env.NODE_ENV !== "production";
}
function unitPriceFor(itemId) {
	if (!advisorFixturesEnabled()) return null;
	const tier = omegaResearchItemTier(itemId);
	if (tier === null) return null;
	return DEVELOPMENT_ONLY_OMEGA_ADVISOR_PRICE_FIXTURE.unitPriceByTier[tier] ?? null;
}
/** The advisor bubbles of the current slot. Pure; deterministic per city+slot. */
function generateOmegaAdvisorOffers(city, now) {
	const slot = omegaAdvisorSlot(now);
	const held = sellableOmegaItems(city);
	if (held.length === 0) return [];
	const rng = rngFor$2(`omega-advisor|${city.id}|${slot}`);
	const offers = [];
	const pool = [...held];
	const count = Math.min(3, pool.length);
	for (let i = 0; i < count; i++) {
		const at = Math.floor(rng() * pool.length);
		const { itemId, held: have } = pool.splice(at, 1)[0];
		const unitPrice = unitPriceFor(itemId);
		if (unitPrice === null) continue;
		const qty = 1 + Math.floor(rng() * Math.min(have, 3));
		offers.push({
			id: `omega-advisor-${slot}-${i}`,
			itemId,
			qty,
			unitPrice,
			totalPrice: unitPrice * qty,
			expiresAt: (slot + 1) * OMEGA_ADVISOR_SLOT_MS,
			status: "pending",
			createdAt: slot * OMEGA_ADVISOR_SLOT_MS,
			acceptedAt: null,
			declinedAt: null
		});
	}
	return offers;
}
function offersOf(city) {
	return {
		slot: city.omegaAdvisorSlot,
		offers: city.omegaAdvisorOffers
	};
}
/** Replaces the advisor bubbles with the current slot's offers (idempotent per slot). */
function refreshOmegaAdvisors(city, now) {
	const slot = omegaAdvisorSlot(now);
	const cur = offersOf(city);
	if (cur.slot === slot && cur.offers) return city;
	return {
		...city,
		omegaAdvisorSlot: slot,
		omegaAdvisorOffers: generateOmegaAdvisorOffers(city, now)
	};
}
function fail$15(code, message) {
	return {
		ok: false,
		error: {
			code,
			message
		}
	};
}
/**
* Accept an advisor bubble: the city gives `qty` of the research item and is
* paid the offer's NeoSimoleons. Research items live in `omega.research`, not
* the regular inventory, so this is the ONLY sale path for them.
*/
function acceptOmegaAdvisorOffer(city, offerId, now, idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate && duplicate.ok) return {
		ok: true,
		state: duplicate.state
	};
	const refreshed = refreshOmegaAdvisors(city, now);
	const offer = refreshed.omegaAdvisorOffers?.find((o) => o.id === offerId);
	if (!offer) return fail$15("not_found", "Advisor offer not found.");
	if (offer.status !== "pending" || offer.expiresAt <= now) return fail$15("expired", "That offer has expired.");
	const omega = omegaOf(refreshed);
	const held = omega.research?.[offer.itemId] ?? 0;
	if (held < offer.qty) return fail$15("insufficient_input", "You no longer hold enough of that item.");
	const research = { ...omega.research ?? {} };
	const left = held - offer.qty;
	if (left > 0) research[offer.itemId] = left;
	else delete research[offer.itemId];
	const withItem = {
		...refreshed,
		omega: {
			...omega,
			research,
			neoSimoleons: Math.min(Number.MAX_SAFE_INTEGER, omega.neoSimoleons + offer.totalPrice)
		}
	};
	return {
		ok: true,
		state: withIdempotencyKey({
			...withItem,
			omegaAdvisorOffers: (withItem.omegaAdvisorOffers ?? []).map((o) => o.id === offerId ? {
				...o,
				status: "accepted",
				acceptedAt: now
			} : o)
		}, idempotencyKey)
	};
}
/** Decline a pending advisor bubble. Idempotent; touches nothing else. */
function declineOmegaAdvisorOffer(city, offerId, now, idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate && duplicate.ok) return {
		ok: true,
		state: duplicate.state
	};
	const refreshed = refreshOmegaAdvisors(city, now);
	const offer = refreshed.omegaAdvisorOffers?.find((o) => o.id === offerId);
	if (!offer) return fail$15("not_found", "Advisor offer not found.");
	if (offer.status === "declined") return {
		ok: true,
		state: city
	};
	if (offer.status !== "pending" || offer.expiresAt <= now) return fail$15("invalid_state", "That offer can no longer be declined.");
	return {
		ok: true,
		state: withIdempotencyKey({
			...refreshed,
			omegaAdvisorOffers: (refreshed.omegaAdvisorOffers ?? []).map((o) => o.id === offerId ? {
				...o,
				status: "declined",
				declinedAt: now
			} : o)
		}, idempotencyKey)
	};
}
// lib/game/vu.catalogue.ts
/** Repair classes: the sourced examples are 2 items (Easy) and 12 items (Hard); Medium is interpolated. */
var REPAIR_QUANTITY = {
	easy: 2,
	medium: 6,
	hard: 12
};
/** Simoleons credited per recovered building (sourced: 500 Simoleons). */
var RECOVERY_SIMOLEONS = 500;
/** Cooldown per disaster. Unsourced placeholder (1 h). */
var COOLDOWN_MS = 36e5;
var FAMILIES = [
	{
		family: "meteor_strike",
		vuPoints: 1,
		repair: "medium",
		item: "vu_circuit",
		tiers: [
			[
				2,
				2,
				1,
				1
			],
			[
				3,
				3,
				2,
				3
			],
			[
				4,
				4,
				3,
				6
			]
		]
	},
	{
		family: "earthquake",
		vuPoints: 2,
		repair: "easy",
		item: "vu_coil",
		tiers: [
			[
				3,
				2,
				1,
				2
			],
			[
				4,
				4,
				2,
				5
			],
			[
				5,
				6,
				3,
				9
			]
		]
	},
	{
		family: "alien_invasion",
		vuPoints: 3,
		repair: "hard",
		item: "vu_lens",
		tiers: [
			[
				4,
				2,
				2,
				4
			],
			[
				5,
				3,
				3,
				8
			],
			[
				6,
				4,
				4,
				11
			]
		]
	},
	{
		family: "tornado",
		vuPoints: 4,
		repair: "easy",
		item: "vu_circuit",
		tiers: [
			[
				5,
				4,
				2,
				7
			],
			[
				6,
				6,
				3,
				12
			],
			[
				7,
				8,
				4,
				15
			]
		]
	},
	{
		family: "lightning_storm",
		vuPoints: 5,
		repair: "medium",
		item: "vu_coil",
		tiers: [
			[
				6,
				4,
				3,
				10
			],
			[
				7,
				5,
				4,
				14
			],
			[
				8,
				7,
				5,
				17
			]
		]
	},
	{
		family: "robot",
		vuPoints: 6,
		repair: "hard",
		item: "vu_lens",
		tiers: [
			[
				7,
				5,
				5,
				13
			],
			[
				8,
				6,
				6,
				16
			],
			[
				9,
				7,
				7,
				18
			]
		]
	}
];
/** Radius in tiles: `zones + 2`. The sourced data gives zones destroyed, not a radius, so this is unsourced. */
var radiusFor = (zones) => zones + 2;
var DISASTER_CATALOGUE = FAMILIES.flatMap((f) => f.tiers.map(([items, zones, keys, level], i) => {
	const tier = i + 1;
	return {
		id: `${f.family}_${tier}`,
		family: f.family,
		tier,
		requiredItems: { [f.item]: items },
		requiredTowerLevel: level,
		radius: radiusFor(zones),
		cooldownMs: COOLDOWN_MS,
		rewards: {
			items: { golden_key: keys },
			vuPoints: f.vuPoints
		},
		recoveryReward: { simoleons: RECOVERY_SIMOLEONS },
		recoveryLoop: [{
			id: `${f.family}_${tier}_repair`,
			materialId: "metal",
			quantity: REPAIR_QUANTITY[f.repair]
		}]
	};
}));
var DISASTER_BY_ID = new Map(DISASTER_CATALOGUE.map((d) => [d.id, d]));
var VU_DISASTER_IDS = DISASTER_CATALOGUE.map((d) => d.id);
/**
* Vu_Points to go from level n to n + 1, index 0 = level 1 -> 2 (17 entries).
* Unsourced placeholder: the source gives upgrade costs in Simoleons (20,000 to 280,000), not Vu_Points.
*/
var VU_UPGRADE_POINTS = Array.from({ length: 17 }, (_, i) => 10 * (i + 1));
// lib/game/vu.ts
function fail$14(code, message, extra = {}) {
	return {
		ok: false,
		error: {
			code,
			message,
			...extra
		}
	};
}
/** Current Vu state; a city that never used the tower is at level 1 with no points. */
function vuStateOf(city) {
	return city.vu ?? {
		points: 0,
		level: 1
	};
}
/** Vu_Points needed to go from `level` to `level + 1`, or null at max level. */
function vuUpgradeCost(level) {
	if (level >= 18) return null;
	return VU_UPGRADE_POINTS[Math.max(1, Math.floor(level)) - 1] ?? null;
}
/** Milliseconds left on the cooldown of `disasterId` at `now` (0 when ready). */
function vuCooldownRemainingMs(vu, disasterId, cooldownMs, now) {
	const last = vu.cooldowns?.[disasterId];
	return last === void 0 ? 0 : Math.max(0, cooldownMs - (now - last));
}
/** Buildings within `radius` of `center`: the single source of "affected" for damage and the radius invariant (Req 9.14). */
function affectedBuildings(buildings, center, radius) {
	return buildings.filter((b) => withinDisaster(b, {
		x: center.x,
		y: center.y,
		radius
	}));
}
/**
* Launches a Vu disaster at tile (x, y). Checks in order: tower exists
* (`invalid_state`), cooldown (`invalid_state`, `details.remainingSeconds`),
* tower level (`locked`, `details.requiredLevel`/`currentLevel`), items
* (`unaffordable`, `missing`; nothing consumed). Items, damage, cooldown,
* Vu_Points and rewards are applied in one state transition.
*/
function launchVuDisaster(city, disasterId, x, y, now = Date.now(), idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate) return duplicate;
	const spec = DISASTER_BY_ID.get(disasterId);
	if (!spec) return fail$14("invalid_state", "Unknown Vu disaster.");
	if (!Number.isFinite(x) || !Number.isFinite(y)) return fail$14("invalid_state", "Invalid target tile.");
	if (!city.buildings.some((b) => b.type === VU_TOWER.buildingId)) return fail$14("invalid_state", "Build a Vu Tower first.");
	const vu = vuStateOf(city);
	const remainingMs = vuCooldownRemainingMs(vu, disasterId, spec.cooldownMs, now);
	if (remainingMs > 0) {
		const remainingSeconds = Math.ceil(remainingMs / 1e3);
		return fail$14("invalid_state", `This disaster is cooling down for ${remainingSeconds} s.`, { details: { remainingSeconds } });
	}
	if (vu.level < spec.requiredTowerLevel) return fail$14("locked", `Requires Vu Tower level ${spec.requiredTowerLevel}.`, { details: {
		requiredLevel: spec.requiredTowerLevel,
		currentLevel: vu.level
	} });
	const needs = Object.entries(spec.requiredItems);
	const missing = {};
	for (const [id, qty] of needs) {
		const short = qty - (city.specialItems[id] ?? 0);
		if (short > 0) missing[id] = short;
	}
	if (Object.keys(missing).length > 0) return fail$14("unaffordable", "Not enough Vu items.", { missing });
	let state = city;
	for (const [id, qty] of needs) {
		const spent = spendSpecialItem(state, id, qty, `Launch ${disasterId}`, now, idempotencyKey);
		if (!spent.ok) return {
			ok: false,
			error: spent.error
		};
		state = spent.state;
	}
	const hit = new Set(affectedBuildings(state.buildings, {
		x,
		y
	}, spec.radius).map((b) => b.id));
	const buildings = state.buildings.map((b) => {
		if (!hit.has(b.id) || b.damage || b.type === VU_TOWER.buildingId || defFor(b)?.category === "road") return b;
		const damage = {
			disasterId: `${disasterId}-${now}`,
			repairCost: repairCostFor(b.type),
			snapshot: b,
			recoveryActions: spec.recoveryLoop.map((a) => ({ ...a })),
			completedActionIds: [],
			recoveryRewardSimoleons: spec.recoveryReward.simoleons
		};
		return {
			...b,
			damage
		};
	});
	state = {
		...state,
		buildings
	};
	for (const [id, qty] of Object.entries(spec.rewards.items)) state = addSpecialItem(state, id, qty, `Vu reward ${disasterId}`, now, idempotencyKey).state;
	return {
		ok: true,
		state: withIdempotencyKey({
			...state,
			vu: {
				...vu,
				points: vu.points + spec.rewards.vuPoints,
				lastLaunchAt: now,
				cooldowns: {
					...vu.cooldowns,
					[disasterId]: now
				}
			}
		}, idempotencyKey)
	};
}
/**
* Completes one Recovery_Loop action on a Vu-damaged building (Req 9.10, 9.11).
* Consumes the action's material. When the last action completes, the building is
* restored to its stored pre-disaster snapshot and the recovery reward is credited
* once. A rejected call leaves the city unchanged.
*/
function completeRecoveryAction(city, buildingId, action, now = Date.now(), idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate) return duplicate;
	const actionId = typeof action === "string" ? action : action.id;
	const target = city.buildings.find((b) => b.id === buildingId);
	if (!target) return fail$14("not_found", "Building not found.");
	const damage = target.damage;
	if (!damage?.snapshot || !damage.recoveryActions) return fail$14("invalid_state", "That building has no recovery to complete.");
	const step = damage.recoveryActions.find((a) => a.id === actionId);
	if (!step) return fail$14("invalid_state", "Unknown recovery action for this building.");
	const done = damage.completedActionIds ?? [];
	if (done.includes(actionId)) return fail$14("invalid_state", "That recovery action is already complete.");
	const held = city.inventory[step.materialId] ?? 0;
	if (held < step.quantity) return fail$14("unaffordable", "Not enough materials.", { missing: { [step.materialId]: step.quantity - held } });
	const completed = [...done, actionId];
	const finished = damage.recoveryActions.every((a) => completed.includes(a.id));
	let state = {
		...city,
		inventory: {
			...city.inventory,
			[step.materialId]: held - step.quantity
		},
		buildings: city.buildings.map((b) => b.id !== buildingId ? b : finished ? damage.snapshot : {
			...b,
			damage: {
				...damage,
				completedActionIds: completed
			}
		})
	};
	if (finished) state = addCurrency(state, "simoleons", damage.recoveryRewardSimoleons ?? 0, `Recovered ${target.type}`, now, idempotencyKey).state;
	return {
		ok: true,
		state: withIdempotencyKey(state, idempotencyKey)
	};
}
/** Spends Vu_Points to raise the tower one level, unlocking the disasters of the new level (Req 9.8, 9.9). */
function upgradeVuTower(city, _now = Date.now(), idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate) return duplicate;
	if (!city.buildings.some((b) => b.type === VU_TOWER.buildingId)) return fail$14("invalid_state", "Build a Vu Tower first.");
	const vu = vuStateOf(city);
	const cost = vuUpgradeCost(vu.level);
	if (cost === null) return fail$14("invalid_state", "The Vu Tower is at its maximum level.", { details: { maxLevel: 18 } });
	if (vu.points < cost) return fail$14("unaffordable", "Not enough Vu_Points.", { details: { shortfall: cost - vu.points } });
	return {
		ok: true,
		state: withIdempotencyKey({
			...city,
			vu: {
				...vu,
				points: vu.points - cost,
				level: vu.level + 1
			}
		}, idempotencyKey)
	};
}
// lib/game/architect.catalogue.ts
/**
* Length of one rotation in ms. Unsourced: no source reached gives the Architect's Shop interval. The 24 h
* value is the only interval found for a daily store rotation (the Train_Shop) and is kept as a placeholder.
*/
var ARCHITECT_ROTATION_MS = 864e5;
/**
* Offer pool. Item names, quantity, currency and price are original and unsourced (no per-item source found).
* Must hold at least ARCHITECT_SLOT_COUNT entries.
*/
var ARCHITECT_POOL = [
	{
		itemId: "arch_glass_pavilion",
		name: "Glass Pavilion",
		quantity: 1,
		currency: "cityCash",
		price: 18
	},
	{
		itemId: "arch_terrace_garden",
		name: "Terrace Garden",
		quantity: 1,
		currency: "cityCash",
		price: 12
	},
	{
		itemId: "arch_clock_plaza",
		name: "Clock Plaza",
		quantity: 1,
		currency: "cityCash",
		price: 15
	},
	{
		itemId: "arch_brick_lofts",
		name: "Brick Lofts",
		quantity: 1,
		currency: "cityCash",
		price: 20
	},
	{
		itemId: "arch_lantern_walk",
		name: "Lantern Walk",
		quantity: 1,
		currency: "cityCash",
		price: 10
	},
	{
		itemId: "arch_copper_dome",
		name: "Copper Dome",
		quantity: 1,
		currency: "cityCash",
		price: 25
	},
	{
		itemId: "arch_stone_bridge",
		name: "Stone Footbridge",
		quantity: 1,
		currency: "cityCash",
		price: 14
	},
	{
		itemId: "arch_sky_atrium",
		name: "Sky Atrium",
		quantity: 1,
		currency: "cityCash",
		price: 30
	}
];
// lib/game/architect.ts
/** Index of the rotation containing `now`. */
function architectWindow(now) {
	return Math.floor(now / ARCHITECT_ROTATION_MS);
}
/** Exactly ARCHITECT_SLOT_COUNT distinct offers for rotation index `window`; the same index always gives the same offers, for every player. */
function architectOffers(window) {
	const rng = rngFor$5(`architect|${window}`);
	const pool = [...ARCHITECT_POOL];
	const count = Math.min(4, pool.length);
	for (let i = 0; i < count; i++) {
		const j = i + Math.floor(rng() * (pool.length - i));
		[pool[i], pool[j]] = [pool[j], pool[i]];
	}
	return pool.slice(0, count).map((p) => ({
		...p,
		section: "architect"
	}));
}
/** Offer ids the player already bought in rotation `window`. */
function architectPurchased(city, window) {
	return city.architectPurchases?.rotation === window ? city.architectPurchases.itemIds : [];
}
/**
* Buys an Architect offer of the current rotation with City_Cash (SimCash, Simulated; Req 16.9, 16.10).
* Rejections leave the city unchanged and name the cause: `invalid_state` (bad time), `not_found` (offer not in
* the current rotation), `already_claimed` (already bought this rotation), `unaffordable` (balance below price).
* On success the price is debited, `quantity` is granted in `architectItems` and the offer is marked purchased
* for this player until the rotation index changes. A repeated `key` returns the city unchanged.
*/
function buyArchitectOffer(city, itemId, now, idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate) return duplicate;
	if (!Number.isFinite(now)) return {
		ok: false,
		error: {
			code: "invalid_state",
			message: "Invalid time."
		}
	};
	const window = architectWindow(now);
	const offer = architectOffers(window).find((o) => o.itemId === itemId);
	if (!offer) return {
		ok: false,
		error: {
			code: "not_found",
			message: "That item is not in the Architect's Shop this rotation."
		}
	};
	const bought = architectPurchased(city, window);
	if (bought.includes(offer.itemId)) return {
		ok: false,
		error: {
			code: "already_claimed",
			message: `${offer.name} is already purchased until the next rotation.`
		}
	};
	const spent = spendCurrency(city, offer.currency, offer.price, "store_purchase", `Bought ${offer.name} (Simulated)`, now, idempotencyKey);
	if (!spent.ok) return spent;
	const owned = spent.state.architectItems ?? {};
	return {
		ok: true,
		state: withIdempotencyKey({
			...spent.state,
			architectItems: {
				...owned,
				[offer.itemId]: (owned[offer.itemId] ?? 0) + offer.quantity
			},
			architectPurchases: {
				rotation: window,
				itemIds: [...bought, offer.itemId]
			}
		}, idempotencyKey)
	};
}
// lib/game/economy.ts
var fail$13 = (code, message) => ({
	ok: false,
	error: {
		code,
		message
	}
});
var utcDay$1 = (now) => new Date(now).toISOString().slice(0, 10);
/** The Simoleon fee for choosing `focus` now: free the first time, ECONOMY.focusChangeFee afterwards. */
var focusChangeCost = (city) => city.economicFocus ? ECONOMY.focusChangeFee : 0;
/** Choose (or, after the cooldown and for a fee, change) the City's economic focus. */
function chooseEconomicFocus(city, focus, now = Date.now(), idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate) return duplicate;
	if (!FOCUS_IDS.includes(focus)) return fail$13("not_found", "Unknown economic focus.");
	if (city.level < ECONOMY.focusUnlockLevel) return fail$13("locked", `Economic focus unlocks at level ${ECONOMY.focusUnlockLevel}.`);
	if (city.economicFocus === focus) return fail$13("invalid_state", `Your focus is already ${FOCUS_DEFS[focus].name}.`);
	if (city.economicFocus && city.focusChangedAt !== void 0 && now < city.focusChangedAt + ECONOMY.focusChangeCooldownMs) return fail$13("limit_reached", "You changed your focus recently. Wait for the cooldown to end.");
	let state = city;
	const fee = focusChangeCost(city);
	if (fee > 0) {
		const spent = spendCurrency(state, "simoleons", fee, "upgrade_cost", `Changed economic focus to ${FOCUS_DEFS[focus].name}`, now, idempotencyKey);
		if (!spent.ok) return {
			ok: false,
			error: spent.error
		};
		state = spent.state;
	}
	return {
		ok: true,
		state: withIdempotencyKey({
			...state,
			economicFocus: focus,
			focusChangedAt: now
		}, idempotencyKey)
	};
}
/** Start researching `techId`. One research runs at a time; prerequisites are the lower tiers of its branch. */
function startTech(city, techId, now = Date.now(), idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate) return duplicate;
	const def = TECH_DEFS[techId];
	if (!def) return fail$13("not_found", "Unknown technology.");
	if (city.level < ECONOMY.techUnlockLevel) return fail$13("locked", `Research unlocks at level ${ECONOMY.techUnlockLevel}.`);
	if (city.level < def.minLevel) return fail$13("locked", `${def.name} needs level ${def.minLevel}.`);
	const active = city.tech?.active;
	if (active && active.endsAt > now) return fail$13("invalid_state", "Another research is still in progress.");
	const done = completedTechIds(city, now);
	if (done.includes(techId)) return fail$13("invalid_state", `${def.name} is already researched.`);
	if (def.tier > 1 && !done.includes(`${def.branch}_${def.tier - 1}`)) return fail$13("locked", `Research ${TECH_DEFS[`${def.branch}_${def.tier - 1}`].name} first.`);
	const spent = spendCurrency(city, "simoleons", def.cost, "upgrade_cost", `Researched ${def.name}`, now, idempotencyKey);
	if (!spent.ok) return {
		ok: false,
		error: spent.error
	};
	return {
		ok: true,
		state: withIdempotencyKey({
			...spent.state,
			tech: {
				done,
				active: {
					id: techId,
					endsAt: now + def.durationMs
				}
			}
		}, idempotencyKey)
	};
}
var municipalDailyCap = (level) => MUNICIPAL.dailyCapBase + MUNICIPAL.dailyCapPerLevel * Math.max(1, level);
/** Simoleon value already traded today (0 once the UTC day has rolled over). */
var municipalUsedToday = (city, now) => city.municipalDaily && city.municipalDaily.date === utcDay$1(now) ? city.municipalDaily.volume : 0;
var municipalRemainingToday = (city, now) => Math.max(0, municipalDailyCap(city.level) - municipalUsedToday(city, now));
/** Unit price the exchange pays (sell) or charges (buy), before the sell fee. */
function municipalUnitPrice(itemId, side) {
	const ref = referencePrice(itemId);
	return Math.max(1, Math.round(ref * (side === "sell" ? 1 - MARKET.municipalExchangeSpread : 1 + MARKET.municipalExchangeSpread)));
}
function municipalQuote(side, itemId, qty) {
	const unitPrice = municipalUnitPrice(itemId, side);
	const gross = unitPrice * qty;
	const fee = side === "sell" ? Math.floor(gross * MUNICIPAL.sellFee) : 0;
	return {
		unitPrice,
		gross,
		fee,
		net: gross - fee
	};
}
/**
* Buy from or sell to the municipal exchange at a worse-than-market price, with a higher fee and a daily
* volume limit, so it keeps a lone player moving without being a source of unlimited Simoleons.
*/
function municipalTrade(city, side, itemId, qty, now = Date.now(), idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate) return duplicate;
	if (side !== "buy" && side !== "sell") return fail$13("invalid_state", "Choose buy or sell.");
	if (!isStorableId(itemId)) return fail$13("not_found", "The municipal exchange does not trade that item.");
	if (!Number.isInteger(qty) || qty < 1) return fail$13("insufficient_input", "Choose a whole quantity of at least 1.");
	const quote = municipalQuote(side, itemId, qty);
	const remaining = municipalRemainingToday(city, now);
	if (quote.gross > remaining) return fail$13("limit_reached", `The exchange's daily limit leaves room for ${remaining} Simoleons of trading today.`);
	const volume = municipalUsedToday(city, now) + quote.gross;
	const name = itemId.replace(/_/g, " ");
	let state;
	if (side === "sell") {
		const held = city.inventory[itemId] ?? 0;
		if (held < qty) return fail$13("insufficient_input", `You only have ${held} ${name}.`);
		state = addCurrency({
			...city,
			inventory: {
				...city.inventory,
				[itemId]: held - qty
			}
		}, "simoleons", quote.net, `Sold ${qty} ${name} to the municipal exchange`, now, idempotencyKey, "market_trade").state;
	} else {
		if (qty > storageFree(city, now)) return fail$13("storage_full", "Storage is full - make room first.");
		const spent = spendCurrency(city, "simoleons", quote.net, "market_trade", `Bought ${qty} ${name} from the municipal exchange`, now, idempotencyKey);
		if (!spent.ok) return {
			ok: false,
			error: spent.error
		};
		const held = spent.state.inventory[itemId] ?? 0;
		state = {
			...spent.state,
			inventory: {
				...spent.state.inventory,
				[itemId]: held + qty
			}
		};
	}
	state = {
		...state,
		municipalDaily: {
			date: utcDay$1(now),
			volume
		}
	};
	return {
		ok: true,
		state: withIdempotencyKey(state, idempotencyKey)
	};
}
// lib/server/cityActions.ts
/**
* Zod schemas and Engine dispatch for `POST /api/city/action` (Req 7.1, 9.3,
* 10.6). Valid ids are derived from `lib/game/config.ts`, so there is no
* second list to maintain. Every object is strict: a request that carries a
* balance, quantity override or system price field is rejected, and the only
* client-supplied time-like keys (see `TIMESTAMP_KEYS`) are dropped before
* validation so the server always uses Server_Time (Req 9.3).
*/
/** Keys a client might send as a timestamp. They are removed, never used. */
var TIMESTAMP_KEYS = [
	"now",
	"at",
	"timestamp",
	"clientTime",
	"clientTimestamp",
	"time"
];
/** Removes client timestamps from the envelope and its payload. */
function stripClientTimestamps(raw) {
	if (!raw || typeof raw !== "object" || Array.isArray(raw)) return raw;
	const out = { ...raw };
	for (const k of TIMESTAMP_KEYS) delete out[k];
	const payload = out.payload;
	if (payload && typeof payload === "object" && !Array.isArray(payload)) {
		const p = { ...payload };
		for (const k of TIMESTAMP_KEYS) delete p[k];
		out.payload = p;
	}
	return out;
}
function ids(values) {
	return values;
}
var buildingType = z.enum(ids(BUILDINGS.map((b) => b.id)));
var plotId = z.enum(ids(PLOTS.map((p) => p.id)));
var storableId = z.enum(ids(STORABLE_IDS));
var discardable = z.enum(ids([
	...RESOURCES,
	...STORABLE_IDS,
	...SPECIAL_ITEM_IDS
]));
var itemRecipeId = z.enum(ids([...new Set(Object.values(ITEM_RECIPES).flatMap((d) => d.recipes.map((r) => r.id)))]));
var factoryRecipeId = z.enum(ids([...new Set(Object.values(FACTORY_RECIPES).flatMap((d) => d.recipes.map((r) => r.id)))]));
var roadType = z.enum(ids(ROAD_TYPE_ORDER));
var entityId = z.string().min(1).max(64);
var coord = z.number().int().min(-1024).max(1024);
var quantity = z.number().int().min(1).max(1e6);
var rotation = z.union([
	z.literal(0),
	z.literal(1),
	z.literal(2),
	z.literal(3)
]);
var tiles = z.array(z.strictObject({
	x: coord,
	y: coord
})).min(1).max(512);
var omegaBuildingType = z.enum(ids(OMEGA_BUILDING_TYPES));
var hour = z.number().min(0).max(TIME_SETTING_MAX);
/**
* Regions whose Time_Setting the city may change (Req 15.1). The city state has no region list, so the
* owned set is the Capital plus every Region the city holds a Regional_Currency balance or a stored
* Time_Setting for. Purchased Regions always hold one of those once the player has used them.
*/
function ownedRegionIdsFor(city) {
	return [.../* @__PURE__ */ new Set([
		CAPITAL_REGION_ID,
		...Object.keys(city.regionalCurrency ?? {}),
		...Object.keys(city.regionTimeSettings ?? {})
	])];
}
var none = z.strictObject({}).default({});
var IDEMPOTENCY_KEY = /^[A-Za-z0-9._:-]{8,128}$/;
function action(kind, payload) {
	return z.strictObject({
		kind: z.literal(kind),
		payload,
		cityVersion: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
		idempotencyKey: z.string().regex(IDEMPOTENCY_KEY)
	});
}
var building = z.strictObject({ buildingId: entityId });
var buildingRecipe = z.strictObject({ buildingId: entityId });
var CityActionSchema = z.discriminatedUnion("kind", [
	action("placeBuilding", z.strictObject({
		type: buildingType,
		x: coord,
		y: coord,
		rotation: rotation.optional()
	})),
	action("expandPlot", z.strictObject({ plotId })),
	action("demolishBuilding", building),
	action("placeRoadPath", z.strictObject({
		tiles,
		roadType: roadType.default("dirt")
	})),
	action("upgradeRoad", z.strictObject({ segmentId: entityId })),
	action("bulldozeRoadPath", z.strictObject({ tiles })),
	action("bulldozeBuilding", building),
	action("moveBuilding", z.strictObject({
		buildingId: entityId,
		x: coord,
		y: coord,
		rotation: rotation.optional()
	})),
	action("upgradeBuilding", building),
	action("collectTaxes", none),
	action("collectBuildingOutput", building),
	action("startProductionJob", building),
	action("setBuildingAutoRun", z.strictObject({
		buildingId: entityId,
		autoRun: z.boolean()
	})),
	action("cancelProductionJob", z.strictObject({ jobId: entityId })),
	action("startFactoryJob", buildingRecipe.extend({ recipeId: factoryRecipeId })),
	action("collectFactoryJob", z.strictObject({
		buildingId: entityId,
		jobId: entityId
	})),
	action("cancelFactoryJob", z.strictObject({
		buildingId: entityId,
		jobId: entityId
	})),
	action("startCraftJob", buildingRecipe.extend({ recipeId: itemRecipeId })),
	action("collectCraftJob", z.strictObject({
		buildingId: entityId,
		jobId: entityId
	})),
	action("purchaseCraftSlot", building),
	action("cancelCraftJob", z.strictObject({
		buildingId: entityId,
		jobId: entityId
	})),
	action("deliverMaterial", z.strictObject({
		buildingId: entityId,
		material: storableId,
		qty: quantity
	})),
	action("requestResidentialUpgrade", building),
	action("discardItem", z.strictObject({
		itemId: discardable,
		qty: quantity
	})),
	action("spendCityCashSpeedup", z.strictObject({
		buildingId: entityId,
		timer: z.discriminatedUnion("kind", [
			z.strictObject({ kind: z.literal("building") }),
			z.strictObject({ kind: z.literal("plan") }),
			z.strictObject({
				kind: z.literal("job"),
				jobId: entityId
			})
		]).optional()
	})),
	action("claimObjective", z.strictObject({ objectiveId: entityId })),
	action("rerollObjectives", z.strictObject({ objectiveId: entityId.optional() }).default({})),
	action("claimAchievementTier", z.strictObject({
		achievementId: entityId,
		tierIndex: z.number().int().min(0).max(50)
	})),
	action("chooseEconomicFocus", z.strictObject({ focus: z.enum(FOCUS_IDS) })),
	action("startTech", z.strictObject({ techId: z.enum(TECH_IDS) })),
	action("municipalTrade", z.strictObject({
		side: z.enum(["buy", "sell"]),
		itemId: z.enum(STORABLE_IDS),
		qty: quantity
	})),
	action("claimEventReward", none),
	action("refreshCargoAndDeals", none),
	action("completeCitizenDeal", z.strictObject({ dealId: entityId })),
	action("declineCitizenDeal", z.strictObject({ dealId: entityId })),
	action("exportRegionalGood", z.strictObject({
		buildingId: entityId,
		qty: z.number().int().min(1).max(1e3).optional()
	})),
	action("refreshExportHq", none),
	action("exportHqLoadCell", z.strictObject({
		buildingId: entityId,
		row: z.number().int().min(0).max(8),
		cell: z.number().int().min(0).max(8)
	})),
	action("repairBuilding", building),
	action("setDisastersEnabled", z.strictObject({ enabled: z.boolean() })),
	action("createListing", z.strictObject({
		buildingId: entityId,
		itemId: storableId,
		qty: quantity,
		price: z.number().int().min(1).max(999999999)
	})),
	action("collectListingProceeds", z.strictObject({ listingId: entityId })),
	action("cancelListing", z.strictObject({ listingId: entityId })),
	action("collectReturnQueue", z.strictObject({ itemId: storableId })),
	action("purchaseDepotSlot", building),
	action("buyGlobalOffer", z.strictObject({ offerId: entityId })),
	action("buyMunicipalSpecial", z.strictObject({
		itemId: z.enum(MUNICIPAL_SPECIAL_IDS),
		qty: quantity
	})),
	action("buyTrain", z.strictObject({ lineId: entityId })),
	action("purchaseTrainCar", z.strictObject({ carId: entityId })),
	action("setTrainConfig", z.strictObject({
		lineId: entityId,
		trainId: entityId,
		carIds: z.array(entityId).max(32)
	})),
	action("dispatchTrain", z.strictObject({
		lineId: entityId,
		trainId: entityId,
		slotIndex: z.number().int().min(0).max(64)
	})),
	action("claimTrainPassTier", z.strictObject({ tier: z.number().int().min(1).max(100) })),
	action("placeOmegaBuilding", z.strictObject({
		type: omegaBuildingType,
		x: coord,
		y: coord
	})),
	action("upgradeOmegaBuilding", building),
	action("collectNeoBank", none),
	action("startLabProduction", z.strictObject({
		buildingId: entityId,
		componentId: entityId
	})),
	action("startResearch", z.strictObject({
		buildingId: entityId,
		componentId: entityId
	})),
	action("sellToNeoMall", z.strictObject({
		buildingId: entityId,
		goodId: entityId,
		qty: quantity
	})),
	action("requestSkyBridge", z.strictObject({
		anchorA: entityId,
		anchorB: entityId
	})),
	action("refreshOmegaAdvisors", none),
	action("acceptOmegaAdvisorOffer", z.strictObject({ offerId: entityId })),
	action("declineOmegaAdvisorOffer", z.strictObject({ offerId: entityId })),
	action("completeRecoveryAction", z.strictObject({
		buildingId: entityId,
		actionId: entityId
	})),
	action("setRegionTimeOfDay", z.strictObject({
		regionId: entityId,
		hour
	})),
	action("upgradeFestivalBuilding", building),
	action("claimFestivalTier", z.strictObject({ tier: z.number().int().min(1).max(100) })),
	action("upgradeHotSpot", z.strictObject({ buildingId: entityId })),
	action("launchVuDisaster", z.strictObject({
		disasterType: z.enum(ids(VU_DISASTER_IDS)),
		x: coord,
		y: coord
	})),
	action("upgradeVuTower", none),
	action("setTimeOfDay", z.strictObject({
		mode: z.enum([
			"cycle",
			"sunrise",
			"noon",
			"sunset",
			"midnight"
		]),
		paused: z.boolean()
	})),
	action("buyArchitectOffer", z.strictObject({ itemId: z.enum(ids(ARCHITECT_POOL.map((p) => p.itemId))) }))
]);
/** Maps a validated request to its Engine call. The client never supplies `now`. */
function engineCallFor(req) {
	switch (req.kind) {
		case "placeBuilding": {
			const p = req.payload;
			return (c, now, k, granted) => placeBuilding(c, {
				type: p.type,
				x: p.x,
				y: p.y,
				rotation: p.rotation
			}, now, k, granted);
		}
		case "expandPlot": {
			const p = req.payload;
			return (c, now, k) => expandPlot(c, p.plotId, now, k);
		}
		case "demolishBuilding": {
			const p = req.payload;
			return (c, now, k) => demolishBuilding(c, p.buildingId, now, k);
		}
		case "placeRoadPath": {
			const p = req.payload;
			return (c, now, k) => placeRoadPath(c, p.tiles, now, k, p.roadType);
		}
		case "upgradeRoad": {
			const p = req.payload;
			return (c, now, k) => upgradeRoad(c, p.segmentId, now, k);
		}
		case "bulldozeRoadPath": {
			const p = req.payload;
			return (c, now, k) => bulldozeRoadPath(c, p.tiles, now, k);
		}
		case "bulldozeBuilding": {
			const p = req.payload;
			return (c, now, k) => bulldozeBuilding(c, p.buildingId, now, k);
		}
		case "moveBuilding": {
			const p = req.payload;
			return (c, now, k) => moveBuilding(c, p.buildingId, p.x, p.y, p.rotation, now, k);
		}
		case "upgradeBuilding": {
			const p = req.payload;
			return (c, now, k) => upgradeBuilding(c, p.buildingId, now, k);
		}
		case "collectTaxes": return (c, now, k) => collectTaxes(c, now, k);
		case "collectBuildingOutput": {
			const p = req.payload;
			return (c, now, k) => collectBuildingOutput(c, p.buildingId, now, k);
		}
		case "startProductionJob": {
			const p = req.payload;
			return (c, now, k) => startProductionJob(c, p.buildingId, now, k);
		}
		case "setBuildingAutoRun": {
			const p = req.payload;
			return (c, now, k) => setBuildingAutoRun(c, p.buildingId, p.autoRun, now, k);
		}
		case "cancelProductionJob": {
			const p = req.payload;
			return (c, now, k) => cancelProductionJob(c, p.jobId, now, k);
		}
		case "startFactoryJob": {
			const p = req.payload;
			return (c, now, k) => startFactoryJob(c, p.buildingId, p.recipeId, now, k);
		}
		case "collectFactoryJob": {
			const p = req.payload;
			return (c, now, k) => collectFactoryJob(c, p.buildingId, p.jobId, now, k);
		}
		case "cancelFactoryJob": {
			const p = req.payload;
			return (c, now, k) => cancelFactoryJob(c, p.buildingId, p.jobId, now, k);
		}
		case "startCraftJob": {
			const p = req.payload;
			return (c, now, k) => startCraftJob(c, p.buildingId, p.recipeId, now, k);
		}
		case "collectCraftJob": {
			const p = req.payload;
			return (c, now, k) => collectCraftJob(c, p.buildingId, p.jobId, now, k);
		}
		case "purchaseCraftSlot": {
			const p = req.payload;
			return (c, now, k) => purchaseCraftSlot(c, p.buildingId, now, k);
		}
		case "cancelCraftJob": {
			const p = req.payload;
			return (c, now, k) => cancelCraftJob(c, p.buildingId, p.jobId, now, k);
		}
		case "deliverMaterial": {
			const p = req.payload;
			return (c, now, k) => deliverMaterial(c, p.buildingId, p.material, p.qty, now, k);
		}
		case "requestResidentialUpgrade": {
			const p = req.payload;
			return (c, now, k) => requestResidentialUpgrade(c, p.buildingId, now, k);
		}
		case "discardItem": {
			const p = req.payload;
			return (c, now, k) => discardItem(c, p.itemId, p.qty, now, k);
		}
		case "spendCityCashSpeedup": {
			const p = req.payload;
			return (c, now, k) => spendCityCashSpeedup(c, p.buildingId, now, k, p.timer ?? { kind: "building" });
		}
		case "claimObjective": {
			const p = req.payload;
			return (c, now, k) => claimObjective(c, p.objectiveId, now, k);
		}
		case "rerollObjectives": {
			const p = req.payload;
			return (c, now, k) => rerollObjectives(c, now, k, p.objectiveId);
		}
		case "claimAchievementTier": {
			const p = req.payload;
			return (c, now, k) => claimAchievementTier(c, p.achievementId, p.tierIndex, now, k);
		}
		case "chooseEconomicFocus": {
			const p = req.payload;
			return (c, now, k) => chooseEconomicFocus(c, p.focus, now, k);
		}
		case "startTech": {
			const p = req.payload;
			return (c, now, k) => startTech(c, p.techId, now, k);
		}
		case "municipalTrade": {
			const p = req.payload;
			return (c, now, k) => municipalTrade(c, p.side, p.itemId, p.qty, now, k);
		}
		case "claimEventReward": return (c, now, k) => claimEventReward(c, now, k);
		case "refreshCargoAndDeals": return (c, now, k) => refreshCargoAndDeals(c, now, k);
		case "exportRegionalGood": {
			const p = req.payload;
			return (c, _now, k) => exportRegionalGood(c, p.buildingId, p.qty ?? 1, k);
		}
		case "refreshExportHq": return (c, now, k) => refreshExportHq(c, now, k);
		case "exportHqLoadCell": {
			const p = req.payload;
			return (c, now, k) => loadExportHqCell(c, p.buildingId, p.row, p.cell, now, k);
		}
		case "completeCitizenDeal": {
			const p = req.payload;
			return (c, now, k) => completeCitizenDeal(c, p.dealId, now, k);
		}
		case "declineCitizenDeal": {
			const p = req.payload;
			return (c, now, k) => declineCitizenDeal(c, p.dealId, now, k);
		}
		case "repairBuilding": {
			const p = req.payload;
			return (c, now, k) => repairBuilding$1(c, p.buildingId, now, k);
		}
		case "setDisastersEnabled": {
			const p = req.payload;
			return (c, now, k) => setDisastersEnabled(c, p.enabled, now, k);
		}
		case "createListing": {
			const p = req.payload;
			return (c, now, k) => createListing(c, p.buildingId, p.itemId, p.qty, p.price, now, k);
		}
		case "collectListingProceeds": {
			const p = req.payload;
			return (c, now, k) => collectListingProceeds(c, p.listingId, now, k);
		}
		case "cancelListing": {
			const p = req.payload;
			return (c, now, k) => cancelListing(c, p.listingId, now, k);
		}
		case "collectReturnQueue": {
			const p = req.payload;
			return (c, now, k) => collectReturnQueue(c, p.itemId, now, k);
		}
		case "purchaseDepotSlot": {
			const p = req.payload;
			return (c, now, k) => purchaseDepotSlot(c, p.buildingId, now, k);
		}
		case "buyGlobalOffer": {
			const p = req.payload;
			return (c, now, k) => buyGlobalOffer(c, p.offerId, now, k);
		}
		case "buyMunicipalSpecial": {
			const p = req.payload;
			return (c, now, k) => buyMunicipalSpecial(c, p.itemId, p.qty, now, k);
		}
		case "buyTrain": {
			const p = req.payload;
			return (c, now, k) => buyTrain(c, p.lineId, now, k);
		}
		case "purchaseTrainCar": {
			const p = req.payload;
			return (c, now, k) => purchaseTrainCar(c, p.carId, now, k);
		}
		case "setTrainConfig": {
			const p = req.payload;
			return (c, now, k) => setTrainConfig(c, p.lineId, p.trainId, p.carIds, now, k);
		}
		case "dispatchTrain": {
			const p = req.payload;
			return (c, now, k) => dispatchTrain(c, p.lineId, p.trainId, p.slotIndex, now, k);
		}
		case "claimTrainPassTier": {
			const p = req.payload;
			return (c, now, k) => claimTrainPassTier(c, p.tier, now, k);
		}
		case "placeOmegaBuilding": {
			const p = req.payload;
			return (c, now, k) => placeOmegaBuilding(c, p.type, p.x, p.y, now, k);
		}
		case "upgradeOmegaBuilding": {
			const p = req.payload;
			return (c, now, k) => upgradeOmegaBuilding(c, p.buildingId, now, k);
		}
		case "collectNeoBank": return (c, now, k) => collectNeoBank(c, now, k);
		case "startLabProduction": {
			const p = req.payload;
			return (c, now, k) => startLabProduction(c, p.buildingId, p.componentId, now, k);
		}
		case "startResearch": {
			const p = req.payload;
			return (c, now, k) => startResearch(c, p.buildingId, p.componentId, now, k);
		}
		case "sellToNeoMall": {
			const p = req.payload;
			return (c, now, k) => sellToNeoMall(c, p.buildingId, p.goodId, p.qty, now, k);
		}
		case "requestSkyBridge": {
			const p = req.payload;
			return (c, now, k) => requestSkyBridge(c, p.anchorA, p.anchorB, now, k);
		}
		case "refreshOmegaAdvisors": return (c, now) => ({
			ok: true,
			state: refreshOmegaAdvisors(c, now)
		});
		case "acceptOmegaAdvisorOffer": {
			const p = req.payload;
			return (c, now, k) => acceptOmegaAdvisorOffer(c, p.offerId, now, k);
		}
		case "declineOmegaAdvisorOffer": {
			const p = req.payload;
			return (c, now, k) => declineOmegaAdvisorOffer(c, p.offerId, now, k);
		}
		case "completeRecoveryAction": {
			const p = req.payload;
			return (c, now, k) => completeRecoveryAction(c, p.buildingId, p.actionId, now, k);
		}
		case "setRegionTimeOfDay": {
			const p = req.payload;
			return (c, _now, k) => setRegionTimeOfDay(c, p.regionId, p.hour, ownedRegionIdsFor(c), k);
		}
		case "upgradeFestivalBuilding": {
			const p = req.payload;
			return (c, now) => upgradeFestivalBuilding(c, p.buildingId, now);
		}
		case "claimFestivalTier": {
			const p = req.payload;
			return (c) => claimFestivalTier(c, p.tier);
		}
		case "upgradeHotSpot": {
			const p = req.payload;
			return (c, now, k) => upgradeHotSpot(c, p.buildingId, now, k);
		}
		case "launchVuDisaster": {
			const p = req.payload;
			return (c, now, k) => launchVuDisaster(c, p.disasterType, p.x, p.y, now, k);
		}
		case "upgradeVuTower": return (c, now, k) => upgradeVuTower(c, now, k);
		case "setTimeOfDay": {
			const p = req.payload;
			return (c, now, k) => setTimeOfDay(c, p.mode, p.paused, now, k);
		}
		case "buyArchitectOffer": {
			const p = req.payload;
			return (c, now, k) => buyArchitectOffer(c, p.itemId, now, k);
		}
	}
}
// lib/server/designClaims.ts
/**
* Design_Challenge track claims storage (Redis). One document per account:
* `doc:designclaims:{accountId}` -> { [rewardId]: claimedAtMs }.
*/
var TABLE$7 = "designclaims";
async function listDesignClaims(accountId, r = getRedis()) {
	const claims = await docGet(TABLE$7, accountId, r) ?? {};
	return Object.entries(claims).map(([rewardId, claimedAt]) => ({
		rewardId,
		claimedAt
	})).sort((a, b) => a.claimedAt - b.claimedAt || a.rewardId.localeCompare(b.rewardId));
}
async function addDesignClaim(accountId, rewardId, at = Date.now(), r = getRedis()) {
	const claims = { ...await docGet(TABLE$7, accountId, r) ?? {} };
	if (!(rewardId in claims)) {
		claims[rewardId] = at;
		await docSet(TABLE$7, accountId, claims, r);
	}
}
/** Reward ids in claim order (used by the action pipeline). */
async function claimedRewardIds(accountId, r = getRedis()) {
	return (await listDesignClaims(accountId, r)).map((c) => c.rewardId);
}
// lib/server/pipeline.ts
/** Returns the violated limit, or null when every balance and quantity is in range (Req 10.2, 10.3). */
function findLimitViolation(before, after) {
	for (const c of ["simoleons", "cityCash"]) {
		const v = after[c];
		if (!Number.isFinite(v) || v < 0) return ERROR_CODES.limitExceeded;
		if (v > CURRENCY.cap && v > before[c]) return ERROR_CODES.limitExceeded;
	}
	for (const qty of Object.values(after.inventory ?? {})) if (typeof qty === "number" && (!Number.isFinite(qty) || qty < 0)) return ERROR_CODES.limitExceeded;
	for (const [id, qty] of Object.entries(after.specialItems ?? {})) {
		const max = SPECIAL_ITEMS[id]?.maxHeld ?? 1e400;
		if (typeof qty !== "number" || !Number.isFinite(qty) || qty < 0) return ERROR_CODES.limitExceeded;
		if (qty > max && qty > (before.specialItems?.[id] ?? 0)) return ERROR_CODES.limitExceeded;
	}
	const used = storageUsed(after.inventory);
	if (used > storageCapacity(after) && used > storageUsed(before.inventory)) return ERROR_CODES.storageFull;
	return null;
}
var MAX_ATTEMPTS$1 = 4;
/** Applies one Action to an Account's City with optimistic concurrency. */
async function runAction(input) {
	const clock = input.clock ?? Date.now;
	const r = getRedis();
	for (let attempt = 0; attempt < MAX_ATTEMPTS$1; attempt++) {
		const loaded = await loadCity(input.accountId, { redis: r });
		if (!loaded.ok) return loaded.error === ERROR_CODES.newerVersion ? { kind: "newer_version" } : { kind: "not_found" };
		const stored = loaded.city;
		const now = clock();
		let replay;
		try {
			replay = await checkReplay(input.accountId, input.idempotencyKey, input.requestHash, r);
		} catch (e) {
			if (e instanceof IdempotencyMismatchError) return { kind: "key_reuse" };
			throw e;
		}
		if (replay) return {
			kind: "replayed",
			body: replay.result
		};
		if (stored.version !== input.cityVersion) return {
			kind: "version_conflict",
			city: settle(stored.state, now).state,
			cityVersion: stored.version,
			serverTime: now
		};
		const settled = settle(stored.state, now).state;
		const granted = grantedRewardBuildings(await claimedRewardIds(input.accountId, r));
		const result = input.apply(settled, now, input.idempotencyKey, granted);
		if (!result.ok) return {
			kind: "engine_rejected",
			code: result.error.code,
			message: result.error.message,
			serverTime: now
		};
		const next = result.state;
		const violation = findLimitViolation(stored.state, next);
		if (violation) return {
			kind: "limit_exceeded",
			code: violation,
			serverTime: now
		};
		let body;
		const committed = await commitCity(input.accountId, next, stored.version, {
			redis: r,
			lastSettledAt: new Date(now),
			extra: async (txn) => {
				await writeLedger(txn, input.accountId, stored.id, stored.state, next, input.reason, now);
				const { recordEventAction } = await Promise.resolve().then(() => regionEvents_exports);
				const { recordSeasonAction } = await Promise.resolve().then(() => seasons_exports);
				const { recordCityWarAction } = await Promise.resolve().then(() => cityWars_exports);
				if (stored.regionId) await recordEventAction(txn, input.accountId, stored.regionId, input.reason, now);
				await recordSeasonAction(txn, input.accountId, input.reason, now);
				await recordCityWarAction(txn, input.accountId, input.reason, now);
				body = {
					city: next,
					cityVersion: stored.version + 1,
					serverTime: now,
					events: result.events ?? []
				};
				await recordAppliedInTxn(input.accountId, input.idempotencyKey, input.requestHash, body, txn);
			}
		});
		if (committed.ok) return {
			kind: "applied",
			body
		};
		if (committed.error === ERROR_CODES.versionConflict) continue;
		return committed.error === ERROR_CODES.notFound ? { kind: "not_found" } : {
			kind: "version_conflict",
			city: stored.state,
			cityVersion: stored.version,
			serverTime: now
		};
	}
	const loaded = await loadCity(input.accountId, { redis: r });
	if (!loaded.ok) return { kind: "not_found" };
	return {
		kind: "version_conflict",
		city: settle(loaded.city.state, clock()).state,
		cityVersion: loaded.city.version,
		serverTime: clock()
	};
}
/** Maps a pipeline result to the HTTP response (design: Engine rejections are 200 with `ok: false`). */
function toActionResponse(ctx, r) {
	switch (r.kind) {
		case "applied": return Response.json({
			ok: true,
			...r.body
		});
		case "replayed": return Response.json(r.body);
		case "version_conflict":
			logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.versionConflict);
			return Response.json({
				ok: false,
				error: ERROR_CODES.versionConflict,
				city: r.city,
				cityVersion: r.cityVersion,
				serverTime: r.serverTime
			}, { status: 409 });
		case "engine_rejected":
			logRejection(ctx.requestId, ctx.accountId, r.code);
			return Response.json({
				ok: false,
				error: r.code,
				message: r.message,
				serverTime: r.serverTime
			});
		case "limit_exceeded":
			logRejection(ctx.requestId, ctx.accountId, r.code);
			return Response.json({
				ok: false,
				error: r.code,
				serverTime: r.serverTime
			});
		case "key_reuse":
			logRejection(ctx.requestId, ctx.accountId, "idempotency_key_reuse");
			return errorResponse(409, ERROR_CODES.invalidRequest, { idempotencyKey: "key_reused_with_different_content" });
		case "newer_version": return errorResponse(409, ERROR_CODES.newerVersion);
		case "not_found": return errorResponse(404, ERROR_CODES.notFound);
	}
}
/** Loads the City settled to Server_Time without persisting the settlement (Req 9.5, 11.8). */
async function loadSettledCity(accountId, clock = Date.now) {
	const loaded = await loadCity(accountId);
	if (!loaded.ok) return loaded;
	const serverTime = clock();
	return {
		ok: true,
		city: settle(loaded.city.state, serverTime).state,
		cityVersion: loaded.city.version,
		serverTime
	};
}
// app/api/city/action/route.ts
var route_exports$73 = /* @__PURE__ */ __exportAll({
	POST: () => POST$48,
	dynamic: () => dynamic$73,
	runtime: () => runtime$71
});
var runtime$71 = "nodejs";
var dynamic$73 = "force-dynamic";
var BodySchema$3 = z.preprocess(stripClientTimestamps, CityActionSchema);
/** POST /api/city/action: runs one Engine Action through the pipeline (Req 9.4, 9.7, 9.10, 9.11). */
var POST$48 = withDatabaseGuard(withAuth(async (req, ctx) => {
	if (!checkCsrf(req)) {
		logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin);
		return errorResponse(403, ERROR_CODES.forbiddenOrigin);
	}
	return withValidation(BodySchema$3, async (_req, body) => {
		try {
			return toActionResponse(ctx, await runAction({
				accountId: ctx.accountId,
				cityVersion: body.cityVersion,
				idempotencyKey: body.idempotencyKey,
				requestHash: hashRequest({
					kind: body.kind,
					payload: body.payload
				}),
				reason: body.kind,
				apply: engineCallFor(body)
			}));
		} catch (err) {
			if (isDatabaseUnavailable(err)) throw err;
			console.error("action commit failed", {
				requestId: ctx.requestId,
				accountId: ctx.accountId,
				kind: body.kind,
				err
			});
			logRejection(ctx.requestId, ctx.accountId, "action_not_applied");
			return errorResponse(503, ERROR_CODES.databaseUnavailable);
		}
	})(req, ctx);
}));
// lib/server/saveMigration.ts
async function migrateLocalSave(_accountId, _save, _clock) {
	return {
		ok: false,
		error: ERROR_CODES.invalidSave
	};
}
async function migrateStoredCity(_accountId, _clock = Date.now) {
	return {
		ok: true,
		migrated: false
	};
}
// app/api/city/migrate/route.ts
var route_exports$72 = /* @__PURE__ */ __exportAll({
	POST: () => POST$47,
	dynamic: () => dynamic$72
});
var dynamic$72 = "force-dynamic";
z.object({ save: z.object({
	v: z.number().int().optional(),
	city: z.record(z.string(), z.unknown())
}) });
/** POST /api/city/migrate: Local_Save upload. On Reddit there are no local saves; always invalid_save. */
var POST$47 = withDatabaseGuard(withAuth(async (req, ctx, body) => {
	const r = await migrateLocalSave(ctx.accountId, body.save);
	if (!r.ok) {
		logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.invalidSave);
		return errorResponse(400, ERROR_CODES.invalidSave, { save: r.error });
	}
	return Response.json({
		ok: true,
		city: r.city,
		cityVersion: r.cityVersion,
		serverTime: r.serverTime,
		messages: r.warnings
	}, { headers: { "Cache-Control": "no-store" } });
}));
// lib/server/regions.ts
/**
* Region assignment and change (Req 19.1, 19.2, 19.6, 19.7, 19.8).
*
* Devvit port: a subreddit installation is a single Region — the "region" is
* `context.subredditName`. There is exactly one Region per installation, so
* Region_Change always resolves to `same_region`.
*/
/** The Region id for this installation (the subreddit name). */
async function currentRegionId(_r = getRedis()) {
	try {
		return context.subredditName || "subreddit";
	} catch {
		return "subreddit";
	}
}
/**
* Gives a City that has no Region one. Cheap no-op when the City already has
* a Region (Req 19.1).
*/
async function ensureRegion(accountId, _clock = Date.now) {
	const meta = await cityMeta(accountId);
	if (!meta) return null;
	if (meta.regionId) return meta.regionId;
	const regionId = await currentRegionId();
	await setCityRegionId(accountId, regionId);
	return regionId;
}
async function getRegionMap(accountId, now = Date.now()) {
	const regionId = await ensureRegion(accountId);
	if (!regionId) return {
		ok: false,
		error: ERROR_CODES.notFound
	};
	const cities = (await allCityMeta()).filter((m) => m.regionId === regionId).sort((a, b) => a.username.localeCompare(b.username) || a.id.localeCompare(b.id));
	const own = cities.find((c) => c.accountId === accountId);
	const last = own?.regionChangedAt ? Date.parse(own.regionChangedAt) : null;
	const next = last !== null && last + 2592e6 > now ? last + REGION_CHANGE_COOLDOWN_MS : null;
	return {
		ok: true,
		region: {
			regionId,
			cityCount: cities.length,
			maxCities: MARKET.regionMaxCities,
			nextChangeAt: next,
			cities: cities.map((r) => ({
				cityId: r.id,
				ownerName: r.username,
				level: r.level,
				population: r.population
			}))
		}
	};
}
/**
* Moves the Account's City to `targetRegionId`. With a single Region per
* installation every target resolves to `same_region`.
*/
async function changeRegion(accountId, targetRegionId, now = Date.now()) {
	await ensureRegion(accountId);
	await currentRegionId();
	const loaded = await loadCity(accountId);
	if (!loaded.ok) return {
		ok: false,
		error: ERROR_CODES.notFound
	};
	const city = loaded.city;
	const check = checkRegionChange({
		currentRegionId: city.regionId,
		target: {
			id: targetRegionId,
			cityCount: 1
		},
		lastChangedAt: city.regionChangedAt ? city.regionChangedAt.getTime() : null,
		now
	});
	if (!check.ok) {
		if (check.error === "region_cooldown") {
			const retryAt = (city.regionChangedAt?.getTime() ?? now) + REGION_CHANGE_COOLDOWN_MS;
			return {
				ok: false,
				error: ERROR_CODES.regionCooldown,
				fields: { region: "cooldown" },
				retryAt
			};
		}
		if (check.error === "region_full") return {
			ok: false,
			error: ERROR_CODES.regionFull,
			fields: { region: "full" }
		};
		if (check.error === "same_region") return {
			ok: false,
			error: ERROR_CODES.invalidRequest,
			fields: { regionId: "same_region" }
		};
		return {
			ok: false,
			error: ERROR_CODES.notFound,
			fields: { regionId: "unknown_region" }
		};
	}
	return {
		ok: false,
		error: ERROR_CODES.invalidRequest,
		fields: { regionId: "unknown_region" }
	};
}
// lib/server/accounts.ts
var accounts_exports = /* @__PURE__ */ __exportAll({ getAccount: () => getAccount });
var ACCOUNT_TABLE = "account";
async function getAccount(accountId, r = getRedis()) {
	return docGet(ACCOUNT_TABLE, accountId, r);
}
async function putAccount(account, r = getRedis()) {
	await docSet(ACCOUNT_TABLE, account.id, account, r);
}
/**
* Returns the Account for `accountId`, creating the record and the initial
* City on first use. Idempotent: concurrent first requests converge on the
* same City because `createCity` is atomic.
*/
async function ensureAccount(accountId, username, r = getRedis()) {
	let account = await getAccount(accountId, r);
	if (!account) {
		account = {
			id: accountId,
			username: username ?? currentUsername() ?? accountId,
			createdAt: Date.now()
		};
		await putAccount(account, r);
	}
	const regionId = await currentRegionId(r);
	const city = await createCity(accountId, createInitialCity(`city-${accountId}`, Date.now()), {
		regionId,
		username: account.username,
		redis: r
	});
	return {
		ok: true,
		accountId,
		username: account.username,
		cityCreated: city.ok
	};
}
// lib/server/legacyTrade.ts
async function convertLegacyTrade(accountId, _clock = Date.now, r = getRedis()) {
	return {
		converted: 0,
		listingsRemoved: 0
	};
}
// app/api/city/route.ts
var route_exports$71 = /* @__PURE__ */ __exportAll({
	GET: () => GET$35,
	dynamic: () => dynamic$71,
	runtime: () => runtime$70
});
var runtime$70 = "nodejs";
var dynamic$71 = "force-dynamic";
/** GET /api/city: the City settled to Server_Time, with `serverTime` and `cityVersion` (Req 9.5, 11.8). */
var GET$35 = withDatabaseGuard(withAuth(async (_req, ctx) => {
	const redditUsername = await reddit.getCurrentUsername().catch(() => void 0);
	const account = await ensureAccount(ctx.accountId, redditUsername);
	if (!account.ok) return errorResponse(404, account.error);
	await ensureRegion(ctx.accountId);
	await convertLegacyTrade(ctx.accountId);
	await migrateStoredCity(ctx.accountId);
	const r = await loadSettledCity(ctx.accountId);
	if (!r.ok) return r.error === ERROR_CODES.newerVersion ? errorResponse(409, ERROR_CODES.newerVersion) : errorResponse(404, ERROR_CODES.notFound);
	return okResponse({
		city: r.city,
		cityVersion: r.cityVersion,
		serverTime: r.serverTime,
		username: account.username
	}, { headers: { "Cache-Control": "no-store" } });
}));
// lib/game/satellite.ts
/**
* Unlock state of a region on the Region_Ladder (Req 10.3, 10.4, 10.6). The list, order and gates come from
* `OFFICIAL_REGIONS` only: a `capital_level` gate needs that Capital_City level, a `population` gate needs that
* total Population. Monotonic in both inputs. Unknown and legacy ids return undefined.
*/
function regionUnlockStatus(themeId, capitalLevel, totalPopulation) {
	const region = OFFICIAL_REGIONS.find((r) => r.id === themeId);
	if (!region) return void 0;
	if (region.gate.kind === "capital_level") return {
		themeId,
		unlocked: capitalLevel >= region.gate.level,
		condition: "capital_level",
		required: region.gate.level,
		progress: capitalLevel
	};
	const required = region.gate.threshold;
	return {
		themeId,
		unlocked: totalPopulation >= required,
		condition: "total_population",
		required,
		progress: totalPopulation
	};
}
/** Whether an Account may found a Satellite_City in a region now (Req 10.2, 10.3, 10.4, 10.6). */
function checkSatelliteCreation(input) {
	const unlock = regionUnlockStatus(input.themeId, input.capitalLevel, input.totalPopulation);
	if (!unlock) return {
		ok: false,
		error: "unknown_theme"
	};
	if (input.existingThemes.includes(input.themeId)) return {
		ok: false,
		error: "limit_reached"
	};
	if (!unlock.unlocked) return {
		ok: false,
		error: "region_locked",
		unlock
	};
	return { ok: true };
}
/**
* A new Satellite_City: its own empty grid, Inventory and settlement time
* (Req 26.4). It starts at the owner's level with no currency, so founding
* one grants nothing the main City could not already hold.
*/
function createSatelliteCity(id, accountId, themeId, ownerLevel, now) {
	const base = createInitialCity(id, now);
	return {
		...base,
		level: ownerLevel,
		simoleons: 0,
		cityCash: 0,
		inventory: Object.fromEntries(Object.keys(base.inventory).map((k) => [k, 0])),
		buildings: [],
		satelliteOf: accountId,
		satelliteTheme: themeId
	};
}
var TRANSFERABLE = /* @__PURE__ */ new Set([
	...RESOURCES,
	...MATERIAL_IDS,
	...ITEM_IDS
]);
/**
* Moves items from `source` to `destination` in one step (Req 26.6-26.8).
* Each quantity must be a positive integer within the source's stock, and the
* destination may not exceed its Storage_Capacity. All-or-nothing: any
* rejection returns no new state, so neither Inventory changes.
* Total quantity per item across both Inventories is conserved (Req 26.10).
*/
function transferItems(source, destination, items) {
	const entries = Object.entries(items);
	if (entries.length === 0) return {
		ok: false,
		code: "invalid_request",
		field: "items"
	};
	let total = 0;
	for (const [id, qty] of entries) {
		if (!TRANSFERABLE.has(id)) return {
			ok: false,
			code: "invalid_request",
			field: id
		};
		if (typeof qty !== "number" || !Number.isInteger(qty) || qty <= 0) return {
			ok: false,
			code: "invalid_request",
			field: id
		};
		if (qty > (source.inventory[id] ?? 0)) return {
			ok: false,
			code: "insufficient_input",
			field: id
		};
		total += qty;
	}
	if (storageUsed(destination.inventory) + total > storageCapacity(destination)) return {
		ok: false,
		code: "storage_full",
		field: "items"
	};
	const out = { ...source.inventory };
	const into = { ...destination.inventory };
	for (const [id, qty] of entries) {
		out[id] = (out[id] ?? 0) - qty;
		into[id] = (into[id] ?? 0) + qty;
	}
	return {
		ok: true,
		source: {
			...source,
			inventory: out
		},
		destination: {
			...destination,
			inventory: into
		}
	};
}
// lib/server/satellite.ts
var TABLE$6 = "satellite";
async function satellitesOf(accountId, r = getRedis()) {
	return (await tableAll(TABLE$6, r)).filter((s) => s.accountId === accountId);
}
function toStored(d) {
	const theme = officialRegionId(d.theme) ?? d.theme;
	let state = migrateRegion(d.state).city;
	if (state.satelliteTheme !== void 0 && state.satelliteTheme !== theme && !isRetiredRegion(d.theme)) state = {
		...state,
		satelliteTheme: theme
	};
	return {
		id: d.id,
		accountId: d.accountId,
		theme,
		version: d.version,
		state,
		lastSettledAt: new Date(d.lastSettledAt)
	};
}
var fail$12 = (error, fields) => ({
	ok: false,
	error,
	...fields ? { fields } : {}
});
/** Founds the Account's Satellite_City in a Themed_Region, one per region (Req 10.2-10.4, 10.6). */
async function createSatellite(accountId, themeId, clock = Date.now) {
	const r = getRedis();
	const main = await loadCity(accountId, { redis: r });
	if (!main.ok) return fail$12(ERROR_CODES.notFound);
	const now = clock();
	const existing = (await satellitesOf(accountId, r)).map(toStored);
	const totalPopulation = main.city.state.population + existing.reduce((sum, e) => sum + (e.state.population ?? 0), 0);
	const check = checkSatelliteCreation({
		capitalLevel: main.city.state.level,
		totalPopulation,
		existingThemes: existing.map((e) => e.theme),
		themeId
	});
	if (!check.ok) {
		if (check.error === "limit_reached") return fail$12(ERROR_CODES.limitExceeded, { satellite: "limit_reached" });
		if (check.error === "region_locked") {
			const { condition, required, progress } = check.unlock;
			return fail$12(ERROR_CODES.forbidden, {
				region: "region_locked",
				condition,
				required: String(required),
				progress: String(progress)
			});
		}
		return fail$12(ERROR_CODES.invalidRequest, { themeId: "unknown_theme" });
	}
	const id = randomUUID();
	const doc = {
		id,
		accountId,
		theme: themeId,
		version: 0,
		state: createSatelliteCity(id, accountId, themeId, main.city.state.level, now),
		lastSettledAt: now
	};
	await docSet(TABLE$6, id, doc, r);
	await writeAudit(r, accountId, "satellite_created", {
		satelliteId: id,
		theme: themeId
	}, now);
	return {
		ok: true,
		satellite: toStored(doc),
		serverTime: now
	};
}
/** The Account's Satellite_Cities settled to Server_Time and the region ladder (Req 10.6, 26.9). */
async function getSatellite(accountId, clock = Date.now) {
	const r = getRedis();
	const serverTime = clock();
	const docs = (await satellitesOf(accountId, r)).map(toStored).filter((s) => officialRegionId(s.theme) !== null || OFFICIAL_REGIONS.some((t) => t.id === s.theme));
	const unmapped = (await satellitesOf(accountId, r)).map(toStored).filter((s) => officialRegionId(s.theme) === null && !OFFICIAL_REGIONS.some((t) => t.id === s.theme)).map((s) => s.theme);
	const main = await loadCity(accountId, { redis: r });
	const mainState = main.ok ? main.city.state : null;
	const satellites = docs.map((satellite) => ({
		satellite,
		city: settle(satellite.state, serverTime).state
	}));
	const totalPopulation = (mainState?.population ?? 0) + docs.reduce((sum, s) => sum + (s.state.population ?? 0), 0);
	const regions = OFFICIAL_REGIONS.flatMap((t) => regionUnlockStatus(t.id, mainState?.level ?? 0, totalPopulation) ?? []);
	return {
		satellite: satellites[0]?.satellite ?? null,
		city: satellites[0]?.city ?? null,
		satellites,
		regions,
		unmappedRegions: unmapped,
		serverTime
	};
}
/** Debits one Inventory and credits the other, committing both Cities atomically-ish (Req 26.6-26.9). */
async function transferBetweenCities(input) {
	const clock = input.clock ?? Date.now;
	const r = getRedis();
	const kv = r;
	const main = await loadCity(input.accountId, { redis: r });
	if (!main.ok) return {
		ok: false,
		error: main.error
	};
	const sats = (await satellitesOf(input.accountId, r)).map(toStored);
	const sat = input.themeId ? sats.find((x) => x.theme === input.themeId) : sats[0];
	if (!sat) return {
		ok: false,
		error: ERROR_CODES.notFound,
		fields: { satellite: "none" }
	};
	const now = clock();
	let replay;
	try {
		replay = await checkReplay(input.accountId, input.idempotencyKey, input.requestHash, kv);
	} catch (e) {
		if (e instanceof IdempotencyMismatchError) return {
			ok: false,
			error: ERROR_CODES.invalidRequest,
			fields: { idempotencyKey: "key_reused_with_different_content" }
		};
		throw e;
	}
	if (replay) return {
		ok: true,
		replayed: true,
		body: replay.result
	};
	if (main.city.version !== input.cityVersion) return {
		ok: false,
		error: ERROR_CODES.versionConflict,
		conflict: {
			city: main.city.state,
			cityVersion: main.city.version,
			satellite: sat.state,
			satelliteVersion: sat.version,
			serverTime: now
		}
	};
	const mainSettled = settle(main.city.state, now).state;
	const satSettled = settle(sat.state, now).state;
	const toSatellite = input.direction === "to_satellite";
	const r2 = transferItems(toSatellite ? mainSettled : satSettled, toSatellite ? satSettled : mainSettled, input.items);
	if (!r2.ok) return {
		ok: false,
		error: r2.code === "insufficient_input" ? ERROR_CODES.insufficientFunds : ERROR_CODES.invalidRequest,
		fields: { reason: r2.code }
	};
	const nextMain = toSatellite ? r2.source : r2.destination;
	const nextSat = toSatellite ? r2.destination : r2.source;
	const committed = await commitCity(input.accountId, nextMain, main.city.version, {
		redis: r,
		lastSettledAt: new Date(now),
		extra: async (txn) => {
			await writeLedger(txn, input.accountId, main.city.id, main.city.state, nextMain, `satellite_transfer:${input.direction}`, now);
			const satDoc = await docGet(TABLE$6, sat.id, r) ?? {
				id: sat.id,
				accountId: sat.accountId,
				theme: sat.theme,
				version: sat.version,
				state: sat.state,
				lastSettledAt: sat.lastSettledAt.getTime()
			};
			satDoc.state = nextSat;
			satDoc.version += 1;
			satDoc.lastSettledAt = now;
			await docSet(TABLE$6, sat.id, satDoc, r);
			await writeAudit(txn, input.accountId, "satellite_transfer", {
				direction: input.direction,
				satelliteId: sat.id
			}, now);
			const body = {
				city: nextMain,
				cityVersion: main.city.version + 1,
				satellite: nextSat,
				satelliteVersion: satDoc.version,
				serverTime: now
			};
			await recordAppliedInTxn(input.accountId, input.idempotencyKey, input.requestHash, body, txn);
		}
	});
	if (!committed.ok) {
		if (committed.error === ERROR_CODES.versionConflict) return {
			ok: false,
			error: ERROR_CODES.versionConflict,
			conflict: {
				city: mainSettled,
				cityVersion: main.city.version,
				satellite: satSettled,
				satelliteVersion: sat.version,
				serverTime: now
			}
		};
		return {
			ok: false,
			error: committed.error
		};
	}
	return {
		ok: true,
		replayed: false,
		body: {
			city: nextMain,
			cityVersion: main.city.version + 1,
			satellite: nextSat,
			satelliteVersion: sat.version + 1,
			serverTime: now
		}
	};
}
// app/api/city/satellite/route.ts
var route_exports$70 = /* @__PURE__ */ __exportAll({
	GET: () => GET$34,
	POST: () => POST$46,
	dynamic: () => dynamic$70,
	runtime: () => runtime$69
});
var runtime$69 = "nodejs";
var dynamic$70 = "force-dynamic";
var CreateSchema = z.object({ themeId: z.string().min(1).max(64) }).strict();
/** GET /api/city/satellite: the Satellite_City settled to Server_Time, if any (Req 26.4, 26.9). */
var GET$34 = withDatabaseGuard(withAuth(async (_req, ctx) => {
	const r = await getSatellite(ctx.accountId);
	return okResponse({
		satellite: r.satellite ? {
			id: r.satellite.id,
			theme: r.satellite.theme,
			version: r.satellite.version,
			city: r.city
		} : null,
		satellites: r.satellites.map((x) => ({
			id: x.satellite.id,
			theme: x.satellite.theme,
			version: x.satellite.version,
			city: x.city
		})),
		regions: r.regions,
		themes: ALL_REGION_DEFS.filter((t) => OFFICIAL_REGIONS.some((o) => o.id === t.id)).map((t) => ({
			id: t.id,
			name: t.name,
			outputMultipliers: t.outputMultipliers,
			terrain: t.mapLayout.terrain,
			theme: t.theme
		})),
		unmappedRegions: r.unmappedRegions,
		serverTime: r.serverTime
	}, { headers: { "Cache-Control": "no-store" } });
}));
/** POST /api/city/satellite: founds the Account's Satellite_City in a Themed_Region (Req 26.1-26.3). */
var POST$46 = withDatabaseGuard(withAuth(async (req, ctx) => {
	if (!checkCsrf(req)) {
		logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin);
		return errorResponse(403, ERROR_CODES.forbiddenOrigin);
	}
	return withValidation(CreateSchema, async (_req, body) => {
		try {
			const r = await createSatellite(ctx.accountId, body.themeId);
			if (!r.ok) {
				logRejection(ctx.requestId, ctx.accountId, r.error);
				return errorResponse(r.error === ERROR_CODES.notFound ? 404 : r.error === ERROR_CODES.forbidden ? 403 : 400, r.error, r.fields);
			}
			return okResponse({
				satellite: {
					id: r.satellite.id,
					theme: r.satellite.theme,
					version: r.satellite.version,
					city: r.satellite.state
				},
				serverTime: r.serverTime
			});
		} catch (err) {
			if (isDatabaseUnavailable(err)) throw err;
			logRejection(ctx.requestId, ctx.accountId, "satellite_not_created");
			return errorResponse(503, ERROR_CODES.databaseUnavailable);
		}
	})(req, ctx);
}));
// app/api/city/transfer/route.ts
var route_exports$69 = /* @__PURE__ */ __exportAll({
	POST: () => POST$45,
	dynamic: () => dynamic$69,
	runtime: () => runtime$68
});
var runtime$68 = "nodejs";
var dynamic$69 = "force-dynamic";
var TransferSchema = z.object({
	direction: z.enum(["to_satellite", "to_main"]),
	items: z.record(z.string().min(1).max(64), z.number()).refine((r) => Object.keys(r).length <= 64),
	themeId: z.string().min(1).max(64).optional(),
	cityVersion: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
	idempotencyKey: z.string().regex(/^[A-Za-z0-9._:-]{8,128}$/)
}).strict();
/** POST /api/city/transfer: moves items between the City and its Satellite_City atomically (Req 26.6-26.8). */
var POST$45 = withDatabaseGuard(withAuth(async (req, ctx) => {
	if (!checkCsrf(req)) {
		logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin);
		return errorResponse(403, ERROR_CODES.forbiddenOrigin);
	}
	return withValidation(TransferSchema, async (_req, body) => {
		try {
			const r = await transferBetweenCities({
				accountId: ctx.accountId,
				direction: body.direction,
				items: body.items,
				themeId: body.themeId,
				cityVersion: body.cityVersion,
				idempotencyKey: body.idempotencyKey,
				requestHash: hashRequest({
					direction: body.direction,
					items: body.items,
					...body.themeId ? { themeId: body.themeId } : {}
				})
			});
			if (r.ok) return okResponse(r.body);
			logRejection(ctx.requestId, ctx.accountId, r.error);
			if (r.error === ERROR_CODES.versionConflict && r.conflict) return Response.json({
				ok: false,
				error: r.error,
				...r.conflict
			}, { status: 409 });
			return errorResponse(r.error === ERROR_CODES.notFound ? 404 : r.error === ERROR_CODES.versionConflict ? 409 : 400, r.error, r.fields);
		} catch (err) {
			if (isDatabaseUnavailable(err)) throw err;
			logRejection(ctx.requestId, ctx.accountId, "transfer_not_applied");
			return errorResponse(503, ERROR_CODES.databaseUnavailable);
		}
	})(req, ctx);
}));
// lib/game/cityWars.ts
var own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
/**
* Points per combat Action kind (Attack_Action, defence action, Disaster_Card
* ids). Every other kind, including building, upgrade and production Actions,
* scores 0 (7.2, 7.3).
*/
var CITY_WARS_POINTS = Object.freeze({
	...Object.fromEntries(Object.values(ATTACK_ACTIONS).map((a) => [a.id, a.points])),
	...Object.fromEntries(Object.values(DISASTER_CARDS).map((c) => [c.id, c.points]))
});
function pointsFor$1(actionKind) {
	return own(CITY_WARS_POINTS, actionKind) ? CITY_WARS_POINTS[actionKind] : 0;
}
/** Remaining cooldown in ms (0 when ready). `lastUsedAt` undefined means never used. */
function cooldownRemaining(actionId, lastUsedAt, now) {
	const def = own(ATTACK_ACTIONS, actionId) ? ATTACK_ACTIONS[actionId] : void 0;
	if (!def || lastUsedAt === void 0) return 0;
	return Math.max(0, lastUsedAt + def.cooldownMs - now);
}
/** Deducts an action's cost from the actor City (7.4). Does not check cooldown. */
function chargeAttackCost(actor, actionId) {
	if (!own(ATTACK_ACTIONS, actionId)) return {
		ok: false,
		error: "unknown_action"
	};
	const { cost } = ATTACK_ACTIONS[actionId];
	const s = cost.simoleons ?? 0;
	const c = cost.cityCash ?? 0;
	if (actor.simoleons < s || (actor.cityCash ?? 0) < c) return {
		ok: false,
		error: "unaffordable"
	};
	return {
		ok: true,
		state: {
			...actor,
			simoleons: actor.simoleons - s,
			cityCash: (actor.cityCash ?? 0) - c
		}
	};
}
/** Points an incoming attack is worth after the target's defence (7.8). */
function pointsAfterDefence(points, defenceActive) {
	if (!defenceActive) return points;
	return Math.floor(points * (100 - CITY_WARS_CONFIG.defenceReductionPercent) / 100);
}
function hashSeed(seed) {
	const s = String(seed);
	let h = 0x811c9dc5;
	for (let i = 0; i < s.length; i++) {
		h ^= s.charCodeAt(i);
		h = Math.imul(h, 16777619);
	}
	return h >>> 0;
}
function rngFor$1(seed) {
	let a = hashSeed(seed);
	return () => {
		a = a + 0x6d2b79f5 >>> 0;
		let t = a;
		t = Math.imul(t ^ t >>> 15, t | 1);
		t ^= t + Math.imul(t ^ t >>> 7, t | 61);
		return ((t ^ t >>> 14) >>> 0) / 4294967296;
	};
}
/**
* Applies an "attack" Attack_Action to the target City. Deterministic in
* (target state, action, seed): victims are chosen by a seeded shuffle of the
* target's non-road buildings sorted by id. Defence actions are not applied
* here (they have no target damage); use `defenceEndsAt`.
*/
function applyAttackAction(target, actionId, seed, defenceActive = false) {
	if (!own(ATTACK_ACTIONS, actionId)) return {
		ok: false,
		error: "unknown_action"
	};
	const def = ATTACK_ACTIONS[actionId];
	if (def.kind !== "attack") return {
		ok: false,
		error: "invalid_state"
	};
	const pool = target.buildings.filter((b) => b.type !== "road" && b.status === "active").map((b) => b.id).sort();
	if (pool.length === 0) return {
		ok: false,
		error: "no_target"
	};
	const rand = rngFor$1(seed);
	for (let i = pool.length - 1; i > 0; i--) {
		const j = Math.floor(rand() * (i + 1));
		[pool[i], pool[j]] = [pool[j], pool[i]];
	}
	const damaged = pool.slice(0, Math.min(def.hits, pool.length));
	const map = { ...target.damagedBuildings ?? {} };
	for (const id of damaged) map[id] = Math.min(CITY_WARS_CONFIG.maxBuildingDamage, (map[id] ?? 0) + def.damage);
	return {
		ok: true,
		state: {
			...target,
			damagedBuildings: map
		},
		points: pointsAfterDefence(def.points, defenceActive),
		damaged
	};
}
/** Simoleons to repair `damage` points on one building (7.9). */
function repairCost(damage) {
	return Math.max(0, Math.ceil(damage)) * CITY_WARS_CONFIG.repairCostPerDamagePoint;
}
/** Repairs one damaged building for its cost. */
function repairBuilding(city, buildingId) {
	const damage = city.damagedBuildings?.[buildingId];
	if (!damage || damage <= 0) return {
		ok: false,
		error: "not_damaged"
	};
	const cost = repairCost(damage);
	if (city.simoleons < cost) return {
		ok: false,
		error: "unaffordable"
	};
	const { [buildingId]: _removed, ...rest } = city.damagedBuildings ?? {};
	return {
		ok: true,
		cost,
		state: {
			...city,
			simoleons: city.simoleons - cost,
			damagedBuildings: rest
		}
	};
}
/**
* Plays a Disaster_Card owned `owned` times: the caller consumes one copy on
* success (8.2, 8.3). The effect lasts the card's duration from `now`.
*/
function applyDisasterCard(cardId, owned, now) {
	if (!own(DISASTER_CARDS, cardId)) return {
		ok: false,
		error: "unknown_card"
	};
	if (!(owned >= 1)) return {
		ok: false,
		error: "not_owned"
	};
	const c = DISASTER_CARDS[cardId];
	return {
		ok: true,
		points: c.points,
		remaining: owned - 1,
		effect: {
			cardId,
			startedAt: now,
			endsAt: now + c.durationMs,
			productionMultiplier: c.productionMultiplier,
			incomeMultiplier: c.incomeMultiplier
		}
	};
}
/**
* Pairs each Club with at most one other whose member count differs by at most
* `maxMemberDifference`. Deterministic: Clubs are visited in (memberCount, id)
* order and take the closest unpaired partner (ties by id). Each Club appears
* in at most one pair, and no two unmatched Clubs are within range of each other.
*/
function matchClubs(clubs, maxDiff = CITY_WARS_CONFIG.maxMemberDifference) {
	const seen = /* @__PURE__ */ new Set();
	const sorted = clubs.filter((c) => seen.has(c.id) ? false : (seen.add(c.id), true)).sort((a, b) => a.memberCount - b.memberCount || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
	const taken = /* @__PURE__ */ new Set();
	const pairs = [];
	for (const c of sorted) {
		if (taken.has(c.id)) continue;
		let best = null;
		for (const o of sorted) {
			if (o.id === c.id || taken.has(o.id)) continue;
			const d = Math.abs(o.memberCount - c.memberCount);
			if (d > maxDiff) continue;
			if (best === null || d < Math.abs(best.memberCount - c.memberCount)) best = o;
		}
		if (best) {
			taken.add(c.id);
			taken.add(best.id);
			pairs.push([c.id, best.id]);
		}
	}
	return {
		pairs,
		unmatched: sorted.filter((c) => !taken.has(c.id)).map((c) => c.id)
	};
}
function newRound(clubA, clubB, startsAt) {
	return {
		clubA,
		clubB,
		startsAt,
		attackStartsAt: startsAt + CITY_WARS_CONFIG.preparationMs,
		endsAt: startsAt + CITY_WARS_CONFIG.roundDurationMs,
		settled: false,
		clubScores: {
			[clubA]: 0,
			[clubB]: 0
		},
		memberScores: {},
		granted: []
	};
}
/** True while the attack phase runs: the only window in which Actions score. */
var isRoundActive = (r, now) => !r.settled && now >= r.attackStartsAt && now < r.endsAt;
/** True during the preparation phase: matched but not yet attackable. */
var isRoundPreparing = (r, now) => !r.settled && now >= r.startsAt && now < r.attackStartsAt;
/** Higher Club score wins; equal scores tie (30.5). */
function decideOutcome(r) {
	const a = r.clubScores[r.clubA] ?? 0;
	const b = r.clubScores[r.clubB] ?? 0;
	if (a === b) return { kind: "tie" };
	return a > b ? {
		kind: "win",
		winner: r.clubA,
		loser: r.clubB
	} : {
		kind: "win",
		winner: r.clubB,
		loser: r.clubA
	};
}
var rewardKey = (type, accountId) => `${type}:${accountId}`;
/**
* Rewards still owed for a finished round: one participation reward per member
* with a score above zero, plus one winner reward per such member of the
* winning Club; none for a tie (30.6, 30.7). Keys in `granted` are skipped, so
* repeated planning never yields a type twice for a member (30.9).
*/
function planRewards$1(r, granted = []) {
	const done = new Set(granted);
	const outcome = decideOutcome(r);
	const out = [];
	for (const accountId of Object.keys(r.memberScores).sort()) {
		const m = r.memberScores[accountId];
		if (!(m.points > 0)) continue;
		if (!done.has(rewardKey("participation", accountId))) out.push({
			accountId,
			type: "participation",
			simoleons: CITY_WARS_CONFIG.participationReward
		});
		if (outcome.kind === "win" && outcome.winner === m.clubId && !done.has(rewardKey("winner", accountId))) out.push({
			accountId,
			type: "winner",
			simoleons: CITY_WARS_CONFIG.winnerReward
		});
	}
	return out;
}
/**
* Round-end processing: settles a round whose end time has passed and records
* the owed rewards as granted. Processing again, at any time, grants nothing
* more (30.9). A round not yet ended is returned unchanged.
*/
function processRoundEnd(r, now) {
	if (now < r.endsAt) return {
		round: r,
		grants: []
	};
	const grants = planRewards$1(r, r.granted);
	return {
		round: r.settled && grants.length === 0 ? r : {
			...r,
			settled: true,
			granted: [...r.granted, ...grants.map((g) => rewardKey(g.type, g.accountId))]
		},
		grants
	};
}
/** Damage a defence action deals to the monster; 0 for attacks and unknown ids. */
function monsterDamageOf(actionId) {
	if (!own(ATTACK_ACTIONS, actionId)) return 0;
	const def = ATTACK_ACTIONS[actionId];
	return def.kind === "defence" ? def.monsterDamage ?? 0 : 0;
}
/**
* Applies `damage` by `accountId` (9.2). Health drops by `damage` and floors at
* 0; the contribution grows by `damage`. Reaching 0 marks the monster defeated.
* A monster that is not alive, or non-positive damage, returns the same state.
*/
function applyMonsterDamage(m, accountId, damage) {
	if (m.status !== "alive" || !(damage > 0)) return m;
	const dealt = Math.floor(damage);
	if (dealt <= 0) return m;
	const health = Math.max(0, m.health - dealt);
	return {
		...m,
		health,
		status: health === 0 ? "defeated" : "alive",
		contributions: {
			...m.contributions,
			[accountId]: (m.contributions[accountId] ?? 0) + dealt
		}
	};
}
/** Round close: an alive monster becomes undefeated (9.5). Other states are unchanged. */
function closeMonsterRound(m) {
	return m.status === "alive" ? {
		...m,
		status: "undefeated"
	} : m;
}
/** Eligibility gate for a matchmaking request: the member minimum and one active round per Club. */
function matchmakingEligibility(memberCount, inActiveRound, inCooldown = false, minMembers = CITY_WARS_CONFIG.minMembers) {
	if (inActiveRound) return {
		ok: false,
		reason: "already_in_round"
	};
	if (inCooldown) return {
		ok: false,
		reason: "cooldown"
	};
	if (memberCount < minMembers) return {
		ok: false,
		reason: "too_few_members"
	};
	return { ok: true };
}
// lib/server/clubs.ts
var CLUBS_TABLE = "clubs";
var MEMBERS_TABLE = "club_members";
async function loadClub(clubId, r = getRedis()) {
	return docGet(CLUBS_TABLE, clubId, r);
}
async function membersOf(clubId, r = getRedis()) {
	return (await tableAll(MEMBERS_TABLE, r)).filter((m) => m.clubId === clubId);
}
async function viewOf$1(club, r) {
	const members = await membersOf(club.id, r);
	const views = [];
	for (const m of members.sort((a, b) => a.joinedAt - b.joinedAt)) {
		const account = await getAccount(m.accountId, r);
		views.push({
			accountId: m.accountId,
			username: account?.username ?? m.accountId,
			role: m.role,
			joinedAt: m.joinedAt
		});
	}
	return {
		id: club.id,
		name: club.name,
		open: club.open,
		ownerId: club.ownerId,
		members: views,
		memberCount: views.length
	};
}
var fail$11 = (error, fields) => ({
	ok: false,
	error,
	fields
});
function validName(raw) {
	const name = raw.trim();
	return name.length >= 3 && name.length <= 24 ? name : null;
}
async function createClub(accountId, rawName, open = true) {
	const r = getRedis();
	const name = validName(rawName);
	if (!name) return fail$11(ERROR_CODES.invalidRequest, { name: "invalid" });
	if ((await tableAll(MEMBERS_TABLE, r)).find((m) => m.accountId === accountId)) return fail$11(ERROR_CODES.invalidRequest, { club: "already_in_club" });
	const club = {
		id: randomUUID(),
		name,
		open,
		ownerId: accountId,
		createdAt: Date.now()
	};
	const member = {
		id: `${club.id}:${accountId}`,
		clubId: club.id,
		accountId,
		role: "owner",
		joinedAt: Date.now()
	};
	await docSet(CLUBS_TABLE, club.id, club, r);
	await docSet(MEMBERS_TABLE, member.id, member, r);
	return {
		ok: true,
		club: await viewOf$1(club, r)
	};
}
async function joinClub(accountId, clubId) {
	const r = getRedis();
	const club = await loadClub(clubId, r);
	if (!club) return fail$11(ERROR_CODES.notFound);
	if (!club.open) return fail$11(ERROR_CODES.invalidRequest, { club: "invite_only" });
	if ((await tableAll(MEMBERS_TABLE, r)).find((m) => m.accountId === accountId)) return fail$11(ERROR_CODES.invalidRequest, { club: "already_in_club" });
	await docSet(MEMBERS_TABLE, `${clubId}:${accountId}`, {
		id: `${clubId}:${accountId}`,
		clubId,
		accountId,
		role: "member",
		joinedAt: Date.now()
	}, r);
	return {
		ok: true,
		club: await viewOf$1(club, r)
	};
}
async function inviteToClub(accountId, targetId) {
	const r = getRedis();
	const mine = (await tableAll(MEMBERS_TABLE, r)).find((m) => m.accountId === accountId);
	const club = mine ? await loadClub(mine.clubId, r) : void 0;
	if (!club) return fail$11(ERROR_CODES.notFound);
	if (!await getAccount(targetId, r)) return fail$11(ERROR_CODES.notFound);
	if (!(await membersOf(club.id, r)).some((m) => m.accountId === targetId)) await docSet(MEMBERS_TABLE, `${club.id}:${targetId}`, {
		id: `${club.id}:${targetId}`,
		clubId: club.id,
		accountId: targetId,
		role: "member",
		joinedAt: Date.now()
	}, r);
	return { ok: true };
}
async function leaveClub(accountId) {
	const r = getRedis();
	const mine = (await tableAll(MEMBERS_TABLE, r)).find((m) => m.accountId === accountId);
	if (!mine) return fail$11(ERROR_CODES.notFound);
	if ((await loadClub(mine.clubId, r))?.ownerId === accountId) return fail$11(ERROR_CODES.invalidRequest, { club: "transfer_ownership_first" });
	await r.del(`doc:${MEMBERS_TABLE}:${mine.id}`);
	return { ok: true };
}
async function removeClubMember(accountId, targetId) {
	const r = getRedis();
	const mine = (await tableAll(MEMBERS_TABLE, r)).find((m) => m.accountId === accountId);
	const club = mine ? await loadClub(mine.clubId, r) : void 0;
	if (!club || club.ownerId !== accountId && mine?.role !== "officer") return fail$11(ERROR_CODES.notFound);
	const target = (await membersOf(club.id, r)).find((m) => m.accountId === targetId);
	if (!target || target.role === "owner") return fail$11(ERROR_CODES.notFound);
	await r.del(`doc:${MEMBERS_TABLE}:${target.id}`);
	return { ok: true };
}
async function transferClubOwnership(accountId, targetId) {
	const r = getRedis();
	const mine = (await tableAll(MEMBERS_TABLE, r)).find((m) => m.accountId === accountId);
	const club = mine ? await loadClub(mine.clubId, r) : void 0;
	if (!club || club.ownerId !== accountId) return fail$11(ERROR_CODES.notFound);
	const target = (await membersOf(club.id, r)).find((m) => m.accountId === targetId);
	if (!target) return fail$11(ERROR_CODES.notFound);
	club.ownerId = targetId;
	target.role = "owner";
	mine.role = "member";
	await docSet(CLUBS_TABLE, club.id, club, r);
	await docSet(MEMBERS_TABLE, target.id, target, r);
	await docSet(MEMBERS_TABLE, mine.id, mine, r);
	return { ok: true };
}
async function setClubMemberRole(accountId, targetId, role) {
	const r = getRedis();
	const mine = (await tableAll(MEMBERS_TABLE, r)).find((m) => m.accountId === accountId);
	const club = mine ? await loadClub(mine.clubId, r) : void 0;
	if (!club || club.ownerId !== accountId) return fail$11(ERROR_CODES.notFound);
	const target = (await membersOf(club.id, r)).find((m) => m.accountId === targetId && m.role !== "owner");
	if (!target) return fail$11(ERROR_CODES.notFound);
	target.role = role;
	await docSet(MEMBERS_TABLE, target.id, target, r);
	return { ok: true };
}
async function getOwnClub(accountId) {
	const r = getRedis();
	const mine = (await tableAll(MEMBERS_TABLE, r)).find((m) => m.accountId === accountId);
	if (!mine) return null;
	const club = await loadClub(mine.clubId, r);
	return club ? viewOf$1(club, r) : null;
}
async function listJoinableClubs(accountId, limit = 50) {
	const r = getRedis();
	const clubs = await tableAll(CLUBS_TABLE, r);
	const mine = (await tableAll(MEMBERS_TABLE, r)).find((m) => m.accountId === accountId);
	return await Promise.all(clubs.filter((c) => c.open && c.id !== mine?.clubId).slice(0, limit).map((c) => viewOf$1(c, r)));
}
// lib/server/cityWars.ts
var cityWars_exports = /* @__PURE__ */ __exportAll({ recordCityWarAction: () => recordCityWarAction });
var fail$10 = (error, fields) => ({
	ok: false,
	error,
	...fields ? { fields } : {}
});
var QUEUE_TABLE = "cw_queue";
var ROUND_TABLE = "cw_round";
async function allRounds(r = getRedis()) {
	return tableAll(ROUND_TABLE, r);
}
async function saveRound(d, r) {
	await docSet(ROUND_TABLE, d.id, d, r);
}
async function queueOf(accountId, r) {
	return await docGet(QUEUE_TABLE, accountId, r) ?? null;
}
/** Pairs queued players into Club-vs-Club rounds (Req 8). */
async function runMatchmaking(now = Date.now()) {
	const r = getRedis();
	const queue = await tableAll(QUEUE_TABLE, r);
	if (queue.length < 2) return [];
	const byClub = /* @__PURE__ */ new Map();
	for (const q of queue) {
		const club = await getOwnClub(q.accountId);
		if (!club) continue;
		const list = byClub.get(club.id) ?? [];
		list.push(q.accountId);
		byClub.set(club.id, list);
	}
	const result = matchClubs([...byClub.entries()].map(([id, members]) => ({
		id,
		memberCount: members.length
	})));
	const created = [];
	const paired = result.pairs.map(([a, b]) => [a, b]);
	const clubIds = [...byClub.keys()];
	const roundPairs = paired.length ? paired : clubIds.length >= 2 ? [[clubIds[0], clubIds[1]]] : [];
	for (const [a, b] of roundPairs) {
		const round = newRound(a, b, now);
		const doc = {
			id: randomUUID(),
			round,
			clubNames: {},
			scores: {},
			memberClub: {},
			rewards: [],
			monster: null,
			monsterSeed: randomUUID()
		};
		doc.monsterSeed = doc.id;
		for (const cid of [a, b]) {
			const members = byClub.get(cid) ?? [];
			for (const m of members) {
				doc.memberClub[m] = cid;
				doc.scores[m] = 0;
			}
			const club = await getOwnClub(members[0] ?? "");
			doc.clubNames[cid] = club?.name ?? cid;
		}
		for (const m of [...byClub.get(a) ?? [], ...byClub.get(b) ?? []]) await r.del(`doc:${QUEUE_TABLE}:${m}`);
		await saveRound(doc, r);
		created.push(doc.id);
	}
	return created;
}
/** Adds the Account to the matchmaking queue when eligible (Req 8.1). */
async function joinMatchmaking(accountId) {
	const r = getRedis();
	const now = Date.now();
	const club = await getOwnClub(accountId);
	if (!club) return fail$10(ERROR_CODES.notFound, { club: "no_club" });
	const existing = await allRounds(r);
	for (const d of existing) if (!d.round.settled && d.memberClub[accountId]) return fail$10(ERROR_CODES.invalidRequest, { queue: "already_in_round" });
	if (await queueOf(accountId, r)) return { ok: true };
	const elig = matchmakingEligibility(club.members.length, false);
	if (!elig.ok) return fail$10(ERROR_CODES.invalidRequest, { queue: elig.reason ?? "ineligible" });
	await docSet(QUEUE_TABLE, accountId, {
		accountId,
		joinedAt: now
	}, r);
	return { ok: true };
}
async function cancelMatchmaking(accountId) {
	const r = getRedis();
	if (!await queueOf(accountId, r)) return fail$10(ERROR_CODES.notFound);
	await r.del(`doc:${QUEUE_TABLE}:${accountId}`);
	return { ok: true };
}
async function isSearching(accountId) {
	return await queueOf(accountId, getRedis()) !== null;
}
/** Records Action scoring inside the Action commit (Req 30.3 equivalent). */
async function recordCityWarAction(db, accountId, actionKind, now = Date.now()) {
	const r = getRedis();
	const pts = CITY_WARS_POINTS[actionKind] ?? 0;
	if (pts <= 0) return;
	const rounds = (await allRounds(r)).filter((d) => !d.round.settled && d.memberClub[accountId] && isRoundActive(d.round, now));
	for (const d of rounds) {
		d.scores[accountId] = (d.scores[accountId] ?? 0) + pts;
		const clubId = d.memberClub[accountId];
		const others = Object.entries(d.memberClub).filter(([, c]) => c === clubId).map(([a]) => a);
		d.round = {
			...d.round,
			clubScores: {
				...d.round.clubScores,
				[clubId]: others.reduce((n, a) => n + (d.scores[a] ?? 0), 0)
			}
		};
		await saveRound(d, r);
	}
}
/** Settles rounds whose end time passed (Req 8.9). */
async function settleDueRounds(now = Date.now()) {
	const r = getRedis();
	let n = 0;
	for (const d of await allRounds(r)) {
		if (d.round.settled || now < d.round.endsAt) continue;
		const outcome = processRoundEnd({
			...d.round,
			memberScores: Object.fromEntries(Object.entries(d.memberClub).map(([a, clubId]) => [a, {
				clubId,
				points: d.scores[a] ?? 0
			}]))
		}, now);
		d.round = outcome.round;
		const grants = outcome.grants;
		for (const g of grants) d.rewards.push({
			accountId: g.accountId,
			type: g.type,
			simoleons: g.simoleons,
			status: "pending",
			attempts: 0
		});
		await saveRound(d, r);
		await processDueRewards(now);
		n++;
	}
	return n;
}
/** Grants pending round rewards to member Cities (Req 8.10). */
async function processDueRewards(now = Date.now()) {
	const r = getRedis();
	let n = 0;
	for (const d of await allRounds(r)) {
		for (const rw of d.rewards) {
			if (rw.status !== "pending") continue;
			const loaded = await loadCity(rw.accountId, { redis: r });
			if (!loaded.ok) {
				rw.attempts++;
				if (rw.attempts >= 3) rw.status = "failed";
				continue;
			}
			const next = {
				...loaded.city.state,
				simoleons: Math.min(CURRENCY.cap, loaded.city.state.simoleons + rw.simoleons)
			};
			if ((await commitCity(rw.accountId, next, loaded.city.version, {
				redis: r,
				extra: async (txn) => {
					await writeLedger(txn, rw.accountId, loaded.city.id, loaded.city.state, next, `city_war_reward:${rw.type}`, now);
					await writeAudit(txn, rw.accountId, "city_war_reward", {
						roundId: d.id,
						type: rw.type,
						simoleons: rw.simoleons
					}, now);
				}
			})).ok) {
				rw.status = "granted";
				n++;
			} else {
				rw.attempts++;
				if (rw.attempts >= 3) rw.status = "failed";
			}
		}
		await saveRound(d, r);
	}
	return n;
}
async function sweepCityWars(now = Date.now()) {
	await settleDueRounds(now);
	await runMatchmaking(now);
}
function monsterView(m) {
	if (!m) return null;
	return {
		health: m.health,
		maxHealth: m.maxHealth,
		status: m.status,
		strikesLeft: 0
	};
}
/** The caller's current round (running or awaiting its end), else the latest settled one. */
async function getCityWar(accountId, now = Date.now()) {
	await sweepCityWars(now);
	if (!await getOwnClub(accountId)) return {
		ok: false,
		error: ERROR_CODES.notFound,
		fields: { club: "no_club" }
	};
	const d = (await allRounds(getRedis())).filter((d) => d.memberClub[accountId]).sort((a, b) => Number(a.round.settled) - Number(b.round.settled) || b.round.startsAt - a.round.startsAt)[0];
	if (!d) return {
		ok: true,
		war: null,
		serverTime: now
	};
	const r = getRedis();
	const ownClubId = d.memberClub[accountId];
	const members = Object.entries(d.memberClub).filter(([, c]) => c === ownClubId).map(async ([aid]) => {
		return {
			accountId: aid,
			username: (await getAccount(aid, r))?.username ?? aid,
			clubId: ownClubId,
			points: d.scores[aid] ?? 0
		};
	});
	const memberViews = (await Promise.all(members)).sort((a, b) => b.points - a.points);
	const rivalClubId = Object.values(d.memberClub).find((c) => c !== ownClubId);
	const rivalIds = rivalClubId ? Object.entries(d.memberClub).filter(([, c]) => c === rivalClubId).map(([a]) => a) : [];
	const rivals = await Promise.all(rivalIds.map(async (aid) => {
		return {
			accountId: aid,
			username: (await getAccount(aid, r))?.username ?? aid,
			clubId: rivalClubId
		};
	}));
	const clubs = [...new Set(Object.values(d.memberClub))].map((cid) => ({
		clubId: cid,
		name: d.clubNames[cid] ?? cid,
		score: Object.entries(d.memberClub).filter(([, c]) => c === cid).reduce((n, [a]) => n + (d.scores[a] ?? 0), 0)
	}));
	const startsAt = d.round.startsAt;
	const attackStartsAt = d.round.attackStartsAt;
	const endsAt = d.round.endsAt;
	const phase = d.round.settled || now >= endsAt ? "ended" : now >= attackStartsAt ? "attack" : "preparing";
	return {
		ok: true,
		serverTime: now,
		war: {
			id: d.id,
			startsAt,
			attackStartsAt,
			endsAt,
			phase,
			active: !d.round.settled && now >= attackStartsAt && now < endsAt,
			settled: d.round.settled,
			result: (() => {
				if (!d.round.settled) return null;
				const outcome = decideOutcome(d.round);
				if (outcome.kind === "tie") return "tie";
				return outcome.winner === ownClubId ? "win" : "loss";
			})(),
			winnerClubId: (() => {
				if (!d.round.settled) return null;
				const outcome = decideOutcome(d.round);
				return outcome.kind === "win" ? outcome.winner : null;
			})(),
			clubs,
			ownClubId,
			ownScore: memberViews.reduce((n, m) => n + m.points, 0),
			members: memberViews,
			rivals,
			rewards: d.rewards.filter((x) => x.accountId === accountId).map((x) => ({
				type: x.type,
				simoleons: x.simoleons,
				status: x.status,
				attempts: x.attempts
			})),
			monster: monsterView(d.monster)
		}
	};
}
async function loadRoundContext(accountId, now) {
	const r = getRedis();
	const club = await getOwnClub(accountId);
	if (!club) return { error: fail$10(ERROR_CODES.notFound, { club: "no_club" }) };
	const rounds = (await allRounds(r)).filter((d) => d.memberClub[accountId] && !d.round.settled);
	const active = rounds.find((d) => isRoundActive(d.round, now)) ?? rounds.find((d) => isRoundPreparing(d.round, now));
	if (!active) return { error: fail$10(ERROR_CODES.invalidRequest, { round: "no_active_round" }) };
	return {
		doc: active,
		clubId: club.id,
		now
	};
}
/** Shared replay + version + round checks for combat ops. */
async function combatGuard(input) {
	const r = getRedis();
	const now = (input.clock ?? Date.now)();
	const kv = r;
	let replay;
	try {
		replay = await checkReplay(input.accountId, input.idempotencyKey, input.requestHash, kv);
	} catch (e) {
		if (e instanceof IdempotencyMismatchError) return { error: fail$10(ERROR_CODES.invalidRequest, { idempotencyKey: "reused_with_different_content" }) };
		throw e;
	}
	if (replay) return { error: {
		ok: true,
		city: replay.result.city,
		cityVersion: replay.result.cityVersion,
		serverTime: now,
		points: replay.result.points ?? 0
	} };
	const loaded = await loadCity(input.accountId, { redis: r });
	if (!loaded.ok) return { error: fail$10(ERROR_CODES.notFound) };
	if (loaded.city.version !== input.cityVersion) return { error: fail$10(ERROR_CODES.versionConflict) };
	const rc = await loadRoundContext(input.accountId, now);
	if ("error" in rc) return { error: rc.error };
	return {
		ctx: rc,
		loaded: loaded.city
	};
}
/** Commits a combat outcome: city delta, round score update, idempotency record. */
async function commitCombat(input, ctx, stored, next, points, reason, extra = {}) {
	const r = getRedis();
	const now = (input.clock ?? Date.now)();
	const clubId = ctx.clubId;
	ctx.doc.scores[input.accountId] = (ctx.doc.scores[input.accountId] ?? 0) + points;
	const members = Object.entries(ctx.doc.memberClub).filter(([, c]) => c === clubId).map(([a]) => a);
	ctx.doc.round = {
		...ctx.doc.round,
		clubScores: {
			...ctx.doc.round.clubScores,
			[clubId]: members.reduce((n, a) => n + (ctx.doc.scores[a] ?? 0), 0)
		}
	};
	let body;
	const committed = await commitCity(input.accountId, next, stored.version, {
		redis: r,
		lastSettledAt: new Date(now),
		extra: async (txn) => {
			await writeLedger(txn, input.accountId, stored.id, stored.state, next, reason, now);
			await saveRound(ctx.doc, r);
			await writeAudit(txn, input.accountId, reason, {
				roundId: ctx.doc.id,
				points,
				...extra
			}, now);
			body = {
				ok: true,
				city: next,
				cityVersion: stored.version + 1,
				serverTime: now,
				points,
				...extra
			};
			await recordAppliedInTxn(input.accountId, input.idempotencyKey, input.requestHash, body, txn);
		}
	});
	if (committed.ok) return body;
	if (committed.error === ERROR_CODES.versionConflict) return fail$10(ERROR_CODES.versionConflict);
	return fail$10(committed.error);
}
/** Attacks a rival member (or plays a defence action) for Club points (Req 7.1-7.7). */
async function performAttack(input) {
	const guard = await combatGuard(input);
	if ("error" in guard) return guard.error;
	const { ctx, loaded } = guard;
	const now = (input.clock ?? Date.now)();
	if (!isRoundActive(ctx.doc.round, now)) return fail$10(ERROR_CODES.invalidRequest, { round: "not_active" });
	const settled = settle(loaded.state, now).state;
	const def = ATTACK_ACTIONS[input.actionId];
	const isDefence = def?.kind === "defence";
	if (isDefence) {
		const remaining_cd = cooldownRemaining(input.actionId, void 0, now);
		if (remaining_cd > 0) return fail$10(ERROR_CODES.invalidRequest, { cooldown: String(remaining_cd) });
	} else {
		if (!def || def.kind !== "attack") return fail$10(ERROR_CODES.invalidRequest, { action: "unknown_action" });
		if (!input.targetAccountId) return fail$10(ERROR_CODES.invalidRequest, { target: "required" });
		const targetClub = ctx.doc.memberClub[input.targetAccountId];
		if (!targetClub || targetClub === ctx.clubId) return fail$10(ERROR_CODES.invalidRequest, { target: "invalid" });
	}
	const charged = chargeAttackCost(settled, input.actionId);
	if (!charged.ok) return fail$10(ERROR_CODES.insufficientFunds);
	let damaged;
	const targetId = input.targetAccountId;
	if (!isDefence && targetId) {
		const targetLoaded = await loadCity(targetId, { redis: getRedis() });
		if (targetLoaded.ok) {
			const applied = applyAttackAction(settle(targetLoaded.city.state, now).state, input.actionId, `${ctx.doc.id}:${input.accountId}:${now}`);
			if (applied.ok) {
				damaged = [...applied.damaged];
				await commitCity(targetId, applied.state, targetLoaded.city.version, {
					redis: getRedis(),
					extra: async (txn) => {
						await writeLedger(txn, targetId, targetLoaded.city.id, targetLoaded.city.state, applied.state, "city_war_attack_received", now);
					}
				});
			}
		}
	}
	const points = pointsFor$1(input.actionId);
	return commitCombat(input, ctx, loaded, charged.state, points, "city_war_attack", {
		actionId: input.actionId,
		...damaged ? { damaged } : {}
	});
}
/** Plays a disaster card on a rival (Req 8.2, 8.3). */
async function playDisasterCard(input) {
	const guard = await combatGuard(input);
	if ("error" in guard) return guard.error;
	const { ctx, loaded } = guard;
	const now = (input.clock ?? Date.now)();
	if (!isRoundActive(ctx.doc.round, now)) return fail$10(ERROR_CODES.invalidRequest, { round: "not_active" });
	const targetClub = ctx.doc.memberClub[input.targetAccountId];
	if (!targetClub || targetClub === ctx.clubId) return fail$10(ERROR_CODES.invalidRequest, { target: "invalid" });
	const owned = loaded.state.disasterCards?.[input.cardId] ?? 0;
	const r = applyDisasterCard(input.cardId, owned, now);
	if (!r.ok) return fail$10(ERROR_CODES.invalidRequest, { card: String(r.error) });
	const points = r.points;
	return commitCombat(input, ctx, loaded, {
		...loaded.state,
		disasterCards: {
			...loaded.state.disasterCards ?? {},
			[input.cardId]: r.remaining
		}
	}, points, "city_war_disaster", {
		cardId: input.cardId,
		effect: r.effect
	});
}
/** Repairs war damage on one of the actor's buildings (Req 8.5). */
async function repairWarDamage(input) {
	const guard = await combatGuard(input);
	if ("error" in guard) return guard.error;
	const { ctx, loaded } = guard;
	const now = (input.clock ?? Date.now)();
	if (!isRoundActive(ctx.doc.round, now)) return fail$10(ERROR_CODES.invalidRequest, { round: "not_active" });
	const r = repairBuilding(settle(loaded.state, now).state, input.buildingId);
	if (!r.ok) return fail$10(ERROR_CODES.invalidRequest, { repair: String(r.error) });
	return commitCombat(input, ctx, loaded, r.state, 0, "city_war_repair", { repaired: {
		buildingId: input.buildingId,
		cost: r.cost
	} });
}
/** Attacks the round's monster for Club points (Req 8.6). */
async function attackMonster(input) {
	const guard = await combatGuard(input);
	if ("error" in guard) return guard.error;
	const { ctx, loaded } = guard;
	const now = (input.clock ?? Date.now)();
	if (!isRoundActive(ctx.doc.round, now)) return fail$10(ERROR_CODES.invalidRequest, { round: "not_active" });
	if (!ctx.doc.monster || ctx.doc.monster.status !== "alive") return fail$10(ERROR_CODES.invalidRequest, { monster: "none" });
	const settled = settle(loaded.state, now).state;
	const def = ATTACK_ACTIONS[input.actionId];
	if (!def || def.kind !== "defence" || (def.monsterDamage ?? 0) <= 0) return fail$10(ERROR_CODES.invalidRequest, { action: "not_a_monster_action" });
	const charged = chargeAttackCost(settled, input.actionId);
	if (!charged.ok) return fail$10(ERROR_CODES.insufficientFunds);
	const damage = monsterDamageOf(input.actionId);
	ctx.doc.monster = applyMonsterDamage(ctx.doc.monster, input.accountId, damage);
	if (ctx.doc.monster.status === "defeated") ctx.doc.monster = closeMonsterRound(ctx.doc.monster);
	const points = Math.floor(damage / 10);
	return commitCombat(input, ctx, loaded, charged.state, points, "city_war_monster", { monster: monsterView(ctx.doc.monster) });
}
// lib/server/contractsHttp.ts
/** Maps a contract failure to its HTTP response. */
function contractFailureResponse(ctx, f) {
	logRejection(ctx.requestId, ctx.accountId, f.error);
	return errorResponse(f.error === ERROR_CODES.notFound ? 404 : f.error === ERROR_CODES.forbidden ? 403 : 400, f.error, f.fields);
}
var KEY_PATTERN = /^[A-Za-z0-9._:-]{8,128}$/;
/** Zod field for the optional Idempotency_Key in a Contracts request body. */
var idempotencyKeyField = z.string().regex(KEY_PATTERN).optional();
/**
* Resolves the Idempotency_Key from the body field or the `Idempotency-Key`
* header. Returns an error `fields` map when the header is malformed or
* disagrees with the body.
*/
function resolveIdempotencyKey(req, bodyKey) {
	const header = req.headers.get("idempotency-key");
	if (header !== null && !KEY_PATTERN.test(header)) return {
		ok: false,
		fields: { idempotencyKey: "invalid" }
	};
	if (header !== null && bodyKey !== void 0 && header !== bodyKey) return {
		ok: false,
		fields: { idempotencyKey: "header_body_mismatch" }
	};
	return {
		ok: true,
		key: bodyKey ?? header ?? void 0
	};
}
// lib/server/cityWarsHttp.ts
/** Common fields of the City_Wars combat POST bodies. */
var combatBaseShape = {
	cityVersion: z.number().int().min(0),
	idempotencyKey: idempotencyKeyField
};
/** Maps a City_Wars combat failure to its HTTP response. */
function combatFailureResponse(ctx, f) {
	logRejection(ctx.requestId, ctx.accountId, f.error);
	return errorResponse(f.error === ERROR_CODES.notFound ? 404 : f.error === ERROR_CODES.forbidden ? 403 : f.error === ERROR_CODES.versionConflict ? 409 : 400, f.error, f.fields);
}
// app/api/city-wars/attack/route.ts
var route_exports$68 = /* @__PURE__ */ __exportAll({
	POST: () => POST$44,
	dynamic: () => dynamic$68,
	runtime: () => runtime$67
});
var runtime$67 = "nodejs";
var dynamic$68 = "force-dynamic";
var Schema$22 = z.object({
	...combatBaseShape,
	actionId: z.string().min(1).max(64),
	targetAccountId: z.uuid().optional()
}).strict();
/** POST /api/city-wars/attack: Attack_Action on a rival member or a defence action (Req 7.4-7.7). */
var POST$44 = withDatabaseGuard(withAuth(async (req, ctx) => {
	if (!checkCsrf(req)) {
		logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin);
		return errorResponse(403, ERROR_CODES.forbiddenOrigin);
	}
	return withValidation(Schema$22, async (_req, body) => {
		const key = resolveIdempotencyKey(req, body.idempotencyKey);
		if (!key.ok) return errorResponse(400, ERROR_CODES.invalidRequest, key.fields);
		if (!key.key) return errorResponse(400, ERROR_CODES.invalidRequest, { idempotencyKey: "required" });
		const { idempotencyKey: _k, ...content } = body;
		try {
			const r = await performAttack({
				...content,
				accountId: ctx.accountId,
				idempotencyKey: key.key,
				requestHash: hashRequest(content)
			});
			if (!r.ok) return combatFailureResponse(ctx, r);
			return okResponse(r);
		} catch (err) {
			if (isDatabaseUnavailable(err)) throw err;
			logRejection(ctx.requestId, ctx.accountId, "city_war_combat_not_applied");
			return errorResponse(503, ERROR_CODES.databaseUnavailable);
		}
	})(req, ctx);
}));
// app/api/city-wars/disaster/route.ts
var route_exports$67 = /* @__PURE__ */ __exportAll({
	POST: () => POST$43,
	dynamic: () => dynamic$67,
	runtime: () => runtime$66
});
var runtime$66 = "nodejs";
var dynamic$67 = "force-dynamic";
var Schema$21 = z.object({
	...combatBaseShape,
	cardId: z.string().min(1).max(64),
	targetAccountId: z.uuid()
}).strict();
/** POST /api/city-wars/disaster: plays an owned Disaster_Card on a rival member (Req 8.2, 8.3). */
var POST$43 = withDatabaseGuard(withAuth(async (req, ctx) => {
	if (!checkCsrf(req)) {
		logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin);
		return errorResponse(403, ERROR_CODES.forbiddenOrigin);
	}
	return withValidation(Schema$21, async (_req, body) => {
		const key = resolveIdempotencyKey(req, body.idempotencyKey);
		if (!key.ok) return errorResponse(400, ERROR_CODES.invalidRequest, key.fields);
		if (!key.key) return errorResponse(400, ERROR_CODES.invalidRequest, { idempotencyKey: "required" });
		const { idempotencyKey: _k, ...content } = body;
		try {
			const r = await playDisasterCard({
				...content,
				accountId: ctx.accountId,
				idempotencyKey: key.key,
				requestHash: hashRequest(content)
			});
			if (!r.ok) return combatFailureResponse(ctx, r);
			return okResponse(r);
		} catch (err) {
			if (isDatabaseUnavailable(err)) throw err;
			logRejection(ctx.requestId, ctx.accountId, "city_war_combat_not_applied");
			return errorResponse(503, ERROR_CODES.databaseUnavailable);
		}
	})(req, ctx);
}));
// lib/server/competitionsHttp.ts
/** Maps a competition or season failure to its HTTP response (shared by both route families). */
function competitionFailureResponse(ctx, f) {
	logRejection(ctx.requestId, ctx.accountId, f.error);
	return errorResponse(f.error === ERROR_CODES.notFound ? 404 : f.error === ERROR_CODES.alreadyExists ? 409 : 400, f.error, f.fields);
}
// app/api/city-wars/matchmake/route.ts
var route_exports$66 = /* @__PURE__ */ __exportAll({
	DELETE: () => DELETE$4,
	POST: () => POST$42,
	dynamic: () => dynamic$66,
	runtime: () => runtime$65
});
var runtime$65 = "nodejs";
var dynamic$66 = "force-dynamic";
var EmptySchema = z.object({}).strict();
/**
* POST /api/city-wars/matchmake: a Club leader puts the Club into the matching
* pool (rejected below the member minimum or while in an active round), then
* the sweep runs and the caller's round is returned; `war` is null and
* `searching` true until the Club is paired (Req 6.2-6.6, 30.1, 30.2).
*/
var POST$42 = withDatabaseGuard(withAuth(async (req, ctx) => {
	if (!checkCsrf(req)) {
		logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin);
		return errorResponse(403, ERROR_CODES.forbiddenOrigin);
	}
	return withValidation(EmptySchema, async () => {
		const joined = await joinMatchmaking(ctx.accountId);
		if (!joined.ok) return competitionFailureResponse(ctx, joined);
		await sweepCityWars();
		const r = await getCityWar(ctx.accountId);
		if (!r.ok) return competitionFailureResponse(ctx, r);
		return okResponse({
			war: r.war,
			searching: await isSearching(ctx.accountId),
			serverTime: r.serverTime
		});
	})(req, ctx);
}));
/** DELETE /api/city-wars/matchmake: removes the caller's Club from the matching pool (Req 6.7). */
var DELETE$4 = withDatabaseGuard(withAuth(async (req, ctx) => {
	if (!checkCsrf(req)) {
		logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin);
		return errorResponse(403, ERROR_CODES.forbiddenOrigin);
	}
	const r = await cancelMatchmaking(ctx.accountId);
	if (!r.ok) return competitionFailureResponse(ctx, r);
	return okResponse({});
}));
// app/api/city-wars/monster/attack/route.ts
var route_exports$65 = /* @__PURE__ */ __exportAll({
	POST: () => POST$41,
	dynamic: () => dynamic$65,
	runtime: () => runtime$64
});
var runtime$64 = "nodejs";
var dynamic$65 = "force-dynamic";
var Schema$20 = z.object({
	...combatBaseShape,
	actionId: z.string().min(1).max(64)
}).strict();
/** POST /api/city-wars/monster/attack: defence action against the round's monster (Req 9.2, 9.4). */
var POST$41 = withDatabaseGuard(withAuth(async (req, ctx) => {
	if (!checkCsrf(req)) {
		logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin);
		return errorResponse(403, ERROR_CODES.forbiddenOrigin);
	}
	return withValidation(Schema$20, async (_req, body) => {
		const key = resolveIdempotencyKey(req, body.idempotencyKey);
		if (!key.ok) return errorResponse(400, ERROR_CODES.invalidRequest, key.fields);
		if (!key.key) return errorResponse(400, ERROR_CODES.invalidRequest, { idempotencyKey: "required" });
		const { idempotencyKey: _k, ...content } = body;
		try {
			const r = await attackMonster({
				...content,
				accountId: ctx.accountId,
				idempotencyKey: key.key,
				requestHash: hashRequest(content)
			});
			if (!r.ok) return combatFailureResponse(ctx, r);
			return okResponse(r);
		} catch (err) {
			if (isDatabaseUnavailable(err)) throw err;
			logRejection(ctx.requestId, ctx.accountId, "city_war_combat_not_applied");
			return errorResponse(503, ERROR_CODES.databaseUnavailable);
		}
	})(req, ctx);
}));
// app/api/city-wars/repair/route.ts
var route_exports$64 = /* @__PURE__ */ __exportAll({
	POST: () => POST$40,
	dynamic: () => dynamic$64,
	runtime: () => runtime$63
});
var runtime$63 = "nodejs";
var dynamic$64 = "force-dynamic";
var Schema$19 = z.object({
	...combatBaseShape,
	buildingId: z.string().min(1).max(128)
}).strict();
/** POST /api/city-wars/repair: repairs a damaged building for a cost (Req 7.9). */
var POST$40 = withDatabaseGuard(withAuth(async (req, ctx) => {
	if (!checkCsrf(req)) {
		logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin);
		return errorResponse(403, ERROR_CODES.forbiddenOrigin);
	}
	return withValidation(Schema$19, async (_req, body) => {
		const key = resolveIdempotencyKey(req, body.idempotencyKey);
		if (!key.ok) return errorResponse(400, ERROR_CODES.invalidRequest, key.fields);
		if (!key.key) return errorResponse(400, ERROR_CODES.invalidRequest, { idempotencyKey: "required" });
		const { idempotencyKey: _k, ...content } = body;
		try {
			const r = await repairWarDamage({
				...content,
				accountId: ctx.accountId,
				idempotencyKey: key.key,
				requestHash: hashRequest(content)
			});
			if (!r.ok) return combatFailureResponse(ctx, r);
			return okResponse(r);
		} catch (err) {
			if (isDatabaseUnavailable(err)) throw err;
			logRejection(ctx.requestId, ctx.accountId, "city_war_combat_not_applied");
			return errorResponse(503, ERROR_CODES.databaseUnavailable);
		}
	})(req, ctx);
}));
// app/api/city-wars/route.ts
var route_exports$63 = /* @__PURE__ */ __exportAll({
	GET: () => GET$33,
	dynamic: () => dynamic$63,
	runtime: () => runtime$62
});
var runtime$62 = "nodejs";
var dynamic$63 = "force-dynamic";
/** GET /api/city-wars: the caller's Club round (current or latest), scores and reward states (Req 30.3, 30.5-30.8). */
var GET$33 = withDatabaseGuard(withAuth(async (_req, ctx) => {
	const r = await getCityWar(ctx.accountId);
	if (!r.ok) return competitionFailureResponse(ctx, r);
	return okResponse({
		war: r.war,
		serverTime: r.serverTime
	}, { headers: { "Cache-Control": "no-store" } });
}));
var CHAT_RATE = {
	limit: 10,
	windowSeconds: 10
};
var CHAT_TABLE = "club_chat";
function cleanText(raw) {
	if (typeof raw !== "string") return null;
	const text = raw.trim();
	if (text.length === 0 || text.length > 280) return null;
	return text;
}
async function sendClubMessage(accountId, rawText) {
	const r = getRedis();
	const club = await getOwnClub(accountId);
	if (!club) return {
		ok: false,
		error: ERROR_CODES.notFound
	};
	const text = cleanText(rawText);
	if (text === null) return {
		ok: false,
		error: ERROR_CODES.invalidRequest,
		fields: { text: "invalid" }
	};
	const rate = await checkAndIncrement(`chat:${accountId}`, CHAT_RATE.limit, CHAT_RATE.windowSeconds, r);
	if (!rate.allowed) return {
		ok: false,
		error: ERROR_CODES.rateLimited,
		retryAfterSeconds: rate.retryAfterSeconds
	};
	const account = await getAccount(accountId, r);
	const row = {
		id: `${Date.now()}:${Math.random().toString(36).slice(2, 8)}`,
		clubId: club.id,
		accountId,
		text,
		at: Date.now()
	};
	await docSet(CHAT_TABLE, row.id, row, r);
	const all = (await tableAll(CHAT_TABLE, r)).filter((m) => m.clubId === club.id);
	if (all.length > 200) {
		const stale = all.sort((a, b) => a.at - b.at).slice(0, all.length - 200);
		for (const s of stale) await r.del(`doc:${CHAT_TABLE}:${s.id}`);
	}
	return {
		ok: true,
		message: {
			id: row.id,
			accountId,
			username: account?.username ?? accountId,
			text,
			at: row.at
		}
	};
}
async function listClubMessages(accountId, since) {
	const club = await getOwnClub(accountId);
	if (!club) return {
		ok: false,
		error: ERROR_CODES.notFound
	};
	const r = getRedis();
	const sinceMs = since ? Number(since) : 0;
	const rows = (await tableAll(CHAT_TABLE, r)).filter((m) => m.clubId === club.id && m.at > (Number.isFinite(sinceMs) ? sinceMs : 0)).sort((a, b) => a.at - b.at).slice(-100);
	const messages = [];
	for (const m of rows) {
		const account = await getAccount(m.accountId, r);
		messages.push({
			id: m.id,
			accountId: m.accountId,
			username: account?.username ?? m.accountId,
			text: m.text,
			at: m.at
		});
	}
	return {
		ok: true,
		messages
	};
}
// app/api/clubs/chat/route.ts
var route_exports$62 = /* @__PURE__ */ __exportAll({
	GET: () => GET$32,
	POST: () => POST$39,
	dynamic: () => dynamic$62,
	runtime: () => runtime$61
});
var runtime$61 = "nodejs";
var dynamic$62 = "force-dynamic";
var SendSchema = z.object({ text: z.string().max(5e3) }).strict();
function failureResponse$3(ctx, f) {
	logRejection(ctx.requestId, ctx.accountId, f.error);
	if (f.error === ERROR_CODES.rateLimited) return errorResponse(429, f.error, void 0, { "Retry-After": String(Math.max(1, f.retryAfterSeconds ?? 1)) });
	return errorResponse(f.error === ERROR_CODES.forbidden ? 403 : 400, f.error, f.fields);
}
/** GET /api/clubs/chat[?since=<cursor>]: own-Club history (latest 100, oldest first) or messages after the cursor. */
var GET$32 = withDatabaseGuard(withAuth(async (req, ctx) => {
	const since = new URL(req.url).searchParams.get("since") ?? void 0;
	const r = await listClubMessages(ctx.accountId, since);
	if (!r.ok) return failureResponse$3(ctx, r);
	return okResponse({ messages: r.messages }, { headers: { "Cache-Control": "no-store" } });
}));
/** POST /api/clubs/chat: `{text}` sends a message to the caller's Club (Req 29.7-29.10, 29.17). */
var POST$39 = withDatabaseGuard(withAuth(async (req, ctx) => {
	if (!checkCsrf(req)) {
		logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin);
		return errorResponse(403, ERROR_CODES.forbiddenOrigin);
	}
	return withValidation(SendSchema, async (_req, body) => {
		const r = await sendClubMessage(ctx.accountId, body.text);
		if (!r.ok) return failureResponse$3(ctx, r);
		return okResponse({ message: r.message });
	})(req, ctx);
}));
// app/api/clubs/route.ts
var route_exports$61 = /* @__PURE__ */ __exportAll({
	DELETE: () => DELETE$3,
	GET: () => GET$31,
	POST: () => POST$38,
	dynamic: () => dynamic$61,
	runtime: () => runtime$60
});
var runtime$60 = "nodejs";
var dynamic$61 = "force-dynamic";
var PostSchema$3 = z.discriminatedUnion("action", [
	z.object({
		action: z.literal("create"),
		name: z.string().max(200),
		open: z.boolean().optional()
	}).strict(),
	z.object({
		action: z.literal("join"),
		clubId: z.uuid()
	}).strict(),
	z.object({
		action: z.literal("invite"),
		accountId: z.uuid()
	}).strict(),
	z.object({ action: z.literal("leave") }).strict(),
	z.object({
		action: z.literal("transfer"),
		accountId: z.uuid()
	}).strict(),
	z.object({
		action: z.literal("setRole"),
		accountId: z.uuid(),
		role: z.enum(["officer", "member"])
	}).strict()
]);
var DeleteSchema$1 = z.object({ accountId: z.uuid() }).strict();
function failureResponse$2(ctx, f) {
	logRejection(ctx.requestId, ctx.accountId, f.error);
	return errorResponse(f.error === ERROR_CODES.forbidden ? 403 : f.error === ERROR_CODES.notFound ? 404 : f.error === ERROR_CODES.alreadyInClub || f.error === ERROR_CODES.clubFull || f.error === ERROR_CODES.alreadyExists ? 409 : 400, f.error, f.fields);
}
function respond(ctx, r) {
	if (!r.ok) return failureResponse$2(ctx, r);
	const { ok: _ok, ...rest } = r;
	return okResponse(rest);
}
/** GET /api/clubs: the caller's Club (with members) and Clubs it can join. */
var GET$31 = withDatabaseGuard(withAuth(async (_req, ctx) => {
	const club = await getOwnClub(ctx.accountId);
	return okResponse({
		club,
		joinable: club ? [] : await listJoinableClubs(ctx.accountId)
	}, { headers: { "Cache-Control": "no-store" } });
}));
/** POST /api/clubs: `{action: create|join|invite|leave|transfer|setRole, ...}` (Req 29.1-29.6, 29.13-29.15). */
var POST$38 = withDatabaseGuard(withAuth(async (req, ctx) => {
	if (!checkCsrf(req)) {
		logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin);
		return errorResponse(403, ERROR_CODES.forbiddenOrigin);
	}
	return withValidation(PostSchema$3, async (_req, body) => {
		switch (body.action) {
			case "create": return respond(ctx, await createClub(ctx.accountId, body.name, body.open ?? true));
			case "join": return respond(ctx, await joinClub(ctx.accountId, body.clubId));
			case "invite": return respond(ctx, await inviteToClub(ctx.accountId, body.accountId));
			case "leave": return respond(ctx, await leaveClub(ctx.accountId));
			case "transfer": return respond(ctx, await transferClubOwnership(ctx.accountId, body.accountId));
			case "setRole": return respond(ctx, await setClubMemberRole(ctx.accountId, body.accountId, body.role));
		}
	})(req, ctx);
}));
/** DELETE /api/clubs: `{accountId}` removes a member of lower role (Req 29.11, 29.12). */
var DELETE$3 = withDatabaseGuard(withAuth(async (req, ctx) => {
	if (!checkCsrf(req)) {
		logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin);
		return errorResponse(403, ERROR_CODES.forbiddenOrigin);
	}
	return withValidation(DeleteSchema$1, async (_req, body) => respond(ctx, await removeClubMember(ctx.accountId, body.accountId)))(req, ctx);
}));
// lib/shared/community.ts
/**
* Types and constants shared by the Community City server and client.
* Must stay free of server-only imports (this file is bundled into the webview).
*/
var COMMUNITY_CITY_ID = "community";
var COMMUNITY_ROLES = [
	"builder",
	"planner",
	"entrepreneur",
	"engineer"
];
/** Tunable balance settings (the design calls these "initial settings, not permanent"). */
var COMMUNITY_CONFIG = {
	/** Wallet every new player starts with. */
	starterWallet: 1250,
	/** Treasury the shared city starts with. */
	starterTreasury: 25e3,
	/** Work orders per player per UTC day. */
	dailyWorkOrders: 3,
	/** Activity feed entries kept. */
	activityMax: 200
};
var COMMUNITY_ERRORS = {
	actionNotAllowed: "action_not_allowed",
	notOwner: "not_owner",
	modOnly: "mod_only",
	noWorkOrders: "no_work_orders",
	insufficientWallet: "insufficient_wallet",
	unsupportedCost: "unsupported_cost",
	busy: "community_busy"
};
// lib/server/community.ts
var community_exports = /* @__PURE__ */ __exportAll({
	ensureCommunityCity: () => ensureCommunityCity,
	recordDailySnapshot: () => recordDailySnapshot
});
/**
* Community City: ONE persistent city per subreddit installation, edited by many players.
*
* Design (see the plan):
*  - The shared city is an ordinary `StoredCity` stored under `COMMUNITY_CITY_ID`, so the whole
*    existing engine, renderer and settle() logic keep working unchanged.
*  - Every City Action goes through `runCommunityAction`, which (1) allowlists the action kind,
*    (2) checks ownership/moderator rules from a before/after diff, (3) bills the PLAYER'S wallet
*    (not the treasury) from the Simoleon delta, (4) consumes a daily work order, and (5) commits
*    city + player + activity feed atomically.
*  - The client's `cityVersion` is NOT used for concurrency. With many players it would conflict
*    on almost every request. The server retries on fresh state and validates semantically
*    (plot empty, wallet funded, ownership) instead.
*/
var PLAYER_TABLE = "player";
var playerKey = (id) => docKey$1(PLAYER_TABLE, id);
var ACTIVITY_KEY = "z:activity";
var CONTRIB_KEY = "z:contrib";
var MODS_CACHE_KEY = "key:community:mods";
var dayKey = (now) => new Date(now).toISOString().slice(0, 10);
function newPlayer(id, username, now) {
	return {
		id,
		username,
		role: "builder",
		wallet: COMMUNITY_CONFIG.starterWallet,
		rev: 0,
		workOrders: {
			date: dayKey(now),
			used: 0
		},
		stats: {
			built: 0,
			spent: 0
		},
		joinedAt: now
	};
}
/** Creates the player on first use. Atomic: concurrent first requests converge on one document. */
async function ensurePlayer(id, username, now = Date.now(), r = getRedis()) {
	const key = playerKey(id);
	for (let attempt = 0; attempt < 5; attempt++) {
		const existing = await r.get(key);
		if (existing !== void 0) return JSON.parse(existing);
		const txn = await r.watch(key);
		if (await r.get(key) !== void 0) {
			await txn.discard().catch(() => void 0);
			continue;
		}
		const doc = newPlayer(id, username, now);
		await txn.multi();
		await txn.set(key, JSON.stringify(doc));
		const res = await txn.exec();
		if (res !== null && res !== void 0) return doc;
	}
	const final = await r.get(key);
	if (final === void 0) throw new Error("could not create player");
	return JSON.parse(final);
}
async function getPlayer(id, r = getRedis()) {
	return docGet(PLAYER_TABLE, id, r);
}
/** Sets the player's (cosmetic) role. Roles are specialisations, not permissions, in this release. */
async function setPlayerRole(id, role, r = getRedis()) {
	if (!COMMUNITY_ROLES.includes(role)) return void 0;
	const key = playerKey(id);
	for (let attempt = 0; attempt < 5; attempt++) {
		const txn = await r.watch(key);
		const raw = await r.get(key);
		if (raw === void 0) {
			await txn.discard().catch(() => void 0);
			return;
		}
		const doc = JSON.parse(raw);
		const next = {
			...doc,
			role,
			rev: doc.rev + 1
		};
		await txn.multi();
		await txn.set(key, JSON.stringify(next));
		const res = await txn.exec();
		if (res !== null && res !== void 0) return next;
	}
}
function toMe(p, isModerator, now) {
	const used = p.workOrders.date === dayKey(now) ? p.workOrders.used : 0;
	return {
		id: p.id,
		username: p.username,
		role: p.role,
		wallet: p.wallet,
		workOrdersLeft: Math.max(0, COMMUNITY_CONFIG.dailyWorkOrders - used),
		workOrdersPerDay: COMMUNITY_CONFIG.dailyWorkOrders,
		isModerator,
		stats: p.stats
	};
}
async function redditModeratorChecker(_playerId, username) {
	const r = getRedis();
	try {
		const cached = await r.get(MODS_CACHE_KEY);
		if (cached !== void 0) return JSON.parse(cached).includes(username.toLowerCase());
		const subredditName = context.subredditName;
		if (!subredditName) return false;
		const names = (await reddit.getModerators({ subredditName }).all()).map((m) => m.username.toLowerCase());
		await r.set(MODS_CACHE_KEY, JSON.stringify(names), { expireInSeconds: 600 });
		return names.includes(username.toLowerCase());
	} catch {
		return false;
	}
}
var moderatorChecker = redditModeratorChecker;
var isModerator = (playerId, username) => moderatorChecker(playerId, username);
/** Creates the one shared city if it doesn't exist. Idempotent and race-safe (createCity is atomic). */
async function ensureCommunityCity(now = Date.now(), r = getRedis()) {
	await createCity(COMMUNITY_CITY_ID, {
		...createInitialCity(COMMUNITY_CITY_ID, now),
		simoleons: COMMUNITY_CONFIG.starterTreasury
	}, {
		username: "community",
		redis: r
	});
}
/**
* Allowlist. Anything NOT listed is rejected, which keeps the 60+ BuildIt actions (trade, clubs,
* omega, disasters...) out of the shared city. Edit this table to open or close gameplay.
*/
var COMMUNITY_POLICY = {
	placeBuilding: {
		payer: "player",
		workOrder: true
	},
	placeRoadPath: {
		payer: "player",
		workOrder: true
	},
	upgradeRoad: {
		payer: "player",
		workOrder: true
	},
	upgradeBuilding: {
		payer: "player",
		workOrder: true
	},
	requestResidentialUpgrade: {
		payer: "player",
		workOrder: true
	},
	moveBuilding: {
		payer: "none",
		workOrder: false
	},
	demolishBuilding: {
		payer: "none",
		workOrder: false
	},
	bulldozeBuilding: {
		payer: "none",
		workOrder: false
	},
	bulldozeRoadPath: {
		payer: "none",
		workOrder: false
	},
	collectTaxes: {
		payer: "none",
		workOrder: false
	},
	expandPlot: {
		payer: "treasury",
		workOrder: false,
		modOnly: true
	}
};
var ROAD_BUILDING_IDS = new Set(Object.values(ROAD_TYPES).map((r) => r.buildingId));
var isRoadPiece = (b) => ROAD_BUILDING_IDS.has(b.type);
/**
* Ownership rule, computed from the before/after diff so it holds for every action kind:
*  - removing any building requires owning it (or being a moderator);
*  - moving/rotating a building, or changing its level/tier/plan, requires owning it,
*    except road pieces, which anyone may upgrade (they pay for it).
* Pieces without an owner (the starter City Hall, legacy data) can only be touched by moderators.
*/
function ownershipViolation(before, after, playerId, isMod) {
	if (isMod) return null;
	const afterById = new Map(after.buildings.map((b) => [b.id, b]));
	for (const b of before.buildings) {
		const a = afterById.get(b.id);
		const mine = b.ownerId === playerId;
		if (!a) {
			if (!mine) return {
				code: COMMUNITY_ERRORS.notOwner,
				message: "You can only remove buildings you built."
			};
			continue;
		}
		const moved = a.x !== b.x || a.y !== b.y || a.rotation !== b.rotation || a.type !== b.type;
		const levelled = a.level !== b.level || a.pendingLevel !== b.pendingLevel || a.tier !== b.tier || a.evolutionStage !== b.evolutionStage || a.plan !== b.plan;
		if (isRoadPiece(b)) {
			if ((a.x !== b.x || a.y !== b.y || a.rotation !== b.rotation) && !mine) return {
				code: COMMUNITY_ERRORS.notOwner,
				message: "You can only move roads you built."
			};
			continue;
		}
		if ((moved || levelled) && !mine) return {
			code: COMMUNITY_ERRORS.notOwner,
			message: "You can only change buildings you built."
		};
	}
	return null;
}
/** True when the action took cityCash, inventory or special items. The community game doesn't support that. */
function nonSimoleonCost(before, after) {
	if (after.cityCash < before.cityCash) return true;
	for (const [k, v] of Object.entries(before.inventory ?? {})) if (typeof v === "number" && (after.inventory?.[k] ?? 0) < v) return true;
	for (const [k, v] of Object.entries(before.specialItems ?? {})) if (typeof v === "number" && (after.specialItems?.[k] ?? 0) < v) return true;
	return false;
}
/** Stamps owner/time on new pieces, and records upgraders as contributors on changed ones. */
function stampAuthorship(before, after, playerId, username, now) {
	const beforeById = new Map(before.buildings.map((b) => [b.id, b]));
	const buildings = after.buildings.map((b) => {
		const prev = beforeById.get(b.id);
		if (!prev) return {
			...b,
			ownerId: playerId,
			ownerName: username,
			builtAt: now
		};
		if ((b.level !== prev.level || b.pendingLevel !== prev.pendingLevel) && b.ownerId !== playerId) {
			const list = b.contributors ?? [];
			if (!list.includes(playerId) && list.length < 10) return {
				...b,
				contributors: [...list, playerId]
			};
		}
		return b;
	});
	return {
		...after,
		buildings
	};
}
/** "built 2 Cottage, 1 Dirt Road"-style summary of what an action added. */
function describeChange(before, after, kind) {
	const beforeIds = new Set(before.buildings.map((b) => b.id));
	const afterIds = new Set(after.buildings.map((b) => b.id));
	const added = after.buildings.filter((b) => !beforeIds.has(b.id));
	const removed = before.buildings.filter((b) => !afterIds.has(b.id));
	const tally = (list) => {
		const m = /* @__PURE__ */ new Map();
		for (const b of list) m.set(b.type, (m.get(b.type) ?? 0) + 1);
		return [...m.entries()].map(([t, n]) => `${n} ${t}`).join(", ");
	};
	if (added.length) return `built ${tally(added)}`;
	if (removed.length) return `removed ${tally(removed)}`;
	switch (kind) {
		case "upgradeBuilding":
		case "requestResidentialUpgrade":
		case "upgradeRoad": return "upgraded a building";
		case "moveBuilding": return "moved a building";
		case "collectTaxes": return "collected taxes";
		case "expandPlot": return "expanded the city";
		default: return kind;
	}
}
var MAX_ATTEMPTS = 8;
async function runCommunityAction(input) {
	const clock = input.clock ?? Date.now;
	const r = input.redis ?? getRedis();
	const reject = (code, message) => ({
		kind: "rejected",
		code,
		message,
		serverTime: clock()
	});
	const policy = COMMUNITY_POLICY[input.kind];
	if (!policy) return reject(COMMUNITY_ERRORS.actionNotAllowed, "That action isn't available in the community city.");
	const mod = await isModerator(input.playerId, input.username);
	if (policy.modOnly && !mod) return reject(COMMUNITY_ERRORS.modOnly, "Only moderators can do that for now.");
	await ensureCommunityCity(clock(), r);
	const pKey = playerKey(input.playerId);
	const scopedKey = `${input.playerId}:${input.idempotencyKey}`;
	for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
		const loaded = await loadCity(COMMUNITY_CITY_ID, { redis: r });
		if (!loaded.ok) return loaded.error === ERROR_CODES.newerVersion ? { kind: "newer_version" } : { kind: "not_found" };
		const stored = loaded.city;
		const now = clock();
		const player = await ensurePlayer(input.playerId, input.username, now, r);
		try {
			const replay = await checkReplay(input.playerId, input.idempotencyKey, input.requestHash, r);
			if (replay) return {
				kind: "replayed",
				body: replay.result
			};
		} catch (e) {
			if (e instanceof IdempotencyMismatchError) return { kind: "key_reuse" };
			throw e;
		}
		const settled = settle(stored.state, now).state;
		const today = dayKey(now);
		const used = player.workOrders.date === today ? player.workOrders.used : 0;
		if (policy.workOrder && used >= COMMUNITY_CONFIG.dailyWorkOrders) return reject(COMMUNITY_ERRORS.noWorkOrders, "You're out of work orders for today. They reset at 00:00 UTC.");
		const result = input.apply(settled, now, scopedKey, /* @__PURE__ */ new Set());
		if (!result.ok) return reject(result.error.code, result.error.message);
		let next = result.state;
		const violation = ownershipViolation(settled, next, input.playerId, mod);
		if (violation) return reject(violation.code, violation.message);
		if (nonSimoleonCost(settled, next)) return reject(COMMUNITY_ERRORS.unsupportedCost, "That action needs resources the community city doesn't support yet.");
		const delta = next.simoleons - settled.simoleons;
		let wallet = player.wallet;
		let spent = 0;
		if (policy.payer === "player") {
			if (delta < 0) {
				spent = -delta;
				if (wallet < spent) return reject(COMMUNITY_ERRORS.insufficientWallet, `You need $${spent - wallet} more in your wallet.`);
				wallet -= spent;
				next = {
					...next,
					simoleons: settled.simoleons
				};
			} else if (delta > 0) {
				wallet += delta;
				next = {
					...next,
					simoleons: settled.simoleons
				};
			}
		} else if (policy.payer === "none" && delta < 0) return reject(COMMUNITY_ERRORS.unsupportedCost, "That action unexpectedly costs money.");
		else if (policy.payer === "treasury" && delta < 0 && !mod) return reject(COMMUNITY_ERRORS.modOnly, "Only moderators can spend the treasury for now.");
		next = stampAuthorship(settled, next, input.playerId, player.username, now);
		const limit = findLimitViolation(stored.state, next);
		if (limit) return reject(limit, "That would exceed a game limit.");
		const builtNonRoad = next.buildings.filter((b) => !settled.buildings.some((o) => o.id === b.id)).filter((b) => !isRoadPiece(b)).length;
		const nextPlayer = {
			...player,
			wallet,
			rev: player.rev + 1,
			workOrders: {
				date: today,
				used: used + (policy.workOrder ? 1 : 0)
			},
			stats: {
				built: player.stats.built + builtNonRoad,
				spent: player.stats.spent + spent
			}
		};
		const entry = {
			id: `${now}-${input.playerId}-${input.idempotencyKey}`,
			at: now,
			playerId: input.playerId,
			username: player.username,
			kind: input.kind,
			summary: describeChange(settled, next, input.kind),
			...spent > 0 ? { cost: spent } : {}
		};
		let body;
		const committed = await commitCity(COMMUNITY_CITY_ID, next, stored.version, {
			redis: r,
			lastSettledAt: new Date(now),
			watchKeys: [pKey],
			guard: async (rr) => {
				const raw = await rr.get(pKey);
				return raw !== void 0 && JSON.parse(raw).rev === player.rev;
			},
			extra: async (txn) => {
				await writeLedger(txn, input.playerId, stored.id, stored.state, next, input.kind, now);
				await txn.set(pKey, JSON.stringify(nextPlayer));
				if (input.kind !== "collectTaxes") {
					await txn.zAdd(ACTIVITY_KEY, {
						member: JSON.stringify(entry),
						score: now
					});
					await txn.zRemRangeByRank(ACTIVITY_KEY, 0, -(COMMUNITY_CONFIG.activityMax + 1));
				}
				await txn.zAdd(CONTRIB_KEY, {
					member: input.playerId,
					score: nextPlayer.stats.spent
				});
				body = {
					city: next,
					cityVersion: stored.version + 1,
					serverTime: now,
					events: result.events ?? [],
					me: toMe(nextPlayer, mod, now)
				};
				await recordAppliedInTxn(input.playerId, input.idempotencyKey, input.requestHash, {
					ok: true,
					...body
				}, txn);
			}
		});
		if (committed.ok) return {
			kind: "applied",
			body
		};
		if (committed.error === ERROR_CODES.versionConflict) continue;
		return { kind: "not_found" };
	}
	return {
		kind: "busy",
		serverTime: clock()
	};
}
async function getActivity(limit = 50, r = getRedis()) {
	return (await r.zRange(ACTIVITY_KEY, 0, Math.max(0, limit - 1), {
		reverse: true,
		by: "rank"
	})).map((row) => JSON.parse(row.member));
}
async function getContributionLeaderboard(limit = 20, r = getRedis()) {
	const rows = await r.zRange(CONTRIB_KEY, 0, Math.max(0, limit - 1), {
		reverse: true,
		by: "rank"
	});
	const out = [];
	for (const row of rows) {
		const p = await getPlayer(row.member, r);
		out.push({
			playerId: row.member,
			username: p?.username ?? row.member,
			spent: row.score
		});
	}
	return out;
}
/** Called by the 00:00 scheduler: records a history row and posts a feed entry. Never mutates the city. */
async function recordDailySnapshot(now = Date.now(), r = getRedis()) {
	const loaded = await loadCity(COMMUNITY_CITY_ID, { redis: r });
	if (!loaded.ok) return null;
	const city = settle(loaded.city.state, now).state;
	const snap = {
		date: dayKey(now),
		population: Math.floor(city.population ?? 0),
		treasury: Math.floor(city.simoleons),
		buildings: city.buildings.length,
		builders: await r.zCard(CONTRIB_KEY)
	};
	await r.set(docKey$1("snapshot", snap.date), JSON.stringify(snap));
	const entry = {
		id: `daily-${snap.date}`,
		at: now,
		playerId: "system",
		username: "City Hall",
		kind: "daily",
		summary: `Daily report: ${snap.population} residents, $${snap.treasury} in the treasury, ${snap.buildings} buildings`
	};
	await r.zAdd(ACTIVITY_KEY, {
		member: JSON.stringify(entry),
		score: now
	});
	await r.zRemRangeByRank(ACTIVITY_KEY, 0, -(COMMUNITY_CONFIG.activityMax + 1));
	return snap;
}
// app/api/community/action/route.ts
var route_exports$60 = /* @__PURE__ */ __exportAll({
	POST: () => POST$37,
	dynamic: () => dynamic$60,
	runtime: () => runtime$59
});
var runtime$59 = "nodejs";
var dynamic$60 = "force-dynamic";
var BodySchema$2 = z.preprocess(stripClientTimestamps, CityActionSchema);
/** POST /api/community/action: one allowlisted City Action against the shared city, paid from the player's wallet. */
var POST$37 = withDatabaseGuard(withAuth(async (req, ctx) => {
	if (!checkCsrf(req)) {
		logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin);
		return errorResponse(403, ERROR_CODES.forbiddenOrigin);
	}
	return withValidation(BodySchema$2, async (_req, body) => {
		try {
			const username = await reddit.getCurrentUsername().catch(() => void 0) ?? ctx.accountId;
			const result = await runCommunityAction({
				playerId: ctx.accountId,
				username,
				kind: body.kind,
				idempotencyKey: body.idempotencyKey,
				requestHash: hashRequest({
					kind: body.kind,
					payload: body.payload
				}),
				apply: engineCallFor(body)
			});
			switch (result.kind) {
				case "applied": return Response.json({
					ok: true,
					...result.body
				});
				case "replayed": return Response.json(result.body);
				case "rejected":
					logRejection(ctx.requestId, ctx.accountId, result.code);
					return Response.json({
						ok: false,
						error: result.code,
						message: result.message,
						serverTime: result.serverTime
					});
				case "key_reuse":
					logRejection(ctx.requestId, ctx.accountId, "idempotency_key_reuse");
					return errorResponse(409, ERROR_CODES.invalidRequest, { idempotencyKey: "key_reused_with_different_content" });
				case "busy": return Response.json({
					ok: false,
					error: COMMUNITY_ERRORS.busy,
					message: "The city is busy. Try again.",
					serverTime: result.serverTime
				}, { status: 503 });
				case "newer_version": return errorResponse(409, ERROR_CODES.newerVersion);
				case "not_found": return errorResponse(404, ERROR_CODES.notFound);
			}
		} catch (err) {
			if (isDatabaseUnavailable(err)) throw err;
			console.error("community action failed", {
				requestId: ctx.requestId,
				accountId: ctx.accountId,
				kind: body.kind,
				err
			});
			logRejection(ctx.requestId, ctx.accountId, "action_not_applied");
			return errorResponse(503, ERROR_CODES.databaseUnavailable);
		}
	})(req, ctx);
}));
// app/api/community/city/route.ts
var route_exports$59 = /* @__PURE__ */ __exportAll({
	GET: () => GET$30,
	dynamic: () => dynamic$59,
	runtime: () => runtime$58
});
var runtime$58 = "nodejs";
var dynamic$59 = "force-dynamic";
/**
* GET /api/community/city: the ONE shared city, settled to Server_Time, plus the caller's player.
* `?sinceVersion=N` makes polling cheap: when nothing has been committed since N the response is
* `{ ok: true, unchanged: true }` without loading or sending the city document.
*/
var GET$30 = withDatabaseGuard(withAuth(async (req, ctx) => {
	const username = await reddit.getCurrentUsername().catch(() => void 0) ?? ctx.accountId;
	const now = Date.now();
	await ensureCommunityCity(now);
	const player = await ensurePlayer(ctx.accountId, username, now);
	const mod = await isModerator(ctx.accountId, player.username);
	const since = new URL(req.url).searchParams.get("sinceVersion");
	if (since !== null) {
		const meta = await cityMeta(COMMUNITY_CITY_ID);
		const known = Number(since);
		if (meta && Number.isInteger(known) && meta.version === known) return okResponse({
			unchanged: true,
			cityVersion: meta.version,
			serverTime: now,
			me: toMe(player, mod, now)
		}, { headers: { "Cache-Control": "no-store" } });
	}
	const r = await loadSettledCity(COMMUNITY_CITY_ID);
	if (!r.ok) return r.error === ERROR_CODES.newerVersion ? errorResponse(409, ERROR_CODES.newerVersion) : errorResponse(404, ERROR_CODES.notFound);
	return okResponse({
		city: r.city,
		cityVersion: r.cityVersion,
		serverTime: r.serverTime,
		username: player.username,
		me: toMe(player, mod, now)
	}, { headers: { "Cache-Control": "no-store" } });
}));
// app/api/community/feed/route.ts
var route_exports$58 = /* @__PURE__ */ __exportAll({
	GET: () => GET$29,
	dynamic: () => dynamic$58,
	runtime: () => runtime$57
});
var runtime$57 = "nodejs";
var dynamic$58 = "force-dynamic";
/** GET /api/community/feed: recent activity (newest first) and the contribution leaderboard. */
var GET$29 = withDatabaseGuard(withAuth(async (req) => {
	const limit = Math.min(100, Math.max(1, Number(new URL(req.url).searchParams.get("limit")) || 50));
	const [activity, leaderboard] = await Promise.all([getActivity(limit), getContributionLeaderboard(20)]);
	return okResponse({
		activity,
		leaderboard
	}, { headers: { "Cache-Control": "no-store" } });
}));
// app/api/community/me/route.ts
var route_exports$57 = /* @__PURE__ */ __exportAll({
	GET: () => GET$28,
	POST: () => POST$36,
	dynamic: () => dynamic$57,
	runtime: () => runtime$56
});
var runtime$56 = "nodejs";
var dynamic$57 = "force-dynamic";
/** GET /api/community/me: the caller's wallet, work orders, role and stats. */
var GET$28 = withDatabaseGuard(withAuth(async (_req, ctx) => {
	const username = await reddit.getCurrentUsername().catch(() => void 0) ?? ctx.accountId;
	const now = Date.now();
	await ensureCommunityCity(now);
	const player = await ensurePlayer(ctx.accountId, username, now);
	return okResponse({ me: toMe(player, await isModerator(ctx.accountId, player.username), now) }, { headers: { "Cache-Control": "no-store" } });
}));
var RoleBody = z.strictObject({ role: z.enum(COMMUNITY_ROLES) });
/** POST /api/community/me: choose a role (a specialisation, not a permission). */
var POST$36 = withDatabaseGuard(withAuth(async (req, ctx) => withValidation(RoleBody, async (_req, body) => {
	const username = await reddit.getCurrentUsername().catch(() => void 0) ?? ctx.accountId;
	const now = Date.now();
	await ensureCommunityCity(now);
	await ensurePlayer(ctx.accountId, username, now);
	const updated = await setPlayerRole(ctx.accountId, body.role);
	if (!updated) return errorResponse(404, ERROR_CODES.notFound);
	return okResponse({ me: toMe(updated, await isModerator(ctx.accountId, updated.username), now) });
})(req, ctx)));
// lib/game/competitions.ts
var DAY$1 = 864e5;
var COMPETITION_EPOCH_MS = 17e11;
var COMPETITION_CONFIG = {
	periodMs: 7 * DAY$1,
	submissionMs: 3 * DAY$1,
	votingMs: 3 * DAY$1,
	rewards: [
		5e3,
		3e3,
		1500
	]
};
/** The window containing `now`; depends only on the config and `now`. */
function competitionWindow(now, cfg = COMPETITION_CONFIG) {
	const startsAt = COMPETITION_EPOCH_MS + Math.floor((now - COMPETITION_EPOCH_MS) / cfg.periodMs) * cfg.periodMs;
	return {
		startsAt,
		submissionEndsAt: startsAt + cfg.submissionMs,
		votingEndsAt: startsAt + cfg.submissionMs + cfg.votingMs
	};
}
function phaseAt(c, now) {
	if (now < c.startsAt) return "pending";
	if (now < c.submissionEndsAt) return "open";
	if (now < c.votingEndsAt) return "voting";
	return "ended";
}
/** Req 27.1-27.3: first submission while open is stored; others are rejected without change. */
function submitEntry(c, playerId, snapshot, now) {
	if (phaseAt(c, now) !== "open") return {
		ok: false,
		error: "competition_closed"
	};
	if (c.submissions.some((s) => s.playerId === playerId)) return {
		ok: false,
		error: "duplicate_submission"
	};
	const entry = {
		playerId,
		snapshot: structuredClone(snapshot),
		submittedAt: now,
		voters: []
	};
	return {
		ok: true,
		competition: {
			...c,
			submissions: [...c.submissions, entry]
		}
	};
}
/** Req 27.4-27.6: one vote per voter per submission, none on one's own entry, only while voting. */
function castVote(c, voterId, submissionPlayerId, now) {
	if (phaseAt(c, now) !== "voting") return {
		ok: false,
		error: "voting_closed"
	};
	const target = c.submissions.find((s) => s.playerId === submissionPlayerId);
	if (!target) return {
		ok: false,
		error: "submission_not_found"
	};
	if (voterId === submissionPlayerId) return {
		ok: false,
		error: "self_vote"
	};
	if (target.voters.includes(voterId)) return {
		ok: false,
		error: "duplicate_vote"
	};
	const submissions = c.submissions.map((s) => s === target ? {
		...s,
		voters: [...s.voters, voterId]
	} : s);
	return {
		ok: true,
		competition: {
			...c,
			submissions
		}
	};
}
/** Votes descending, ties broken by earliest submission time, then player id for determinism (Req 27.7). */
function rankSubmissions(subs) {
	return [...subs].map((s) => ({
		playerId: s.playerId,
		votes: s.voters.length,
		submittedAt: s.submittedAt
	})).sort((a, b) => b.votes - a.votes || a.submittedAt - b.submittedAt || (a.playerId < b.playerId ? -1 : a.playerId > b.playerId ? 1 : 0)).map((s, i) => ({
		rank: i + 1,
		...s
	}));
}
/** Rewards for the final ranking, skipping Players already rewarded. */
function planCompetitionRewards(c, cfg = COMPETITION_CONFIG) {
	return rankSubmissions(c.submissions).slice(0, cfg.rewards.length).filter((r) => !c.rewarded.includes(r.playerId) && cfg.rewards[r.rank - 1] > 0).map((r) => ({
		playerId: r.playerId,
		rank: r.rank,
		simoleons: cfg.rewards[r.rank - 1]
	}));
}
/**
* Ends voting: grants each rewarded rank once and marks the competition settled.
* Settling twice, or before voting ends, grants nothing. A competition with no
* submissions closes with no rewards (Req 27.8).
*/
function settleCompetition(c, now, cfg = COMPETITION_CONFIG) {
	if (c.settled || phaseAt(c, now) !== "ended") return {
		competition: c,
		rewards: []
	};
	const rewards = planCompetitionRewards(c, cfg);
	return {
		competition: {
			...c,
			settled: true,
			rewarded: [...c.rewarded, ...rewards.map((r) => r.playerId)]
		},
		rewards
	};
}
// lib/server/competitions.ts
var fail$9 = (error, fields) => ({
	ok: false,
	error,
	fields
});
function mapError(e) {
	switch (e) {
		case "duplicate_submission":
		case "duplicate_vote": return fail$9(ERROR_CODES.alreadyExists, { reason: e });
		case "submission_not_found": return fail$9(ERROR_CODES.notFound, { reason: e });
		default: return fail$9(ERROR_CODES.invalidRequest, { reason: e });
	}
}
var TABLE$5 = "competition";
async function allCompetitions(r = getRedis()) {
	return tableAll(TABLE$5, r);
}
function docFrom(c, id) {
	return {
		...c,
		id
	};
}
/** Creates the doc for the window containing `now` (idempotent) and returns its id. */
async function ensureCompetition(_db, now) {
	const r = getRedis();
	const w = competitionWindow(now);
	const id = `comp:${w.startsAt}`;
	if (await docGet(TABLE$5, id, r)) return id;
	await docSet(TABLE$5, id, docFrom({
		startsAt: w.startsAt,
		submissionEndsAt: w.submissionEndsAt,
		votingEndsAt: w.votingEndsAt,
		settled: false,
		rewarded: [],
		submissions: []
	}, id), r);
	return id;
}
async function loadDoc$1(id) {
	return await docGet(TABLE$5, id, getRedis()) ?? null;
}
async function saveDoc(doc) {
	await docSet(TABLE$5, doc.id, doc, getRedis());
}
function toCompetition(doc) {
	return {
		startsAt: doc.startsAt,
		submissionEndsAt: doc.submissionEndsAt,
		votingEndsAt: doc.votingEndsAt,
		settled: doc.settled,
		rewarded: doc.rewarded,
		submissions: doc.submissions
	};
}
/** Req 27.1-27.3: stores a snapshot of the Player's City in the current competition. */
async function submitDesign(accountId, now = Date.now()) {
	const r = getRedis();
	const id = await ensureCompetition(r, now);
	const doc = await loadDoc$1(id);
	if (!doc) return fail$9(ERROR_CODES.notFound);
	const city = await loadCity(accountId, { redis: r });
	if (!city.ok) return fail$9(city.error === ERROR_CODES.notFound ? ERROR_CODES.notFound : ERROR_CODES.invalidSave);
	const res = submitEntry(toCompetition(doc), accountId, city.city.state, now);
	if (!res.ok) return mapError(res.error);
	doc.submissions = res.competition.submissions;
	await saveDoc(doc);
	return {
		ok: true,
		competitionId: id
	};
}
/** Req 27.4-27.6: records one vote on the submission of `submissionAccountId`. */
async function voteOnSubmission(accountId, submissionAccountId, now = Date.now()) {
	const doc = await loadDoc$1(await ensureCompetition(getRedis(), now));
	if (!doc) return fail$9(ERROR_CODES.notFound);
	const res = castVote(toCompetition(doc), accountId, submissionAccountId, now);
	if (!res.ok) return mapError(res.error);
	doc.submissions = res.competition.submissions;
	await saveDoc(doc);
	return {
		ok: true,
		votes: doc.submissions.find((s) => s.playerId === submissionAccountId)?.voters.length ?? 0
	};
}
/** Settles every ended, unsettled competition. Returns the number settled. Safe to repeat. */
async function settleDueCompetitions(now = Date.now()) {
	const r = getRedis();
	let n = 0;
	for (const doc of await allCompetitions(r)) {
		if (doc.settled || doc.votingEndsAt > now) continue;
		const { competition: settledComp, rewards } = settleCompetition(toCompetition(doc), now);
		if (!settledComp.settled) continue;
		const granted = {};
		for (const reward of [...rewards].sort((a, b) => a.playerId < b.playerId ? -1 : 1)) {
			const city = await loadCity(reward.playerId, { redis: r });
			if (!city.ok) continue;
			const before = city.city.state;
			const after = {
				...before,
				simoleons: Math.min(CURRENCY.cap, before.simoleons + reward.simoleons)
			};
			if ((await commitCity(reward.playerId, after, city.city.version, {
				redis: r,
				extra: async (txn) => {
					await writeLedger(txn, reward.playerId, city.city.id, before, after, "competition_reward", now);
					await writeAudit(txn, reward.playerId, "competition_reward", {
						competitionId: doc.id,
						rank: reward.rank,
						simoleons: reward.simoleons
					}, now);
				}
			})).ok) granted[reward.playerId] = reward.simoleons;
		}
		doc.settled = true;
		doc.rewarded = settledComp.rewarded;
		await saveDoc(doc);
		await writeAudit(r, null, "competition_settled", {
			competitionId: doc.id,
			granted
		}, now);
		n++;
	}
	return n;
}
/** Current competition with the ranked entries (settles due competitions first). */
async function getCurrentCompetition(accountId, now = Date.now()) {
	await settleDueCompetitions(now);
	const r = getRedis();
	const id = await ensureCompetition(r, now);
	const doc = await loadDoc$1(id);
	if (!doc) throw new Error("competition missing");
	const c = toCompetition(doc);
	const byId = new Map(c.submissions.map((s) => [s.playerId, s]));
	const entries = [];
	for (const sub of rankSubmissions(c.submissions)) {
		const account = await getAccount(sub.playerId, r);
		entries.push({
			rank: sub.rank,
			accountId: sub.playerId,
			username: account?.username ?? "",
			votes: sub.votes,
			votedByMe: byId.get(sub.playerId)?.voters.includes(accountId) ?? false,
			own: sub.playerId === accountId
		});
	}
	return {
		id,
		phase: phaseAt(c, now),
		startsAt: c.startsAt,
		submissionEndsAt: c.submissionEndsAt,
		votingEndsAt: c.votingEndsAt,
		rewards: COMPETITION_CONFIG.rewards,
		ownSubmitted: byId.has(accountId),
		entries,
		serverTime: now
	};
}
/** The stored snapshot of one entry in the current competition, or null. */
async function getSubmissionSnapshot(submissionAccountId, now = Date.now()) {
	return (await docGet(TABLE$5, `comp:${competitionWindow(now).startsAt}`, getRedis()))?.submissions.find((s) => s.playerId === submissionAccountId)?.snapshot ?? null;
}
// app/api/competitions/route.ts
var route_exports$56 = /* @__PURE__ */ __exportAll({
	GET: () => GET$27,
	POST: () => POST$35,
	dynamic: () => dynamic$56,
	runtime: () => runtime$55
});
var runtime$55 = "nodejs";
var dynamic$56 = "force-dynamic";
var SubmitSchema = z.object({}).strict();
/** GET /api/competitions: current Design_Competition with ranked entries; `?snapshot=<accountId>` returns one entry's City snapshot. */
var GET$27 = withDatabaseGuard(withAuth(async (req, ctx) => {
	const snapshotOf = new URL(req.url).searchParams.get("snapshot");
	if (snapshotOf !== null) {
		if (!z.uuid().safeParse(snapshotOf).success) return errorResponse(400, ERROR_CODES.invalidRequest, { snapshot: "invalid" });
		const snapshot = await getSubmissionSnapshot(snapshotOf);
		if (snapshot === null) return errorResponse(404, ERROR_CODES.notFound);
		return okResponse({ snapshot }, { headers: { "Cache-Control": "no-store" } });
	}
	return okResponse({ competition: await getCurrentCompetition(ctx.accountId) }, { headers: { "Cache-Control": "no-store" } });
}));
/** POST /api/competitions: submits a snapshot of the caller's City (Req 27.1-27.3). */
var POST$35 = withDatabaseGuard(withAuth(async (req, ctx) => {
	if (!checkCsrf(req)) {
		logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin);
		return errorResponse(403, ERROR_CODES.forbiddenOrigin);
	}
	return withValidation(SubmitSchema, async () => {
		const r = await submitDesign(ctx.accountId);
		if (!r.ok) return competitionFailureResponse(ctx, r);
		return okResponse({ competitionId: r.competitionId });
	})(req, ctx);
}));
// app/api/competitions/votes/route.ts
var route_exports$55 = /* @__PURE__ */ __exportAll({
	POST: () => POST$34,
	dynamic: () => dynamic$55,
	runtime: () => runtime$54
});
var runtime$54 = "nodejs";
var dynamic$55 = "force-dynamic";
var VoteSchema = z.object({ submissionAccountId: z.uuid() }).strict();
/** POST /api/competitions/votes: one vote on another Player's submission (Req 27.4-27.6). */
var POST$34 = withDatabaseGuard(withAuth(async (req, ctx) => {
	if (!checkCsrf(req)) {
		logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin);
		return errorResponse(403, ERROR_CODES.forbiddenOrigin);
	}
	return withValidation(VoteSchema, async (_req, body) => {
		const r = await voteOnSubmission(ctx.accountId, body.submissionAccountId);
		if (!r.ok) return competitionFailureResponse(ctx, r);
		return okResponse({ votes: r.votes });
	})(req, ctx);
}));
// lib/game/mayorsPass.catalogue.ts
function buildTiers() {
	return MAYORS_PASS_THRESHOLDS.map((threshold, i) => ({
		tier: i + 1,
		threshold,
		rewards: Object.fromEntries(PASS_TRACKS.map((track) => [track, MAYORS_PASS_REWARDS[track][i] ?? {}]))
	}));
}
/** Seasons in ascending order of start; windows do not overlap. Gaps between seasons are allowed. */
var SEASON_CALENDAR = [
	{
		id: "season_2026_10",
		startsAtUtc: "2026-10-05T00:00:00.000Z",
		endsAtUtc: "2026-11-02T00:00:00.000Z",
		tiers: buildTiers()
	},
	{
		id: "season_2026_11",
		startsAtUtc: "2026-11-02T00:00:00.000Z",
		endsAtUtc: "2026-12-14T00:00:00.000Z",
		tiers: buildTiers()
	},
	{
		id: "season_2027_01",
		startsAtUtc: "2027-01-04T00:00:00.000Z",
		endsAtUtc: "2027-02-01T00:00:00.000Z",
		tiers: buildTiers()
	}
];
/** Pass points one player may earn per pass week; awards above it are discarded. Unsourced, 2,000 times the former 500 (task 15.1). */
var PASS_WEEKLY_POINT_CAP = 1e6;
/** Length of one pass week, counted from the season start. */
var PASS_WEEK_MS = 6048e5;
// lib/game/mayorsPass.ts
function startOf(def) {
	return Date.parse(def.startsAtUtc);
}
function endOf(def) {
	return Date.parse(def.endsAtUtc);
}
/** The season window of a calendar entry. */
function seasonWindow(def) {
	return {
		id: def.id,
		startsAt: startOf(def),
		endsAt: endOf(def)
	};
}
/** The season containing `now` (start inclusive, end exclusive, UTC), or undefined outside every season (Req 12.1 to 12.3). */
function passSeasonAt(now) {
	if (!Number.isFinite(now)) return void 0;
	return SEASON_CALENDAR.find((def) => startOf(def) <= now && now < endOf(def));
}
/** The earliest season that starts strictly after `now`, or undefined when none is scheduled (Req 12.3). */
function nextSeasonAfter(now) {
	if (!Number.isFinite(now)) return void 0;
	let best;
	for (const def of SEASON_CALENDAR) if (startOf(def) > now && (!best || startOf(def) < startOf(best))) best = def;
	return best;
}
/**
* Award points at `now`. Outside every season nothing accrues. A progress record of another season is
* reset to zero first. Only the room left under the weekly cap is credited; the rest is discarded (Req 12.7, 12.8).
*/
function awardSeasonPoints(progress, points, now) {
	const def = passSeasonAt(now);
	if (!def) return {
		progress,
		credited: 0,
		discarded: 0,
		accrual: false
	};
	const base = progress.seasonId && progress.seasonId !== def.id ? {
		points: 0,
		premiumUnlocked: false,
		premiumPlusUnlocked: false,
		seasonId: def.id,
		weekIndex: 0,
		weeklyPoints: 0
	} : {
		...progress,
		seasonId: def.id
	};
	const week = Math.floor((now - startOf(def)) / PASS_WEEK_MS);
	const used = base.weekIndex === week ? Math.max(0, base.weeklyPoints ?? 0) : 0;
	const asked = Number.isFinite(points) ? Math.max(0, Math.floor(points)) : 0;
	const credited = Math.min(asked, Math.max(0, PASS_WEEKLY_POINT_CAP - used));
	return {
		progress: {
			...base,
			points: base.points + credited,
			weekIndex: week,
			weeklyPoints: used + credited
		},
		credited,
		discarded: asked - credited,
		accrual: true
	};
}
function thresholdsFor(season) {
	const def = season?.id ? SEASON_CALENDAR.find((s) => s.id === season.id) : void 0;
	return def ? def.tiers.map((t) => t.threshold) : MAYORS_PASS_THRESHOLDS;
}
/** Highest tier reached with `points` (0..tiers). Monotonic in points (Req 15.2). */
function tierForPoints(points, season) {
	const p = Number.isFinite(points) ? Math.max(0, points) : 0;
	let tier = 0;
	for (const threshold of thresholdsFor(season)) if (p >= threshold) tier++;
	else break;
	return tier;
}
function isTrackUnlocked(progress, track) {
	if (track === "free") return true;
	if (track === "premium") return progress.premiumUnlocked || progress.premiumPlusUnlocked;
	return progress.premiumPlusUnlocked;
}
/** Unlock a track after a Simulated_Purchase. Premium_Plus includes Premium. Earned tiers become claimable (Req 15.5). */
function unlockTrack(progress, track) {
	return track === "premium" ? {
		...progress,
		premiumUnlocked: true
	} : {
		...progress,
		premiumUnlocked: true,
		premiumPlusUnlocked: true
	};
}
function addPassPoints(progress, points) {
	const add = Number.isFinite(points) ? Math.max(0, Math.floor(points)) : 0;
	return {
		...progress,
		points: progress.points + add
	};
}
function passReward(track, tier, season) {
	const def = season?.id ? SEASON_CALENDAR.find((s) => s.id === season.id) : void 0;
	return def ? def.tiers[tier - 1]?.rewards[track] : MAYORS_PASS_REWARDS[track][tier - 1];
}
/** Validate a claim without changing anything (Req 12.4, 12.9, 12.10). A claim needs an active season; outside every season it is rejected. */
function checkPassClaim(progress, claims, track, tier, now, season = activeWindow$1(now)) {
	if (!PASS_TRACKS.includes(track) || !Number.isInteger(tier) || tier < 1 || tier > MAYORS_PASS.tiers) return {
		ok: false,
		code: "invalid_tier",
		message: "That tier does not exist."
	};
	if (!season || now >= season.endsAt) return {
		ok: false,
		code: "season_ended",
		message: "This season has ended."
	};
	if (now < season.startsAt) return {
		ok: false,
		code: "season_not_started",
		message: "This season has not started yet."
	};
	if (!isTrackUnlocked(progress, track)) return {
		ok: false,
		code: "locked_track",
		message: "Unlock this track to claim its rewards."
	};
	if (tier > tierForPoints(progress.points, season)) return {
		ok: false,
		code: "tier_not_reached",
		message: "You have not reached that tier yet."
	};
	if (claims[track].includes(tier)) return {
		ok: false,
		code: "already_claimed",
		message: "That reward was already claimed."
	};
	const reward = passReward(track, tier, season);
	if (!reward) return {
		ok: false,
		code: "invalid_tier",
		message: "That tier does not exist."
	};
	return {
		ok: true,
		reward
	};
}
function activeWindow$1(now) {
	const def = passSeasonAt(now);
	return def ? seasonWindow(def) : void 0;
}
/** Display state of one tier on one track (Req 15.8). */
function passTierState(progress, claims, track, tier, now, season) {
	if (claims[track].includes(tier)) return "claimed";
	return checkPassClaim(progress, claims, track, tier, now, season).ok ? "claimable" : "locked";
}
/**
* Apply a pass reward to a City. Currencies and Special_Items are credited (capped at
* the item's maxHeld); materials are all-or-nothing against Storage_Capacity. Seasonal
* buildings and decorations are returned as ownership grants for the caller to record.
*/
function applyPassReward(city, reward, now, idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate && duplicate.ok) return {
		ok: true,
		state: duplicate.state,
		ownership: {}
	};
	let state = city;
	const materials = Object.entries(reward.materials ?? {});
	for (const [id, qty] of materials) {
		if (!qty) continue;
		const added = tryAddToInventory(state, id, qty);
		if (!added.ok) return added;
		state = added.state;
	}
	if (reward.simoleons) state = addCurrency(state, "simoleons", reward.simoleons, "Mayor's Pass reward", now, idempotencyKey, "pass_claim").state;
	if (reward.cityCash) state = addCurrency(state, "cityCash", reward.cityCash, "Mayor's Pass reward", now, idempotencyKey, "pass_claim").state;
	for (const [id, qty] of Object.entries(reward.specialItems ?? {})) {
		if (!qty || !SPECIAL_ITEMS[id]) continue;
		state = addSpecialItem(state, id, qty, "Mayor's Pass reward", now, idempotencyKey).state;
	}
	return {
		ok: true,
		state: withIdempotencyKey(state, idempotencyKey),
		ownership: {
			seasonalBuilding: reward.seasonalBuilding,
			decoration: reward.decoration
		}
	};
}
/**
* All-or-nothing track purchase (Req 12.11, 12.12): on any failure the input city and progress are
* returned unchanged by the caller (nothing is mutated). Premium_Plus also unlocks Premium and grants
* the temporary storage boost.
*/
function applyPassPurchase(city, progress, track, now, idempotencyKey) {
	if (track === "premium" ? progress.premiumUnlocked || progress.premiumPlusUnlocked : progress.premiumPlusUnlocked) return {
		ok: false,
		error: {
			code: "already_unlocked",
			message: "Track already unlocked."
		}
	};
	const itemId = `pass_${track}`;
	const r = purchaseStoreItem(city, itemId, now, idempotencyKey);
	if (!r.ok) return r;
	const price = storePrice(r.item);
	return {
		ok: true,
		city: addEligiblePurchasePoints(track === "premium_plus" ? {
			...r.state,
			tempStorage: {
				amount: MAYORS_PASS.premiumPlusStorageBoost.amount,
				until: now + MAYORS_PASS.premiumPlusStorageBoost.durationMs
			}
		} : r.state, itemId, now).city,
		progress: unlockTrack(progress, track),
		itemId,
		price,
		lines: r.lines
	};
}
// lib/game/contest.ts
var DAY_MS = 864e5;
var CONTEST_WEEK_MS = 7 * DAY_MS;
/** Contest_Week 0 starts on Monday 1970-01-05 00:00 UTC. All weeks share this epoch and length. */
var CONTEST_EPOCH_MS = 4 * DAY_MS;
var MAX_LEAGUE = CONTEST.leagueCount - 1;
/** Contest_Week index containing `now`. */
function weekIndexAt(now) {
	return Math.floor((now - CONTEST_EPOCH_MS) / CONTEST_WEEK_MS);
}
/** Window of a Contest_Week; endsAt(n) === startsAt(n + 1) by construction. */
function weekWindow(weekIndex) {
	return {
		startsAt: CONTEST_EPOCH_MS + weekIndex * CONTEST_WEEK_MS,
		endsAt: CONTEST_EPOCH_MS + (weekIndex + 1) * CONTEST_WEEK_MS
	};
}
function clampLeague(league) {
	return Math.min(MAX_LEAGUE, Math.max(0, Math.trunc(league)));
}
function choicesPerSlot(festivalActive) {
	return festivalActive ? 4 : 3;
}
function rerollsPerWeek(festivalActive) {
	return festivalActive ? 4 : 2;
}
/**
* Whether Contest_Week `weekIndex` uses festival choices and rerolls: true while its window overlaps the
* Festival_Season, so a week in which the season ends keeps festival choices and the standard set applies from
* the next week start (Req 11.2, 11.5).
*/
function festivalActiveForWeek(weekIndex) {
	const { startsAt, endsAt } = weekWindow(weekIndex);
	return startsAt < FESTIVAL_SEASON.endUtc && endsAt > FESTIVAL_SEASON.startUtc;
}
function shuffled(items, rng) {
	const out = items.slice();
	for (let i = out.length - 1; i > 0; i--) {
		const j = Math.floor(rng() * (i + 1));
		const tmp = out[i];
		out[i] = out[j];
		out[j] = tmp;
	}
	return out;
}
function drawChoices(weekIndex, league, slotIndex, festivalActive, generation, exclude) {
	const rng = rngFor$5(`contest-choices|${weekIndex}|${league}|${slotIndex}|${generation}|${festivalActive ? "f" : "s"}`);
	const count = choicesPerSlot(festivalActive);
	const picked = [];
	if (festivalActive) {
		const fest = shuffled(FESTIVAL_ASSIGNMENTS.filter((d) => !exclude.has(d.id)), rng);
		if (fest.length > 0) picked.push(fest[0]);
	}
	for (const d of shuffled(STANDARD_ASSIGNMENTS.filter((d) => !exclude.has(d.id)), rng)) {
		if (picked.length >= count) break;
		picked.push(d);
	}
	return shuffled(picked, rng);
}
/**
* Assignment_Choices for one slot: a pure function of (weekIndex, league, slotIndex, festivalActive, generation)
* (Req 10.10). Generation 0 is the initial offer; each Reroll moves to the next generation, which never repeats
* an assignment from the generation before it (Req 10.6). While the festival is active every set contains at
* least one festival assignment (Req 11.2); otherwise none does (Req 11.5).
*/
function assignmentChoicesForSlot(weekIndex, league, slotIndex, festivalActive, generation = 0) {
	const lg = clampLeague(league);
	const gens = Math.max(0, Math.trunc(generation));
	let previous = /* @__PURE__ */ new Set();
	let result = [];
	for (let g = 0; g <= gens; g++) {
		result = drawChoices(weekIndex, lg, slotIndex, festivalActive, g, previous);
		previous = new Set(result.map((d) => d.id));
	}
	return result;
}
function initialSlotState(weekIndex, league, slotIndex, festivalActive) {
	return {
		weekIndex,
		league: clampLeague(league),
		slotIndex,
		festivalActive,
		generation: 0,
		offered: assignmentChoicesForSlot(weekIndex, league, slotIndex, festivalActive, 0).map((d) => d.id),
		status: "offered",
		progress: 0
	};
}
/**
* Picks an offered choice: starts the timer with the assignment's duration and sets progress to 0 (Req 10.3).
* Rejects a pick on a slot that already holds a picked choice, or a choice outside the offered set (Req 10.4).
* A failed slot is free again and accepts a new pick (unsourced rule, see docs/parity-sources.md).
*/
function pickAssignmentChoice(state, choiceId, now) {
	if (state.status === "active" || state.status === "completed") return { error: "slot_already_picked" };
	if (!state.offered.includes(choiceId)) return { error: "choice_not_offered" };
	const def = assignmentDefById(choiceId);
	if (!def) return { error: "unknown_assignment" };
	return {
		...state,
		status: "active",
		pickedId: def.id,
		startedAt: now,
		endsAt: now + def.durationMs,
		target: def.target,
		progress: 0
	};
}
/** Marks an active slot failed once its timer has ended. Progress at timer end is kept; nothing is awarded (Req 10.5). */
function expireSlot(state, now) {
	if (state.status !== "active" || state.endsAt === void 0 || now < state.endsAt) return state;
	return {
		...state,
		status: "failed"
	};
}
/**
* Rerolls a slot that is not completed: a new choice set replaces the old one, the picked choice and its timer are
* cleared, and the remaining count drops by exactly 1 (Req 10.6). With 0 remaining the request is rejected and
* nothing changes (Req 10.7).
*/
function reroll(state, remainingRerolls) {
	if (state.status === "completed") return {
		error: "slot_completed",
		remainingRerolls
	};
	if (!(remainingRerolls >= 1)) return {
		error: "no_rerolls_remaining",
		remainingRerolls: 0
	};
	const generation = state.generation + 1;
	const offered = assignmentChoicesForSlot(state.weekIndex, state.league, state.slotIndex, state.festivalActive, generation).map((d) => d.id);
	return {
		state: {
			weekIndex: state.weekIndex,
			league: state.league,
			slotIndex: state.slotIndex,
			festivalActive: state.festivalActive,
			generation,
			offered,
			status: "offered",
			progress: 0
		},
		remainingRerolls: remainingRerolls - 1
	};
}
/** Contest points creditable now: `amount` limited so the week's total never exceeds the weekly cap (Req 10.8). */
function creditContestPoints(earnedThisWeek, amount) {
	const remaining = Math.max(0, WEEKLY_CONTEST_POINT_CAP - Math.max(0, earnedThisWeek));
	return Math.min(remaining, Math.max(0, Math.floor(amount)));
}
/** Flattens a catalogue entry into the shape `claimAssignment` consumes. */
function toAssignment(def) {
	return {
		templateId: def.id,
		name: def.name,
		target: def.target,
		contestPoints: def.points,
		passPoints: def.passPoints
	};
}
/**
* League after a Contest_Week. `rank` is 1-based (1 = best) within the league of `totalInLeague` players.
* The published zones are positions out of 100 per League (`LEAGUE_PROMOTION_POSITIONS`,
* `LEAGUE_DEMOTION_POSITIONS`). For a group of `total` players the top ceil(total * promotion / 100) are
* promoted and the bottom ceil(total * demotion / 100) are demoted, never overlapping the promoted group;
* the rest stay. Exactly 100 players gives the published positions.
*/
function nextLeague(currentLeague, rank, totalInLeague) {
	const lg = clampLeague(currentLeague);
	if (totalInLeague <= 0 || rank < 1 || rank > totalInLeague) return lg;
	const promoteCount = Math.ceil(totalInLeague * (LEAGUE_PROMOTION_POSITIONS[lg] ?? 0) / 100);
	const demoteWanted = Math.ceil(totalInLeague * (LEAGUE_DEMOTION_POSITIONS[lg] ?? 0) / 100);
	const demoteCount = Math.min(demoteWanted, totalInLeague - promoteCount);
	if (rank <= promoteCount) return Math.min(MAX_LEAGUE, lg + 1);
	if (rank > totalInLeague - demoteCount) return Math.max(0, lg - 1);
	return lg;
}
/** Weekly League reward from the reward table; grows with league (Req 10.9). */
function leagueReward(league) {
	return LEAGUE_REWARD_TABLE[clampLeague(league)] ?? 0;
}
/** Ranks standings within one League: points descending, ties by account id ascending. Rank 1 is first. */
function rankStandings(list) {
	return list.slice().sort((x, y) => y.points - x.points || (x.accountId < y.accountId ? -1 : x.accountId > y.accountId ? 1 : 0));
}
/**
* Settles the Contest_Week that ended before `now` (weekIndexAt(now) - 1). Rows already stamped with that
* week (or later) are returned unchanged, so a second call is a no-op. Ranks are by points descending,
* ties broken by accountId. Grants the League reward (of the league played) and resets progress.
*/
function settleContestWeek(accounts, now) {
	const endedWeek = weekIndexAt(now) - 1;
	const pending = accounts.filter((a) => a.settledWeekIndex == null || a.settledWeekIndex < endedWeek);
	const byLeague = /* @__PURE__ */ new Map();
	for (const a of pending) {
		const lg = clampLeague(a.league);
		const list = byLeague.get(lg);
		if (list) list.push(a);
		else byLeague.set(lg, [a]);
	}
	const settled = /* @__PURE__ */ new Map();
	for (const [lg, list] of byLeague) {
		const ranked = rankStandings(list);
		ranked.forEach((a, i) => {
			settled.set(a.accountId, {
				accountId: a.accountId,
				league: nextLeague(lg, i + 1, ranked.length),
				points: 0,
				progress: {},
				settledWeekIndex: endedWeek,
				rewardsGranted: a.rewardsGranted + leagueReward(lg)
			});
		});
	}
	return accounts.map((a) => settled.get(a.accountId) ?? a);
}
/**
* Claims one Assignment. Granted once per week per id; Pass points are `min(remainingCap, passPoints)`
* and go through `addPassPoints`, so the weekly total never exceeds the cap in any claim order.
*/
function claimAssignment(state, assignment, progress, weekIndex) {
	if (!assignment || !assignment.templateId) return {
		ok: false,
		code: "invalid_assignment",
		message: "That Assignment does not exist."
	};
	const sameWeek = state.weekIndex === weekIndex;
	const claimed = sameWeek ? state.claimedAssignmentIds ?? [] : [];
	const granted = sameWeek ? state.assignmentPassPointsGrantedThisWeek ?? 0 : 0;
	if (claimed.includes(assignment.templateId)) return {
		ok: false,
		code: "already_claimed",
		message: "That Assignment was already claimed."
	};
	if (!(progress >= assignment.target)) return {
		ok: false,
		code: "not_complete",
		message: "That Assignment is not complete yet."
	};
	const contestGranted = sameWeek ? state.contestPointsGrantedThisWeek ?? 0 : 0;
	const contestPointsGranted = creditContestPoints(contestGranted, assignment.contestPoints);
	const remaining = Math.max(0, CONTEST.weeklyPassPointCap - granted);
	const passPointsGranted = Math.min(remaining, Math.max(0, Math.floor(assignment.passPoints)));
	return {
		ok: true,
		state: {
			pass: addPassPoints(state.pass, passPointsGranted),
			weekIndex,
			claimedAssignmentIds: [...claimed, assignment.templateId],
			assignmentPassPointsGrantedThisWeek: granted + passPointsGranted,
			contestPointsGrantedThisWeek: contestGranted + contestPointsGranted
		},
		passPointsGranted,
		contestPointsGranted
	};
}
// lib/server/mayorsPass.ts
var SEASONS_TABLE = "pass_seasons";
var PROGRESS_TABLE$1 = "pass_progress";
async function ensureSeason(now) {
	const r = getRedis();
	const def = passSeasonAt(now);
	if (!def) return null;
	const window = seasonWindow(def);
	const key = `pass_season:${window.startsAt}`;
	const existing = await docGet(SEASONS_TABLE, key, r);
	if (existing) return existing;
	const row = {
		id: randomUUID(),
		...window
	};
	await docSet(SEASONS_TABLE, key, row, r);
	return row;
}
async function loadSeason(seasonId) {
	return (await tableAll(SEASONS_TABLE, getRedis())).find((s) => s.id === seasonId) ?? null;
}
async function lockProgress(seasonId, accountId) {
	const r = getRedis();
	const key = `${seasonId}:${accountId}`;
	const existing = await docGet(PROGRESS_TABLE$1, key, r);
	if (existing) return existing;
	const doc = {
		points: 0,
		premiumUnlocked: false,
		premiumPlusUnlocked: false,
		weekIndex: 0,
		weeklyPoints: 0,
		claims: {
			free: [],
			premium: [],
			premium_plus: []
		}
	};
	await docSet(PROGRESS_TABLE$1, key, doc, r);
	return doc;
}
async function saveProgress(seasonId, accountId, doc) {
	await docSet(PROGRESS_TABLE$1, `${seasonId}:${accountId}`, doc, getRedis());
}
async function loadClaims(seasonId, accountId) {
	return (await docGet(PROGRESS_TABLE$1, `${seasonId}:${accountId}`, getRedis()))?.claims ?? {
		free: [],
		premium: [],
		premium_plus: []
	};
}
function passView(season, progress, claims, now) {
	const tracks = Object.fromEntries(PASS_TRACKS.map((track) => [track, {
		unlocked: isTrackUnlocked(progress, track),
		tiers: MAYORS_PASS_THRESHOLDS.map((threshold, i) => ({
			tier: i + 1,
			threshold,
			reward: passReward(track, i + 1),
			state: passTierState(progress, claims, track, i + 1, now, season)
		}))
	}]));
	const owned = {
		seasonalBuildings: [],
		decorations: []
	};
	for (const track of PASS_TRACKS) for (const tier of claims[track]) {
		const reward = passReward(track, tier);
		if (reward?.seasonalBuilding) owned.seasonalBuildings.push(reward.seasonalBuilding);
		if (reward?.decoration) owned.decorations.push(reward.decoration);
	}
	return {
		simulated: true,
		accrualEnabled: true,
		nextSeasonStartsAt: null,
		season: {
			id: season.id,
			startsAt: season.startsAt,
			endsAt: season.endsAt,
			ended: now >= season.endsAt,
			tiers: MAYORS_PASS.tiers
		},
		points: progress.points,
		currentTier: tierForPoints(progress.points),
		premiumUnlocked: progress.premiumUnlocked,
		premiumPlusUnlocked: progress.premiumPlusUnlocked,
		price: MAYORS_PASS.price,
		tracks,
		owned
	};
}
function noSeasonView(now) {
	const next = nextSeasonAfter(now);
	return {
		simulated: true,
		accrualEnabled: false,
		nextSeasonStartsAt: next ? seasonWindow(next).startsAt : null,
		season: null,
		points: 0,
		currentTier: 0,
		premiumUnlocked: false,
		premiumPlusUnlocked: false,
		price: MAYORS_PASS.price,
		tracks: Object.fromEntries(PASS_TRACKS.map((track) => [track, {
			unlocked: false,
			tiers: []
		}])),
		owned: {
			seasonalBuildings: [],
			decorations: []
		}
	};
}
/** The current season with the Account's points, tiers and claim states (Req 15.1, 15.2, 15.8). */
async function getMayorsPass(accountId, clock = Date.now) {
	const loaded = await loadCity(accountId, { redis: getRedis() });
	if (!loaded.ok) return storeFail(loaded.error);
	const now = clock();
	const season = await ensureSeason(now);
	if (!season) return {
		ok: true,
		replayed: false,
		body: {
			city: loaded.city.state,
			cityVersion: loaded.city.version,
			serverTime: now,
			pass: noSeasonView(now)
		}
	};
	const progress = await lockProgress(season.id, accountId);
	const claims = await loadClaims(season.id, accountId);
	return {
		ok: true,
		replayed: false,
		body: {
			city: loaded.city.state,
			cityVersion: loaded.city.version,
			serverTime: now,
			pass: passView(season, progress, claims, now)
		}
	};
}
/** Adds Pass points to the Account's current season. */
async function awardPassPoints(db, accountId, points, now) {
	const season = await ensureSeason(now);
	if (!season) return {
		points: 0,
		premiumUnlocked: false,
		premiumPlusUnlocked: false
	};
	const doc = await lockProgress(season.id, accountId);
	const award = awardSeasonPoints(doc, points, now);
	doc.points = award.progress.points;
	doc.weekIndex = award.progress.weekIndex ?? 0;
	doc.weeklyPoints = award.progress.weeklyPoints ?? 0;
	await saveProgress(season.id, accountId, doc);
	return doc;
}
/** Claims one tier reward once (Req 15.3, 15.5, 15.6). */
function claimMayorsPass(input) {
	return mutateStore(input, async (db, stored, now) => {
		const season = input.seasonId ? await loadSeason(input.seasonId) : await ensureSeason(now);
		if (!season) return storeFail(ERROR_CODES.notFound, { seasonId: "unknown_season" });
		const doc = await lockProgress(season.id, input.accountId);
		const claims = doc.claims;
		const check = checkPassClaim(doc, claims, input.track, input.tier, now, season);
		if (!check.ok) return storeFail(ERROR_CODES.invalidRequest, { claim: check.code });
		const granted = applyPassReward(stored.state, check.reward, now, input.idempotencyKey);
		if (!granted.ok) return placementErrorOutcome(granted.error);
		const claimKey = `${season.id}:${input.accountId}:${input.track}:${input.tier}`;
		if (await docGet("pass_claim", claimKey, db)) return storeFail(ERROR_CODES.invalidRequest, { claim: "already_claimed" });
		await docSet("pass_claim", claimKey, {
			claimed: true,
			at: now
		}, db);
		const nextClaims = {
			...claims,
			[input.track]: [...claims[input.track], input.tier].sort((a, b) => a - b)
		};
		doc.claims = nextClaims;
		await saveProgress(season.id, input.accountId, doc);
		return {
			ok: true,
			state: granted.state,
			reason: `mayors_pass_claim:${input.track}:${input.tier}`,
			lines: [],
			audit: {
				type: "mayors_pass_claim",
				details: {
					seasonId: season.id,
					track: input.track,
					tier: input.tier
				}
			},
			extra: async () => ({
				reward: check.reward,
				pass: passView(season, doc, nextClaims, now)
			})
		};
	});
}
/** Simulated purchase of the Premium or Premium_Plus track with City_Cash (Req 15.4, 15.5, 17.2). */
function purchaseMayorsPass(input) {
	return mutateStore(input, async (db, stored, now) => {
		const season = await ensureSeason(now);
		if (!season) return storeFail(ERROR_CODES.invalidRequest, { season: "no_active_season" });
		const doc = await lockProgress(season.id, input.accountId);
		const r = applyPassPurchase(stored.state, doc, input.track, now, input.idempotencyKey);
		if (!r.ok) return r.error.code === "already_unlocked" ? storeFail(ERROR_CODES.invalidRequest, { track: "already_unlocked" }) : placementErrorOutcome(r.error);
		const next = r.progress;
		const { itemId, price } = r;
		doc.premiumUnlocked = next.premiumUnlocked;
		doc.premiumPlusUnlocked = next.premiumPlusUnlocked;
		await saveProgress(season.id, input.accountId, doc);
		return {
			ok: true,
			state: r.city,
			reason: `store_purchase:${itemId}`,
			lines: r.lines,
			storeRows: [{
				itemId,
				currency: price.resource,
				amount: price.amount
			}],
			audit: {
				type: "mayors_pass_purchase",
				details: {
					seasonId: season.id,
					track: input.track,
					price
				}
			},
			extra: async () => ({ pass: passView(season, doc, doc.claims, now) })
		};
	});
}
// lib/server/contest.ts
var TABLE$4 = "contest";
var docKey = (week, accountId) => `${week}:${accountId}`;
function emptyDoc(week, accountId, now) {
	return {
		weekIndex: week,
		league: 1,
		points: 0,
		settledWeekIndex: weekIndexAt(now) - 1,
		rewardsGranted: 0,
		slots: weekSlots(week, 1),
		slotRerolls: new Array(CONTEST.assignmentsPerWeek).fill(0),
		progress: {},
		claimed: [],
		passPointsGranted: 0
	};
}
/** Slot states for a week: festival choices apply while the week overlaps the Festival_Season. */
function weekSlots(week, league) {
	const festival = festivalActiveForWeek(week);
	return Array.from({ length: CONTEST.assignmentsPerWeek }, (_, i) => initialSlotState(week, league, i, festival));
}
async function loadDoc(accountId, week, now, r = getRedis()) {
	const existing = await docGet(TABLE$4, docKey(week, accountId), r);
	if (existing) {
		existing.slots = existing.slots.map((s) => expireSlot(s, now));
		return existing;
	}
	const doc = emptyDoc(week, accountId, now);
	await docSet(TABLE$4, docKey(week, accountId), doc, r);
	return doc;
}
function toStanding(doc) {
	return {
		accountId: "",
		league: doc.league,
		points: doc.points,
		progress: doc.progress,
		settledWeekIndex: doc.settledWeekIndex,
		rewardsGranted: doc.rewardsGranted
	};
}
/** Settles the ended week for this account (per-account approximation of the global settlement). */
async function settleEnded$1(accountId, doc, now, r) {
	const endedWeek = weekIndexAt(now) - 1;
	if (doc.settledWeekIndex !== null && doc.settledWeekIndex >= endedWeek) return;
	const s = settleContestWeek([toStanding(doc)], now)[0];
	doc.league = s.league;
	doc.points = s.points;
	doc.settledWeekIndex = s.settledWeekIndex;
	doc.rewardsGranted = s.rewardsGranted;
	await docSet(TABLE$4, docKey(doc.weekIndex, accountId), doc, r);
}
async function contestView(accountId, doc, now) {
	getRedis();
	const week = doc.weekIndex;
	const progress = doc.progress;
	const claimed = doc.claimed;
	const slots = doc.slots;
	const used = doc.slotRerolls;
	const rerollsUsed = used.reduce((a, b) => a + b, 0);
	const rerollLimit = rerollsPerWeek(festivalActiveForWeek(week));
	return {
		week: {
			index: week,
			...weekWindow(week)
		},
		rerollsUsed,
		rerollLimit,
		rerollsRemaining: Math.max(0, rerollLimit - rerollsUsed),
		rerollCost: 500,
		league: doc.league,
		points: doc.points,
		rewardsGranted: doc.rewardsGranted,
		assignmentPassPointsGrantedThisWeek: doc.passPointsGranted,
		festivalActive: festivalActiveForWeek(week),
		slots: slots.map((slot, i) => ({
			slotIndex: slot.slotIndex,
			status: slot.status,
			pickedId: slot.pickedId ?? null,
			startedAt: slot.startedAt ?? null,
			endsAt: slot.endsAt ?? null,
			slotRerollsUsed: used[i] ?? 0,
			choices: slot.offered.map((id) => {
				return {
					...toAssignment(assignmentDefById(id)),
					progress: progress[id] ?? 0,
					claimed: claimed.includes(id)
				};
			})
		})),
		assignments: slots.flatMap((slot) => slot.offered.map((id) => ({
			...toAssignment(assignmentDefById(id)),
			slotIndex: slot.slotIndex,
			progress: progress[id] ?? 0,
			claimed: claimed.includes(id)
		})))
	};
}
var validSlot = (i) => Number.isInteger(i) && i >= 0 && i < CONTEST.assignmentsPerWeek;
/** Picks an offered choice for a slot and starts its timer (Req 8.1, 8.5, 8.8). */
function pickContestSlot(input) {
	return mutateStore(input, async (db, stored, now) => {
		if (!validSlot(input.slotIndex)) return storeFail(ERROR_CODES.notFound, { reason: "unknown_slot" });
		const r = getRedis();
		const week = weekIndexAt(now);
		const doc = await loadDoc(input.accountId, week, now, r);
		await settleEnded$1(input.accountId, doc, now, r);
		const picked = pickAssignmentChoice(doc.slots[input.slotIndex], input.choiceId, now);
		if ("error" in picked) {
			const reason = picked.error === "choice_not_offered" ? "option_not_offered" : picked.error;
			return storeFail(picked.error === "unknown_assignment" ? ERROR_CODES.notFound : ERROR_CODES.invalidRequest, { reason });
		}
		doc.slots[input.slotIndex] = picked;
		await docSet(TABLE$4, docKey(week, input.accountId), doc, r);
		return {
			ok: true,
			state: stored.state,
			reason: `contest_pick:${input.choiceId}`,
			lines: [],
			audit: {
				type: "contest_pick",
				details: {
					weekIndex: week,
					slotIndex: input.slotIndex,
					choiceId: input.choiceId
				}
			},
			extra: async () => ({ contest: await contestView(input.accountId, doc, now) })
		};
	});
}
/** Replaces a slot's choices, clears its pick and charges the Reroll cost once (Req 8.2, 8.6, 8.7, 8.8, 8.10). */
function rerollContestSlot(input) {
	return mutateStore(input, async (db, stored, now) => {
		if (!validSlot(input.slotIndex)) return storeFail(ERROR_CODES.notFound, { reason: "unknown_slot" });
		const r = getRedis();
		const week = weekIndexAt(now);
		const doc = await loadDoc(input.accountId, week, now, r);
		await settleEnded$1(input.accountId, doc, now, r);
		const rerollsUsed = doc.slotRerolls.reduce((a, b) => a + b, 0);
		const remaining = Math.max(0, rerollsPerWeek(festivalActiveForWeek(week)) - rerollsUsed);
		const next = reroll(doc.slots[input.slotIndex], remaining);
		if ("error" in next) return next.error === "no_rerolls_remaining" ? storeFail(ERROR_CODES.limitExceeded, { reason: "reroll_limit_reached" }) : storeFail(ERROR_CODES.invalidRequest, { reason: next.error });
		const spent = spendCurrency(stored.state, "simoleons", 500, "adjustment", "Contest reroll", now, input.idempotencyKey);
		if (!spent.ok) return storeFail(ERROR_CODES.insufficientFunds, { reason: "insufficient_balance" });
		doc.slots[input.slotIndex] = next.state;
		doc.slotRerolls[input.slotIndex] = (doc.slotRerolls[input.slotIndex] ?? 0) + 1;
		await docSet(TABLE$4, docKey(week, input.accountId), doc, r);
		return {
			ok: true,
			state: spent.state,
			reason: "contest_reroll",
			lines: [],
			audit: {
				type: "contest_reroll",
				details: {
					weekIndex: week,
					slotIndex: input.slotIndex,
					cost: 500
				}
			},
			extra: async () => ({ contest: await contestView(input.accountId, doc, now) })
		};
	});
}
/** The Account's current Assignments, progress, claim states and League (Req 9.18). */
async function getContest(accountId, clock = Date.now) {
	const loaded = await loadCity(accountId, { redis: getRedis() });
	if (!loaded.ok) return storeFail(loaded.error);
	const now = clock();
	const r = getRedis();
	const doc = await loadDoc(accountId, weekIndexAt(now), now, r);
	await settleEnded$1(accountId, doc, now, r);
	return {
		ok: true,
		replayed: false,
		body: {
			city: loaded.city.state,
			cityVersion: loaded.city.version,
			serverTime: now,
			contest: await contestView(accountId, doc, now)
		}
	};
}
/** Claims one completed Assignment once per week; Pass points respect the Weekly_Pass_Cap (Req 9.10 to 9.12). */
function claimContestAssignment(input) {
	return mutateStore(input, async (db, stored, now) => {
		const r = getRedis();
		const week = weekIndexAt(now);
		const doc = await loadDoc(input.accountId, week, now, r);
		await settleEnded$1(input.accountId, doc, now, r);
		const slot = doc.slots.find((s) => s.offered.includes(input.templateId));
		const def = slot ? assignmentDefById(input.templateId) : void 0;
		if (!slot || !def) return storeFail(ERROR_CODES.notFound, { templateId: "unknown_assignment" });
		const assignment = toAssignment(def);
		const progress = doc.progress[assignment.templateId] ?? 0;
		const claimedIds = doc.claimed;
		if (!claimedIds.includes(assignment.templateId) && slot.offered.some((id) => claimedIds.includes(id))) return storeFail(ERROR_CODES.invalidRequest, { claim: "slot_already_claimed" });
		const granted = doc.passPointsGranted;
		const result = claimAssignment({
			pass: {
				points: 0,
				premiumUnlocked: false,
				premiumPlusUnlocked: false
			},
			weekIndex: week,
			claimedAssignmentIds: claimedIds,
			assignmentPassPointsGrantedThisWeek: granted,
			contestPointsGrantedThisWeek: doc.points
		}, assignment, progress, week);
		if (!result.ok) return storeFail(ERROR_CODES.invalidRequest, { claim: result.code });
		if (claimedIds.includes(assignment.templateId)) return storeFail(ERROR_CODES.invalidRequest, { claim: "already_claimed" });
		doc.claimed.push(assignment.templateId);
		doc.passPointsGranted = result.state.assignmentPassPointsGrantedThisWeek ?? granted + result.passPointsGranted;
		doc.points += result.contestPointsGranted;
		await docSet(TABLE$4, docKey(week, input.accountId), doc, r);
		if (result.passPointsGranted > 0) await awardPassPoints(r, input.accountId, result.passPointsGranted, now);
		return {
			ok: true,
			state: creditFestivalAssignmentTokens(stored.state, assignment.templateId),
			reason: `contest_claim:${assignment.templateId}`,
			lines: [],
			audit: {
				type: "contest_claim",
				details: {
					weekIndex: week,
					templateId: assignment.templateId,
					passPoints: result.passPointsGranted,
					contestPoints: result.contestPointsGranted
				}
			},
			extra: async () => ({
				passPointsGranted: result.passPointsGranted,
				contestPointsGranted: result.contestPointsGranted,
				contest: await contestView(input.accountId, doc, now)
			})
		};
	});
}
// app/api/contest/claim/route.ts
var route_exports$54 = /* @__PURE__ */ __exportAll({
	POST: () => POST$33,
	dynamic: () => dynamic$54,
	runtime: () => runtime$53
});
var runtime$53 = "nodejs";
var dynamic$54 = "force-dynamic";
/** POST /api/contest/claim: claims one completed Assignment once per week (Req 9.10 to 9.12, 9.18). */
var POST$33 = storePost(z.object({
	...mutationFields,
	templateId: z.string().min(1).max(64)
}).strict(), "contest_claim", (base, b) => claimContestAssignment({
	...base,
	templateId: b.templateId
}));
// app/api/contest/pick/route.ts
var route_exports$53 = /* @__PURE__ */ __exportAll({
	POST: () => POST$32,
	dynamic: () => dynamic$53,
	runtime: () => runtime$52
});
var runtime$52 = "nodejs";
var dynamic$53 = "force-dynamic";
/** POST /api/contest/pick: picks an offered choice for a slot and starts its timer (Req 8.1). */
var POST$32 = storePost(z.object({
	...mutationFields,
	slotIndex: z.number().int().min(0),
	choiceId: z.string().min(1).max(64)
}).strict(), "contest_pick", (base, b) => pickContestSlot({
	...base,
	slotIndex: b.slotIndex,
	choiceId: b.choiceId
}));
// app/api/contest/reroll/route.ts
var route_exports$52 = /* @__PURE__ */ __exportAll({
	POST: () => POST$31,
	dynamic: () => dynamic$52,
	runtime: () => runtime$51
});
var runtime$51 = "nodejs";
var dynamic$52 = "force-dynamic";
/** POST /api/contest/reroll: rerolls a slot's choices and charges the Reroll cost (Req 8.2). */
var POST$31 = storePost(z.object({
	...mutationFields,
	slotIndex: z.number().int().min(0)
}).strict(), "contest_reroll", (base, b) => rerollContestSlot({
	...base,
	slotIndex: b.slotIndex
}));
// app/api/contest/route.ts
var route_exports$51 = /* @__PURE__ */ __exportAll({
	GET: () => GET$26,
	dynamic: () => dynamic$51,
	runtime: () => runtime$50
});
var runtime$50 = "nodejs";
var dynamic$51 = "force-dynamic";
/** GET /api/contest: current Assignments, progress, claim states and League (Req 9.18). */
var GET$26 = storeGet((accountId) => getContest(accountId));
var CONTRACT_MESSAGE_CODES = [
	{
		id: "fair_deal",
		label: "Fair deal for both of us"
	},
	{
		id: "urgent",
		label: "I need this urgently"
	},
	{
		id: "thanks",
		label: "Thanks for trading with me!"
	},
	{
		id: "bulk_discount",
		label: "Discount for a bulk order"
	},
	{
		id: "long_term",
		label: "Let's trade regularly"
	},
	{
		id: "first_time",
		label: "First trade - nice to meet you"
	},
	{
		id: "restock",
		label: "Restocking my warehouse"
	},
	{
		id: "counter_offer",
		label: "Open to a counter-offer"
	}
].map((m) => m.id);
var isContractMessageCode = (v) => typeof v === "string" && CONTRACT_MESSAGE_CODES.includes(v);
var fail$8 = (error, fields) => ({
	ok: false,
	error,
	fields
});
var KEY_REUSE_FIELDS = { idempotencyKey: "reused_with_different_content" };
async function replayOf(accountId, key, requestHash, r) {
	if (!key) return null;
	try {
		const found = await checkReplay(accountId, key, requestHash, r);
		return found ? found.result : null;
	} catch (e) {
		if (e instanceof IdempotencyMismatchError) return fail$8(ERROR_CODES.invalidRequest, KEY_REUSE_FIELDS);
		throw e;
	}
}
async function recordKey(accountId, key, requestHash, result, r) {
	if (key) await recordApplied(accountId, key, requestHash, result, r);
}
function validateSide(name, raw) {
	const items = {};
	const rawItems = raw?.items ?? {};
	const ids = Object.keys(rawItems);
	if (ids.length > 10) return { fields: { [`${name}.items`]: "too_many_item_types" } };
	for (const id of ids) {
		const q = rawItems[id];
		if (!isStorableId(id)) return { fields: { [`${name}.items.${id}`]: "unknown_item" } };
		if (!Number.isInteger(q) || q < 1 || q > 999) return { fields: { [`${name}.items.${id}`]: "quantity_out_of_range" } };
		items[id] = q;
	}
	const simoleons = raw?.simoleons ?? 0;
	if (!Number.isInteger(simoleons) || simoleons < 0 || simoleons > 999999999) return { fields: { [`${name}.simoleons`]: "out_of_range" } };
	return { side: {
		items,
		simoleons
	} };
}
var sideEmpty = (s) => s.simoleons === 0 && Object.keys(s.items).length === 0;
/** Pure validation of a proposal's bounds; returns the invalid field on failure. */
function validateProposal(input, now) {
	const o = validateSide("offered", input.offered);
	if ("fields" in o) return {
		ok: false,
		fields: o.fields
	};
	const r = validateSide("requested", input.requested);
	if ("fields" in r) return {
		ok: false,
		fields: r.fields
	};
	const e = input.expiresAt;
	if (!Number.isFinite(e) || e < now + 6e4 || e > now + MARKET.contractMaxHours * 36e5) return {
		ok: false,
		fields: { expiresAt: "out_of_range" }
	};
	if (sideEmpty(o.side) && sideEmpty(r.side)) return {
		ok: false,
		fields: { offered: "both_sides_empty" }
	};
	return {
		ok: true,
		offered: o.side,
		requested: r.side
	};
}
var TABLE$3 = "contract";
async function allContracts(r = getRedis()) {
	return tableAll(TABLE$3, r);
}
function toContract(d) {
	return {
		id: d.id,
		proposerAccountId: d.proposerAccountId,
		recipientAccountId: d.recipientAccountId,
		offered: {
			items: d.offered.items ?? {},
			simoleons: d.offered.simoleons ?? 0
		},
		requested: {
			items: d.requested.items ?? {},
			simoleons: d.requested.simoleons ?? 0
		},
		status: d.status,
		messageCode: d.messageCode ?? null,
		createdAt: d.createdAt,
		expiresAt: d.expiresAt,
		proposerUsername: d.proposerUsername,
		recipientUsername: d.recipientUsername,
		proposerLevel: d.proposerLevel,
		recipientLevel: d.recipientLevel
	};
}
async function enrich(c, r) {
	const [pa, pb, ma, mb] = await Promise.all([
		getAccount(c.proposerAccountId, r),
		getAccount(c.recipientAccountId, r),
		cityMeta(c.proposerAccountId, r),
		cityMeta(c.recipientAccountId, r)
	]);
	return {
		...c,
		proposerUsername: pa?.username ?? "",
		recipientUsername: pb?.username ?? "",
		proposerLevel: ma?.level ?? 1,
		recipientLevel: mb?.level ?? 1
	};
}
var totalItems = (items) => Object.values(items).reduce((a, b) => a + b, 0);
/** Why `side` cannot be taken from `city`, or null. */
function shortfall(city, side) {
	if (city.simoleons < side.simoleons) return ERROR_CODES.insufficientFunds;
	for (const [id, q] of Object.entries(side.items)) if ((city.inventory[id] ?? 0) < q) return ERROR_CODES.insufficientInput;
	return null;
}
function debit(city, side) {
	const inventory = { ...city.inventory };
	for (const [id, q] of Object.entries(side.items)) inventory[id] = (inventory[id] ?? 0) - q;
	return {
		...city,
		simoleons: city.simoleons - side.simoleons,
		inventory
	};
}
/** Adds the side's goods; items beyond free storage go to the return queue. */
function creditWithOverflow(city, side) {
	let free = storageFree(city);
	const inventory = { ...city.inventory };
	const queue = { ...city.tradeReturnQueue ?? {} };
	for (const [id, q] of Object.entries(side.items)) {
		const fit = Math.min(q, free);
		free -= fit;
		if (fit > 0) inventory[id] = (inventory[id] ?? 0) + fit;
		if (q - fit > 0) queue[id] = (queue[id] ?? 0) + (q - fit);
	}
	return {
		...city,
		simoleons: Math.min(CURRENCY.cap, city.simoleons + side.simoleons),
		inventory,
		tradeReturnQueue: queue
	};
}
/** Adds the side's goods, all-or-nothing; null when items or Simoleons do not fit. */
function creditStrict(city, side) {
	if (totalItems(side.items) > storageFree(city)) return null;
	if (city.simoleons + side.simoleons > CURRENCY.cap) return null;
	return creditWithOverflow(city, side);
}
/** Commits one City's state change with ledger + audit. Returns the new version. */
async function saveCity(accountId, storedVersion, storedState, cityId, next, reason, now, r) {
	const committed = await commitCity(accountId, next, storedVersion, {
		redis: r,
		extra: async (txn) => {
			await writeLedger(txn, accountId, cityId, storedState, next, reason, now);
		}
	});
	if (!committed.ok) return null;
	return {
		city: committed.city.state,
		version: committed.city.version
	};
}
async function audit(c, from, to, actor, r, now) {
	await writeAudit(r, actor ?? c.proposerAccountId, "trade_contract_status_change", {
		contractId: c.id,
		from,
		to,
		actor,
		proposer: c.proposerAccountId,
		recipient: c.recipientAccountId
	}, now);
}
async function proposeContract(input) {
	const now = (input.clock ?? Date.now)();
	const { accountId, recipientAccountId } = input;
	const valid = validateProposal(input, now);
	if (!valid.ok) return fail$8(ERROR_CODES.invalidRequest, valid.fields);
	const messageCode = input.messageCode ?? null;
	if (messageCode !== null && !isContractMessageCode(messageCode)) return fail$8(ERROR_CODES.invalidRequest, { messageCode: "unknown_message" });
	if (recipientAccountId === accountId) return fail$8(ERROR_CODES.selfTrade, { recipientAccountId: "self" });
	const r = getRedis();
	const own = await loadCity(accountId, { redis: r });
	if (!own.ok) return fail$8(ERROR_CODES.notFound);
	const requestHash = hashRequest({
		op: "propose",
		recipientAccountId,
		offered: valid.offered,
		requested: valid.requested,
		expiresAt: input.expiresAt,
		messageCode
	});
	const replay = await replayOf(accountId, input.idempotencyKey, requestHash, r);
	if (replay) return replay;
	const recipientMeta = await cityMeta(recipientAccountId, r);
	if (!await getAccount(recipientAccountId, r)) return fail$8(ERROR_CODES.notFound, { recipientAccountId: "not_found" });
	const isFriend = (await tableAll("friends", r)).some((f) => f.status === "accepted" && (f.a === accountId && f.b === recipientAccountId || f.a === recipientAccountId && f.b === accountId));
	const sameRegion = own.city.regionId != null && recipientMeta?.regionId === own.city.regionId;
	if (!isFriend && !sameRegion) return fail$8(ERROR_CODES.forbidden, { recipientAccountId: "not_friend_or_region_member" });
	if ((await allContracts(r)).filter((c) => c.proposerAccountId === accountId && c.status === "pending").length >= 10) return fail$8(ERROR_CODES.limitExceeded, { limit: String(10) });
	const lacking = shortfall(own.city.state, valid.offered);
	if (lacking) return fail$8(lacking);
	const id = `ctr:${Date.now()}:${Math.random().toString(36).slice(2, 10)}`;
	const doc = {
		id,
		proposerAccountId: accountId,
		recipientAccountId,
		offered: valid.offered,
		requested: valid.requested,
		status: "pending",
		messageCode,
		createdAt: now,
		expiresAt: input.expiresAt,
		proposerUsername: "",
		recipientUsername: "",
		proposerLevel: own.city.state.level,
		recipientLevel: recipientMeta?.level ?? 1,
		rev: 0
	};
	const written = await saveCity(accountId, own.city.version, own.city.state, own.city.id, debit(own.city.state, valid.offered), "contract_propose", now, r);
	if (!written) return fail$8(ERROR_CODES.versionConflict);
	await docSet(TABLE$3, id, doc, r);
	const contract = await enrich(toContract(doc), r);
	await audit(contract, null, "pending", accountId, r, now);
	const result = {
		ok: true,
		contract,
		city: written.city,
		cityVersion: written.version,
		serverTime: now
	};
	await recordKey(accountId, input.idempotencyKey, requestHash, result, r);
	return result;
}
async function returnEscrowAndClose(c, to, actor, reason, now, r) {
	const stored = await loadCity(c.proposerAccountId, { redis: r });
	if (!stored.ok) return null;
	const written = await saveCity(c.proposerAccountId, stored.city.version, stored.city.state, stored.city.id, creditWithOverflow(stored.city.state, c.offered), reason, now, r);
	if (!written) return null;
	const doc = await docGet(TABLE$3, c.id, r);
	if (doc && doc.status === "pending") {
		doc.status = to;
		doc.rev += 1;
		await docSet(TABLE$3, c.id, doc, r);
	}
	await audit(c, "pending", to, actor, r, now);
	return written;
}
/** Expires every due pending contract and returns Escrow; run at least every 60 s (Req 16.8). */
async function expireDueContracts(now = Date.now(), filter = {}) {
	const r = getRedis();
	const due = (await allContracts(r)).filter((c) => c.status === "pending" && c.expiresAt <= now && (!filter.accountId || c.proposerAccountId === filter.accountId || c.recipientAccountId === filter.accountId)).sort((a, b) => a.expiresAt - b.expiresAt).slice(0, 500);
	let n = 0;
	for (const c of due) try {
		if (await returnEscrowAndClose(toContract(c), "expired", null, "contract_expire", now, r)) n++;
	} catch (err) {
		console.warn(`contract expiry failed for ${c.id}:`, err instanceof Error ? err.message : err);
	}
	return n;
}
async function actOnContract(input) {
	const now = (input.clock ?? Date.now)();
	const { accountId, contractId, action } = input;
	const r = getRedis();
	const doc = await docGet(TABLE$3, contractId, r);
	if (!doc) return fail$8(ERROR_CODES.notFound);
	const c = toContract(doc);
	const requestHash = hashRequest({
		op: "act",
		contractId,
		action
	});
	const replay = await replayOf(accountId, input.idempotencyKey, requestHash, r);
	if (replay) return replay;
	const allowed = action === "cancel" ? c.proposerAccountId === accountId : c.recipientAccountId === accountId;
	if (c.proposerAccountId !== accountId && c.recipientAccountId !== accountId) return fail$8(ERROR_CODES.notFound);
	if (!allowed) return fail$8(ERROR_CODES.forbidden, { contract: action === "cancel" ? "not_proposer" : "not_recipient" });
	if (c.status !== "pending") return fail$8(ERROR_CODES.invalidRequest, { contract: "not_pending" });
	if (c.expiresAt <= now) {
		await returnEscrowAndClose(c, "expired", null, "contract_expire", now, r);
		return fail$8(ERROR_CODES.invalidRequest, { contract: "expired" });
	}
	if (action !== "accept") {
		const to = action === "cancel" ? "cancelled" : "declined";
		const written = await returnEscrowAndClose(c, to, accountId, action === "cancel" ? "contract_cancel" : "contract_decline", now, r);
		if (!written) return fail$8(ERROR_CODES.versionConflict);
		const result = {
			ok: true,
			contract: {
				...c,
				status: to
			},
			city: written.city,
			cityVersion: written.version,
			serverTime: now
		};
		await recordKey(accountId, input.idempotencyKey, requestHash, result, r);
		return result;
	}
	const proposer = await loadCity(c.proposerAccountId, { redis: r });
	const recipient = await loadCity(c.recipientAccountId, { redis: r });
	if (!proposer.ok || !recipient.ok) return fail$8(ERROR_CODES.notFound);
	const lacking = shortfall(recipient.city.state, c.requested);
	if (lacking) return fail$8(lacking, { recipient: "lacks_requested" });
	const recipientAfter = creditStrict(debit(recipient.city.state, c.requested), c.offered);
	if (!recipientAfter) return fail$8(ERROR_CODES.storageFull, { recipient: "no_space" });
	const proposerAfter = creditStrict(proposer.city.state, c.requested);
	if (!proposerAfter) return fail$8(ERROR_CODES.storageFull, { proposer: "no_space" });
	const recWritten = await saveCity(c.recipientAccountId, recipient.city.version, recipient.city.state, recipient.city.id, recipientAfter, "contract_accept", now, r);
	if (!recWritten) return fail$8(ERROR_CODES.versionConflict);
	if (!await saveCity(c.proposerAccountId, proposer.city.version, proposer.city.state, proposer.city.id, proposerAfter, "contract_accept", now, r)) {
		const rec2 = await loadCity(c.recipientAccountId, { redis: r });
		if (rec2.ok) await saveCity(c.recipientAccountId, rec2.city.version, rec2.city.state, rec2.city.id, debit(rec2.city.state, c.requested), "contract_accept_rollback", now, r);
		return fail$8(ERROR_CODES.versionConflict);
	}
	doc.status = "completed";
	doc.rev += 1;
	await docSet(TABLE$3, contractId, doc, r);
	await audit({
		...c,
		status: "completed"
	}, "pending", "completed", accountId, r, now);
	const result = {
		ok: true,
		contract: {
			...c,
			status: "completed"
		},
		city: recWritten.city,
		cityVersion: recWritten.version,
		serverTime: now
	};
	await recordKey(accountId, input.idempotencyKey, requestHash, result, r);
	return result;
}
/** The Account's contracts (as proposer or recipient), newest first. Due contracts are expired first. */
async function listContracts(accountId, opts = {}) {
	const now = (opts.clock ?? Date.now)();
	const r = getRedis();
	await expireDueContracts(now, { accountId });
	const docs = (await allContracts(r)).filter((c) => (c.proposerAccountId === accountId || c.recipientAccountId === accountId) && (!opts.status || c.status === opts.status)).sort((a, b) => b.createdAt - a.createdAt).slice(0, 200);
	return Promise.all(docs.map((d) => enrich(toContract(d), r)));
}
// app/api/contracts/[id]/[action]/route.ts
var route_exports$50 = /* @__PURE__ */ __exportAll({
	POST: () => POST$30,
	dynamic: () => dynamic$50,
	runtime: () => runtime$49
});
var runtime$49 = "nodejs";
var dynamic$50 = "force-dynamic";
var ActionSchema = z.enum([
	"accept",
	"cancel",
	"decline"
]);
var BodySchema$1 = z.object({ idempotencyKey: idempotencyKeyField }).strict();
/** POST /api/contracts/:id/:action where action is accept, cancel or decline (Req 16.5-16.10). */
var POST$30 = withDatabaseGuard(withAuth(async (req, ctx, route) => {
	if (!checkCsrf(req)) {
		logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin);
		return errorResponse(403, ERROR_CODES.forbiddenOrigin);
	}
	const { id, action } = await route.params;
	const parsedAction = ActionSchema.safeParse(action);
	if (!z.uuid().safeParse(id).success) return errorResponse(404, ERROR_CODES.notFound);
	if (!parsedAction.success) return errorResponse(404, ERROR_CODES.notFound);
	return withValidation(BodySchema$1, async (_req, body) => {
		const key = resolveIdempotencyKey(req, body.idempotencyKey);
		if (!key.ok) return errorResponse(400, ERROR_CODES.invalidRequest, key.fields);
		try {
			const r = await actOnContract({
				accountId: ctx.accountId,
				contractId: id,
				action: parsedAction.data,
				idempotencyKey: key.key
			});
			if (!r.ok) return contractFailureResponse(ctx, r);
			return okResponse({
				contract: r.contract,
				city: r.city,
				cityVersion: r.cityVersion,
				serverTime: r.serverTime
			});
		} catch (err) {
			if (isDatabaseUnavailable(err)) throw err;
			logRejection(ctx.requestId, ctx.accountId, "contract_not_applied");
			return errorResponse(503, ERROR_CODES.databaseUnavailable);
		}
	})(req, ctx);
}));
// app/api/contracts/route.ts
var route_exports$49 = /* @__PURE__ */ __exportAll({
	GET: () => GET$25,
	POST: () => POST$29,
	dynamic: () => dynamic$49,
	runtime: () => runtime$48
});
var runtime$48 = "nodejs";
var dynamic$49 = "force-dynamic";
var SideSchema = z.object({
	items: z.record(z.string(), z.number()).optional(),
	simoleons: z.number().optional()
}).strict();
var ProposeSchema = z.object({
	recipientAccountId: z.uuid(),
	offered: SideSchema.optional(),
	requested: SideSchema.optional(),
	expiresAt: z.number(),
	messageCode: z.enum(CONTRACT_MESSAGE_CODES).nullable().optional(),
	idempotencyKey: idempotencyKeyField
}).strict();
var StatusSchema$1 = z.enum([
	"pending",
	"completed",
	"cancelled",
	"declined",
	"expired"
]);
/** GET /api/contracts: the Account's contracts (optional `?status=`). */
var GET$25 = withDatabaseGuard(withAuth(async (req, ctx) => {
	const raw = new URL(req.url).searchParams.get("status");
	const status = raw === null ? void 0 : StatusSchema$1.safeParse(raw);
	if (status && !status.success) return errorResponse(400, ERROR_CODES.invalidRequest, { status: "invalid" });
	return okResponse({ contracts: await listContracts(ctx.accountId, { status: status?.data }) }, { headers: { "Cache-Control": "no-store" } });
}));
/** POST /api/contracts: proposes a Trade_Contract and escrows the offered goods (Req 16.1-16.4, 16.11, 16.12). */
var POST$29 = withDatabaseGuard(withAuth(async (req, ctx) => {
	if (!checkCsrf(req)) {
		logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin);
		return errorResponse(403, ERROR_CODES.forbiddenOrigin);
	}
	return withValidation(ProposeSchema, async (_req, body) => {
		const key = resolveIdempotencyKey(req, body.idempotencyKey);
		if (!key.ok) return errorResponse(400, ERROR_CODES.invalidRequest, key.fields);
		try {
			const r = await proposeContract({
				...body,
				accountId: ctx.accountId,
				idempotencyKey: key.key
			});
			if (!r.ok) return contractFailureResponse(ctx, r);
			return okResponse({
				contract: r.contract,
				city: r.city,
				cityVersion: r.cityVersion,
				serverTime: r.serverTime
			});
		} catch (err) {
			if (isDatabaseUnavailable(err)) throw err;
			logRejection(ctx.requestId, ctx.accountId, "contract_not_applied");
			return errorResponse(503, ERROR_CODES.databaseUnavailable);
		}
	})(req, ctx);
}));
// lib/server/designChallenges.ts
var fail$7 = (error, fields) => ({
	ok: false,
	error,
	...fields ? { fields } : {}
});
var CHALLENGES_TABLE = "design_challenge";
var ACCOUNTS_TABLE = "dc_account";
var PROGRESS_TABLE = "dc_progress";
async function allChallenges(r = getRedis()) {
	return tableAll(CHALLENGES_TABLE, r);
}
/** Settles every ended, unsettled challenge: Leagues move by exact top/bottom 20 percent. */
async function settleEnded(now) {
	const r = getRedis();
	const ended = (await allChallenges(r)).filter((c) => !c.settled && c.endsAt <= now).sort((a, b) => a.endsAt - b.endsAt);
	for (const challenge of ended) {
		const progressDocs = await tableAll(PROGRESS_TABLE, r);
		const { tableAll: allDocs } = await Promise.resolve().then(() => db_exports);
		for (const p of progressDocs) p._key;
		const participants = (await tableAll(PROGRESS_TABLE, r)).filter((p) => p.challengeId === challenge.id).map((p) => ({
			accountId: p.accountId,
			score: p.granted
		})).filter((p) => p.score > 0);
		const accountIds = participants.map((p) => p.accountId);
		const leagueOf = /* @__PURE__ */ new Map();
		for (const id of accountIds) {
			const acc = await docGet(ACCOUNTS_TABLE, id, r);
			if (acc) leagueOf.set(id, acc.league);
		}
		for (const league of LEAGUES) {
			const group = participants.filter((p) => leagueOf.get(p.accountId) === league.id).map((p) => ({
				accountId: p.accountId,
				score: p.score
			}));
			if (!group.length) continue;
			const result = settleLeague(group);
			const promoted = new Set(result.promoted);
			const demoted = new Set(result.demoted);
			for (const member of group) {
				const outcome = promoted.has(member.accountId) ? "promoted" : demoted.has(member.accountId) ? "demoted" : "stay";
				const next = nextLeague$1(league.id, outcome);
				const acc = await docGet(ACCOUNTS_TABLE, member.accountId, r) ?? {
					league: league.id,
					designCurrency: 0
				};
				acc.league = next;
				acc.designCurrency += leagueReward$1(league.id);
				await docSet(ACCOUNTS_TABLE, member.accountId, acc, r);
			}
		}
		challenge.settled = true;
		await docSet(CHALLENGES_TABLE, challenge.id, challenge, r);
		await writeAudit(r, null, "design_challenge_settled", {
			challengeId: challenge.id,
			participants: participants.length
		}, now);
	}
}
/** Returns the active challenge, scheduling this window's challenge when none exists. */
async function ensureActive(now) {
	const r = getRedis();
	await settleEnded(now);
	const active = (await allChallenges(r)).filter((c) => c.startsAt <= now && c.endsAt > now).sort((a, b) => b.startsAt - a.startsAt)[0];
	if (active) return {
		id: active.id,
		startsAt: active.startsAt,
		endsAt: active.endsAt,
		objectives: active.objectives
	};
	const startsAt = Math.floor(now / DESIGN_CHALLENGE.durationMs) * DESIGN_CHALLENGE.durationMs;
	const scheduled = scheduleChallenge(randomUUID(), startsAt);
	const doc = {
		...scheduled,
		settled: false
	};
	await docSet(CHALLENGES_TABLE, scheduled.id, doc, r);
	return scheduled;
}
async function lockAccount(accountId) {
	const r = getRedis();
	const claims = await listDesignClaims(accountId, r);
	const acc = await docGet(ACCOUNTS_TABLE, accountId, r) ?? {
		league: "bronze",
		designCurrency: 0
	};
	await docSet(ACCOUNTS_TABLE, accountId, acc, r);
	return {
		league: acc.league,
		state: {
			...emptyPlayerState(),
			designCurrency: acc.designCurrency,
			claimedRewards: claims.map((c) => c.rewardId)
		}
	};
}
/** Current value of a metric from the City; counters are measured against a per-challenge baseline. */
function metricValue$1(city, metric) {
	const defs = city.buildings.map((b) => BUILDING_BY_ID.get(b.type));
	const count = (cat) => defs.filter((d) => d?.category === cat).length;
	switch (metric) {
		case "buildings_placed": return {
			value: Math.floor(city.achievements["ach_builder"]?.metric ?? city.buildings.length),
			counter: true
		};
		case "roads_laid": return {
			value: Math.floor(city.achievements["ach_roads"]?.metric ?? count("road")),
			counter: true
		};
		case "items_crafted": return {
			value: Math.floor(city.achievements["ach_crafter"]?.metric ?? 0),
			counter: true
		};
		case "decor_placed": return {
			value: count("park"),
			counter: true
		};
		case "services_built": return {
			value: count("service"),
			counter: true
		};
		case "upgrades_done": return {
			value: city.buildings.reduce((n, b) => n + Math.max(0, (b.level ?? 1) - 1), 0),
			counter: true
		};
		case "population_reached": return {
			value: Math.floor(city.population),
			counter: false
		};
		case "happiness_reached": return {
			value: Math.floor(simulate(city).happiness),
			counter: false
		};
	}
}
/** Reads progress docs, then applies the City's current metrics (monotonic, one-time grants). */
async function syncProgress(accountId, challenge, city, state, now) {
	const r = getRedis();
	const key = `${challenge.id}:${accountId}`;
	const stored = await docGet(PROGRESS_TABLE, key, r);
	let next = {
		...state,
		objectives: Object.fromEntries(Object.entries(stored?.objectives ?? {}).map(([id, o]) => [id, o.completedAt !== void 0 ? {
			progress: o.progress,
			completedAt: o.completedAt
		} : { progress: o.progress }]))
	};
	let grantedTotal = stored?.granted ?? 0;
	for (const def of challenge.objectives) {
		const { value, counter } = metricValue$1(city, def.metric);
		const prior = stored?.objectives[def.id];
		const baseline = prior ? prior.baseline : counter ? value : 0;
		if (prior?.completedAt !== void 0) continue;
		const result = recordObjectiveProgress(challenge, next, def.id, value - baseline, now);
		if (isChallengeError(result)) continue;
		next = result.state;
		const entry = next.objectives[def.id];
		const objectives = {
			...stored?.objectives ?? {},
			[def.id]: {
				progress: entry.progress,
				baseline,
				completedAt: entry.completedAt
			}
		};
		grantedTotal += result.granted;
		await docSet(PROGRESS_TABLE, key, {
			objectives,
			accountId,
			challengeId: challenge.id,
			granted: grantedTotal
		}, r);
		if (result.granted > 0) {
			const acc = await docGet(ACCOUNTS_TABLE, accountId, r) ?? {
				league: "bronze",
				designCurrency: 0
			};
			acc.designCurrency += result.granted;
			await docSet(ACCOUNTS_TABLE, accountId, acc, r);
			await writeAudit(r, accountId, "design_objective_completed", {
				challengeId: challenge.id,
				objectiveId: def.id,
				granted: result.granted
			}, now);
		}
		if (stored) stored.objectives = objectives;
	}
	return next;
}
function buildBody(challenge, state, league, now) {
	return {
		challenge: {
			id: challenge.id,
			startsAt: challenge.startsAt,
			endsAt: challenge.endsAt,
			objectives: challenge.objectives.map((o) => {
				const p = state.objectives[o.id];
				return {
					...o,
					progress: p?.progress ?? 0,
					completed: p?.completedAt !== void 0
				};
			})
		},
		designCurrency: state.designCurrency,
		league,
		leagues: LEAGUES.map((l) => ({ ...l })),
		track: REWARD_TRACK.map((r) => ({
			...r,
			claimed: state.claimedRewards.includes(r.id)
		})),
		unlockedDesigns: unlockedBlueprintDesigns(state.claimedRewards),
		serverTime: now
	};
}
/** The current Design_Challenge with the Account's progress, currency, League and track (Req 14.1, 14.2). */
async function getDesignChallenge(accountId, clock = Date.now) {
	const loaded = await loadCity(accountId);
	if (!loaded.ok) return fail$7(loaded.error);
	const now = clock();
	const challenge = await ensureActive(now);
	const { state: locked, league } = await lockAccount(accountId);
	const synced = await syncProgress(accountId, challenge, loaded.city.state, locked, now);
	const account = await lockAccount(accountId);
	return {
		ok: true,
		replayed: false,
		body: buildBody(challenge, {
			...synced,
			designCurrency: account.state.designCurrency
		}, account.league, now)
	};
}
/** Claims a reward-track entry: deducts exactly its cost and records the claim, or changes nothing (Req 14.6, 14.9). */
async function claimChallengeReward(input) {
	const clock = input.clock ?? Date.now;
	const r = getRedis();
	const loaded = await loadCity(input.accountId, { redis: r });
	if (!loaded.ok) return fail$7(loaded.error);
	const { state: first, league } = await lockAccount(input.accountId);
	let replay;
	try {
		replay = await checkReplay(input.accountId, input.idempotencyKey, input.requestHash, r);
	} catch (e) {
		if (e instanceof IdempotencyMismatchError) return fail$7(ERROR_CODES.invalidRequest, { idempotencyKey: "key_reused_with_different_content" });
		throw e;
	}
	if (replay) return {
		ok: true,
		replayed: true,
		body: replay.result
	};
	const now = clock();
	const challenge = await ensureActive(now);
	const synced = await syncProgress(input.accountId, challenge, loaded.city.state, first, now);
	const fresh = await lockAccount(input.accountId);
	const claimed = claimTrackReward({
		...synced,
		designCurrency: fresh.state.designCurrency,
		claimedRewards: fresh.state.claimedRewards
	}, input.rewardId);
	if (isChallengeError(claimed)) {
		if (claimed.code === "unknown_reward") return fail$7(ERROR_CODES.notFound, { rewardId: "unknown_reward" });
		if (claimed.code === "already_claimed") return fail$7(ERROR_CODES.invalidRequest, { rewardId: "already_claimed" });
		return fail$7(ERROR_CODES.insufficientFunds, { designCurrency: String(claimed.code === "insufficient_currency" ? claimed.missing : 0) });
	}
	if ((await listDesignClaims(input.accountId, r)).some((c) => c.rewardId === input.rewardId)) return fail$7(ERROR_CODES.invalidRequest, { rewardId: "already_claimed" });
	await addDesignClaim(input.accountId, input.rewardId, now, r);
	const acc = await docGet(ACCOUNTS_TABLE, input.accountId, r) ?? {
		league: "bronze",
		designCurrency: 0
	};
	acc.designCurrency -= claimed.reward.cost;
	await docSet(ACCOUNTS_TABLE, input.accountId, acc, r);
	await writeAudit(r, input.accountId, "design_reward_claimed", {
		rewardId: input.rewardId,
		cost: claimed.reward.cost
	}, now);
	const body = buildBody(challenge, claimed.state, fresh.league, now);
	await recordApplied(input.accountId, input.idempotencyKey, input.requestHash, body, r);
	return {
		ok: true,
		replayed: false,
		body
	};
}
// app/api/design-challenges/claim/route.ts
var route_exports$48 = /* @__PURE__ */ __exportAll({
	POST: () => POST$28,
	dynamic: () => dynamic$48,
	runtime: () => runtime$47
});
var runtime$47 = "nodejs";
var dynamic$48 = "force-dynamic";
var ClaimSchema$1 = z.object({
	rewardId: z.string().regex(/^[a-z0-9_]{1,64}$/),
	idempotencyKey: z.string().regex(/^[A-Za-z0-9._:-]{8,128}$/)
}).strict();
/** POST /api/design-challenges/claim: claims one reward-track entry (Req 14.6, 14.9). */
var POST$28 = withDatabaseGuard(withAuth(async (req, ctx) => {
	if (!checkCsrf(req)) {
		logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin);
		return errorResponse(403, ERROR_CODES.forbiddenOrigin);
	}
	return withValidation(ClaimSchema$1, async (_req, body) => {
		try {
			const r = await claimChallengeReward({
				accountId: ctx.accountId,
				rewardId: body.rewardId,
				idempotencyKey: body.idempotencyKey,
				requestHash: hashRequest({
					op: "design_claim",
					rewardId: body.rewardId
				})
			});
			if (r.ok) return okResponse(r.body);
			logRejection(ctx.requestId, ctx.accountId, r.error);
			return errorResponse(r.error === ERROR_CODES.notFound ? 404 : 400, r.error, r.fields);
		} catch (err) {
			if (isDatabaseUnavailable(err)) throw err;
			logRejection(ctx.requestId, ctx.accountId, "design_claim_not_applied");
			return errorResponse(503, ERROR_CODES.databaseUnavailable);
		}
	})(req, ctx);
}));
// app/api/design-challenges/route.ts
var route_exports$47 = /* @__PURE__ */ __exportAll({
	GET: () => GET$24,
	dynamic: () => dynamic$47,
	runtime: () => runtime$46
});
var runtime$46 = "nodejs";
var dynamic$47 = "force-dynamic";
/** GET /api/design-challenges: the current Design_Challenge with the Account's progress (Req 14.1, 14.2). */
var GET$24 = withDatabaseGuard(withAuth(async (_req, ctx) => {
	const r = await getDesignChallenge(ctx.accountId);
	if (!r.ok) {
		logRejection(ctx.requestId, ctx.accountId, r.error);
		return errorResponse(r.error === ERROR_CODES.notFound ? 404 : 400, r.error, r.fields);
	}
	return okResponse(r.body, { headers: { "Cache-Control": "no-store" } });
}));
// lib/server/epicProjects.ts
function epicView(city) {
	const epic = city.epic;
	const project = epic?.project;
	const active = project && project.upgradedAt === void 0 ? project : null;
	return {
		departmentBuilt: epicDepartmentBuilt(city),
		eligibleTargets: epicEligibleTargets(city),
		selection: epic?.selection ?? null,
		hatMoveCost: epic?.selection ? epicHatMoveCost(epic.selection.moves) : null,
		project: active ? {
			buildingId: active.buildingId,
			specializationId: active.specializationId,
			startedAt: active.startedAt,
			endsAt: active.endsAt,
			points: active.points,
			tier: active.tier,
			finishedAt: active.finishedAt,
			upgradedAt: active.upgradedAt,
			tasks: active.tasks
		} : null,
		cooldownUntil: epic?.cooldownUntil ?? null,
		specializationStarts: epic?.specializationStarts ?? {},
		tiers: EPIC_TIERS.map((t) => ({
			id: t.id,
			name: t.name,
			pointsRequired: t.pointsRequired
		})),
		epicBuildings: city.buildings.filter((b) => b.epic).map((b) => ({
			buildingId: b.id,
			tier: b.epic.tier,
			specializationId: b.epic.specializationId,
			pendingParts: { ...b.epic.pendingParts },
			tokenItemIds: Object.fromEntries(EPIC_TIERS.map((t) => [t.id, t.tokenItemId]))
		}))
	};
}
/** Current city plus the Epic Projects view (eligibility, project, epic buildings). */
async function getEpicProjects(accountId, clock = Date.now) {
	const loaded = await loadCity(accountId, { redis: getRedis() });
	if (!loaded.ok) return storeFail(loaded.error);
	return {
		ok: true,
		replayed: false,
		body: {
			city: loaded.city.state,
			cityVersion: loaded.city.version,
			serverTime: clock(),
			epic: epicView(loaded.city.state),
			durationMs: EPIC_PROJECT_DURATION_MS,
			cooldownMs: EPIC_COOLDOWN_MS
		}
	};
}
/** Places or moves the winged helmet onto an eligible zone (charges the move fee). */
function selectEpicTargetOp(input) {
	return mutateStore(input, async (_db, stored, now) => {
		const r = selectEpicTarget(stored.state, input.buildingId, input.specializationId, now, input.idempotencyKey);
		if (!r.ok) return placementErrorOutcome(r.error);
		return {
			ok: true,
			state: r.state,
			reason: `epic_select:${input.buildingId}`,
			lines: [],
			audit: {
				type: "epic_select",
				details: {
					buildingId: input.buildingId,
					specializationId: input.specializationId
				}
			}
		};
	});
}
/** Starts the Epic Project on the chosen zone; charges the per-Specialization start cost. */
function startEpicProjectOp(input) {
	return mutateStore(input, async (_db, stored, now) => {
		const r = startEpicProject(stored.state, input.buildingId, input.specializationId, now, input.idempotencyKey);
		if (!r.ok) return placementErrorOutcome(r.error);
		return {
			ok: true,
			state: r.state,
			reason: `epic_start:${input.buildingId}`,
			lines: [],
			audit: {
				type: "epic_start",
				details: {
					buildingId: input.buildingId,
					specializationId: input.specializationId
				}
			}
		};
	});
}
/** Completes one Epic Task: deducts the item and awards Epic Points. */
function completeEpicTaskOp(input) {
	return mutateStore(input, async (_db, stored, now) => {
		const r = completeEpicTask(stored.state, input.taskId, now, input.idempotencyKey);
		if (!r.ok) return placementErrorOutcome(r.error);
		return {
			ok: true,
			state: r.state,
			reason: `epic_task:${input.taskId}`,
			lines: [],
			audit: {
				type: "epic_task",
				details: { taskId: input.taskId }
			}
		};
	});
}
/** Upgrades the finished project: converts the zone into an Epic Building. */
function upgradeEpicProjectOp(input) {
	return mutateStore(input, async (_db, stored, now) => {
		const r = upgradeEpicProject(stored.state, now, input.idempotencyKey);
		if (!r.ok) return placementErrorOutcome(r.error);
		return {
			ok: true,
			state: r.state,
			reason: "epic_upgrade",
			lines: [],
			audit: {
				type: "epic_upgrade",
				details: {}
			}
		};
	});
}
/** Collects pending Speed-Up Token Parts from an Epic Building. */
function collectEpicTokensOp(input) {
	return mutateStore(input, async (_db, stored, now) => {
		const r = collectEpicTokens(stored.state, input.buildingId, now, input.idempotencyKey);
		if (!r.ok) return placementErrorOutcome(r.error);
		return {
			ok: true,
			state: r.state,
			reason: `epic_collect:${input.buildingId}`,
			lines: [],
			audit: {
				type: "epic_collect",
				details: { buildingId: input.buildingId }
			}
		};
	});
}
// app/api/epic-projects/collect/route.ts
var route_exports$46 = /* @__PURE__ */ __exportAll({
	POST: () => POST$27,
	dynamic: () => dynamic$46,
	runtime: () => runtime$45
});
var runtime$45 = "nodejs";
var dynamic$46 = "force-dynamic";
/** POST /api/epic-projects/collect: collects Speed-Up Token Parts from an Epic Building. */
var POST$27 = storePost(z.object({
	...mutationFields,
	buildingId: z.string().min(1).max(64)
}).strict(), "epic_collect", (base, b) => collectEpicTokensOp({
	...base,
	buildingId: b.buildingId
}));
// app/api/epic-projects/route.ts
var route_exports$45 = /* @__PURE__ */ __exportAll({
	GET: () => GET$23,
	dynamic: () => dynamic$45,
	runtime: () => runtime$44
});
var runtime$44 = "nodejs";
var dynamic$45 = "force-dynamic";
/** GET /api/epic-projects: project catalogue and the city's progress (Req 16.11). */
var GET$23 = storeGet((accountId) => getEpicProjects(accountId));
// app/api/epic-projects/select/route.ts
var route_exports$44 = /* @__PURE__ */ __exportAll({
	POST: () => POST$26,
	dynamic: () => dynamic$44,
	runtime: () => runtime$43
});
var runtime$43 = "nodejs";
var dynamic$44 = "force-dynamic";
/** POST /api/epic-projects/select: places or moves the Epic Project helmet (charges the move fee). */
var POST$26 = storePost(z.object({
	...mutationFields,
	buildingId: z.string().min(1).max(64),
	specializationId: z.string().min(1).max(64)
}).strict(), "epic_select", (base, b) => selectEpicTargetOp({
	...base,
	buildingId: b.buildingId,
	specializationId: b.specializationId
}));
// app/api/epic-projects/start/route.ts
var route_exports$43 = /* @__PURE__ */ __exportAll({
	POST: () => POST$25,
	dynamic: () => dynamic$43,
	runtime: () => runtime$42
});
var runtime$42 = "nodejs";
var dynamic$43 = "force-dynamic";
/** POST /api/epic-projects/start: starts an Epic Project on an eligible zone (Epic Projects rebuild). */
var POST$25 = storePost(z.object({
	...mutationFields,
	buildingId: z.string().min(1).max(64),
	specializationId: z.string().min(1).max(64)
}).strict(), "epic_start", (base, b) => startEpicProjectOp({
	...base,
	buildingId: b.buildingId,
	specializationId: b.specializationId
}));
// app/api/epic-projects/task/route.ts
var route_exports$42 = /* @__PURE__ */ __exportAll({
	POST: () => POST$24,
	dynamic: () => dynamic$42,
	runtime: () => runtime$41
});
var runtime$41 = "nodejs";
var dynamic$42 = "force-dynamic";
/** POST /api/epic-projects/task: completes one Epic Task, deducting its item and awarding Epic Points. */
var POST$24 = storePost(z.object({
	...mutationFields,
	taskId: z.string().min(1).max(96)
}).strict(), "epic_task", (base, b) => completeEpicTaskOp({
	...base,
	taskId: b.taskId
}));
// app/api/epic-projects/upgrade/route.ts
var route_exports$41 = /* @__PURE__ */ __exportAll({
	POST: () => POST$23,
	dynamic: () => dynamic$41,
	runtime: () => runtime$40
});
var runtime$40 = "nodejs";
var dynamic$41 = "force-dynamic";
/** POST /api/epic-projects/upgrade: converts the finished project's zone into an Epic Building. */
var POST$23 = storePost(z.object({ ...mutationFields }).strict(), "epic_upgrade", (base) => upgradeEpicProjectOp(base));
// lib/game/friends.ts
/** The UTC day (YYYY-MM-DD) containing `now`; a gift resets at 00:00:00 UTC (Req 20.10, 20.11). */
function utcDay(now) {
	return new Date(now).toISOString().slice(0, 10);
}
// lib/server/friends.ts
var fail$6 = (error, fields) => ({
	ok: false,
	error,
	fields
});
var FRIENDS_TABLE = "friends";
var pairId = (x, y) => [x, y].sort().join("|");
async function linksFor(accountId, r = getRedis()) {
	return (await tableAll(FRIENDS_TABLE, r)).filter((f) => f.a === accountId || f.b === accountId);
}
async function entryFor(accountId, r) {
	const [account, meta] = await Promise.all([getAccount(accountId, r), cityMeta(accountId, r)]);
	return {
		accountId,
		username: account?.username ?? accountId,
		since: "",
		cityId: meta?.id ?? null,
		level: meta?.level ?? 1,
		population: meta?.population ?? 0,
		lastActiveAt: meta?.lastSettledAt ?? null
	};
}
/** True when `a` and `b` share an accepted friend link. */
async function areFriends(a, b, r = getRedis()) {
	return (await linksFor(a, r)).some((f) => f.status === "accepted" && (f.a === a && f.b === b || f.a === b && f.b === a));
}
async function listFriends(accountId) {
	const r = getRedis();
	const rows = await linksFor(accountId, r);
	const out = {
		friends: [],
		incoming: [],
		outgoing: []
	};
	for (const f of rows) {
		const entry = {
			...await entryFor(f.a === accountId ? f.b : f.a, r),
			since: new Date(f.since).toISOString()
		};
		if (f.status === "accepted") out.friends.push(entry);
		else (f.a === accountId ? out.outgoing : out.incoming).push(entry);
	}
	return out;
}
/** Resolves a username to an Account id (case-insensitive), or null. */
async function findAccountByUsername(username) {
	const metas = await allCityMeta(getRedis());
	const wanted = username.trim().toLowerCase();
	for (const m of metas) if ((m.username ?? "").toLowerCase() === wanted) return m.accountId;
	return null;
}
/** Case-insensitive substring match on username; empty for queries under 2 characters. Excludes the caller. */
async function searchAccounts(query_, limit = 20, excludeAccountId) {
	const q = query_.trim().toLowerCase();
	if (q.length < 2) return [];
	const cap = Math.max(0, Math.min(20, Math.floor(limit)));
	return (await allCityMeta()).filter((m) => m.accountId !== excludeAccountId && (m.username ?? "").toLowerCase().includes(q)).sort((a, b) => {
		const au = (a.username ?? "").toLowerCase();
		const bu = (b.username ?? "").toLowerCase();
		return au === q ? -1 : bu === q ? 1 : au < bu ? -1 : 1;
	}).slice(0, cap).map((m) => ({
		accountId: m.accountId,
		username: m.username,
		level: m.level
	}));
}
async function countBy(accountId, status, r) {
	return (await linksFor(accountId, r)).filter((f) => f.status === status && f.a === accountId).length;
}
async function sendFriendRequest(accountId, targetId) {
	if (accountId === targetId) return fail$6(ERROR_CODES.invalidRequest, { accountId: "self" });
	const r = getRedis();
	if (!await getAccount(targetId, r)) return fail$6(ERROR_CODES.invalidRequest, { accountId: "unknown" });
	const id = pairId(accountId, targetId);
	if (await docGet(FRIENDS_TABLE, id, r)) return fail$6(ERROR_CODES.invalidRequest, { accountId: "duplicate" });
	const [accepted, pending] = await Promise.all([countBy(accountId, "accepted", r), countBy(accountId, "pending", r)]);
	if (accepted >= 100 || pending >= 50) return fail$6(ERROR_CODES.limitExceeded);
	await docSet(FRIENDS_TABLE, id, {
		id,
		a: accountId,
		b: targetId,
		status: "pending",
		since: Date.now()
	}, r);
	return { ok: true };
}
/** `accountId` accepts the pending request sent by `senderId`. */
async function acceptFriendRequest(accountId, senderId) {
	const r = getRedis();
	const id = pairId(accountId, senderId);
	const row = await docGet(FRIENDS_TABLE, id, r);
	if (!row || row.status !== "pending" || row.b !== accountId) return fail$6(ERROR_CODES.notFound);
	const [mine, theirs] = await Promise.all([countBy(accountId, "accepted", r), countBy(senderId, "accepted", r)]);
	if (mine >= 100 || theirs >= 100) return fail$6(ERROR_CODES.limitExceeded);
	row.status = "accepted";
	await docSet(FRIENDS_TABLE, id, row, r);
	return { ok: true };
}
/** Removes the link (or pending request) in both directions. */
async function removeFriendLink(accountId, otherId) {
	const r = getRedis();
	const id = pairId(accountId, otherId);
	if (!await docGet(FRIENDS_TABLE, id, r)) return fail$6(ERROR_CODES.notFound);
	await r.del(`doc:${FRIENDS_TABLE}:${id}`);
	return { ok: true };
}
// lib/server/visits.ts
function toVisitSnapshot(cityId, ownerId, ownerName, state) {
	const s = state;
	const buildings = Array.isArray(s.buildings) ? s.buildings : [];
	return {
		cityId,
		ownerId,
		ownerName,
		level: Math.floor(Number(s.level ?? 1)),
		population: Math.floor(Number(s.population ?? 0)),
		buildings: buildings.map((b) => ({
			id: b.id,
			type: b.type,
			x: b.x,
			y: b.y,
			level: b.level,
			rotation: b.rotation
		}))
	};
}
async function getVisitSnapshot(cityId) {
	const r = getRedis();
	const meta = (await (await Promise.resolve().then(() => cities_exports)).allCityMeta(r)).find((m) => m.id === cityId);
	if (!meta) return {
		ok: false,
		error: ERROR_CODES.notFound
	};
	const loaded = await loadCity(meta.accountId, { redis: r });
	if (!loaded.ok) return {
		ok: false,
		error: ERROR_CODES.notFound
	};
	const { getAccount } = await Promise.resolve().then(() => accounts_exports);
	const account = await getAccount(meta.accountId, r);
	return {
		ok: true,
		snapshot: toVisitSnapshot(cityId, meta.accountId, account?.username ?? meta.username, loaded.city.state)
	};
}
async function getVisitListings(cityId, _now = Date.now()) {
	return [];
}
/** Friend gift: Simoleons to both sides once per UTC day between accepted friends (Req 20.10, 20.11). */
async function giftFriend(visitorId, hostId, now = Date.now()) {
	const r = getRedis();
	if (visitorId === hostId) return {
		ok: false,
		error: ERROR_CODES.invalidRequest
	};
	if (!await areFriends(visitorId, hostId, r)) return {
		ok: false,
		error: ERROR_CODES.notFound
	};
	const key = `gift:${visitorId}:${hostId}:${utcDay(now)}`;
	if (await r.get(key) !== void 0) return {
		ok: false,
		error: ERROR_CODES.limitExceeded
	};
	const visitor = await loadCity(visitorId, { redis: r });
	const host = await loadCity(hostId, { redis: r });
	if (!visitor.ok || !host.ok) return {
		ok: false,
		error: ERROR_CODES.notFound
	};
	const credit = (state) => ({
		...state,
		simoleons: Math.min(CURRENCY.cap, state.simoleons + 100)
	});
	const vNext = credit(visitor.city.state);
	const hNext = credit(host.city.state);
	if (!(await commitCity(visitorId, vNext, visitor.city.version, {
		redis: r,
		extra: async (txn) => {
			await r.set(key, "1", { expireInSeconds: 172800 });
		}
	})).ok) return {
		ok: false,
		error: ERROR_CODES.invalidRequest
	};
	await commitCity(hostId, hNext, host.city.version, { redis: r });
	return {
		ok: true,
		gifted: true,
		reward: 100,
		city: vNext,
		cityVersion: visitor.city.version + 1,
		serverTime: now
	};
}
// app/api/friends/gift/route.ts
var route_exports$40 = /* @__PURE__ */ __exportAll({
	POST: () => POST$22,
	dynamic: () => dynamic$40,
	runtime: () => runtime$39
});
var runtime$39 = "nodejs";
var dynamic$40 = "force-dynamic";
var GiftSchema = z.object({ accountId: z.uuid() }).strict();
/** POST /api/friends/gift: `{accountId}` gifts a Friend once per UTC day (Req 20.10, 20.11). */
var POST$22 = withDatabaseGuard(withAuth(async (req, ctx) => {
	if (!checkCsrf(req)) {
		logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin);
		return errorResponse(403, ERROR_CODES.forbiddenOrigin);
	}
	return withValidation(GiftSchema, async (_req, body) => {
		try {
			const r = await giftFriend(ctx.accountId, body.accountId);
			if (!r.ok) {
				logRejection(ctx.requestId, ctx.accountId, r.error);
				return errorResponse(400, r.error);
			}
			return okResponse({
				reward: r.reward,
				city: r.city,
				cityVersion: r.cityVersion,
				serverTime: r.serverTime
			});
		} catch (err) {
			if (isDatabaseUnavailable(err)) throw err;
			logRejection(ctx.requestId, ctx.accountId, "gift_not_applied");
			return errorResponse(503, ERROR_CODES.databaseUnavailable);
		}
	})(req, ctx);
}));
// app/api/friends/route.ts
var route_exports$39 = /* @__PURE__ */ __exportAll({
	DELETE: () => DELETE$2,
	GET: () => GET$22,
	POST: () => POST$21,
	dynamic: () => dynamic$39,
	runtime: () => runtime$38
});
var runtime$38 = "nodejs";
var dynamic$39 = "force-dynamic";
var PostSchema$2 = z.object({
	action: z.enum(["request", "accept"]),
	accountId: z.uuid().optional(),
	username: z.string().min(1).max(64).optional()
}).strict();
var DeleteSchema = z.object({ accountId: z.uuid() }).strict();
function failureResponse$1(ctx, f) {
	logRejection(ctx.requestId, ctx.accountId, f.error);
	return errorResponse(f.error === ERROR_CODES.notFound ? 404 : 400, f.error, f.fields);
}
/** GET /api/friends: Friends plus incoming and outgoing pending requests (poll for notifications, Req 20.5). */
var GET$22 = withDatabaseGuard(withAuth(async (_req, ctx) => {
	return okResponse(await listFriends(ctx.accountId), { headers: { "Cache-Control": "no-store" } });
}));
/** POST /api/friends: `{action:"request"|"accept", accountId | username}` (Req 20.5, 20.6, 20.8, 20.9). */
var POST$21 = withDatabaseGuard(withAuth(async (req, ctx) => {
	if (!checkCsrf(req)) {
		logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin);
		return errorResponse(403, ERROR_CODES.forbiddenOrigin);
	}
	return withValidation(PostSchema$2, async (_req, body) => {
		if (body.accountId === void 0 === (body.username === void 0)) {
			logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.invalidRequest);
			return errorResponse(400, ERROR_CODES.invalidRequest, { accountId: "required" });
		}
		const targetId = body.accountId ?? await findAccountByUsername(body.username);
		if (!targetId) {
			logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.invalidRequest);
			return errorResponse(400, ERROR_CODES.invalidRequest, { username: "unknown" });
		}
		const r = body.action === "request" ? await sendFriendRequest(ctx.accountId, targetId) : await acceptFriendRequest(ctx.accountId, targetId);
		if (!r.ok) return failureResponse$1(ctx, r);
		return okResponse({});
	})(req, ctx);
}));
/** DELETE /api/friends: `{accountId}` removes the link in both directions (Req 20.7). */
var DELETE$2 = withDatabaseGuard(withAuth(async (req, ctx) => {
	if (!checkCsrf(req)) {
		logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin);
		return errorResponse(403, ERROR_CODES.forbiddenOrigin);
	}
	return withValidation(DeleteSchema, async (_req, body) => {
		const r = await removeFriendLink(ctx.accountId, body.accountId);
		if (!r.ok) return failureResponse$1(ctx, r);
		return okResponse({});
	})(req, ctx);
}));
// app/api/friends/search/route.ts
var route_exports$38 = /* @__PURE__ */ __exportAll({
	GET: () => GET$21,
	dynamic: () => dynamic$38,
	runtime: () => runtime$37
});
var runtime$37 = "nodejs";
var dynamic$38 = "force-dynamic";
/** GET /api/friends/search?q=: up to 20 Accounts whose username matches `q` (2+ characters; Req 4.2). */
var GET$21 = withDatabaseGuard(withAuth(async (req, ctx) => {
	const q = (new URL(req.url).searchParams.get("q") ?? "").trim();
	if (q.length < 2 || q.length > 64) {
		logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.invalidRequest);
		return errorResponse(400, ERROR_CODES.invalidRequest, { q: "length" });
	}
	return okResponse({ results: await searchAccounts(q, 20, ctx.accountId) }, { headers: { "Cache-Control": "no-store" } });
}));
// app/api/health/route.ts
var route_exports$37 = /* @__PURE__ */ __exportAll({
	GET: () => GET$20,
	dynamic: () => dynamic$37
});
var dynamic$37 = "force-dynamic";
async function GET$20(req) {
	const ctx = newContext(req);
	try {
		await withTimeout(getRedis().get("__simcity_health_check__"), HEALTH_TIMEOUT_MS);
		return okResponse({ status: "ok" });
	} catch (err) {
		return databaseUnavailableResponse(ctx, err);
	}
}
// lib/game/leaderboard.ts
/**
* Pure Leaderboard ranking (Req 21.5, 21.9, 21.10). Players are ordered by
* metric value descending, then by the earliest time the metric reached its
* current value, then by the lowest Account id. The comparison is a strict
* total order over distinct Account ids.
*/
var LEADERBOARD_METRICS = [
	"population",
	"level",
	"achievements",
	"trade_volume",
	"exports",
	"wealth",
	"buildings",
	"weekly_trade_volume"
];
function compareStrings(a, b) {
	return a < b ? -1 : a > b ? 1 : 0;
}
function compareEntries(a, b) {
	if (a.value !== b.value) return b.value - a.value;
	if (a.reachedAt !== b.reachedAt) return a.reachedAt - b.reachedAt;
	return compareStrings(a.accountId, b.accountId);
}
/** Ranks every entry 1..n. Duplicate Account ids keep only the first occurrence. */
function rankEntries(entries) {
	const seen = /* @__PURE__ */ new Set();
	return entries.filter((e) => seen.has(e.accountId) ? false : (seen.add(e.accountId), true)).sort(compareEntries).map((e, i) => ({
		...e,
		rank: i + 1
	}));
}
// lib/server/leaderboards.ts
var leaderboards_exports = /* @__PURE__ */ __exportAll({ refreshLeaderboards: () => refreshLeaderboards });
/**
* Leaderboards (Req 21). Metric values are derived from City metadata rows
* (population, level, achievements, wealth, buildings) plus accumulated
* trade-volume docs. `refreshLeaderboards` rebuilds the `z:lb:{metric}`
* sorted sets; reads refresh when older than `REFRESH_INTERVAL_MS`.
*/
var REFRESH_INTERVAL_MS = 15e3;
var lbKey = (metric) => `z:lb:${metric}`;
var lbTimeKey = (metric) => `tbl:lbtime:${metric}`;
var refreshKey = "key:lbrefresh";
var TRADE_VOL_TABLE = "trade_volume";
async function tradeVolume(accountId, r) {
	const { docGet } = await Promise.resolve().then(() => db_exports);
	return await docGet(TRADE_VOL_TABLE, accountId, r) ?? {
		total: 0,
		weekly: 0,
		exports: 0
	};
}
async function metricValue(meta, metric, r) {
	switch (metric) {
		case "population": return Math.max(0, meta.population);
		case "level": return Math.max(0, meta.level);
		case "achievements": return meta.achievements;
		case "wealth": return Math.max(0, meta.simoleons);
		case "buildings": return meta.buildings;
		case "trade_volume":
		case "exports":
		case "weekly_trade_volume": {
			const v = await tradeVolume(meta.accountId, r);
			return metric === "exports" ? Math.floor(v.exports) : metric === "weekly_trade_volume" ? Math.floor(v.weekly) : Math.floor(v.total);
		}
		default: return 0;
	}
}
/**
* Recomputes metric values when the last refresh is older than `maxAgeMs`
* (0 forces a refresh). Returns whether it ran.
*/
async function refreshLeaderboards(maxAgeMs = REFRESH_INTERVAL_MS) {
	const r = getRedis();
	const lastRaw = await r.get(refreshKey);
	const last = lastRaw ? Number(lastRaw) : 0;
	const now = Date.now();
	if (maxAgeMs > 0 && now - last < maxAgeMs) return false;
	const { allCityMeta } = await Promise.resolve().then(() => cities_exports);
	const metas = await allCityMeta(r);
	for (const metric of [
		"population",
		"level",
		"achievements",
		"trade_volume",
		"exports",
		"wealth",
		"buildings",
		"weekly_trade_volume"
	]) {
		const key = lbKey(metric);
		const timeKey = lbTimeKey(metric);
		const timeFields = {};
		const members = [];
		for (const meta of metas) {
			const value = await metricValue(meta, metric, r);
			if (value <= 0) continue;
			members.push({
				member: meta.accountId,
				score: value
			});
			timeFields[meta.accountId] = String(now);
		}
		await r.del(key);
		if (members.length > 0) await r.zAdd(key, ...members);
		if (Object.keys(timeFields).length > 0) await r.hSet(timeKey, timeFields);
	}
	await r.set(refreshKey, String(now));
	return true;
}
async function friendSet(accountId, r) {
	const { tableAll } = await Promise.resolve().then(() => db_exports);
	const friends = await tableAll("friends", r);
	const set = /* @__PURE__ */ new Set([accountId]);
	for (const f of friends) {
		if (f.status !== "accepted") continue;
		if (f.accountId === accountId) set.add(f.friendId);
		if (f.friendId === accountId) set.add(f.accountId);
	}
	return set;
}
/** Top 100 of a Leaderboard plus the caller's own rank and value (Req 21.2-21.4). */
async function getLeaderboard(metric, regionId, accountId, friendsOnly = false) {
	const r = getRedis();
	await refreshLeaderboards();
	const allowed = friendsOnly ? await friendSet(accountId, r) : null;
	const all = await r.zRange(lbKey(metric), 0, -1, { reverse: true });
	const times = await r.hGetAll(lbTimeKey(metric));
	const entries = all.filter((e) => allowed === null || allowed.has(e.member)).map((e) => ({
		accountId: e.member,
		value: e.score,
		reachedAt: Number(times[e.member] ?? 0)
	}));
	const top = rankEntries(entries.slice(0, 100));
	let own = top.find((e) => e.accountId === accountId) ?? null;
	if (!own) {
		const idx = entries.findIndex((e) => e.accountId === accountId);
		if (idx >= 0) own = {
			...entries[idx],
			rank: idx + 1
		};
	}
	return {
		metric,
		regionId,
		friendsOnly,
		top,
		own,
		serverTime: Date.now()
	};
}
/** The Region the Account's City belongs to, or null. */
async function accountRegion(accountId) {
	return (await cityMeta(accountId))?.regionId ?? null;
}
// app/api/leaderboards/[metric]/route.ts
var route_exports$36 = /* @__PURE__ */ __exportAll({
	GET: () => GET$19,
	dynamic: () => dynamic$36,
	runtime: () => runtime$36
});
var runtime$36 = "nodejs";
var dynamic$36 = "force-dynamic";
var QuerySchema = z.object({
	metric: z.enum(LEADERBOARD_METRICS),
	scope: z.enum([
		"all",
		"region",
		"friends"
	]),
	regionId: z.uuid().optional()
});
/**
* GET /api/leaderboards/:metric?scope=all|region|friends[&regionId=]: the top 100 and the
* caller's own rank for one Leaderboard (Req 21.1-21.5). `scope=region` uses the
* caller's Region; `regionId` selects any Region.
*/
var GET$19 = withDatabaseGuard(withAuth(async (req, ctx, route) => {
	const { metric } = await route.params;
	const params = new URL(req.url).searchParams;
	const parsed = QuerySchema.safeParse({
		metric,
		scope: params.get("scope") ?? "all",
		regionId: params.get("regionId") ?? void 0
	});
	if (!parsed.success) return errorResponse(400, ERROR_CODES.invalidRequest, { metric: "invalid" });
	let regionId = parsed.data.regionId ?? null;
	if (!regionId && parsed.data.scope === "region") {
		regionId = await accountRegion(ctx.accountId);
		if (!regionId) return errorResponse(404, ERROR_CODES.notFound, { region: "no_region" });
	}
	return okResponse(await getLeaderboard(parsed.data.metric, regionId, ctx.accountId, parsed.data.scope === "friends"), { headers: { "Cache-Control": "no-store" } });
}));
var statsKey = (itemId) => `marketstats:${itemId}`;
/** Records an executed trade price for statistics. */
async function recordTradePrice(itemId, price, qty, r = getRedis()) {
	const doc = await docGet("marketstats", statsKey(itemId), r) ?? {
		prices: [],
		volume: 0
	};
	doc.prices.push({
		at: Date.now(),
		price
	});
	if (doc.prices.length > 500) doc.prices = doc.prices.slice(-500);
	doc.volume += qty;
	await docSet("marketstats", statsKey(itemId), doc, r);
}
async function getPriceStats(regionId, itemId, now = Date.now()) {
	const week = ((await docGet("marketstats", statsKey(itemId)))?.prices ?? []).filter((p) => now - p.at < 6048e5);
	const prices = week.map((p) => p.price);
	return {
		itemId,
		lastPrice: prices.length ? prices[prices.length - 1] : null,
		avgPrice7d: prices.length ? Math.round(prices.reduce((a, b) => a + b, 0) / prices.length) : null,
		high7d: prices.length ? Math.max(...prices) : null,
		low7d: prices.length ? Math.min(...prices) : null,
		volume7d: week.reduce((a, p) => a + 1, 0)
	};
}
async function getPriceStatsWithHistory(regionId, itemId, now = Date.now()) {
	const stats = await getPriceStats(regionId, itemId, now);
	const doc = await docGet("marketstats", statsKey(itemId));
	const daily = /* @__PURE__ */ new Map();
	for (const p of doc?.prices ?? []) {
		const day = new Date(p.at).toISOString().slice(0, 10);
		const d = daily.get(day) ?? {
			volume: 0,
			total: 0
		};
		d.volume++;
		d.total += p.price;
		daily.set(day, d);
	}
	const history = [...daily.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([day, d]) => ({
		day,
		avgPrice: Math.round(d.total / d.volume),
		volume: d.volume
	}));
	return {
		...stats,
		history
	};
}
/** The caller's own trade history (newest first). */
async function getTradeHistory(accountId, page = 0) {
	const entries = (await docGet("trade_history", accountId) ?? []).sort((a, b) => b.at - a.at);
	const start = page * 50;
	return {
		entries: entries.slice(start, start + 50),
		page,
		hasMore: start + 50 < entries.length
	};
}
async function recordTradeHistory(accountId, entry, r = getRedis()) {
	const all = await docGet("trade_history", accountId, r) ?? [];
	all.push(entry);
	if (all.length > 500) all.splice(0, all.length - 500);
	await docSet("trade_history", accountId, all, r);
}
// app/api/market/history/route.ts
var route_exports$35 = /* @__PURE__ */ __exportAll({
	GET: () => GET$18,
	dynamic: () => dynamic$35,
	runtime: () => runtime$35
});
var runtime$35 = "nodejs";
var dynamic$35 = "force-dynamic";
var PageSchema = z.coerce.number().int().min(0).max(1e3);
/** GET /api/market/history?page=0: the Account's executions and contracts, newest first, 50 per page (Req 17.8, 17.9). */
var GET$18 = withDatabaseGuard(withAuth(async (req, ctx) => {
	const raw = new URL(req.url).searchParams.get("page");
	const page = raw === null ? {
		success: true,
		data: 0
	} : PageSchema.safeParse(raw);
	if (!page.success) return errorResponse(400, ERROR_CODES.invalidRequest, { page: "invalid" });
	return okResponse(await getTradeHistory(ctx.accountId, page.data), { headers: { "Cache-Control": "no-store" } });
}));
// lib/game/matching.ts
function compareId(a, b) {
	return a < b ? -1 : a > b ? 1 : 0;
}
function timeThenId(a, b) {
	return a.createdAt - b.createdAt || compareId(a.id, b.id);
}
/** Best buy first: highest price, then earliest creation time, then lowest id. */
function compareBuys(a, b) {
	return b.unitPrice - a.unitPrice || timeThenId(a, b);
}
/** Best sell first: lowest price, then earliest creation time, then lowest id. */
function compareSells(a, b) {
	return a.unitPrice - b.unitPrice || timeThenId(a, b);
}
/** Seller fee on a gross sale, rounded down to a whole Simoleon (Req 13.12). */
function sellFee(gross, fraction = MARKET.sellFeeFraction) {
	return Math.floor(gross * fraction + 1e-9);
}
var remaining$1 = (o) => o.quantity - o.filledQuantity;
function reject(book, error) {
	return {
		book,
		executions: [],
		error
	};
}
/**
* Match `incoming` against the opposite side of `book`. Executes at the resting
* order's price. Fully filled resting orders leave the book; a partially filled
* resting order stays with its original id and createdAt. An unfilled remainder
* of the incoming order rests in the book. Inputs are not mutated.
*/
function matchOrder(book, incoming, options = {}) {
	if (!Number.isInteger(incoming.quantity) || incoming.quantity <= 0) return reject(book, {
		code: "invalid_quantity",
		field: "quantity"
	});
	if (!Number.isFinite(incoming.unitPrice) || incoming.unitPrice <= 0) return reject(book, {
		code: "invalid_price",
		field: "unitPrice"
	});
	if (incoming.filledQuantity < 0 || incoming.filledQuantity >= incoming.quantity || incoming.itemId !== book.itemId || incoming.regionId !== book.regionId) return reject(book, {
		code: "invalid_order",
		field: "order"
	});
	const isBuy = incoming.side === "buy";
	const resting = (isBuy ? book.sells : book.buys).map((o) => ({ ...o }));
	const executions = [];
	const taker = { ...incoming };
	resting.sort(isBuy ? compareSells : compareBuys);
	const keep = [];
	for (const maker of resting) {
		const crosses = isBuy ? taker.unitPrice >= maker.unitPrice : maker.unitPrice >= taker.unitPrice;
		const left = remaining$1(taker);
		if (left <= 0 || !crosses || remaining$1(maker) <= 0) {
			if (remaining$1(maker) > 0) keep.push(maker);
			continue;
		}
		const qty = Math.min(left, remaining$1(maker));
		const buy = isBuy ? taker : maker;
		const sell = isBuy ? maker : taker;
		const price = maker.unitPrice;
		const gross = price * qty;
		const fee = sellFee(gross, options.sellFeeFractionFor?.(sell.accountId, buy.accountId));
		executions.push({
			id: `${incoming.id}:${maker.id}:${executions.length}`,
			buyOrderId: buy.id,
			sellOrderId: sell.id,
			buyerAccountId: buy.accountId,
			sellerAccountId: sell.accountId,
			regionId: book.regionId,
			itemId: book.itemId,
			quantity: qty,
			unitPrice: price,
			fee,
			sellerProceeds: gross - fee,
			buyerRefund: (buy.unitPrice - price) * qty,
			executedAt: incoming.createdAt
		});
		taker.filledQuantity += qty;
		maker.filledQuantity += qty;
		if (remaining$1(maker) > 0) {
			maker.status = "open";
			keep.push(maker);
		}
	}
	const sameSide = (isBuy ? book.buys : book.sells).map((o) => ({ ...o }));
	if (remaining$1(taker) > 0) {
		taker.status = "open";
		sameSide.push(taker);
	} else taker.status = "filled";
	sameSide.sort(isBuy ? compareBuys : compareSells);
	return {
		book: {
			itemId: book.itemId,
			regionId: book.regionId,
			buys: isBuy ? sameSide : keep,
			sells: isBuy ? keep : sameSide
		},
		executions
	};
}
// lib/game/regionLinks.ts
var LINK_KINDS = ["road", "rail"];
var REGION_LINKS = {
	/** Simoleons charged to the builder; both Cities must have reached `minLevel`. */
	road: {
		cost: 2e3,
		minLevel: 5,
		feeFactor: .85
	},
	rail: {
		cost: 1e4,
		minLevel: 15,
		feeFactor: .7
	},
	/** Links one City may build before research or a Logistics focus adds more. */
	baseSlots: 3,
	/** The market sell fee between two linked Cities is multiplied by this (never below the floor). */
	minFeeFraction: .01
};
var isLinkKind = (v) => v === "road" || v === "rail";
/** Cost for the builder, after any `linkCost` reduction (0.25 = 25% cheaper). */
var linkCost = (kind, reduction = 0) => Math.max(1, Math.round(REGION_LINKS[kind].cost * (1 - reduction)));
var linkSlots = (extra = 0) => REGION_LINKS.baseSlots + Math.max(0, Math.floor(extra));
/** Multiplier on the seller fee between two linked Cities; 1 when there is no link. */
var linkFeeFactor = (kind) => kind ? REGION_LINKS[kind].feeFactor : 1;
/** Fee fraction between two linked Cities (never below REGION_LINKS.minFeeFraction). */
var linkedFee = (baseFraction, kind) => kind ? Math.max(REGION_LINKS.minFeeFraction, baseFraction * linkFeeFactor(kind)) : baseFraction;
/** Orders the pair so account_a < account_b, matching the table constraint. */
var canonicalPair = (a, b) => a.toLowerCase() < b.toLowerCase() ? [a, b] : [b, a];
// lib/server/regionLinks.ts
/**
* Region links (Redis). Links live in `tbl:region_links` rows
* {a, b, kind, builtBy}; cityId lookups go through `tbl:citymeta`.
*/
var LINKS_TABLE = "region_links";
var linkId = (a, b) => `${a}|${b}`;
async function allLinks(r = getRedis()) {
	return tableAll(LINKS_TABLE, r);
}
var fail$5 = (error, fields) => ({
	ok: false,
	error,
	...fields ? { fields } : {}
});
async function metaByCityId(cityId, r) {
	return (await allCityMeta(r)).find((m) => m.id === cityId);
}
/** Every link inside the caller's Region, plus what a new link would cost the caller. */
async function listRegionLinks(accountId, now = Date.now()) {
	const r = getRedis();
	const own = await loadCity(accountId, { redis: r });
	if (!own.ok || !own.city.regionId) return fail$5(ERROR_CODES.notFound);
	const metas = await allCityMeta(r);
	const links = (await allLinks(r)).filter((l) => isLinkKind(l.kind)).map((l) => {
		const ma = metas.find((m) => m.accountId === l.a);
		const mb = metas.find((m) => m.accountId === l.b);
		return ma && mb ? {
			cityA: ma.id,
			cityB: mb.id,
			kind: l.kind,
			builtByMe: l.builtBy === accountId
		} : null;
	}).filter((x) => x !== null);
	const mods = economyModifiers(own.city.state, now);
	return {
		ok: true,
		ownCityId: own.city.id,
		links,
		slots: {
			used: links.filter((l) => l.builtByMe).length,
			max: linkSlots(mods.linkSlots)
		},
		costs: {
			road: linkCost("road", mods.linkCost),
			rail: linkCost("rail", mods.linkCost)
		},
		minLevels: {
			road: REGION_LINKS.road.minLevel,
			rail: REGION_LINKS.rail.minLevel
		}
	};
}
/** Builds (or upgrades road to rail) a link between the caller's City and another City of the same Region. */
async function buildLink(accountId, targetCityId, kind, now = Date.now()) {
	const r = getRedis();
	const targetMeta = await metaByCityId(targetCityId, r);
	if (!targetMeta) return fail$5(ERROR_CODES.notFound);
	if (targetMeta.accountId === accountId) return fail$5(ERROR_CODES.invalidRequest, { target: "self" });
	const own = await loadCity(accountId, { redis: r });
	if (!own.ok) return fail$5(ERROR_CODES.notFound);
	if (!own.city.regionId || own.city.regionId !== targetMeta.regionId) return fail$5(ERROR_CODES.invalidRequest, { target: "different_region" });
	const target = await cityMeta(targetMeta.accountId, r);
	const minLevel = REGION_LINKS[kind].minLevel;
	if (own.city.state.level < minLevel || (target?.level ?? 1) < minLevel) return fail$5(ERROR_CODES.invalidRequest, { level: `both_cities_need_level_${minLevel}` });
	const [a, b] = canonicalPair(accountId, targetMeta.accountId);
	const links = await allLinks(r);
	const existing = links.find((l) => l.id === linkId(a, b));
	if (existing && (existing.kind === kind || existing.kind === "rail" && kind === "road")) return fail$5(ERROR_CODES.invalidRequest, { link: "already_linked" });
	const settled = settle(own.city.state, now).state;
	const mods = economyModifiers(settled, now);
	if (!existing) {
		if (links.filter((l) => l.builtBy === accountId).length >= linkSlots(mods.linkSlots)) return fail$5(ERROR_CODES.limitExceeded, { links: "no_free_slots" });
	}
	const cost = linkCost(kind, mods.linkCost);
	const spent = spendCurrency(settled, "simoleons", cost, "upgrade_cost", `Built a ${kind} link`, now);
	if (!spent.ok) return fail$5(ERROR_CODES.insufficientFunds);
	const row = {
		id: linkId(a, b),
		a,
		b,
		kind,
		builtBy: accountId,
		createdAt: now
	};
	const committed = await commitCity(accountId, spent.state, own.city.version, {
		redis: r,
		extra: async (txn) => {
			await writeLedger(txn, accountId, own.city.id, own.city.state, spent.state, "region_link_cost", now);
			await writeAudit(txn, accountId, "region_link_built", {
				with: targetMeta.accountId,
				kind,
				cost
			}, now);
			await tablePut(LINKS_TABLE, row, r);
		}
	});
	if (!committed.ok) return fail$5(committed.error === "not_found" ? ERROR_CODES.notFound : ERROR_CODES.versionConflict);
	return {
		ok: true,
		cost
	};
}
/** Removes the link between the caller's City and `targetCityId`. Either side may remove it; no refund. */
async function removeLink(accountId, targetCityId) {
	const r = getRedis();
	const targetMeta = await metaByCityId(targetCityId, r);
	if (!targetMeta) return fail$5(ERROR_CODES.notFound);
	if (targetMeta.accountId === accountId) return fail$5(ERROR_CODES.invalidRequest, { target: "self" });
	const [a, b] = canonicalPair(accountId, targetMeta.accountId);
	const id = linkId(a, b);
	if (!(await allLinks(r)).find((l) => l.id === id)) return {
		ok: true,
		removed: false
	};
	await r.hDel(`tbl:${LINKS_TABLE}`, [id]);
	return {
		ok: true,
		removed: true
	};
}
/** Link kinds among a set of accounts, keyed "a|b" in canonical order (for the market fee). */
async function linkKindsAmong(_client, accountIds) {
	const out = /* @__PURE__ */ new Map();
	if (accountIds.length < 2) return out;
	const links = await allLinks();
	const set = new Set(accountIds);
	for (const l of links) if (isLinkKind(l.kind) && set.has(l.a) && set.has(l.b)) out.set(`${l.a}|${l.b}`, l.kind);
	return out;
}
// lib/server/marketFees.ts
/**
* Resolves the seller fee for a trade (Devvit port): base fee from the
* seller's economic focus and technologies, lowered by road/rail links.
*/
async function loadSellFeeResolver(_client, accountIds, now) {
	const r = getRedis();
	const ids = [...new Set(accountIds)];
	const { loadCity } = await Promise.resolve().then(() => cities_exports);
	const base = /* @__PURE__ */ new Map();
	for (const id of ids) {
		const loaded = await loadCity(id, { redis: r });
		const s = loaded.ok ? loaded.city.state : void 0;
		const state = {
			economicFocus: s?.economicFocus,
			tech: s?.tech
		};
		base.set(id, sellFeeFractionFor(economyModifiers(state, now)));
	}
	const links = await linkKindsAmong(null, ids);
	return (seller, buyer) => {
		const [a, b] = canonicalPair(seller, buyer);
		return linkedFee(base.get(seller) ?? sellFeeFractionFor(economyModifiers({}, now)), links.get(`${a}|${b}`));
	};
}
var OPERATION_WINDOW_MS = 6e5;
var RATE_LIMIT_PERIOD_MS = 6e5;
var fail$4 = (error, fields) => ({
	ok: false,
	error,
	fields
});
var remaining = (o) => o.quantity - o.filledQuantity;
var TABLE$2 = "order";
var EXEC_TABLE = "trade_exec";
async function allOrders(r = getRedis()) {
	return tableAll(TABLE$2, r);
}
async function saveOrder(o, r) {
	o.rev += 1;
	await docSet(TABLE$2, o.id, o, r);
}
function toMarketOrder(d) {
	return {
		id: d.id,
		accountId: d.accountId,
		cityId: d.cityId,
		regionId: d.regionId,
		itemId: d.itemId,
		side: d.side,
		quantity: d.quantity,
		filledQuantity: d.filledQuantity,
		unitPrice: d.unitPrice,
		status: d.status,
		createdAt: d.createdAt,
		expiresAt: d.expiresAt
	};
}
/** Adds items to the Inventory; whatever does not fit goes to the return queue (Req 13.10). */
function creditItem(state, itemId, qty) {
	const free = storageFree(state);
	const toInventory = Math.min(qty, free);
	const overflow = qty - toInventory;
	let next = state;
	if (toInventory > 0) next = {
		...next,
		inventory: {
			...next.inventory,
			[itemId]: (next.inventory[itemId] ?? 0) + toInventory
		}
	};
	if (overflow > 0) next = {
		...next,
		tradeReturnQueue: {
			...next.tradeReturnQueue,
			[itemId]: (next.tradeReturnQueue?.[itemId] ?? 0) + overflow
		}
	};
	return next;
}
/** Commits a City delta with ledger + audit inside one City commit. */
async function commitDelta(accountId, mutate, reason, now, r) {
	for (let attempt = 0; attempt < 4; attempt++) {
		const loaded = await loadCity(accountId, { redis: r });
		if (!loaded.ok) return null;
		const before = loaded.city.state;
		const next = mutate(before);
		const committed = await commitCity(accountId, next, loaded.city.version, {
			redis: r,
			lastSettledAt: new Date(now),
			extra: async (txn) => {
				await writeLedger(txn, accountId, loaded.city.id, before, next, reason, now);
			}
		});
		if (committed.ok) return {
			state: committed.city.state,
			version: committed.city.version
		};
		if (committed.error !== ERROR_CODES.versionConflict) return null;
	}
	return null;
}
async function returnEscrow(order, r, now) {
	const left = remaining(order);
	if (left <= 0) return;
	if (order.side === "sell") await commitDelta(order.accountId, (s) => creditItem(s, order.itemId, left), "market_escrow_return", now, r);
	else await commitDelta(order.accountId, (s) => ({
		...s,
		simoleons: Math.min(CURRENCY.cap, s.simoleons + left * order.unitPrice)
	}), "market_escrow_return", now, r);
}
async function rateLimitRemainingSeconds(accountId, now, r) {
	const limitedUntil = Number(await r.get(`marketlimited:${accountId}`) ?? 0);
	return limitedUntil > now ? Math.ceil((limitedUntil - now) / 1e3) : 0;
}
async function recordOperation(accountId, now, r) {
	const windowKey = `marketops:${accountId}:${Math.floor(now / OPERATION_WINDOW_MS)}`;
	const count = await r.incrBy(windowKey, 1);
	await r.expire(windowKey, Math.ceil(OPERATION_WINDOW_MS / 1e3) + 60);
	if (count >= 31) {
		if (Number(await r.get(`marketlimited:${accountId}`) ?? 0) <= now) await r.set(`marketlimited:${accountId}`, String(now + RATE_LIMIT_PERIOD_MS), { expireInSeconds: Math.ceil(RATE_LIMIT_PERIOD_MS / 1e3) + 60 });
	}
}
async function expireOrders(filter, now, r) {
	const due = (await allOrders(r)).filter((o) => o.status === "open" && o.expiresAt <= now && (!filter.accountId || o.accountId === filter.accountId) && (!filter.regionId || o.regionId === filter.regionId) && (!filter.itemId || o.itemId === filter.itemId));
	let n = 0;
	for (const order of due) {
		await returnEscrow(toMarketOrder(order), r, now);
		order.status = "expired";
		await saveOrder(order, r);
		await writeAudit(r, order.accountId, "market_order_expired", {
			orderId: order.id,
			itemId: order.itemId,
			side: order.side,
			returned: remaining(order)
		}, now);
		n++;
	}
	return n;
}
async function expireDueOrders(now = Date.now(), filter = {}) {
	return expireOrders(filter, now, getRedis());
}
async function placeOrder(input) {
	const now = (input.clock ?? Date.now)();
	const { accountId, side, itemId, quantity, unitPrice, listingId } = input;
	const r = getRedis();
	const meta = await cityMeta(accountId, r);
	if (!meta) return fail$4(ERROR_CODES.notFound);
	const regionId = meta.regionId;
	if (!regionId) return fail$4(ERROR_CODES.notFound, { region: "no_region" });
	const kv = r;
	const requestHash = hashRequest({
		side,
		itemId,
		quantity,
		unitPrice,
		listingId
	});
	if (input.idempotencyKey !== void 0) try {
		const replay = await checkReplay(accountId, input.idempotencyKey, requestHash, kv);
		if (replay) return {
			...replay.result,
			ok: true
		};
	} catch (e) {
		if (e instanceof IdempotencyMismatchError) return fail$4(ERROR_CODES.invalidRequest, { idempotencyKey: "reused_with_different_content" });
		throw e;
	}
	const loaded = await loadCity(accountId, { redis: r });
	if (!loaded.ok) return fail$4(ERROR_CODES.notFound);
	if (loaded.city.regionId !== regionId) return fail$4(ERROR_CODES.versionConflict);
	const city = settle(loaded.city.state, now).state;
	const waitSecs = await rateLimitRemainingSeconds(accountId, now, r);
	if (waitSecs > 0) return {
		...fail$4(ERROR_CODES.rateLimited),
		retryAfterSeconds: waitSecs
	};
	if (city.buildings.filter((b) => b.type === "trade_depot" && b.status === "active").length === 0) return fail$4(ERROR_CODES.tradeDepotRequired);
	if (!isStorableId(itemId)) return fail$4(ERROR_CODES.itemNotTradable, { itemId: "not_tradable" });
	if (!Number.isInteger(quantity) || quantity < 1 || quantity > 1e3) return fail$4(ERROR_CODES.invalidRequest, { quantity: "out_of_range" });
	if (!Number.isFinite(unitPrice) || unitPrice <= 0) return fail$4(ERROR_CODES.invalidRequest, { unitPrice: "must_be_positive" });
	if (side === "sell") {
		if ((city.inventory[itemId] ?? 0) < quantity) return fail$4(ERROR_CODES.invalidRequest, { quantity: "insufficient_inventory" });
	} else if (city.simoleons < quantity * unitPrice) return fail$4(ERROR_CODES.invalidRequest, { quantity: "insufficient_simoleons" });
	const all = await allOrders(r);
	const myOpen = all.filter((o) => o.accountId === accountId && o.status === "open");
	if (myOpen.length >= 20) return fail$4(ERROR_CODES.openOrderLimit);
	if (myOpen.length >= totalDepotSlots(city)) return fail$4(ERROR_CODES.slotsFull);
	const opposite = side === "buy" ? "sell" : "buy";
	if (myOpen.some((o) => o.itemId === itemId && o.regionId === regionId && o.side === opposite && (side === "buy" ? o.unitPrice <= unitPrice : o.unitPrice >= unitPrice))) return fail$4(ERROR_CODES.selfTrade);
	if (listingId !== void 0) {
		if (!all.find((o) => o.id === listingId && o.regionId === regionId && o.itemId === itemId && o.side === "sell" && o.status === "open" && o.expiresAt > now && o.unitPrice === unitPrice && remaining(o) >= quantity)) return fail$4(ERROR_CODES.listingUnavailable, { listingId: "unavailable" });
	}
	await expireOrders({
		regionId,
		itemId
	}, now, r);
	const resting = (await allOrders(r)).filter((o) => o.regionId === regionId && o.itemId === itemId && o.status === "open");
	const book = {
		itemId,
		regionId,
		buys: resting.filter((o) => o.side === "buy").map(toMarketOrder),
		sells: resting.filter((o) => o.side === "sell").map(toMarketOrder)
	};
	const escrowed = side === "sell" ? {
		...city,
		inventory: {
			...city.inventory,
			[itemId]: (city.inventory[itemId] ?? 0) - quantity
		}
	} : {
		...city,
		simoleons: city.simoleons - quantity * unitPrice
	};
	const incoming = {
		id: randomUUID(),
		accountId,
		cityId: loaded.city.id,
		regionId,
		itemId,
		side,
		quantity,
		filledQuantity: 0,
		unitPrice,
		status: "open",
		createdAt: now,
		expiresAt: now + MARKET.defaultListingHours * HOUR_MS$1
	};
	const result = matchOrder(book, incoming, { sellFeeFractionFor: await loadSellFeeResolver(null, [.../* @__PURE__ */ new Set([
		...book.buys.map((o) => o.accountId),
		...book.sells.map((o) => o.accountId),
		accountId
	])], now) });
	if (result.error) return fail$4(ERROR_CODES.invalidRequest, { match: result.error.code });
	const filled = result.executions.reduce((n, e) => n + e.quantity, 0);
	const final = {
		...incoming,
		filledQuantity: filled,
		status: filled >= quantity ? "filled" : "open"
	};
	const newDoc = {
		...final,
		rev: 0
	};
	await docSet(TABLE$2, final.id, newDoc, r);
	await writeAudit(r, accountId, "market_order_placed", {
		orderId: final.id,
		itemId,
		side,
		quantity,
		unitPrice
	}, now);
	const afterById = new Map([...result.book.buys, ...result.book.sells].map((o) => [o.id, o]));
	for (const o of resting) {
		const updated = afterById.get(o.id);
		if (!updated || updated.filledQuantity === o.filledQuantity) continue;
		o.filledQuantity = updated.filledQuantity;
		o.status = updated.status;
		await saveOrder(o, r);
	}
	const items = /* @__PURE__ */ new Map();
	const coins = /* @__PURE__ */ new Map();
	const bump = (m, k, n) => m.set(k, (m.get(k) ?? 0) + n);
	for (const e of result.executions) {
		bump(items, e.buyerAccountId, e.quantity);
		bump(coins, e.sellerAccountId, e.sellerProceeds);
		bump(coins, e.buyerAccountId, e.buyerRefund);
		await docSet(EXEC_TABLE, e.id, {
			...e,
			rev: 0
		}, r);
		await writeAudit(r, e.buyerAccountId, "trade_execution", {
			buyOrderId: e.buyOrderId,
			sellOrderId: e.sellOrderId,
			buyerAccountId: e.buyerAccountId,
			sellerAccountId: e.sellerAccountId,
			itemId,
			quantity: e.quantity,
			unitPrice: e.unitPrice,
			fee: e.fee
		}, now);
		await recordTradePrice(itemId, e.unitPrice, e.quantity, r);
		await recordTradeHistory(e.buyerAccountId, {
			id: e.id,
			itemId,
			side: "buy",
			qty: e.quantity,
			price: e.unitPrice,
			at: now,
			counterparty: e.sellerAccountId
		}, r);
		await recordTradeHistory(e.sellerAccountId, {
			id: e.id,
			itemId,
			side: "sell",
			qty: e.quantity,
			price: e.unitPrice,
			at: now,
			counterparty: e.buyerAccountId
		}, r);
	}
	const takerItems = items.get(accountId) ?? 0;
	const takerCoins = coins.get(accountId) ?? 0;
	const takerNext = takerItems > 0 ? creditItem({
		...escrowed,
		simoleons: Math.min(CURRENCY.cap, escrowed.simoleons + takerCoins)
	}, itemId, takerItems) : {
		...escrowed,
		simoleons: Math.min(CURRENCY.cap, escrowed.simoleons + takerCoins)
	};
	const committed = await commitCity(accountId, takerNext, loaded.city.version, {
		redis: r,
		lastSettledAt: new Date(now),
		extra: async (txn) => {
			await writeLedger(txn, accountId, loaded.city.id, loaded.city.state, takerNext, "market_order", now);
			if (input.idempotencyKey !== void 0) {}
		}
	});
	if (!committed.ok) return fail$4(committed.error);
	const makerIds = [.../* @__PURE__ */ new Set([...items.keys(), ...coins.keys()])].filter((id) => id !== accountId).sort();
	for (const id of makerIds) {
		const mi = items.get(id) ?? 0;
		const mc = coins.get(id) ?? 0;
		await commitDelta(id, (s) => {
			let next = s;
			if (mi > 0) next = creditItem(next, itemId, mi);
			if (mc > 0) next = {
				...next,
				simoleons: Math.min(CURRENCY.cap, next.simoleons + mc)
			};
			return next;
		}, "market_fill", now, r);
	}
	await recordOperation(accountId, now, r);
	const body = {
		order: final,
		executions: result.executions,
		city: committed.city.state,
		cityVersion: committed.city.version,
		serverTime: now
	};
	if (input.idempotencyKey !== void 0) await recordApplied(accountId, input.idempotencyKey, requestHash, body, kv);
	return {
		ok: true,
		...body
	};
}
async function cancelOrder(input) {
	const now = (input.clock ?? Date.now)();
	const { accountId, orderId } = input;
	const r = getRedis();
	const doc = await docGet(TABLE$2, orderId, r);
	if (!doc || doc.accountId !== accountId) return fail$4(ERROR_CODES.notFound);
	const order = toMarketOrder(doc);
	if (order.status !== "open") return fail$4(ERROR_CODES.invalidRequest, { orderId: "not_open" });
	await returnEscrow(order, r, now);
	doc.status = "cancelled";
	await saveOrder(doc, r);
	await writeAudit(r, accountId, "market_order_cancelled", {
		orderId,
		itemId: order.itemId,
		side: order.side,
		returned: remaining(order)
	}, now);
	await recordOperation(accountId, now, r);
	await commitDelta(accountId, (s) => s, "market_cancel_noop", now, r);
	const loaded = await loadCity(accountId, { redis: r });
	if (!loaded.ok) return fail$4(ERROR_CODES.notFound);
	return {
		ok: true,
		order: {
			...order,
			status: "cancelled"
		},
		city: loaded.city.state,
		cityVersion: loaded.city.version,
		serverTime: now
	};
}
/** The Account's orders, newest first. Due orders are expired first. */
async function listOrders(accountId, opts = {}) {
	const now = (opts.clock ?? Date.now)();
	const r = getRedis();
	await expireDueOrders(now, { accountId });
	return (await allOrders(r)).filter((o) => o.accountId === accountId && (!opts.status || o.status === opts.status)).sort((a, b) => b.createdAt - a.createdAt).slice(0, 200).map(toMarketOrder);
}
/** Open Sell_Listings of other Players in the Account's Region (Global_Trade_HQ). */
async function listRegionListings(accountId, opts = {}) {
	const now = (opts.clock ?? Date.now)();
	const r = getRedis();
	const regionId = await regionOf(accountId);
	if (!regionId) return [];
	await expireDueOrders(now, { regionId });
	const all = (await allOrders(r)).filter((o) => o.regionId === regionId && o.side === "sell" && o.status === "open" && o.accountId !== accountId).sort((a, b) => a.unitPrice - b.unitPrice || a.createdAt - b.createdAt).map((o) => ({
		id: o.id,
		cityId: o.cityId,
		itemId: o.itemId,
		quantity: remaining(o),
		unitPrice: o.unitPrice,
		expiresAt: o.expiresAt
	}));
	const shown = TRADE.hq.offerCount;
	if (all.length <= shown) return all;
	const offset = Math.floor(now / (TRADE.hq.refreshIntervalMinutes * 6e4)) * shown % all.length;
	return [...all.slice(offset), ...all.slice(0, offset)].slice(0, shown);
}
/** Up to `depth` price levels per side, best price outward (Req 13.11). */
async function getOrderBook(regionId, itemId, opts = {}) {
	const now = (opts.clock ?? Date.now)();
	const depth = opts.depth ?? 10;
	const r = getRedis();
	await expireDueOrders(now, {
		regionId,
		itemId
	});
	const open = (await allOrders(r)).filter((o) => o.regionId === regionId && o.itemId === itemId && o.status === "open");
	const side = (s) => {
		const byPrice = /* @__PURE__ */ new Map();
		for (const o of open.filter((x) => x.side === s)) {
			const left = remaining(o);
			if (left <= 0) continue;
			const cur = byPrice.get(o.unitPrice) ?? {
				quantity: 0,
				orders: 0,
				oldest: o.createdAt
			};
			cur.quantity += left;
			cur.orders += 1;
			cur.oldest = Math.min(cur.oldest, o.createdAt);
			byPrice.set(o.unitPrice, cur);
		}
		return [...byPrice.entries()].sort((a, b) => s === "buy" ? b[0] - a[0] : a[0] - b[0]).slice(0, depth).map(([unitPrice, v]) => ({
			unitPrice,
			quantity: v.quantity,
			orders: v.orders,
			oldestCreatedAt: v.oldest
		}));
	};
	return {
		itemId,
		regionId,
		buys: side("buy"),
		sells: side("sell")
	};
}
/** The Account's Region id, or null when none is assigned. */
async function regionOf(accountId) {
	const meta = await cityMeta(accountId);
	return meta ? meta.regionId : void 0;
}
// app/api/market/orders/[id]/route.ts
var route_exports$34 = /* @__PURE__ */ __exportAll({
	GET: () => GET$17,
	dynamic: () => dynamic$34,
	runtime: () => runtime$34
});
var runtime$34 = "nodejs";
var dynamic$34 = "force-dynamic";
/**
* GET /api/market/orders/:id, where `id` is the item id: the Order_Book for
* that item in the caller's Region, up to 10 price levels per side (Req 13.11).
*/
var GET$17 = withDatabaseGuard(withAuth(async (_req, ctx, route) => {
	const { id } = await route.params;
	if (!isStorableId(id)) return errorResponse(400, ERROR_CODES.itemNotTradable, { id: "not_tradable" });
	const regionId = await regionOf(ctx.accountId);
	if (!regionId) return errorResponse(404, ERROR_CODES.notFound, { region: "no_region" });
	return okResponse({ book: await getOrderBook(regionId, id) }, { headers: { "Cache-Control": "no-store" } });
}));
// app/api/market/orders/route.ts
var route_exports$33 = /* @__PURE__ */ __exportAll({
	DELETE: () => DELETE$1,
	GET: () => GET$16,
	POST: () => POST$20,
	dynamic: () => dynamic$33,
	runtime: () => runtime$33
});
var runtime$33 = "nodejs";
var dynamic$33 = "force-dynamic";
var PlaceSchema = z.object({
	side: z.enum(["buy", "sell"]),
	itemId: z.string().min(1).max(64),
	quantity: z.number(),
	unitPrice: z.number(),
	listingId: z.uuid().optional(),
	idempotencyKey: z.string().min(1).max(64).optional()
}).strict();
var CancelSchema = z.object({ orderId: z.uuid() }).strict();
var StatusSchema = z.enum([
	"open",
	"filled",
	"cancelled",
	"expired"
]);
function failureResponse(ctx, f) {
	logRejection(ctx.requestId, ctx.accountId, f.error);
	if (f.error === ERROR_CODES.rateLimited) return errorResponse(429, f.error, void 0, { "Retry-After": String(Math.max(1, f.retryAfterSeconds ?? 1)) });
	return errorResponse(f.error === ERROR_CODES.notFound ? 404 : f.error === ERROR_CODES.versionConflict ? 409 : 400, f.error, f.fields);
}
function notApplied(ctx, err) {
	if (isDatabaseUnavailable(err)) throw err;
	logRejection(ctx.requestId, ctx.accountId, "market_not_applied");
	return errorResponse(503, ERROR_CODES.databaseUnavailable);
}
/** GET /api/market/orders: the Account's orders (optional `?status=`). */
var GET$16 = withDatabaseGuard(withAuth(async (req, ctx) => {
	const params = new URL(req.url).searchParams;
	if (params.get("scope") === "region") return okResponse({ listings: await listRegionListings(ctx.accountId) }, { headers: { "Cache-Control": "no-store" } });
	const raw = params.get("status");
	const status = raw === null ? void 0 : StatusSchema.safeParse(raw);
	if (status && !status.success) return errorResponse(400, ERROR_CODES.invalidRequest, { status: "invalid" });
	return okResponse({ orders: await listOrders(ctx.accountId, { status: status?.data }) }, { headers: { "Cache-Control": "no-store" } });
}));
/** POST /api/market/orders: places a Sell_Listing or Buy_Order and matches it (Req 13, 14, 18). */
var POST$20 = withDatabaseGuard(withAuth(async (req, ctx) => {
	if (!checkCsrf(req)) {
		logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin);
		return errorResponse(403, ERROR_CODES.forbiddenOrigin);
	}
	return withValidation(PlaceSchema, async (_req, body) => {
		try {
			const r = await placeOrder({
				accountId: ctx.accountId,
				...body
			});
			if (!r.ok) return failureResponse(ctx, r);
			return okResponse({
				order: r.order,
				executions: r.executions,
				city: r.city,
				cityVersion: r.cityVersion,
				serverTime: r.serverTime
			});
		} catch (err) {
			return notApplied(ctx, err);
		}
	})(req, ctx);
}));
/** DELETE /api/market/orders: cancels an open order and returns its Escrow (Req 13.9, 18.8). */
var DELETE$1 = withDatabaseGuard(withAuth(async (req, ctx) => {
	if (!checkCsrf(req)) {
		logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin);
		return errorResponse(403, ERROR_CODES.forbiddenOrigin);
	}
	return withValidation(CancelSchema, async (_req, body) => {
		try {
			const r = await cancelOrder({
				accountId: ctx.accountId,
				orderId: body.orderId
			});
			if (!r.ok) return failureResponse(ctx, r);
			return okResponse({
				order: r.order,
				city: r.city,
				cityVersion: r.cityVersion,
				serverTime: r.serverTime
			});
		} catch (err) {
			return notApplied(ctx, err);
		}
	})(req, ctx);
}));
// app/api/market/stats/[itemId]/route.ts
var route_exports$32 = /* @__PURE__ */ __exportAll({
	GET: () => GET$15,
	dynamic: () => dynamic$32,
	runtime: () => runtime$32
});
var runtime$32 = "nodejs";
var dynamic$32 = "force-dynamic";
/** GET /api/market/stats/:itemId: Price_Statistics for the item in the caller's Region (Req 17.3-17.5). */
var GET$15 = withDatabaseGuard(withAuth(async (_req, ctx, route) => {
	const { itemId } = await route.params;
	if (!isStorableId(itemId)) return errorResponse(400, ERROR_CODES.itemNotTradable, { itemId: "not_tradable" });
	const regionId = await regionOf(ctx.accountId);
	if (!regionId) return errorResponse(404, ERROR_CODES.notFound, { region: "no_region" });
	const serverTime = Date.now();
	const { history, ...stats } = await getPriceStatsWithHistory(regionId, itemId, serverTime);
	return okResponse({
		itemId,
		regionId,
		stats,
		history,
		serverTime
	}, { headers: { "Cache-Control": "no-store" } });
}));
// lib/game/maxisManor.ts
/** Default (locked, none built) state used when a city has no `maxisManor` field. */
var EMPTY_MAXIS_MANOR = { level: 0 };
function fail$3(code, message, extra = {}) {
	return {
		ok: false,
		error: {
			code,
			message,
			...extra
		}
	};
}
function maxisManorStateOf(city) {
	return city.maxisManor ?? EMPTY_MAXIS_MANOR;
}
/** True when the player level and a completed Vu Tower meet the unlock condition (Req 17.3). */
function maxisManorAvailable(city) {
	return city.level >= 22 && city.buildings.some((b) => b.type === "vu_tower" && b.status === "active");
}
/** SimCash cost of the next manor, or null when the maximum count is reached. */
function nextMaxisManorCost(state) {
	if (state.level >= 7) return null;
	return MAXIS_MANOR_SIMCASH_COSTS[Math.min(state.level, MAXIS_MANOR_SIMCASH_COSTS.length - 1)];
}
/** Validates and applies one Manor action, once per idempotency key (Req 17.4-17.7). */
function performMaxisManorAction(city, action, now = Date.now(), idempotencyKey) {
	const duplicate = duplicateAction(city, idempotencyKey);
	if (duplicate) return duplicate;
	if (typeof action !== "object" || action === null || action.type !== "build") return fail$3("invalid_state", "Invalid input 'action': expected an action of type 'build'.");
	if (!maxisManorAvailable(city)) return fail$3("locked", `Manor is locked. Requires level 22 and a completed Vu Tower.`, { details: {
		requiredLevel: 22,
		currentLevel: city.level
	} });
	const current = maxisManorStateOf(city);
	const cost = nextMaxisManorCost(current);
	if (cost === null) return fail$3("limit_reached", `Invalid input 'level': at most 7 Manors can be built.`);
	if (city.cityCash < cost) return fail$3("unaffordable", "Missing input 'cityCash': not enough SimCash.", { details: { shortfall: cost - city.cityCash } });
	const paid = spendCurrency(city, "cityCash", cost, "construction_cost", "Build Manor", now, idempotencyKey);
	if (!paid.ok) return {
		ok: false,
		error: paid.error
	};
	const maxisManor = {
		level: current.level + 1,
		unlockedAt: current.unlockedAt ?? now
	};
	return {
		ok: true,
		state: withIdempotencyKey({
			...paid.state,
			maxisManor
		}, idempotencyKey)
	};
}
// lib/server/maxisManor.ts
/** Manor orchestration (Req 17.5). Mutations run through `mutateStore`. */
async function getMaxisManor(accountId, clock = Date.now) {
	const loaded = await loadCity(accountId, { redis: getRedis() });
	if (!loaded.ok) return storeFail(loaded.error);
	const city = loaded.city.state;
	return {
		ok: true,
		replayed: false,
		body: {
			city,
			cityVersion: loaded.city.version,
			serverTime: clock(),
			manor: maxisManorStateOf(city),
			available: maxisManorAvailable(city),
			nextCost: nextMaxisManorCost(maxisManorStateOf(city))
		}
	};
}
function maxisManorActionOp(input) {
	return mutateStore(input, async (_db, stored, now) => {
		const r = performMaxisManorAction(stored.state, input.action, now, input.idempotencyKey);
		if (!r.ok) return placementErrorOutcome(r.error);
		return {
			ok: true,
			state: r.state,
			reason: `manor_${input.action.type}`,
			lines: [],
			audit: {
				type: `manor_${input.action.type}`,
				details: {}
			}
		};
	});
}
// app/api/maxis-manor/build/route.ts
var route_exports$31 = /* @__PURE__ */ __exportAll({
	POST: () => POST$19,
	dynamic: () => dynamic$31,
	runtime: () => runtime$31
});
var runtime$31 = "nodejs";
var dynamic$31 = "force-dynamic";
/** POST build endpoint for the Manor: builds the next Manor (Req 17.5, 19.3). */
var POST$19 = storePost(z.object({ ...mutationFields }).strict(), "manor_build", (base) => maxisManorActionOp({
	...base,
	action: { type: "build" }
}));
// app/api/maxis-manor/route.ts
var route_exports$30 = /* @__PURE__ */ __exportAll({
	GET: () => GET$14,
	dynamic: () => dynamic$30,
	runtime: () => runtime$30
});
var runtime$30 = "nodejs";
var dynamic$30 = "force-dynamic";
/** GET endpoint for the Manor: Manor state, availability and next cost (Req 17.9, 19.2). */
var GET$14 = storeGet((accountId) => getMaxisManor(accountId));
// app/api/mayors-pass/claim/route.ts
var route_exports$29 = /* @__PURE__ */ __exportAll({
	POST: () => POST$18,
	dynamic: () => dynamic$29,
	runtime: () => runtime$29
});
var runtime$29 = "nodejs";
var dynamic$29 = "force-dynamic";
/** POST /api/mayors-pass/claim: claims one tier reward once; closed after season end (Req 15.3, 15.6, 15.7). */
var POST$18 = storePost(z.object({
	...mutationFields,
	track: z.enum(PASS_TRACKS),
	tier: z.number().int().min(1).max(1e3),
	seasonId: z.string().uuid().optional()
}).strict(), "pass_claim", (base, b) => claimMayorsPass({
	...base,
	track: b.track,
	tier: b.tier,
	seasonId: b.seasonId
}));
// app/api/mayors-pass/purchase/route.ts
var route_exports$28 = /* @__PURE__ */ __exportAll({
	POST: () => POST$17,
	dynamic: () => dynamic$28,
	runtime: () => runtime$28
});
var runtime$28 = "nodejs";
var dynamic$28 = "force-dynamic";
/** POST /api/mayors-pass/purchase: Simulated purchase of a paid track with City_Cash (Req 15.4, 15.5, 17.2). */
var POST$17 = storePost(z.object({
	...mutationFields,
	track: z.enum(["premium", "premium_plus"])
}).strict(), "pass_purchase", (base, b) => purchaseMayorsPass({
	...base,
	track: b.track
}));
// app/api/mayors-pass/route.ts
var route_exports$27 = /* @__PURE__ */ __exportAll({
	GET: () => GET$13,
	dynamic: () => dynamic$27,
	runtime: () => runtime$27
});
var runtime$27 = "nodejs";
var dynamic$27 = "force-dynamic";
/** GET /api/mayors-pass: the current season, points, tiers and claim states (Req 15.1, 15.2, 15.8). */
var GET$13 = storeGet((accountId) => getMayorsPass(accountId));
// lib/game/omegaNetwork.ts
function isOmegaBuilding(b, types) {
	return types.includes(b.type);
}
/** Summarize one city's OMEGA footprint for the network aggregate. */
function summarizeOmegaCity(city) {
	const state = city.state;
	const residences = state.buildings.filter((b) => isOmegaBuilding(b, OMEGA_RESIDENTIAL_TYPES));
	const labs = state.buildings.filter((b) => b.type === OMEGA_LAB_TYPE).length;
	const researchCenters = state.buildings.filter((b) => b.type === OMEGA_RESEARCH_CENTER_TYPE).length;
	const omega = omegaOf(state);
	return {
		id: city.id,
		kind: city.kind,
		theme: city.theme,
		residences: residences.length,
		residenceLevels: residences.reduce((sum, b) => sum + omegaLevelOf(state, b), 0),
		labs,
		researchCenters,
		researchItems: { ...omega.research ?? {} },
		components: { ...omega.components ?? {} },
		neoSimoleons: omega.neoSimoleons
	};
}
function mergeCounts(into, from) {
	for (const [id, qty] of Object.entries(from)) into[id] = (into[id] ?? 0) + qty;
}
/** Aggregate every owned city's OMEGA state into the account-level network view. */
function aggregateOmegaNetwork(cities) {
	const summaries = cities.map(summarizeOmegaCity);
	const researchItems = {};
	const components = {};
	const totals = {
		cities: summaries.length,
		residences: 0,
		residenceLevels: 0,
		labs: 0,
		researchCenters: 0,
		researchItems,
		components,
		neoSimoleons: 0
	};
	for (const s of summaries) {
		totals.residences += s.residences;
		totals.residenceLevels += s.residenceLevels;
		totals.labs += s.labs;
		totals.researchCenters += s.researchCenters;
		totals.neoSimoleons += s.neoSimoleons;
		mergeCounts(researchItems, s.researchItems);
		mergeCounts(components, s.components);
	}
	return {
		cities: summaries,
		totals,
		neoSimoleonGenerationPerHour: null,
		capitalCanisterProbabilityBonus: null
	};
}
// lib/server/omegaNetwork.ts
async function loadCapitalState(accountId) {
	const loaded = await loadCity(accountId, { redis: getRedis() });
	if (!loaded.ok) return null;
	return {
		id: loaded.city.id,
		state: loaded.city.state
	};
}
async function getOmegaNetwork(accountId, clock = Date.now) {
	const serverTime = clock();
	const [capital, satellites] = await Promise.all([loadCapitalState(accountId), getSatellite(accountId, clock)]);
	if (!capital) return {
		ok: false,
		error: ERROR_CODES.notFound
	};
	return {
		ok: true,
		network: aggregateOmegaNetwork([{
			id: capital.id,
			kind: "capital",
			theme: null,
			state: capital.state
		}, ...satellites.satellites.map(({ satellite, city }) => ({
			id: satellite.id,
			kind: "region",
			theme: satellite.theme,
			state: city
		}))]),
		serverTime
	};
}
// app/api/omega-network/route.ts
var route_exports$26 = /* @__PURE__ */ __exportAll({
	GET: () => GET$12,
	dynamic: () => dynamic$26,
	runtime: () => runtime$26
});
var runtime$26 = "nodejs";
var dynamic$26 = "force-dynamic";
/** GET /api/omega-network: the Account's OMEGA Network aggregate across all owned cities (Update 83). */
var GET$12 = withDatabaseGuard(withAuth(async (_req, ctx) => {
	const serverTime = Date.now();
	const r = await getOmegaNetwork(ctx.accountId, () => serverTime);
	if (!r.ok) {
		logRejection(ctx.requestId, ctx.accountId, r.error);
		return errorResponse(404, r.error);
	}
	return okResponse({
		network: r.network,
		serverTime
	}, { headers: { "Cache-Control": "no-store" } });
}));
// lib/game/port.ts
function hashString(text) {
	let h = 0x811c9dc5;
	for (let i = 0; i < text.length; i++) {
		h ^= text.charCodeAt(i);
		h = Math.imul(h, 16777619);
	}
	return h >>> 0;
}
function rngFor(seed) {
	let a = hashString(seed);
	return () => {
		a = a + 0x6d2b79f5 | 0;
		let t = Math.imul(a ^ a >>> 15, 1 | a);
		t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
		return ((t ^ t >>> 14) >>> 0) / 4294967296;
	};
}
function randInt(rng, min, max) {
	return min + Math.floor(rng() * (max - min + 1));
}
/**
* Items a Cargo_Ship may request: crafted commercial goods only. Raw factory
* materials (MATERIAL_IDS) are inputs to production, not shipment cargo.
*/
function itemPool(level) {
	const locked = new Set(ADDED_ITEMS.filter((i) => i.unlockLevel > level).map((i) => i.id));
	return ITEM_IDS.filter((id) => !locked.has(id));
}
function unitPrice(itemId) {
	return SIMULATED_SIMULATED_RESOURCE_REFERENCE_PRICES[itemId] ?? 1;
}
/** Builds a newly arrived Cargo_Ship. Pure in (accountId, level, arrivalIndex, arrivedAt). */
function generateCargoShip(accountId, level, arrivalIndex, arrivedAt) {
	const rng = rngFor(`port|${accountId}|${level}|${arrivalIndex}|${arrivedAt}`);
	const pool = itemPool(Math.max(1, Math.floor(level)));
	const count = randInt(rng, PORT.minCrates, PORT.maxCrates);
	const maxQty = Math.min(PORT.maxQtyCap, PORT.baseMaxQty + Math.floor(Math.max(0, level) / PORT.levelsPerQty));
	const crates = [];
	for (let i = 0; i < count; i++) {
		const itemId = pool[Math.floor(rng() * pool.length)];
		const quantity = randInt(rng, 1, maxQty);
		const rewardSimoleons = Math.max(0, Math.floor(unitPrice(itemId) * quantity * PORT.rewardMultiplier));
		crates.push({
			id: `crate-${arrivalIndex}-${i}`,
			itemId,
			quantity,
			rewardSimoleons,
			loaded: false
		});
	}
	const total = crates.reduce((sum, c) => sum + c.rewardSimoleons, 0);
	return {
		id: `ship-${arrivalIndex}-${arrivedAt}`,
		status: "loading",
		arrivedAt,
		departsAt: arrivedAt + PORT.shipDurationMs,
		bonusSimoleons: Math.floor(total * PORT.bonusFraction),
		bonusGoldenKeys: PORT.goldenKeyBonus,
		crates
	};
}
function isActive(ship) {
	return !!ship && ship.status !== "departed";
}
function loadedReward(ship) {
	return ship.crates.reduce((sum, c) => sum + (c.loaded ? c.rewardSimoleons : 0), 0);
}
function isFullyLoaded(ship) {
	return ship.crates.length > 0 && ship.crates.every((c) => c.loaded);
}
/** Reward owed on departure: full load adds the ship bonus, otherwise loaded Crates only. */
function departureReward(ship) {
	return isFullyLoaded(ship) ? loadedReward(ship) + ship.bonusSimoleons : loadedReward(ship);
}
/** Golden Keys owed on departure: only a fully loaded ship pays the bonus. */
function departureGoldenKeys(ship) {
	return isFullyLoaded(ship) ? ship.bonusGoldenKeys : 0;
}
function missingFor(inventory, crate) {
	const held = inventory[crate.itemId] ?? 0;
	return held < crate.quantity ? { [crate.itemId]: crate.quantity - held } : {};
}
/**
* Loads one Crate. Succeeds only when the ship is active, the Crate is not yet
* loaded and the inventory covers it; otherwise nothing changes. When the last
* Crate loads, the ship departs and `reward` carries the full-load payout.
*/
function loadCrate(ship, inventory, crateId, now) {
	if (!isActive(ship)) return {
		ok: false,
		error: {
			code: "not_active",
			message: "No Cargo_Ship is waiting at the Port."
		}
	};
	const crate = ship.crates.find((c) => c.id === crateId);
	if (!crate) return {
		ok: false,
		error: {
			code: "not_found",
			message: "Crate not found."
		}
	};
	if (crate.loaded) return {
		ok: false,
		error: {
			code: "already_loaded",
			message: "That Crate is already loaded."
		}
	};
	const missing = missingFor(inventory, crate);
	if (Object.keys(missing).length > 0) return {
		ok: false,
		error: {
			code: "insufficient_input",
			message: "Not enough items for this Crate.",
			missing
		}
	};
	const nextInventory = {
		...inventory,
		[crate.itemId]: (inventory[crate.itemId] ?? 0) - crate.quantity
	};
	let nextShip = {
		...ship,
		crates: ship.crates.map((c) => c.id === crateId ? {
			...c,
			loaded: true,
			loadedAt: now
		} : c)
	};
	const departed = isFullyLoaded(nextShip);
	const reward = departed ? departureReward(nextShip) : 0;
	if (departed) nextShip = {
		...nextShip,
		status: "departed"
	};
	return {
		ok: true,
		ship: nextShip,
		inventory: nextInventory,
		reward,
		departed
	};
}
/**
* A replacement may be requested only while a ship is at the Port and the player
* has not started loading: once any Crate is loaded the shipment is committed.
*/
function canRequestNewShip(ship) {
	return isActive(ship) && ship.crates.every((c) => !c.loaded);
}
function isExpired(ship, now) {
	return isActive(ship) && ship.departsAt <= now;
}
/** Departs an expired ship, paying only the loaded Crates. Unchanged ships pay 0. */
function settleTimeout(ship, now) {
	if (!isExpired(ship, now)) return {
		ship,
		reward: 0,
		departed: false
	};
	return {
		ship: {
			...ship,
			status: "departed"
		},
		reward: departureReward(ship),
		departed: true
	};
}
/** City_Cash cost to skip the remaining wait for the next ship. Always a positive integer. */
function skipCost(remainingMs) {
	const hours = Math.ceil(Math.max(0, remainingMs) / 36e5);
	return PORT.skipBaseCost + hours * PORT.skipCostPerHour;
}
// lib/server/port.ts
var shipKey = (accountId) => `cargo_ship:${accountId}`;
async function loadShipDoc(accountId, r = getRedis()) {
	return await docGet("cargo_ship", shipKey(accountId), r) ?? null;
}
async function saveShipDoc(accountId, doc, r = getRedis()) {
	if (doc === null) await r.del(`doc:cargo_ship:${shipKey(accountId)}`);
	else await docSet("cargo_ship", shipKey(accountId), doc, r);
}
/** Syncs ship state with the clock: arrivals become active, expired ships depart with rewards. */
async function syncShip(accountId, stored, now, r) {
	let doc = await loadShipDoc(accountId, r);
	let state = stored.state;
	if (!doc) {
		const last = await lastDeparture(accountId, r);
		if (canRequestNewShip(null) && (last === null || now - last >= PORT.arrivalWaitMs)) {
			const ship = generateCargoShip(accountId, state.level, 0, now);
			doc = {
				ship,
				crates: ship.crates,
				departedAt: null
			};
			await saveShipDoc(accountId, doc, r);
		}
		return {
			state,
			doc
		};
	}
	const ship = doc.ship;
	if (ship.status === "loading" && now >= ship.arrivedAt && ship.arrivedAt > 0 && doc.crates.every((c) => !c.loaded) && ship.crates.length === 0) {}
	if (ship.status === "loading" && isExpired(ship, now)) {
		const t = settleTimeout(ship, now);
		if (t.departed) {
			const reward = departureReward(t.ship);
			const keys = departureGoldenKeys(t.ship);
			state = addSpecialItem(addCurrency(state, "simoleons", reward, "cargo_ship_departure", now).state, "golden_key", keys, "cargo_ship_departure", now).state;
			doc = null;
			await saveShipDoc(accountId, doc, r);
		} else {
			doc.ship = t.ship;
			await saveShipDoc(accountId, doc, r);
		}
	}
	return {
		state,
		doc
	};
}
async function lastDeparture(accountId, r) {
	return (await loadShipDoc(accountId, r))?.departedAt ?? null;
}
function viewOf(doc, state, now) {
	return {
		ship: doc && doc.ship.status === "loading" ? {
			...doc.ship,
			crates: doc.crates
		} : doc ? {
			...doc.ship,
			crates: doc.crates
		} : null,
		config: PORT,
		serverTime: now
	};
}
/** Loads the Port view with the ship synced to Server_Time. */
async function getPort(accountId, clock = Date.now) {
	const r = getRedis();
	const loaded = await loadCity(accountId, { redis: r });
	if (!loaded.ok) return {
		ok: false,
		error: loaded.error
	};
	const now = clock();
	const synced = await syncShip(accountId, loaded.city, now, r);
	return {
		ok: true,
		replayed: false,
		body: {
			city: synced.state,
			cityVersion: loaded.city.version,
			serverTime: now,
			port: viewOf(synced.doc, synced.state, now)
		}
	};
}
async function mutate(input, step) {
	const r = getRedis();
	const loaded = await loadCity(input.accountId, { redis: r });
	if (!loaded.ok) return {
		ok: false,
		error: loaded.error
	};
	const now = (input.clock ?? Date.now)();
	const kv = r;
	let replay;
	try {
		replay = await checkReplay(input.accountId, input.idempotencyKey, input.requestHash, kv);
	} catch (e) {
		if (e instanceof IdempotencyMismatchError) return {
			ok: false,
			error: ERROR_CODES.invalidRequest,
			fields: { idempotencyKey: "key_reused_with_different_content" }
		};
		throw e;
	}
	if (replay) return {
		ok: true,
		replayed: true,
		body: replay.result
	};
	if (loaded.city.version !== input.cityVersion) return {
		ok: false,
		error: ERROR_CODES.versionConflict,
		conflict: {
			city: loaded.city.state,
			cityVersion: loaded.city.version,
			serverTime: now,
			port: viewOf(await loadShipDoc(input.accountId, r), loaded.city.state, now)
		}
	};
	const synced = await syncShip(input.accountId, loaded.city, now, r);
	const result = await step({
		stored: {
			...loaded.city,
			state: synced.state
		},
		doc: synced.doc,
		now,
		r
	});
	if (!result.ok) return {
		ok: false,
		error: result.error,
		fields: result.fields
	};
	let body;
	const committed = await commitCity(input.accountId, result.state, loaded.city.version, {
		redis: r,
		lastSettledAt: new Date(now),
		extra: async (txn) => {
			await writeLedger(txn, input.accountId, loaded.city.id, loaded.city.state, result.state, result.reason, now);
			await saveShipDoc(input.accountId, result.doc, r);
			if (result.audit) await writeAudit(txn, input.accountId, result.reason.split(":")[0], result.audit, now);
			body = {
				city: result.state,
				cityVersion: loaded.city.version + 1,
				serverTime: now,
				port: viewOf(result.doc, result.state, now),
				...result.extra
			};
			await recordAppliedInTxn(input.accountId, input.idempotencyKey, input.requestHash, body, txn);
		}
	});
	if (committed.ok) return {
		ok: true,
		replayed: false,
		body
	};
	if (committed.error === ERROR_CODES.versionConflict) {
		const again = await loadCity(input.accountId, { redis: r });
		return {
			ok: false,
			error: ERROR_CODES.versionConflict,
			conflict: {
				city: again.ok ? again.city.state : result.state,
				cityVersion: again.ok ? again.city.version : loaded.city.version,
				serverTime: now,
				port: viewOf(result.doc, result.state, now)
			}
		};
	}
	return {
		ok: false,
		error: committed.error
	};
}
/** Loads one Crate into the ship: all-or-nothing inventory transition (Req 13.4-13.6). */
function loadCargoCrate(input) {
	return mutate(input, async ({ stored, doc, now, r }) => {
		if (!doc || doc.ship.status !== "loading") return {
			ok: false,
			error: ERROR_CODES.notFound,
			fields: { ship: "no_active_ship" }
		};
		const crate = doc.crates.find((c) => c.id === input.crateId);
		if (!crate) return {
			ok: false,
			error: ERROR_CODES.notFound,
			fields: { crate: "unknown" }
		};
		const res = loadCrate(doc.ship, stored.state.inventory, crate.id, now);
		if (!res.ok) {
			if (res.error.code === "not_found") return {
				ok: false,
				error: ERROR_CODES.notFound
			};
			if (res.error.code === "already_loaded") return {
				ok: false,
				error: ERROR_CODES.invalidRequest,
				fields: { crate: "already_loaded" }
			};
			if (res.error.code === "insufficient_input") return {
				ok: false,
				error: ERROR_CODES.insufficientFunds,
				fields: { missing: JSON.stringify(res.error.missing) }
			};
			return {
				ok: false,
				error: ERROR_CODES.invalidRequest
			};
		}
		const nextState = {
			...stored.state,
			inventory: {
				...stored.state.inventory,
				...res.inventory
			}
		};
		const nextDoc = {
			...doc,
			ship: res.ship,
			crates: doc.crates.map((c) => c.id === crate.id ? {
				...c,
				loaded: true,
				loadedAt: now
			} : c)
		};
		if (res.departed) {
			nextDoc.ship = {
				...res.ship,
				status: "departed"
			};
			nextDoc.departedAt = now;
			const keys = departureGoldenKeys(res.ship);
			return {
				ok: true,
				state: addSpecialItem(addCurrency(nextState, "simoleons", res.reward, "cargo_ship_departure", now).state, "golden_key", keys, "cargo_ship_departure", now).state,
				doc: nextDoc,
				reason: "cargo_ship_depart",
				audit: {
					shipId: doc.ship.id,
					reward: res.reward,
					keys
				}
			};
		}
		return {
			ok: true,
			state: nextState,
			doc: nextDoc,
			reason: "cargo_crate_loaded",
			audit: { crateId: crate.id }
		};
	});
}
/** Requests the next Cargo_Ship arrival after the previous one departed (Req 13.2, 13.3). */
function requestCargoShip(input) {
	return mutate(input, async ({ stored, doc, now, r }) => {
		const last = await lastDeparture(input.accountId, r);
		if (doc && doc.ship.status === "loading") {
			if (canRequestNewShip(doc.ship) && now >= doc.ship.departsAt) {} else return {
				ok: false,
				error: ERROR_CODES.invalidRequest,
				fields: { ship: "still_loading" }
			};
		}
		if (last !== null && now - last < PORT.arrivalWaitMs) return {
			ok: false,
			error: ERROR_CODES.limitExceeded,
			fields: { cooldown: String(PORT.arrivalWaitMs - (now - last)) }
		};
		const ship = generateCargoShip(input.accountId, stored.state.level, 0, now);
		const nextDoc = {
			ship,
			crates: ship.crates,
			departedAt: last
		};
		return {
			ok: true,
			state: stored.state,
			doc: nextDoc,
			reason: "cargo_ship_requested",
			audit: { shipId: ship.id }
		};
	});
}
/** Pays Simoleons to skip the remaining wait of the active ship (Req 13.7). */
function skipCargoWait(input) {
	return mutate(input, async ({ stored, doc, now }) => {
		if (!doc || doc.ship.status !== "loading") return {
			ok: false,
			error: ERROR_CODES.notFound,
			fields: { ship: "no_active_ship" }
		};
		const remaining = doc.ship.departsAt - now;
		if (remaining <= 0) return {
			ok: false,
			error: ERROR_CODES.invalidRequest,
			fields: { ship: "already_departing" }
		};
		const cost = skipCost(remaining);
		const spent = spendCurrency(stored.state, "cityCash", cost, "adjustment", "Port wait skip", now, input.idempotencyKey);
		if (!spent.ok) return {
			ok: false,
			error: ERROR_CODES.insufficientFunds
		};
		const nextDoc = {
			...doc,
			ship: {
				...doc.ship,
				departsAt: now
			}
		};
		return {
			ok: true,
			state: spent.state,
			doc: nextDoc,
			reason: "cargo_ship_skip",
			audit: { cost }
		};
	});
}
// lib/server/portHttp.ts
/** Maps a Port mutation outcome to an HTTP response (shared by load and skip). */
function portOutcomeResponse(r, requestId, accountId) {
	if (r.ok) return okResponse(r.body);
	logRejection(requestId, accountId, r.error);
	if (r.error === ERROR_CODES.versionConflict && r.conflict) return Response.json({
		ok: false,
		error: r.error,
		...r.conflict
	}, { status: 409 });
	return errorResponse(r.error === ERROR_CODES.notFound ? 404 : r.error === ERROR_CODES.versionConflict ? 409 : 400, r.error, r.fields);
}
// app/api/port/load/route.ts
var route_exports$25 = /* @__PURE__ */ __exportAll({
	POST: () => POST$16,
	dynamic: () => dynamic$25,
	runtime: () => runtime$25
});
var runtime$25 = "nodejs";
var dynamic$25 = "force-dynamic";
var LoadSchema = z.object({
	crateId: z.string().uuid(),
	cityVersion: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
	idempotencyKey: z.string().regex(/^[A-Za-z0-9._:-]{8,128}$/)
}).strict();
/** POST /api/port/load: loads one Crate onto the Cargo_Ship (Req 13.4, 13.5, 13.6, 13.9). */
var POST$16 = withDatabaseGuard(withAuth(async (req, ctx) => {
	if (!checkCsrf(req)) {
		logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin);
		return errorResponse(403, ERROR_CODES.forbiddenOrigin);
	}
	return withValidation(LoadSchema, async (_req, body) => {
		try {
			return portOutcomeResponse(await loadCargoCrate({
				accountId: ctx.accountId,
				crateId: body.crateId,
				cityVersion: body.cityVersion,
				idempotencyKey: body.idempotencyKey,
				requestHash: hashRequest({
					op: "port_load",
					crateId: body.crateId
				})
			}), ctx.requestId, ctx.accountId);
		} catch (err) {
			if (isDatabaseUnavailable(err)) throw err;
			logRejection(ctx.requestId, ctx.accountId, "port_load_not_applied");
			return errorResponse(503, ERROR_CODES.databaseUnavailable);
		}
	})(req, ctx);
}));
// app/api/port/request/route.ts
var route_exports$24 = /* @__PURE__ */ __exportAll({
	POST: () => POST$15,
	dynamic: () => dynamic$24,
	runtime: () => runtime$24
});
var runtime$24 = "nodejs";
var dynamic$24 = "force-dynamic";
var RequestSchema = z.object({
	cityVersion: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
	idempotencyKey: z.string().regex(/^[A-Za-z0-9._:-]{8,128}$/)
}).strict();
/** POST /api/port/request: departs the waiting Cargo_Ship and requests a replacement (arrives one wait later). */
var POST$15 = withDatabaseGuard(withAuth(async (req, ctx) => {
	if (!checkCsrf(req)) {
		logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin);
		return errorResponse(403, ERROR_CODES.forbiddenOrigin);
	}
	return withValidation(RequestSchema, async (_req, body) => {
		try {
			return portOutcomeResponse(await requestCargoShip({
				accountId: ctx.accountId,
				cityVersion: body.cityVersion,
				idempotencyKey: body.idempotencyKey,
				requestHash: hashRequest({ op: "port_request_ship" })
			}), ctx.requestId, ctx.accountId);
		} catch (err) {
			if (isDatabaseUnavailable(err)) throw err;
			logRejection(ctx.requestId, ctx.accountId, "port_request_ship_not_applied");
			return errorResponse(503, ERROR_CODES.databaseUnavailable);
		}
	})(req, ctx);
}));
// app/api/port/route.ts
var route_exports$23 = /* @__PURE__ */ __exportAll({
	GET: () => GET$11,
	dynamic: () => dynamic$23,
	runtime: () => runtime$23
});
var runtime$23 = "nodejs";
var dynamic$23 = "force-dynamic";
/** GET /api/port: the Port and its Cargo_Ship settled to Server_Time (Req 13.1, 13.2, 13.7). */
var GET$11 = withDatabaseGuard(withAuth(async (_req, ctx) => {
	const r = await getPort(ctx.accountId);
	if (!r.ok) {
		logRejection(ctx.requestId, ctx.accountId, r.error);
		return errorResponse(r.error === ERROR_CODES.notFound ? 404 : 400, r.error, r.fields);
	}
	return okResponse(r.body, { headers: { "Cache-Control": "no-store" } });
}));
// app/api/port/skip/route.ts
var route_exports$22 = /* @__PURE__ */ __exportAll({
	POST: () => POST$14,
	dynamic: () => dynamic$22,
	runtime: () => runtime$22
});
var runtime$22 = "nodejs";
var dynamic$22 = "force-dynamic";
var SkipSchema = z.object({
	cityVersion: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
	idempotencyKey: z.string().regex(/^[A-Za-z0-9._:-]{8,128}$/)
}).strict();
/** POST /api/port/skip: pays City_Cash to skip the wait for the next Cargo_Ship (Req 13.8). */
var POST$14 = withDatabaseGuard(withAuth(async (req, ctx) => {
	if (!checkCsrf(req)) {
		logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin);
		return errorResponse(403, ERROR_CODES.forbiddenOrigin);
	}
	return withValidation(SkipSchema, async (_req, body) => {
		try {
			return portOutcomeResponse(await skipCargoWait({
				accountId: ctx.accountId,
				cityVersion: body.cityVersion,
				idempotencyKey: body.idempotencyKey,
				requestHash: hashRequest({ op: "port_skip" })
			}), ctx.requestId, ctx.accountId);
		} catch (err) {
			if (isDatabaseUnavailable(err)) throw err;
			logRejection(ctx.requestId, ctx.accountId, "port_skip_not_applied");
			return errorResponse(503, ERROR_CODES.databaseUnavailable);
		}
	})(req, ctx);
}));
// app/api/region/change/route.ts
var route_exports$21 = /* @__PURE__ */ __exportAll({
	POST: () => POST$13,
	dynamic: () => dynamic$21,
	runtime: () => runtime$21
});
var runtime$21 = "nodejs";
var dynamic$21 = "force-dynamic";
var ChangeSchema = z.object({ regionId: z.uuid() }).strict();
/** POST /api/region/change: moves the City to another Region (Req 19.6, 19.7). */
var POST$13 = withDatabaseGuard(withAuth(async (req, ctx) => {
	if (!checkCsrf(req)) {
		logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin);
		return errorResponse(403, ERROR_CODES.forbiddenOrigin);
	}
	return withValidation(ChangeSchema, async (_req, body) => {
		const serverTime = Date.now();
		const r = await changeRegion(ctx.accountId, body.regionId, serverTime);
		if (!r.ok) {
			logRejection(ctx.requestId, ctx.accountId, r.error);
			return errorResponse(r.error === ERROR_CODES.notFound ? 404 : r.error === ERROR_CODES.invalidRequest ? 400 : 409, r.error, r.fields);
		}
		return okResponse({
			regionId: r.regionId,
			changedAt: r.changedAt,
			serverTime
		});
	})(req, ctx);
}));
// lib/game/regionEvents.ts
/**
* Regional_Event templates and pure logic (Req 23). Events recur on a fixed
* cycle anchored at EVENT_EPOCH_MS, so the start and end of the event window
* containing a Server_Time depend only on the template and that time (23.1).
* All times are whole seconds in ms.
*/
var EVENT_EPOCH_MS = 17e11;
var HOUR = 36e5;
var EVENT_TEMPLATES = [{
	id: "builders_rush",
	name: "Builders' Rush",
	periodMs: 24 * HOUR,
	durationMs: 6 * HOUR,
	points: {
		placeBuilding: 10,
		upgradeBuilding: 15,
		expandPlot: 25
	},
	tiers: [
		{
			maxRank: 1,
			simoleons: 1e3
		},
		{
			maxRank: 3,
			simoleons: 500
		},
		{
			maxRank: 10,
			simoleons: 200
		}
	],
	participation: 50
}, {
	id: "production_sprint",
	name: "Production Sprint",
	periodMs: 12 * HOUR,
	durationMs: 3 * HOUR,
	points: {
		startProductionJob: 5,
		startFactoryJob: 8,
		startCraftJob: 8,
		collectBuildingOutput: 3
	},
	tiers: [
		{
			maxRank: 1,
			simoleons: 600
		},
		{
			maxRank: 3,
			simoleons: 300
		},
		{
			maxRank: 10,
			simoleons: 120
		}
	],
	participation: 30
}];
function getTemplate(id) {
	return EVENT_TEMPLATES.find((t) => t.id === id);
}
/**
* The most recent event window of `template` that has started at `serverTime`
* (it may already have ended). Deterministic: same inputs, same output.
*/
function eventWindow(template, serverTime) {
	const t = Math.floor(serverTime / 1e3) * 1e3;
	const startsAt = EVENT_EPOCH_MS + Math.floor((t - EVENT_EPOCH_MS) / template.periodMs) * template.periodMs;
	return {
		startsAt,
		endsAt: startsAt + template.durationMs
	};
}
/** The window containing `serverTime`, or null when the template is between windows. */
function activeWindow(template, serverTime) {
	const w = eventWindow(template, serverTime);
	return serverTime >= w.startsAt && serverTime < w.endsAt ? w : null;
}
/** Points the template awards for an Action kind (0 when it does not qualify). */
function pointsFor(template, actionKind) {
	const p = Object.prototype.hasOwnProperty.call(template.points, actionKind) ? template.points[actionKind] : 0;
	return Number.isFinite(p) && p > 0 ? p : 0;
}
/**
* Adds an Action's points to a participant's score. An Action at or after
* `endsAt` (or before `startsAt`), or one that earns no points, leaves the
* scores unchanged (Req 23.7). Returns the same object in that case.
*/
function addScore(scores, template, window, accountId, actionKind, actionTime) {
	if (actionTime < window.startsAt || actionTime >= window.endsAt) return scores;
	const pts = pointsFor(template, actionKind);
	if (pts === 0) return scores;
	const prev = scores[accountId]?.points ?? 0;
	return {
		...scores,
		[accountId]: {
			points: prev + pts,
			reachedAt: actionTime
		}
	};
}
/** Ranks participants with score > 0 by the Req 21.5 rule; zero scores are excluded (Req 23.4). */
function rankScores(scores) {
	return rankEntries(Object.entries(scores).filter(([, s]) => s.points > 0).map(([accountId, s]) => ({
		accountId,
		value: s.points,
		reachedAt: s.reachedAt
	})));
}
/** Simoleons for a rank under the template's tiers. */
function rewardForRank(template, rank) {
	for (const tier of template.tiers) if (rank <= tier.maxRank) return tier.simoleons;
	return template.participation;
}
/**
* Rewards owed by an ended event: one entry per ranked participant that is not
* already in `alreadyRewarded` (Req 23.3, 23.4, 23.6).
*/
function planRewards(template, scores, alreadyRewarded) {
	const done = new Set(alreadyRewarded);
	return rankScores(scores).filter((e) => !done.has(e.accountId)).map((e) => ({
		accountId: e.accountId,
		rank: e.rank,
		simoleons: rewardForRank(template, e.rank)
	})).filter((r) => r.simoleons > 0);
}
// lib/server/regionEvents.ts
var regionEvents_exports = /* @__PURE__ */ __exportAll({
	recordEventAction: () => recordEventAction,
	settleDueEvents: () => settleDueEvents
});
var TABLE$1 = "event";
async function allEvents(r = getRedis()) {
	return tableAll(TABLE$1, r);
}
async function saveEvent(e, r) {
	await docSet(TABLE$1, e.id, e, r);
}
/** Creates the region's active event windows lazily (Req 23.1, 23.2). */
async function ensureActiveEvents(_db, regionId, now) {
	const r = getRedis();
	const existing = await allEvents(r);
	for (const t of EVENT_TEMPLATES) {
		const win = activeWindow(t, now);
		if (!win) continue;
		if (existing.some((e) => e.templateId === t.id && e.regionId === regionId && e.startsAt === win.startsAt && !e.settled)) continue;
		await saveEvent({
			id: `${regionId}:${t.id}:${win.startsAt}`,
			regionId,
			templateId: t.id,
			startsAt: win.startsAt,
			endsAt: win.endsAt,
			scores: {},
			rewarded: [],
			settled: false
		}, r);
	}
}
/** Scores one Action against every active event of the region (Req 23.7). Runs inside the Action commit. */
async function recordEventAction(_db, accountId, regionId, actionKind, now = Date.now()) {
	if (!EVENT_TEMPLATES.some((t) => t.points[actionKind] > 0)) return;
	const r = getRedis();
	const events = (await allEvents(r)).filter((e) => e.regionId === regionId && !e.settled && e.startsAt <= now && e.endsAt > now);
	for (const e of events) {
		const t = getTemplate(e.templateId);
		if (!t) continue;
		if ((t.points[actionKind] ?? 0) <= 0) continue;
		e.scores = addScore(e.scores, t, {
			startsAt: e.startsAt,
			endsAt: e.endsAt
		}, accountId, actionKind, now);
		await saveEvent(e, r);
	}
}
/** Settles due events: ranks scores, grants tier rewards once per account (Req 23.3-23.6). */
async function settleDueEvents(now = Date.now(), filter = {}) {
	const r = getRedis();
	const due = (await allEvents(r)).filter((e) => !e.settled && e.endsAt <= now && (!filter.regionId || e.regionId === filter.regionId));
	let settled = 0;
	for (const e of due) {
		const t = getTemplate(e.templateId);
		if (!t) {
			e.settled = true;
			await saveEvent(e, r);
			continue;
		}
		const plan = planRewards(t, e.scores, e.rewarded);
		for (const reward of plan) {
			if (e.rewarded.includes(reward.accountId)) continue;
			const loaded = await loadCity(reward.accountId, { redis: r });
			if (!loaded.ok) continue;
			const before = loaded.city.state;
			const after = {
				...before,
				simoleons: Math.min(CURRENCY.cap, before.simoleons + reward.simoleons)
			};
			if ((await commitCity(reward.accountId, after, loaded.city.version, {
				redis: r,
				extra: async (txn) => {
					await writeLedger(txn, reward.accountId, loaded.city.id, before, after, `event_reward:${e.templateId}`, now);
					await writeAudit(txn, reward.accountId, "event_reward", {
						eventId: e.id,
						simoleons: reward.simoleons
					}, now);
				}
			})).ok) e.rewarded.push(reward.accountId);
		}
		e.settled = true;
		await saveEvent(e, r);
		settled++;
	}
	return settled;
}
/** Active events of the Account's Region (creates them lazily, settles due ones first). */
async function listActiveEvents(accountId, now = Date.now()) {
	const r = getRedis();
	const regionId = (await allCityMeta(r)).find((m) => m.accountId === accountId)?.regionId ?? null;
	if (!regionId) return {
		ok: false,
		error: ERROR_CODES.notFound,
		fields: { region: "no_region" }
	};
	await settleDueEvents(now, { regionId });
	await ensureActiveEvents(r, regionId, now);
	const events = [];
	for (const row of (await allEvents(r)).filter((e) => e.regionId === regionId && !e.settled && e.startsAt <= now && e.endsAt > now).sort((a, b) => a.endsAt - b.endsAt)) {
		const t = getTemplate(row.templateId);
		if (!t) continue;
		const ranked = rankScores(row.scores);
		const own = ranked.find((e2) => e2.accountId === accountId);
		events.push({
			id: row.id,
			templateId: row.templateId,
			name: t.name,
			startsAt: row.startsAt,
			endsAt: row.endsAt,
			remainingSeconds: Math.max(0, Math.ceil((row.endsAt - now) / 1e3)),
			ownScore: row.scores[accountId]?.points ?? 0,
			ownRank: own?.rank ?? null,
			top: ranked.slice(0, 10).map((e2) => ({
				rank: e2.rank,
				accountId: e2.accountId,
				score: e2.value
			}))
		});
	}
	return {
		ok: true,
		events,
		serverTime: now
	};
}
// app/api/region/events/route.ts
var route_exports$20 = /* @__PURE__ */ __exportAll({
	GET: () => GET$10,
	dynamic: () => dynamic$20,
	runtime: () => runtime$20
});
var runtime$20 = "nodejs";
var dynamic$20 = "force-dynamic";
/** GET /api/region/events: active Regional_Events with countdown, own score and top 10 (Req 23.5). */
var GET$10 = withDatabaseGuard(withAuth(async (_req, ctx) => {
	const r = await listActiveEvents(ctx.accountId);
	if (!r.ok) {
		logRejection(ctx.requestId, ctx.accountId, r.error);
		return errorResponse(404, r.error, r.fields);
	}
	return okResponse({
		events: r.events,
		serverTime: r.serverTime
	}, { headers: { "Cache-Control": "no-store" } });
}));
// app/api/region/links/route.ts
var route_exports$19 = /* @__PURE__ */ __exportAll({
	GET: () => GET$9,
	POST: () => POST$12,
	dynamic: () => dynamic$19,
	runtime: () => runtime$19
});
var runtime$19 = "nodejs";
var dynamic$19 = "force-dynamic";
var PostSchema$1 = z.object({
	targetCityId: z.uuid(),
	kind: z.enum(LINK_KINDS).nullable()
}).strict();
var statusFor = (error) => error === ERROR_CODES.notFound ? 404 : error === ERROR_CODES.versionConflict ? 409 : error === ERROR_CODES.insufficientFunds ? 402 : 400;
/** GET /api/region/links: every link in the caller's Region plus costs and free slots. */
var GET$9 = withDatabaseGuard(withAuth(async (_req, ctx) => {
	const r = await listRegionLinks(ctx.accountId);
	if (!r.ok) return errorResponse(statusFor(r.error), r.error);
	const { ok: _ok, ...links } = r;
	return okResponse({ links }, { headers: { "Cache-Control": "no-store" } });
}));
/** POST /api/region/links: `{targetCityId, kind}` builds (or upgrades) a link; `kind: null` removes it. */
var POST$12 = withDatabaseGuard(withAuth(async (req, ctx) => {
	if (!checkCsrf(req)) {
		logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin);
		return errorResponse(403, ERROR_CODES.forbiddenOrigin);
	}
	return withValidation(PostSchema$1, async (_req, body) => {
		const r = body.kind === null ? await removeLink(ctx.accountId, body.targetCityId) : await buildLink(ctx.accountId, body.targetCityId, body.kind);
		if (!r.ok) {
			logRejection(ctx.requestId, ctx.accountId, r.error);
			return errorResponse(statusFor(r.error), r.error, r.fields);
		}
		return okResponse("cost" in r ? { cost: r.cost } : { removed: r.removed });
	})(req, ctx);
}));
// lib/game/projects.ts
function remainingQuantity(p, itemId) {
	return Math.max(0, (p.required[itemId] ?? 0) - (p.contributed[itemId] ?? 0));
}
function isProjectComplete(p) {
	const ids = Object.keys(p.required);
	return ids.length > 0 && ids.every((id) => (p.contributed[id] ?? 0) >= p.required[id]);
}
/**
* Applies one contribution. The accepted quantity is clamped to the remaining
* required quantity (Req 22.3). A rejected contribution returns no project, so
* callers leave the Inventory and project unchanged (Req 22.4).
*/
function applyContribution(project, accountId, itemId, quantity, held, active = true) {
	if (!active) return {
		ok: false,
		error: "project_inactive"
	};
	if (!Number.isInteger(quantity) || quantity < 1) return {
		ok: false,
		error: "invalid_quantity"
	};
	if (!Object.prototype.hasOwnProperty.call(project.required, itemId)) return {
		ok: false,
		error: "item_not_required"
	};
	if (!(held >= quantity)) return {
		ok: false,
		error: "insufficient_input"
	};
	const accepted = Math.min(quantity, remainingQuantity(project, itemId));
	if (accepted <= 0) return {
		ok: false,
		error: "invalid_quantity"
	};
	const mine = project.contributors[accountId] ?? {};
	return {
		ok: true,
		accepted,
		project: {
			required: project.required,
			contributed: {
				...project.contributed,
				[itemId]: (project.contributed[itemId] ?? 0) + accepted
			},
			contributors: {
				...project.contributors,
				[accountId]: {
					...mine,
					[itemId]: (mine[itemId] ?? 0) + accepted
				}
			}
		}
	};
}
var contributorTotal = (items) => Object.values(items).reduce((n, q) => n + q, 0);
/**
* Reward per contributor: floor(simoleons * share) where share is the
* contributor's part of the total contributed quantity, never below the
* minimum reward (Req 22.5).
*/
function computeRewards(contributors, reward) {
	const totals = Object.entries(contributors).map(([id, items]) => [id, contributorTotal(items)]);
	const sum = totals.reduce((n, [, q]) => n + q, 0);
	const out = {};
	for (const [id, q] of totals) {
		const share = sum > 0 ? Math.floor(reward.simoleons * q / sum) : 0;
		out[id] = Math.max(reward.minimum, share);
	}
	return out;
}
// lib/server/projects.ts
var projects_exports = /* @__PURE__ */ __exportAll({ settleDueProjects: () => settleDueProjects });
var fail$2 = (error, fields) => ({
	ok: false,
	error,
	fields
});
var TABLE = "project";
function toProject(d, now) {
	return {
		id: d.id,
		regionId: d.regionId,
		required: d.required,
		contributed: d.contributed,
		contributors: d.contributors,
		reward: d.reward,
		status: d.status,
		deadline: d.deadline,
		remainingSeconds: d.status === "active" ? Math.max(0, Math.ceil((d.deadline - now) / 1e3)) : 0
	};
}
var progressOf = (p) => ({
	required: p.required,
	contributed: p.contributed,
	contributors: p.contributors
});
async function saveProject(d, r) {
	d.rev += 1;
	await docSet(TABLE, d.id, d, r);
}
async function setStatus(d, status, now, r) {
	d.status = status;
	await saveProject(d, r);
	await writeAudit(r, null, `region_project_${status}`, { projectId: d.id }, now);
}
async function allProjects(r = getRedis()) {
	return tableAll(TABLE, r);
}
/** Pays rewards to every contributor in proportion to their share (Req 22.4). */
async function payRewards(project, now) {
	const r = getRedis();
	const rewards = computeRewards(project.contributors, project.reward);
	const metas = await allCityMeta(r);
	for (const [accountId, amount] of Object.entries(rewards)) {
		if (!metas.find((m) => m.accountId === accountId)) continue;
		for (let attempt = 0; attempt < 3; attempt++) {
			const loaded = await loadCity(accountId, { redis: r });
			if (!loaded.ok) break;
			const next = {
				...loaded.city.state,
				simoleons: Math.min(CURRENCY.cap, loaded.city.state.simoleons + amount)
			};
			const committed = await commitCity(accountId, next, loaded.city.version, {
				redis: r,
				extra: async (txn) => {
					await writeLedger(txn, accountId, loaded.city.id, loaded.city.state, next, "region_project_reward", now);
				}
			});
			if (committed.ok) break;
			if (committed.error !== ERROR_CODES.versionConflict) break;
		}
	}
	await writeAudit(r, null, "region_project_completed", {
		projectId: project.id,
		rewards
	}, now);
	return rewards;
}
/** Marks a due, incomplete project failed and queues each contributor's items for return (Req 22.6). */
async function failProject(project, now) {
	const r = getRedis();
	const doc = await docGet(TABLE, project.id, r);
	if (!doc || doc.status !== "active") return;
	for (const [accountId, items] of Object.entries(project.contributors)) for (let attempt = 0; attempt < 3; attempt++) {
		const loaded = await loadCity(accountId, { redis: r });
		if (!loaded.ok) break;
		const queue = { ...loaded.city.state.tradeReturnQueue ?? {} };
		for (const [itemId, qty] of Object.entries(items)) queue[itemId] = (queue[itemId] ?? 0) + qty;
		const next = {
			...loaded.city.state,
			tradeReturnQueue: queue
		};
		const committed = await commitCity(accountId, next, loaded.city.version, {
			redis: r,
			extra: async (txn) => {
				await writeLedger(txn, accountId, loaded.city.id, loaded.city.state, next, "region_project_return", now);
			}
		});
		if (committed.ok || committed.error !== ERROR_CODES.versionConflict) break;
	}
	await setStatus(doc, "failed", now, r);
}
/** Fails every active project past its deadline. Returns the number failed. */
async function settleDueProjects(now = Date.now(), filter = {}) {
	const r = getRedis();
	let n = 0;
	for (const doc of await allProjects(r)) {
		if (doc.status !== "active" || doc.deadline > now) continue;
		if (filter.regionId && doc.regionId !== filter.regionId) continue;
		await failProject(toProject(doc, now), now);
		n++;
	}
	return n;
}
async function listProjects(accountId, now = Date.now()) {
	const r = getRedis();
	const meta = await cityMeta(accountId, r);
	if (!meta?.regionId) return fail$2(ERROR_CODES.notFound);
	await settleDueProjects(now, { regionId: meta.regionId });
	return {
		ok: true,
		projects: (await allProjects(r)).filter((p) => p.regionId === meta.regionId).sort((a, b) => a.deadline - b.deadline).map((p) => toProject(p, now)),
		serverTime: now
	};
}
/** Contributes items to a project; completes and pays rewards atomically when finished (Req 22.2-22.5). */
async function contribute(input) {
	const now = (input.clock ?? Date.now)();
	const { accountId, projectId, itemId, quantity } = input;
	const r = getRedis();
	for (let attempt = 0; attempt < 4; attempt++) {
		const doc = await docGet(TABLE, projectId, r);
		if (!doc) return fail$2(ERROR_CODES.notFound);
		const project = toProject(doc, now);
		const loaded = await loadCity(accountId, { redis: r });
		if (!loaded.ok) return fail$2(ERROR_CODES.notFound);
		if ((await cityMeta(accountId, r))?.regionId !== project.regionId) return fail$2(ERROR_CODES.notFound);
		if (project.status === "active" && project.deadline <= now) {
			await failProject(project, now);
			return fail$2(ERROR_CODES.invalidRequest, { project: "not_active" });
		}
		const city = settle(loaded.city.state, now).state;
		const held = isStorableId(itemId) ? city.inventory[itemId] ?? 0 : 0;
		const applied = applyContribution(progressOf(project), accountId, itemId, quantity, held, project.status === "active");
		if (!applied.ok) switch (applied.error) {
			case "insufficient_input": return fail$2(ERROR_CODES.insufficientInput, { quantity: "insufficient" });
			case "project_inactive": return fail$2(ERROR_CODES.invalidRequest, { project: "not_active" });
			case "item_not_required": return fail$2(ERROR_CODES.invalidRequest, { itemId: "not_required" });
			default: return fail$2(ERROR_CODES.invalidRequest, { quantity: "invalid" });
		}
		const nextCity = {
			...city,
			inventory: {
				...city.inventory,
				[itemId]: held - applied.accepted
			}
		};
		const completed = isProjectComplete(applied.project);
		const nextDoc = {
			...doc,
			contributed: { ...applied.project.contributed },
			contributors: { ...applied.project.contributors },
			status: completed ? "completed" : doc.status
		};
		let finalState = nextCity;
		let version = loaded.city.version + 1;
		const committed = await commitCity(accountId, nextCity, loaded.city.version, {
			redis: r,
			lastSettledAt: new Date(now),
			extra: async (txn) => {
				await writeLedger(txn, accountId, loaded.city.id, loaded.city.state, nextCity, "region_project_contribute", now);
				await docSet(TABLE, projectId, nextDoc, r);
				await writeAudit(txn, accountId, "region_project_contribution", {
					projectId,
					itemId,
					requested: quantity,
					accepted: applied.accepted
				}, now);
			}
		});
		if (!committed.ok) {
			if (committed.error === ERROR_CODES.versionConflict) continue;
			return fail$2(committed.error);
		}
		finalState = committed.city.state;
		version = committed.city.version;
		const updatedProject = {
			...project,
			...applied.project,
			status: completed ? "completed" : project.status,
			remainingSeconds: completed ? 0 : project.remainingSeconds
		};
		if (completed) {
			await payRewards(updatedProject, now);
			const again = await loadCity(accountId, { redis: r });
			if (again.ok) {
				const reward = computeRewards(updatedProject.contributors, updatedProject.reward)[accountId] ?? 0;
				if (reward > 0) {
					const credited = {
						...again.city.state,
						simoleons: Math.min(CURRENCY.cap, again.city.state.simoleons + reward)
					};
					const c2 = await commitCity(accountId, credited, again.city.version, {
						redis: r,
						extra: async (txn) => {
							await writeLedger(txn, accountId, again.city.id, again.city.state, credited, "region_project_reward", now);
						}
					});
					if (c2.ok) {
						finalState = c2.city.state;
						version = c2.city.version;
					}
				}
			}
		}
		return {
			ok: true,
			accepted: applied.accepted,
			completed,
			project: updatedProject,
			city: finalState,
			cityVersion: version,
			serverTime: now
		};
	}
	return fail$2(ERROR_CODES.versionConflict);
}
// app/api/region/projects/[id]/contribute/route.ts
var route_exports$18 = /* @__PURE__ */ __exportAll({
	POST: () => POST$11,
	dynamic: () => dynamic$18,
	runtime: () => runtime$18
});
var runtime$18 = "nodejs";
var dynamic$18 = "force-dynamic";
var BodySchema = z.object({
	itemId: z.string().min(1).max(64),
	quantity: z.number()
}).strict();
/** POST /api/region/projects/:id/contribute: moves Inventory items into a project (Req 22.2-22.4). */
var POST$11 = withDatabaseGuard(withAuth(async (req, ctx) => {
	if (!checkCsrf(req)) {
		logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin);
		return errorResponse(403, ERROR_CODES.forbiddenOrigin);
	}
	const id = new URL(req.url).pathname.split("/").slice(-2)[0];
	if (!z.uuid().safeParse(id).success) return errorResponse(404, ERROR_CODES.notFound);
	return withValidation(BodySchema, async (_req, body) => {
		try {
			const r = await contribute({
				accountId: ctx.accountId,
				projectId: id,
				...body
			});
			if (!r.ok) {
				logRejection(ctx.requestId, ctx.accountId, r.error);
				return errorResponse(r.error === ERROR_CODES.notFound ? 404 : 400, r.error, r.fields);
			}
			return okResponse({
				accepted: r.accepted,
				completed: r.completed,
				project: r.project,
				city: r.city,
				cityVersion: r.cityVersion,
				serverTime: r.serverTime
			});
		} catch (err) {
			if (isDatabaseUnavailable(err)) throw err;
			logRejection(ctx.requestId, ctx.accountId, "project_not_applied");
			return errorResponse(503, ERROR_CODES.databaseUnavailable);
		}
	})(req, ctx);
}));
// app/api/region/projects/route.ts
var route_exports$17 = /* @__PURE__ */ __exportAll({
	GET: () => GET$8,
	dynamic: () => dynamic$17,
	runtime: () => runtime$17
});
var runtime$17 = "nodejs";
var dynamic$17 = "force-dynamic";
/** GET /api/region/projects: active Regional_Projects of the Account's Region (Req 22.7). */
var GET$8 = withDatabaseGuard(withAuth(async (_req, ctx) => {
	const r = await listProjects(ctx.accountId);
	if (!r.ok) {
		logRejection(ctx.requestId, ctx.accountId, r.error);
		return errorResponse(404, r.error, r.fields);
	}
	return okResponse({
		projects: r.projects,
		serverTime: r.serverTime
	}, { headers: { "Cache-Control": "no-store" } });
}));
// app/api/region/route.ts
var route_exports$16 = /* @__PURE__ */ __exportAll({
	GET: () => GET$7,
	dynamic: () => dynamic$16,
	runtime: () => runtime$16
});
var runtime$16 = "nodejs";
var dynamic$16 = "force-dynamic";
/** GET /api/region: the Region_Map of the Account's Region (Req 19.3). */
var GET$7 = withDatabaseGuard(withAuth(async (_req, ctx) => {
	const serverTime = Date.now();
	const r = await getRegionMap(ctx.accountId, serverTime);
	if (!r.ok) {
		logRejection(ctx.requestId, ctx.accountId, r.error);
		return errorResponse(404, r.error);
	}
	await convertLegacyTrade(ctx.accountId);
	return okResponse({
		region: r.region,
		serverTime
	}, { headers: { "Cache-Control": "no-store" } });
}));
// lib/game/seasons.ts
var DAY = 864e5;
var SEASON_EPOCH_MS = 17e11;
var SEASON_CONFIG = {
	lengthMs: 28 * DAY,
	points: {
		placeBuilding: 5,
		upgradeBuilding: 8,
		expandPlot: 12,
		collectTaxes: 1
	},
	tiers: [
		{
			threshold: 50,
			simoleons: 500
		},
		{
			threshold: 150,
			simoleons: 1500
		},
		{
			threshold: 400,
			simoleons: 4e3
		}
	]
};
/** Season number (0-based) containing `now`. */
function seasonAt(now, cfg = SEASON_CONFIG) {
	return Math.floor((now - SEASON_EPOCH_MS) / cfg.lengthMs);
}
function seasonEnd(season, cfg = SEASON_CONFIG) {
	return SEASON_EPOCH_MS + (season + 1) * cfg.lengthMs;
}
/** Req 27.10: every reached, unclaimed tier index, ascending (includes all tiers crossed at once). */
function claimableTiers(p, cfg = SEASON_CONFIG) {
	const out = [];
	cfg.tiers.forEach((t, i) => {
		if (p.progress >= t.threshold && !p.claimed.includes(i)) out.push(i);
	});
	return out;
}
/** Req 27.10, 27.11: grants a reached tier once; otherwise rejects with a reason and no reward. */
function claimTier(p, tier, cfg = SEASON_CONFIG) {
	const t = cfg.tiers[tier];
	if (!t) return {
		ok: false,
		error: "unknown_tier"
	};
	if (p.claimed.includes(tier)) return {
		ok: false,
		error: "tier_already_claimed"
	};
	if (p.progress < t.threshold) return {
		ok: false,
		error: "tier_not_reached"
	};
	return {
		ok: true,
		progress: {
			...p,
			claimed: [...p.claimed, tier]
		},
		simoleons: t.simoleons
	};
}
// lib/server/seasons.ts
var seasons_exports = /* @__PURE__ */ __exportAll({ recordSeasonAction: () => recordSeasonAction });
var fail$1 = (error, fields) => ({
	ok: false,
	error,
	fields
});
var seasonDocKey = (season, accountId) => `season:${season}:${accountId}`;
async function readRow(r, season, accountId) {
	return await docGet("season", seasonDocKey(season, accountId), r) ?? {
		progress: 0,
		claimed: [],
		forfeited: [],
		forfeitedAt: null
	};
}
async function writeRow(r, season, accountId, row) {
	await docSet("season", seasonDocKey(season, accountId), row, r);
}
function toProgress(season, row) {
	return {
		season,
		progress: row.progress,
		claimed: row.claimed
	};
}
/** Adds the Config progress for a qualifying Action to the current Season (Req 27.9). */
async function recordSeasonAction(db, accountId, actionKind, now = Date.now()) {
	const pts = SEASON_CONFIG.points[actionKind];
	if (!(pts > 0)) return;
	const r = getRedis();
	const season = seasonAt(now);
	const row = await readRow(r, season, accountId);
	row.progress += pts;
	await writeRow(r, season, accountId, row);
}
async function getSeason(accountId, now = Date.now()) {
	const season = seasonAt(now);
	const p = toProgress(season, await readRow(getRedis(), season, accountId));
	const open = new Set(claimableTiers(p));
	const endsAt = seasonEnd(season);
	return {
		season,
		endsAt,
		remainingSeconds: Math.max(0, Math.ceil((endsAt - now) / 1e3)),
		progress: p.progress,
		tiers: SEASON_CONFIG.tiers.map((t, i) => ({
			index: i,
			threshold: t.threshold,
			simoleons: t.simoleons,
			claimable: open.has(i),
			claimed: p.claimed.includes(i)
		})),
		serverTime: now
	};
}
/** Req 27.10, 27.11: grants a reached tier of the current Season once. */
async function claimSeasonTier(accountId, tier, now = Date.now()) {
	const r = getRedis();
	const loaded = await loadCity(accountId, { redis: r });
	if (!loaded.ok) return fail$1(ERROR_CODES.notFound);
	const season = seasonAt(now);
	const row = await readRow(r, season, accountId);
	const res = claimTier(toProgress(season, row), tier);
	if (!res.ok) return fail$1(res.error === "unknown_tier" ? ERROR_CODES.notFound : ERROR_CODES.invalidRequest, { reason: res.error });
	const before = loaded.city.state;
	const after = {
		...before,
		simoleons: Math.min(CURRENCY.cap, before.simoleons + res.simoleons)
	};
	row.claimed = [...res.progress.claimed];
	if (!(await commitCity(accountId, after, loaded.city.version, {
		redis: r,
		extra: async (txn) => {
			await writeRow(r, season, accountId, row);
			await writeLedger(txn, accountId, loaded.city.id, before, after, "season_reward", now);
			await writeAudit(txn, accountId, "season_reward", {
				season,
				tier,
				simoleons: res.simoleons
			}, now);
		}
	})).ok) return fail$1(ERROR_CODES.versionConflict);
	return {
		ok: true,
		simoleons: res.simoleons
	};
}
// app/api/seasons/claim/route.ts
var route_exports$15 = /* @__PURE__ */ __exportAll({
	POST: () => POST$10,
	dynamic: () => dynamic$15,
	runtime: () => runtime$15
});
var runtime$15 = "nodejs";
var dynamic$15 = "force-dynamic";
var ClaimSchema = z.object({ tier: z.number().int().min(0).max(1e3) }).strict();
/** POST /api/seasons/claim: claims a reached tier reward once (Req 27.10, 27.11). */
var POST$10 = withDatabaseGuard(withAuth(async (req, ctx) => {
	if (!checkCsrf(req)) {
		logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin);
		return errorResponse(403, ERROR_CODES.forbiddenOrigin);
	}
	return withValidation(ClaimSchema, async (_req, body) => {
		const r = await claimSeasonTier(ctx.accountId, body.tier);
		if (!r.ok) return competitionFailureResponse(ctx, r);
		return okResponse({ simoleons: r.simoleons });
	})(req, ctx);
}));
// app/api/seasons/route.ts
var route_exports$14 = /* @__PURE__ */ __exportAll({
	GET: () => GET$6,
	dynamic: () => dynamic$14,
	runtime: () => runtime$14
});
var runtime$14 = "nodejs";
var dynamic$14 = "force-dynamic";
/** GET /api/seasons: current Season, own progress and tier states (Req 27.9, 27.10). */
var GET$6 = withDatabaseGuard(withAuth(async (_req, ctx) => {
	return okResponse({ season: await getSeason(ctx.accountId) }, { headers: { "Cache-Control": "no-store" } });
}));
// lib/game/social.ts
var REACTION_KINDS = [
	"like",
	"wow",
	"love"
];
var isReactionKind = (v) => typeof v === "string" && REACTION_KINDS.includes(v);
/** Trims, collapses whitespace, strips control characters and clips to SHOWCASE_CAPTION_MAX characters. */
function cleanCaption(raw) {
	return raw.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
}
var emptyReactionCounts = () => ({
	like: 0,
	wow: 0,
	love: 0
});
// lib/server/social.ts
var fail = (error) => ({
	ok: false,
	error
});
var FOLLOWS_TABLE = "follows";
var REACTIONS_TABLE = "city_reactions";
var SHOWCASES_TABLE = "city_showcases";
var reactionId = (cityId, accountId) => `${cityId}:${accountId}`;
async function countsFor(cityId, r) {
	const all = await tableAll(REACTIONS_TABLE, r);
	const counts = emptyReactionCounts();
	for (const row of all) if (row.cityId === cityId && isReactionKind(row.kind)) counts[row.kind]++;
	return counts;
}
async function ownerOfCity(cityId, r) {
	return (await allCityMeta(r)).find((m) => m.id === cityId)?.accountId ?? null;
}
async function getCitySocial(cityId, viewerId) {
	const r = getRedis();
	const ownerId = await ownerOfCity(cityId, r);
	if (!ownerId) return fail(ERROR_CODES.notFound);
	const [reactions, own, follows, showcase] = await Promise.all([
		countsFor(cityId, r),
		docGet(REACTIONS_TABLE, reactionId(cityId, viewerId), r),
		tableAll(FOLLOWS_TABLE, r),
		docGet(SHOWCASES_TABLE, ownerId, r)
	]);
	return {
		ok: true,
		cityId,
		ownerId,
		reactions,
		ownReaction: own && isReactionKind(own.kind) ? own.kind : null,
		following: follows.some((f) => f.follower === viewerId && f.followee === ownerId),
		followers: follows.filter((f) => f.followee === ownerId).length,
		showcased: showcase !== void 0
	};
}
/** Follow or unfollow a mayor. Idempotent. */
async function setFollow(accountId, targetId, follow) {
	if (accountId === targetId) return fail(ERROR_CODES.invalidRequest);
	const r = getRedis();
	if (!await getAccount(targetId, r)) return fail(ERROR_CODES.notFound);
	const id = `${accountId}:${targetId}`;
	const follows = await tableAll(FOLLOWS_TABLE, r);
	const existing = follows.find((f) => f.id === id);
	if (!follow) {
		if (existing) await r.hDel(`tbl:${FOLLOWS_TABLE}`, [id]);
		return {
			ok: true,
			following: false
		};
	}
	if (!existing) {
		if (follows.filter((f) => f.follower === accountId).length >= 100) return fail(ERROR_CODES.limitExceeded);
		await docSet(FOLLOWS_TABLE, id, {
			id,
			follower: accountId,
			followee: targetId
		}, r);
	}
	return {
		ok: true,
		following: true
	};
}
async function listFollowing(accountId) {
	const r = getRedis();
	const follows = await tableAll(FOLLOWS_TABLE, r);
	const metas = await allCityMeta(r);
	const out = [];
	for (const f of follows.filter((x) => x.follower === accountId)) {
		const account = await getAccount(f.followee, r);
		const meta = metas.find((m) => m.accountId === f.followee);
		out.push({
			accountId: f.followee,
			username: account?.username ?? f.followee,
			cityId: meta?.id ?? null,
			level: meta?.level ?? 1,
			population: meta?.population ?? 0
		});
	}
	return out.sort((a, b) => a.username.localeCompare(b.username));
}
/** Set (or with `kind` null, remove) the caller's one reaction to a city. */
async function setReaction(accountId, cityId, kind) {
	const r = getRedis();
	const ownerId = await ownerOfCity(cityId, r);
	if (!ownerId) return fail(ERROR_CODES.notFound);
	if (ownerId === accountId) return fail(ERROR_CODES.invalidRequest);
	const id = reactionId(cityId, accountId);
	if (kind === null) await r.del(`doc:${REACTIONS_TABLE}:${id}`);
	else await docSet(REACTIONS_TABLE, id, {
		id,
		cityId,
		accountId,
		kind
	}, r);
	return {
		ok: true,
		reactions: await countsFor(cityId, r),
		ownReaction: kind
	};
}
async function setShowcase(accountId, publish, caption) {
	const r = getRedis();
	if (!await cityMeta(accountId, r)) return fail(ERROR_CODES.notFound);
	if (!publish) {
		await r.del(`doc:${SHOWCASES_TABLE}:${accountId}`);
		return {
			ok: true,
			published: false
		};
	}
	await docSet(SHOWCASES_TABLE, accountId, {
		accountId,
		caption: cleanCaption(caption),
		publishedAt: Date.now()
	}, r);
	return {
		ok: true,
		published: true
	};
}
/** Published showcases, most-reacted first. `scope` "region" is a no-op (single region). */
async function listShowcases(accountId, _scope) {
	const r = getRedis();
	const showcases = await tableAll(SHOWCASES_TABLE, r);
	const metas = await allCityMeta(r);
	const reactions = await tableAll(REACTIONS_TABLE, r);
	const entries = [];
	for (const s of showcases) {
		const meta = metas.find((m) => m.accountId === s.accountId);
		if (!meta) continue;
		const account = await getAccount(s.accountId, r);
		entries.push({
			accountId: s.accountId,
			cityId: meta.id,
			ownerName: account?.username ?? s.accountId,
			caption: s.caption,
			level: meta.level,
			population: meta.population,
			reactions: reactions.filter((x) => x.cityId === meta.id).length,
			publishedAt: s.publishedAt
		});
	}
	return entries.sort((a, b) => b.reactions - a.reactions || b.publishedAt - a.publishedAt).slice(0, 50);
}
// app/api/social/city/[cityId]/route.ts
var route_exports$13 = /* @__PURE__ */ __exportAll({
	GET: () => GET$5,
	dynamic: () => dynamic$13,
	runtime: () => runtime$13
});
var runtime$13 = "nodejs";
var dynamic$13 = "force-dynamic";
/** GET /api/social/city/:cityId: reaction counts, the caller's reaction and follow state for one city. */
var GET$5 = withDatabaseGuard(withAuth(async (_req, ctx, route) => {
	const { cityId } = await route.params;
	if (!z.uuid().safeParse(cityId).success) return errorResponse(400, ERROR_CODES.invalidRequest, { cityId: "invalid" });
	const r = await getCitySocial(cityId, ctx.accountId);
	if (!r.ok) {
		logRejection(ctx.requestId, ctx.accountId, r.error);
		return errorResponse(404, r.error);
	}
	const { ok: _ok, ...social } = r;
	return okResponse({ social }, { headers: { "Cache-Control": "no-store" } });
}));
// app/api/social/follow/route.ts
var route_exports$12 = /* @__PURE__ */ __exportAll({
	POST: () => POST$9,
	dynamic: () => dynamic$12,
	runtime: () => runtime$12
});
var runtime$12 = "nodejs";
var dynamic$12 = "force-dynamic";
var Schema$7 = z.object({
	accountId: z.uuid(),
	follow: z.boolean()
}).strict();
/** POST /api/social/follow: `{accountId, follow}` follows or unfollows a mayor. */
var POST$9 = withDatabaseGuard(withAuth(async (req, ctx) => {
	if (!checkCsrf(req)) {
		logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin);
		return errorResponse(403, ERROR_CODES.forbiddenOrigin);
	}
	return withValidation(Schema$7, async (_req, body) => {
		const r = await setFollow(ctx.accountId, body.accountId, body.follow);
		if (!r.ok) {
			logRejection(ctx.requestId, ctx.accountId, r.error);
			return errorResponse(r.error === ERROR_CODES.notFound ? 404 : 400, r.error);
		}
		return okResponse({ following: r.following });
	})(req, ctx);
}));
// app/api/social/following/route.ts
var route_exports$11 = /* @__PURE__ */ __exportAll({
	GET: () => GET$4,
	dynamic: () => dynamic$11,
	runtime: () => runtime$11
});
var runtime$11 = "nodejs";
var dynamic$11 = "force-dynamic";
/** GET /api/social/following: the mayors the caller follows, with their current level and population. */
var GET$4 = withDatabaseGuard(withAuth(async (_req, ctx) => {
	return okResponse({ following: await listFollowing(ctx.accountId) }, { headers: { "Cache-Control": "no-store" } });
}));
// app/api/social/react/route.ts
var route_exports$10 = /* @__PURE__ */ __exportAll({
	POST: () => POST$8,
	dynamic: () => dynamic$10,
	runtime: () => runtime$10
});
var runtime$10 = "nodejs";
var dynamic$10 = "force-dynamic";
var Schema$6 = z.object({
	cityId: z.uuid(),
	kind: z.enum(REACTION_KINDS).nullable()
}).strict();
/** POST /api/social/react: `{cityId, kind}` sets the caller's reaction to a city; `kind: null` removes it. */
var POST$8 = withDatabaseGuard(withAuth(async (req, ctx) => {
	if (!checkCsrf(req)) {
		logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin);
		return errorResponse(403, ERROR_CODES.forbiddenOrigin);
	}
	return withValidation(Schema$6, async (_req, body) => {
		const r = await setReaction(ctx.accountId, body.cityId, body.kind);
		if (!r.ok) {
			logRejection(ctx.requestId, ctx.accountId, r.error);
			return errorResponse(r.error === ERROR_CODES.notFound ? 404 : 400, r.error);
		}
		return okResponse({
			reactions: r.reactions,
			ownReaction: r.ownReaction
		});
	})(req, ctx);
}));
// app/api/social/showcase/route.ts
var route_exports$9 = /* @__PURE__ */ __exportAll({
	GET: () => GET$3,
	POST: () => POST$7,
	dynamic: () => dynamic$9,
	runtime: () => runtime$9
});
var runtime$9 = "nodejs";
var dynamic$9 = "force-dynamic";
var PostSchema = z.object({
	publish: z.boolean(),
	caption: z.string().max(320).optional()
}).strict();
/** GET /api/social/showcase?scope=region|all: published city showcases, most-reacted first. */
var GET$3 = withDatabaseGuard(withAuth(async (req, ctx) => {
	const raw = new URL(req.url).searchParams.get("scope") ?? "region";
	if (raw !== "region" && raw !== "all") return errorResponse(400, ERROR_CODES.invalidRequest, { scope: "invalid" });
	return okResponse({ showcases: await listShowcases(ctx.accountId, raw) }, { headers: { "Cache-Control": "no-store" } });
}));
/** POST /api/social/showcase: `{publish, caption?}` publishes (or removes) the caller's own showcase. */
var POST$7 = withDatabaseGuard(withAuth(async (req, ctx) => {
	if (!checkCsrf(req)) {
		logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin);
		return errorResponse(403, ERROR_CODES.forbiddenOrigin);
	}
	return withValidation(PostSchema, async (_req, body) => {
		const r = await setShowcase(ctx.accountId, body.publish, body.caption ?? "");
		if (!r.ok) {
			logRejection(ctx.requestId, ctx.accountId, r.error);
			return errorResponse(r.error === ERROR_CODES.notFound ? 404 : 400, r.error);
		}
		return okResponse({ published: r.published });
	})(req, ctx);
}));
// app/api/store/exchange/route.ts
var route_exports$8 = /* @__PURE__ */ __exportAll({
	POST: () => POST$6,
	dynamic: () => dynamic$8,
	runtime: () => runtime$8
});
var runtime$8 = "nodejs";
var dynamic$8 = "force-dynamic";
/** POST /api/store/exchange: Regional_Currency to Simoleons within the daily limit (Req 17.8). */
var POST$6 = storePost(z.object({
	...mutationFields,
	regionId: z.enum(ALL_REGION_DEFS.map((r) => r.id)),
	amount: z.number().int().min(1).max(1e6)
}).strict(), "regional_exchange", (base, b) => exchangeCurrency({
	...base,
	regionId: b.regionId,
	amount: b.amount
}));
// app/api/store/keys/route.ts
var route_exports$7 = /* @__PURE__ */ __exportAll({
	POST: () => POST$5,
	dynamic: () => dynamic$7,
	runtime: () => runtime$7
});
var runtime$7 = "nodejs";
var dynamic$7 = "force-dynamic";
/** POST /api/store/keys: spends one key for a keyed reward; no key means no change (Req 16.2, 16.3). */
var POST$5 = storePost(z.object({
	...mutationFields,
	tier: z.enum(["golden_key", "platinum_key"])
}).strict(), "key_open", (base, b) => openKey({
	...base,
	tier: b.tier
}));
// app/api/store/land-expansion/route.ts
var route_exports$6 = /* @__PURE__ */ __exportAll({
	POST: () => POST$4,
	dynamic: () => dynamic$6,
	runtime: () => runtime$6
});
var runtime$6 = "nodejs";
var dynamic$6 = "force-dynamic";
/** POST /api/store/land-expansion: uses one Land_Expansion_Item on an adjacent locked Plot (Req 16.7, 16.8). */
var POST$4 = storePost(z.object({
	...mutationFields,
	plotId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/)
}).strict(), "land_expansion", (base, b) => expandLand({
	...base,
	plotId: b.plotId
}));
// app/api/store/purchase/route.ts
var route_exports$5 = /* @__PURE__ */ __exportAll({
	POST: () => POST$3,
	dynamic: () => dynamic$5,
	runtime: () => runtime$5
});
var runtime$5 = "nodejs";
var dynamic$5 = "force-dynamic";
/** POST /api/store/purchase: atomic, ledgered Simulated purchase (Req 17.3, 17.4). */
var POST$3 = storePost(z.object({
	...mutationFields,
	itemId: z.string().regex(/^[a-z0-9_]{1,64}$/)
}).strict(), "store_purchase", (base, b) => purchaseItem({
	...base,
	itemId: b.itemId
}));
// app/api/store/route.ts
var route_exports$4 = /* @__PURE__ */ __exportAll({
	GET: () => GET$2,
	dynamic: () => dynamic$4,
	runtime: () => runtime$4
});
var runtime$4 = "nodejs";
var dynamic$4 = "force-dynamic";
/** GET /api/store: catalogue, balances and exchange limits; all purchases are Simulated (Req 17.1, 17.2, 17.7). */
var GET$2 = storeGet((accountId) => getStore(accountId));
// app/api/store/storage-expansion/route.ts
var route_exports$3 = /* @__PURE__ */ __exportAll({
	POST: () => POST$2,
	dynamic: () => dynamic$3,
	runtime: () => runtime$3
});
var runtime$3 = "nodejs";
var dynamic$3 = "force-dynamic";
/** POST /api/store/storage-expansion: uses one Storage_Expansion_Item (Req 16.5, 16.6). */
var POST$2 = storePost(z.object({ ...mutationFields }).strict(), "storage_expansion", (base) => expandStorage(base));
// lib/server/vipClub.ts
/**
* VIP Club orchestration (Req 14.1, 14.4, 14.8, 14.9). Monthly points live in `city.vip`. They are awarded by
* `addEligiblePurchasePoints` inside the purchase transactions (`purchaseItem`, `purchaseMayorsPass`). A month
* rollover and a claim run inside `mutateStore`, so the City commit, the reward grant, the points reset and the
* ledger rows commit together. `rolloverVipMonth` is idempotent per month.
*/
var tierId = (i) => `tier_${i}`;
/** The panel view for `now` (Req 14.1, 14.9): monthly points, tier states, next tier and time remaining. */
function vipView(city, now) {
	const vip = currentVip(city, now);
	const next = nextVipTier(vip.monthlyPoints);
	const remaining = vipTimeRemaining(now);
	return {
		simulated: true,
		points: vip.monthlyPoints,
		monthKey: vip.monthKey,
		nextTier: next ? {
			id: tierId(next.tier),
			threshold: next.threshold,
			reward: next.reward,
			pointsNeeded: next.pointsNeeded
		} : null,
		timeRemaining: remaining,
		milestones: VIP_MONTHLY_TIERS.map((t, i) => {
			const claimed = vip.claimedThisMonth.includes(i);
			return {
				id: tierId(i),
				points: t.threshold,
				reward: t.reward,
				claimed,
				claimable: !claimed && vip.monthlyPoints >= t.threshold
			};
		})
	};
}
/** The Account's monthly VIP points, tier states, next tier and time remaining (Req 14.9). Read only. */
async function getVipClub(accountId, clock = Date.now) {
	const loaded = await loadCity(accountId, { redis: getRedis() });
	if (!loaded.ok) return storeFail(loaded.error);
	const now = clock();
	return {
		ok: true,
		replayed: false,
		body: {
			city: loaded.city.state,
			cityVersion: loaded.city.version,
			serverTime: now,
			vip: vipView(loaded.city.state, now)
		}
	};
}
/**
* Rolls over an ended month (delivering unclaimed reached tier rewards), then claims one tier of the current
* month once; a repeated claim is rejected and grants nothing (Req 14.4, 14.7, 14.8).
*/
function claimVipMilestone(input) {
	return mutateStore(input, async (_db, stored, now) => {
		const match = /^tier_(\d+)$/.exec(input.milestoneId);
		const tier = match ? Number(match[1]) : -1;
		const claim = claimVipTier(stored.state, tier, now, input.idempotencyKey);
		if (!claim.ok) return storeFail(claim.code === "unknown_tier" ? ERROR_CODES.notFound : ERROR_CODES.invalidRequest, { claim: claim.code });
		return {
			ok: true,
			state: claim.city,
			reason: `vip_claim:${input.milestoneId}`,
			lines: [],
			audit: {
				type: "vip_claim",
				details: {
					milestoneId: input.milestoneId,
					reward: claim.reward,
					autoDelivered: claim.autoDelivered
				}
			},
			extra: () => ({
				reward: claim.reward,
				autoDelivered: claim.autoDelivered,
				vip: vipView(claim.city, now)
			})
		};
	});
}
// app/api/vip/claim/route.ts
var route_exports$2 = /* @__PURE__ */ __exportAll({
	POST: () => POST$1,
	dynamic: () => dynamic$2,
	runtime: () => runtime$2
});
var runtime$2 = "nodejs";
var dynamic$2 = "force-dynamic";
/** POST /api/vip/claim: claims one VIP milestone once (Req 14.7). */
var POST$1 = storePost(z.object({
	...mutationFields,
	milestoneId: z.string().min(1).max(64)
}).strict(), "vip_claim", (base, b) => claimVipMilestone({
	...base,
	milestoneId: b.milestoneId
}));
// app/api/vip/route.ts
var route_exports$1 = /* @__PURE__ */ __exportAll({
	GET: () => GET$1,
	dynamic: () => dynamic$1,
	runtime: () => runtime$1
});
var runtime$1 = "nodejs";
var dynamic$1 = "force-dynamic";
/** GET /api/vip: VIP points and milestone states (Req 14.5). */
var GET$1 = storeGet((accountId) => getVipClub(accountId));
// app/api/visits/[cityId]/route.ts
var route_exports = /* @__PURE__ */ __exportAll({
	DELETE: () => DELETE,
	GET: () => GET,
	PATCH: () => PATCH,
	POST: () => POST,
	PUT: () => PUT,
	dynamic: () => dynamic,
	runtime: () => runtime
});
var runtime = "nodejs";
var dynamic = "force-dynamic";
/**
* GET /api/visits/:cityId: read-only snapshot of a City (Req 20.1, 20.2).
* A request naming any Action (`?action=` or `?kind=`) is `read_only` (Req 20.4).
*/
var GET = withDatabaseGuard(withAuth(async (req, ctx, route) => {
	const params = new URL(req.url).searchParams;
	if (params.has("action") || params.has("kind")) {
		logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.readOnly);
		return errorResponse(403, ERROR_CODES.readOnly);
	}
	const { cityId } = await route.params;
	const r = await getVisitSnapshot(cityId);
	if (!r.ok) {
		logRejection(ctx.requestId, ctx.accountId, r.error);
		return errorResponse(404, r.error);
	}
	const listings = await getVisitListings(cityId);
	return okResponse({
		snapshot: r.snapshot,
		listings,
		serverTime: Date.now()
	}, { headers: { "Cache-Control": "no-store" } });
}));
/** Every non-GET method on a Visit names an Action and is rejected without touching state (Req 20.4). */
var readOnly = withDatabaseGuard(withAuth(async (_req, ctx) => {
	logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.readOnly);
	return errorResponse(403, ERROR_CODES.readOnly);
}));
var POST = readOnly;
var PUT = readOnly;
var PATCH = readOnly;
var DELETE = readOnly;
// src/server/index.ts
/**
* Devvit server entry. Mounts every existing `/api/...` route handler
* (they are plain `Request -> Response` functions) onto a Hono app, wires
* Reddit identity as the session, and exposes `/internal/...` endpoints for
* triggers, menu items and the scheduler.
*/
setSessionVerifier(devvitSessionVerifier);
var app = new Hono();
var routeModules = /* #__PURE__ */ Object.assign({
	"../../app/api/airport/build/route.ts": route_exports$78,
	"../../app/api/airport/claim/route.ts": route_exports$77,
	"../../app/api/airport/dispatch/route.ts": route_exports$76,
	"../../app/api/airport/route.ts": route_exports$75,
	"../../app/api/airport/skip/route.ts": route_exports$74,
	"../../app/api/city/action/route.ts": route_exports$73,
	"../../app/api/city/migrate/route.ts": route_exports$72,
	"../../app/api/city/route.ts": route_exports$71,
	"../../app/api/city/satellite/route.ts": route_exports$70,
	"../../app/api/city/transfer/route.ts": route_exports$69,
	"../../app/api/city-wars/attack/route.ts": route_exports$68,
	"../../app/api/city-wars/disaster/route.ts": route_exports$67,
	"../../app/api/city-wars/matchmake/route.ts": route_exports$66,
	"../../app/api/city-wars/monster/attack/route.ts": route_exports$65,
	"../../app/api/city-wars/repair/route.ts": route_exports$64,
	"../../app/api/city-wars/route.ts": route_exports$63,
	"../../app/api/clubs/chat/route.ts": route_exports$62,
	"../../app/api/clubs/route.ts": route_exports$61,
	"../../app/api/community/action/route.ts": route_exports$60,
	"../../app/api/community/city/route.ts": route_exports$59,
	"../../app/api/community/feed/route.ts": route_exports$58,
	"../../app/api/community/me/route.ts": route_exports$57,
	"../../app/api/competitions/route.ts": route_exports$56,
	"../../app/api/competitions/votes/route.ts": route_exports$55,
	"../../app/api/contest/claim/route.ts": route_exports$54,
	"../../app/api/contest/pick/route.ts": route_exports$53,
	"../../app/api/contest/reroll/route.ts": route_exports$52,
	"../../app/api/contest/route.ts": route_exports$51,
	"../../app/api/contracts/[id]/[action]/route.ts": route_exports$50,
	"../../app/api/contracts/route.ts": route_exports$49,
	"../../app/api/design-challenges/claim/route.ts": route_exports$48,
	"../../app/api/design-challenges/route.ts": route_exports$47,
	"../../app/api/epic-projects/collect/route.ts": route_exports$46,
	"../../app/api/epic-projects/route.ts": route_exports$45,
	"../../app/api/epic-projects/select/route.ts": route_exports$44,
	"../../app/api/epic-projects/start/route.ts": route_exports$43,
	"../../app/api/epic-projects/task/route.ts": route_exports$42,
	"../../app/api/epic-projects/upgrade/route.ts": route_exports$41,
	"../../app/api/friends/gift/route.ts": route_exports$40,
	"../../app/api/friends/route.ts": route_exports$39,
	"../../app/api/friends/search/route.ts": route_exports$38,
	"../../app/api/health/route.ts": route_exports$37,
	"../../app/api/leaderboards/[metric]/route.ts": route_exports$36,
	"../../app/api/market/history/route.ts": route_exports$35,
	"../../app/api/market/orders/[id]/route.ts": route_exports$34,
	"../../app/api/market/orders/route.ts": route_exports$33,
	"../../app/api/market/stats/[itemId]/route.ts": route_exports$32,
	"../../app/api/maxis-manor/build/route.ts": route_exports$31,
	"../../app/api/maxis-manor/route.ts": route_exports$30,
	"../../app/api/mayors-pass/claim/route.ts": route_exports$29,
	"../../app/api/mayors-pass/purchase/route.ts": route_exports$28,
	"../../app/api/mayors-pass/route.ts": route_exports$27,
	"../../app/api/omega-network/route.ts": route_exports$26,
	"../../app/api/port/load/route.ts": route_exports$25,
	"../../app/api/port/request/route.ts": route_exports$24,
	"../../app/api/port/route.ts": route_exports$23,
	"../../app/api/port/skip/route.ts": route_exports$22,
	"../../app/api/region/change/route.ts": route_exports$21,
	"../../app/api/region/events/route.ts": route_exports$20,
	"../../app/api/region/links/route.ts": route_exports$19,
	"../../app/api/region/projects/[id]/contribute/route.ts": route_exports$18,
	"../../app/api/region/projects/route.ts": route_exports$17,
	"../../app/api/region/route.ts": route_exports$16,
	"../../app/api/seasons/claim/route.ts": route_exports$15,
	"../../app/api/seasons/route.ts": route_exports$14,
	"../../app/api/social/city/[cityId]/route.ts": route_exports$13,
	"../../app/api/social/follow/route.ts": route_exports$12,
	"../../app/api/social/following/route.ts": route_exports$11,
	"../../app/api/social/react/route.ts": route_exports$10,
	"../../app/api/social/showcase/route.ts": route_exports$9,
	"../../app/api/store/exchange/route.ts": route_exports$8,
	"../../app/api/store/keys/route.ts": route_exports$7,
	"../../app/api/store/land-expansion/route.ts": route_exports$6,
	"../../app/api/store/purchase/route.ts": route_exports$5,
	"../../app/api/store/route.ts": route_exports$4,
	"../../app/api/store/storage-expansion/route.ts": route_exports$3,
	"../../app/api/vip/claim/route.ts": route_exports$2,
	"../../app/api/vip/route.ts": route_exports$1,
	"../../app/api/visits/[cityId]/route.ts": route_exports
});
var METHODS = [
	"GET",
	"POST",
	"PUT",
	"PATCH",
	"DELETE",
	"HEAD",
	"OPTIONS"
];
var DISABLED_API_PREFIXES = [
	"market",
	"contracts",
	"clubs",
	"city-wars",
	"region/links"
];
for (const [file, mod] of Object.entries(routeModules)) {
	const rel = file.split("/api/")[1]?.replace(/\/route\.ts$/, "") ?? "";
	if (!rel) continue;
	if (DISABLED_API_PREFIXES.some((prefix) => rel === prefix || rel.startsWith(`${prefix}/`))) continue;
	const path = "/api/" + rel.replace(/\[\.\.\.([^\]]+)\]/g, "*$1").replace(/\[([^\]]+)\]/g, ":$1");
	for (const method of METHODS) {
		const handler = mod[method];
		if (typeof handler !== "function") continue;
		app.on(method, path, (c) => handler(c.req.raw));
	}
}
app.post("/internal/health", (c) => c.json({
	ok: true,
	serverTime: Date.now()
}));
app.post("/internal/install", async (c) => {
	try {
		const { ensureCommunityCity } = await Promise.resolve().then(() => community_exports);
		const { ensureGamePost } = await import("./assets/gamePost-C3ZG0zSC.js");
		await ensureCommunityCity();
		const result = await ensureGamePost();
		return c.json({
			ok: true,
			...result
		});
	} catch (error) {
		console.error("install failed:", error);
		return c.json({ ok: false }, 500);
	}
});
app.post("/internal/menu/create-post", async (c) => {
	try {
		const { ensureGamePost } = await import("./assets/gamePost-C3ZG0zSC.js");
		const result = await ensureGamePost();
		if (result.created) return c.json({ showToast: "Community city post created and pinned." });
		if (result.postId) return c.json({ showToast: "The community city post already exists." });
		return c.json({ showToast: "A post is already being created. Try again in a moment." });
	} catch (error) {
		console.error("Failed to create SimCity post:", error);
		return c.json({ showToast: "Could not create the game post. Check server logs." }, 500);
	}
});
app.post("/internal/scheduler/daily", async (c) => {
	const { settleDueProjects } = await Promise.resolve().then(() => projects_exports);
	const { settleDueEvents } = await Promise.resolve().then(() => regionEvents_exports);
	const { refreshLeaderboards } = await Promise.resolve().then(() => leaderboards_exports);
	const { recordDailySnapshot } = await Promise.resolve().then(() => community_exports);
	const now = Date.now();
	const results = await Promise.allSettled([
		settleDueProjects(now),
		settleDueEvents(now),
		refreshLeaderboards(0),
		recordDailySnapshot(now)
	]);
	return c.json({
		ok: true,
		results: results.map((r) => r.status === "fulfilled" ? r.value : String(r.reason))
	});
});
var server_default = { fetch: (request) => app.fetch(request) };
createServer(async (req, res) => {
	const chunks = [];
	for await (const chunk of req) chunks.push(chunk);
	const url = `http://localhost${req.url ?? "/"}`;
	const request = new Request(url, {
		method: req.method,
		headers: req.headers,
		body: chunks.length ? Buffer.concat(chunks) : void 0
	});
	const response = await app.fetch(request);
	res.statusCode = response.status;
	response.headers.forEach((value, key) => res.setHeader(key, value));
	const body = Buffer.from(await response.arrayBuffer());
	res.end(body);
});
// lib/server/memoryRedis.ts
/**
* In-memory RedisLike for unit tests and local development. Not for production:
* data is lost on restart and there is no cross-process sharing.
*/
function createMemoryRedis() {
	const strings = /* @__PURE__ */ new Map();
	const hashes = /* @__PURE__ */ new Map();
	const zsets = /* @__PURE__ */ new Map();
	const expirations = /* @__PURE__ */ new Map();
	const alive = (k) => {
		const exp = expirations.get(k);
		if (exp !== void 0 && exp <= Date.now()) {
			strings.delete(k);
			hashes.delete(k);
			zsets.delete(k);
			expirations.delete(k);
			return false;
		}
		return true;
	};
	const versions = /* @__PURE__ */ new Map();
	const bump = (k) => versions.set(k, (versions.get(k) ?? 0) + 1);
	const writer = Object.fromEntries(Object.entries({
		set: (k, v, o) => {
			strings.set(k, v);
			if (o?.expireInSeconds !== void 0) expirations.set(k, Date.now() + o.expireInSeconds * 1e3);
			else expirations.delete(k);
			return Promise.resolve("OK");
		},
		del: (...keys) => {
			for (const k of keys) {
				strings.delete(k);
				hashes.delete(k);
				zsets.delete(k);
				expirations.delete(k);
			}
			return Promise.resolve();
		},
		expire: (k, s) => {
			expirations.set(k, Date.now() + s * 1e3);
			return Promise.resolve(1);
		},
		hSet: (k, fv) => {
			let h = hashes.get(k);
			if (!h) hashes.set(k, h = /* @__PURE__ */ new Map());
			for (const [f, v] of Object.entries(fv)) h.set(f, v);
			return Promise.resolve(1);
		},
		hDel: (k, fields) => {
			const h = hashes.get(k);
			if (!h) return Promise.resolve(0);
			let n = 0;
			for (const f of fields) if (h.delete(f)) n++;
			return Promise.resolve(n);
		},
		zAdd: (k, ...members) => {
			let z = zsets.get(k);
			if (!z) zsets.set(k, z = /* @__PURE__ */ new Map());
			for (const m of members) z.set(m.member, m.score);
			return Promise.resolve(members.length);
		},
		zRem: (k, members) => {
			const z = zsets.get(k);
			if (!z) return Promise.resolve(0);
			let n = 0;
			for (const m of members) if (z.delete(m)) n++;
			return Promise.resolve(n);
		},
		zRemRangeByRank: (k, start, stop) => {
			const z = zsets.get(k);
			if (!z) return Promise.resolve(0);
			const sorted = [...z.entries()].sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]));
			const s = start < 0 ? Math.max(0, sorted.length + start) : start;
			const e = stop < 0 ? sorted.length + stop : Math.min(stop, sorted.length - 1);
			let n = 0;
			for (let i = s; i <= e && i < sorted.length; i++) if (z.delete(sorted[i][0])) n++;
			return Promise.resolve(n);
		},
		zRemRangeByScore: (k, min, max) => {
			const z = zsets.get(k);
			if (!z) return Promise.resolve(0);
			let n = 0;
			for (const [m, s] of [...z.entries()]) if (s >= min && s <= max && z.delete(m)) n++;
			return Promise.resolve(n);
		}
	}).map(([name, fn]) => [name, (...args) => {
		if (name === "del") for (const k of args) bump(String(k));
		else bump(String(args[0]));
		return fn(...args);
	}]));
	const read = {
		get: (k) => Promise.resolve(alive(k) ? strings.get(k) : void 0),
		exists: (...keys) => Promise.resolve(keys.filter((k) => alive(k) && (strings.has(k) || hashes.has(k) || zsets.has(k))).length),
		incrBy: (k, v) => {
			bump(k);
			const next = (Number(alive(k) ? strings.get(k) : void 0) || 0) + v;
			strings.set(k, String(next));
			return Promise.resolve(next);
		},
		hGet: (k, f) => Promise.resolve(alive(k) ? hashes.get(k)?.get(f) : void 0),
		hGetAll: (k) => Promise.resolve(alive(k) ? Object.fromEntries(hashes.get(k) ?? []) : {}),
		hKeys: (k) => Promise.resolve(alive(k) ? [...hashes.get(k)?.keys() ?? []] : []),
		zScore: (k, m) => Promise.resolve(alive(k) ? zsets.get(k)?.get(m) : void 0),
		zRank: (k, m) => {
			if (!alive(k)) return Promise.resolve(void 0);
			const z = zsets.get(k);
			if (!z?.has(m)) return Promise.resolve(void 0);
			const sorted = [...z.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
			return Promise.resolve(sorted.findIndex(([mm]) => mm === m));
		},
		zRange: (k, start, stop, o) => {
			if (!alive(k)) return Promise.resolve([]);
			const z = zsets.get(k);
			if (!z) return Promise.resolve([]);
			let items = [...z.entries()].map(([member, score]) => ({
				member,
				score
			}));
			items.sort((a, b) => a.score - b.score || a.member.localeCompare(b.member));
			if (o?.reverse) items = items.slice().reverse();
			const s = typeof start === "number" ? start : parseInt(start, 10);
			const e = typeof stop === "number" ? stop : parseInt(stop, 10);
			const sliced = items.slice(s < 0 ? Math.max(0, items.length + s) : s, e < 0 ? items.length + e + 1 : e + 1);
			if (o?.limit) return Promise.resolve(sliced.slice(o.limit.offset, o.limit.offset + o.limit.count));
			return Promise.resolve(sliced);
		},
		zIncrBy: (k, m, v) => {
			bump(k);
			if (!alive(k)) return Promise.resolve(v);
			let z = zsets.get(k);
			if (!z) zsets.set(k, z = /* @__PURE__ */ new Map());
			const next = (z.get(m) ?? 0) + v;
			z.set(m, next);
			return Promise.resolve(next);
		},
		zCard: (k) => Promise.resolve(alive(k) ? zsets.get(k)?.size ?? 0 : 0),
		mGet: (keys) => Promise.resolve(keys.map((k) => alive(k) ? strings.get(k) : void 0)),
		mSet: (kv) => {
			for (const [k, v] of Object.entries(kv)) {
				bump(k);
				strings.set(k, v);
			}
			return Promise.resolve("OK");
		}
	};
	/**
	* MULTI/EXEC with WATCH semantics: writes made after multi() are queued and applied
	* atomically (one synchronous run) by exec(), which returns null, applying nothing, if any
	* watched key changed since watch(). Writes made outside multi() apply immediately.
	*/
	const makeTx = (watched = /* @__PURE__ */ new Map()) => {
		let queue = null;
		const w = (fn) => (...a) => {
			if (queue) {
				queue.push(() => void fn(...a));
				return Promise.resolve(void 0);
			}
			return fn(...a);
		};
		return {
			...read,
			multi: () => {
				queue = [];
				return Promise.resolve();
			},
			exec: () => {
				const pending = queue ?? [];
				queue = null;
				for (const [k, v] of watched) if ((versions.get(k) ?? 0) !== v) return Promise.resolve(null);
				for (const run of pending) run();
				return Promise.resolve([]);
			},
			discard: () => {
				queue = null;
				return Promise.resolve();
			},
			set: w(writer.set),
			del: w(writer.del),
			expire: w(writer.expire),
			hSet: w(writer.hSet),
			hDel: w(writer.hDel),
			zAdd: w(writer.zAdd),
			zRem: w(writer.zRem),
			zRemRangeByRank: w(writer.zRemRangeByRank),
			zRemRangeByScore: w(writer.zRemRangeByScore)
		};
	};
	return {
		...writer,
		...read,
		watch: (...keys) => Promise.resolve(makeTx(new Map(keys.map((k) => [k, versions.get(k) ?? 0]))))
	};
}
// src/server/dev.ts
/**
* Local development entry (`vite build --ssr src/server/dev.ts`).
*
* Outside Devvit there is no Reddit session and no Devvit Redis, so this
* entry swaps in the in-memory Redis and a verifier that trusts an
* `x-dev-account` header (default `dev-mayor`), seeding the Account and its
* initial City on first use. Data is lost on restart.
*/
var DEFAULT_ACCOUNT = process.env.DEV_ACCOUNT_ID ?? "dev-mayor";
var ensured = /* @__PURE__ */ new Set();
async function ensure(accountId) {
	if (ensured.has(accountId)) return;
	ensured.add(accountId);
	if (!(await ensureAccount(accountId)).ok) ensured.delete(accountId);
}
setRedisClient(createMemoryRedis());
setSessionVerifier(async (req) => {
	const accountId = req.headers.get("x-dev-account") ?? DEFAULT_ACCOUNT;
	await ensure(accountId);
	return { accountId };
});
ensure(DEFAULT_ACCOUNT);
var dev_default = server_default;
export { dev_default as default, docSet as n, getRedis as r, docGet as t };
