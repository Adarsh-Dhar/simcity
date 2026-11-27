// Train_Shop catalogue: the Train and the 11 Train_Cars (buildit-mechanics-parity-rebuild Req 3).
//
// Every number here is an unsourced placeholder; see docs/parity-sources.md ("Train_Shop catalogue").
export type TrainCarKind = "passenger" | "cargo"
export type TrainCurrencyId = "simoleons" | "cityCash" | "railTokens"
/** A Mass_Transit_Rank gate; the player's rank defaults to 1. */
export type UnlockCondition = { kind: "rank"; rank: number }
export interface TrainCarDef {
  id: string
  kind: TrainCarKind
  /** Integer 1..9,999. */
  capacity: number
  /** Integer 1..999,999,999. */
  price: number
  currencyId: TrainCurrencyId
  unlock: UnlockCondition
}
export interface TrainShopTrainDef {
  id: string
  price: number
  currencyId: TrainCurrencyId
  unlock: UnlockCondition
}
const rank = (n: number): UnlockCondition => ({ kind: "rank", rank: n })
export const TRAIN_CARS: readonly TrainCarDef[] = [
  { id: "passenger_basic", kind: "passenger", capacity: 40, price: 2_000, currencyId: "simoleons", unlock: rank(1) },
  { id: "passenger_standard", kind: "passenger", capacity: 60, price: 6_000, currencyId: "simoleons", unlock: rank(1) },
  { id: "passenger_double", kind: "passenger", capacity: 90, price: 15_000, currencyId: "simoleons", unlock: rank(2) },
  { id: "passenger_express", kind: "passenger", capacity: 120, price: 30, currencyId: "cityCash", unlock: rank(3) },
  { id: "passenger_luxury", kind: "passenger", capacity: 160, price: 40, currencyId: "railTokens", unlock: rank(4) },
  { id: "cargo_boxcar", kind: "cargo", capacity: 30, price: 2_500, currencyId: "simoleons", unlock: rank(1) },
  { id: "cargo_hopper", kind: "cargo", capacity: 50, price: 7_000, currencyId: "simoleons", unlock: rank(2) },
  { id: "cargo_tanker", kind: "cargo", capacity: 70, price: 18_000, currencyId: "simoleons", unlock: rank(2) },
  { id: "cargo_refrigerated", kind: "cargo", capacity: 100, price: 25, currencyId: "railTokens", unlock: rank(3) },
  { id: "cargo_flatbed", kind: "cargo", capacity: 140, price: 40, currencyId: "cityCash", unlock: rank(4) },
  { id: "cargo_armoured", kind: "cargo", capacity: 200, price: 80, currencyId: "railTokens", unlock: rank(5) },
]
/** Maximum Train_Cars in one Train_Config. */
export const MAX_CARS_PER_TRAIN = 6
/** The purchasable Train (locomotive). */
export const TRAIN_SHOP_TRAIN: TrainShopTrainDef = { id: "train", price: 5_000, currencyId: "simoleons", unlock: rank(1) }
