// Train_Shop catalogue: the Train and the Train_Cars (buildit-mechanics-parity-rebuild Req 3).
//
// Names, kinds, passenger/cargo eligibility and Mass_Transit_Rank unlocks come from the
// community/EA-Community-Manager reference pack buildit-supplemental-2026-11-30/trains/
// (train_car_unlocks.csv: 11 unlockable cars plus the Economy Car starter = 12 rows).
// Capacities, prices and currencies remain unsourced placeholders — the pack supplies
// none, and null would make cars unpurchasable; see docs/parity-sources.md.
export type TrainCarKind = "passenger" | "cargo"
export type TrainCurrencyId = "simoleons" | "cityCash" | "railTokens"
/** A Mass_Transit_Rank gate; the player's rank defaults to 1. */
export type UnlockCondition = { kind: "rank"; rank: number }
export interface TrainCarDef {
  id: string
  kind: TrainCarKind
  /** Integer 1..9,999. Unsourced placeholder pending in-game capture. */
  capacity: number
  /** Integer 1..999,999,999. Unsourced placeholder pending in-game capture. */
  price: number
  currencyId: TrainCurrencyId
  unlock: UnlockCondition
  /** Which passenger class or cargo eligibility group the car serves (reference data). */
  eligibility: string
  /** `starter` cars are owned by default; `rank_unlock` cars unlock at `unlock.rank`. */
  availability: "starter" | "rank_unlock"
}
export interface TrainShopTrainDef {
  id: string
  price: number
  currencyId: TrainCurrencyId
  unlock: UnlockCondition
}
const rank = (n: number): UnlockCondition => ({ kind: "rank", rank: n })
export const TRAIN_CARS: readonly TrainCarDef[] = [
  // Starter car (EA list: Economy Car is the default; the other 11 are rank unlocks).
  { id: "economy_car", kind: "passenger", capacity: 40, price: 2_000, currencyId: "simoleons", unlock: rank(1), eligibility: "economy_passengers", availability: "starter" },
  // Passenger cars (EA Community Manager unlock ranks).
  { id: "first_class_car", kind: "passenger", capacity: 60, price: 6_000, currencyId: "simoleons", unlock: rank(3), eligibility: "first_class_passengers", availability: "rank_unlock" },
  { id: "economy_sleeper_car", kind: "passenger", capacity: 90, price: 15_000, currencyId: "simoleons", unlock: rank(10), eligibility: "economy_passengers", availability: "rank_unlock" },
  { id: "first_class_sleeper_car", kind: "passenger", capacity: 120, price: 30, currencyId: "cityCash", unlock: rank(20), eligibility: "first_class_passengers", availability: "rank_unlock" },
  { id: "restaurant_car", kind: "passenger", capacity: 160, price: 40, currencyId: "railTokens", unlock: rank(30), eligibility: "economy_and_first_class_passengers", availability: "rank_unlock" },
  { id: "observation_car", kind: "passenger", capacity: 200, price: 80, currencyId: "railTokens", unlock: rank(40), eligibility: "economy_and_first_class_passengers", availability: "rank_unlock" },
  // Cargo cars.
  { id: "materials_car", kind: "cargo", capacity: 30, price: 2_500, currencyId: "simoleons", unlock: rank(2), eligibility: "all_factory_items_including_regional", availability: "rank_unlock" },
  { id: "construction_car", kind: "cargo", capacity: 50, price: 7_000, currencyId: "simoleons", unlock: rank(5), eligibility: "building_supplies_hardware_bureau_of_restoration_car_parts", availability: "rank_unlock" },
  { id: "rustic_car", kind: "cargo", capacity: 70, price: 18_000, currencyId: "simoleons", unlock: rank(15), eligibility: "farmers_market_country_store_tropical_products_fish_marketplace", availability: "rank_unlock" },
  { id: "home_goods_car", kind: "cargo", capacity: 100, price: 25_000, currencyId: "simoleons", unlock: rank(25), eligibility: "furniture_gardening_home_appliances_toy_shop", availability: "rank_unlock" },
  { id: "refrigerated_car", kind: "cargo", capacity: 140, price: 40, currencyId: "cityCash", unlock: rank(35), eligibility: "donut_fast_food_dessert_shops", availability: "rank_unlock" },
  { id: "lifestyle_car", kind: "cargo", capacity: 200, price: 80, currencyId: "railTokens", unlock: rank(45), eligibility: "fashion_sports_eco_silk_store", availability: "rank_unlock" },
]
/** Maximum Train_Cars in one Train_Config. */
export const MAX_CARS_PER_TRAIN = 6
/** The purchasable Train (locomotive). */
export const TRAIN_SHOP_TRAIN: TrainShopTrainDef = { id: "train", price: 5_000, currencyId: "simoleons", unlock: rank(1) }
