// Trains: Train_Shop purchases and Train_Config assembly (buildit-mechanics-parity-rebuild Req 3, 5.4-5.6).
//
// Trains produce nothing on their own. Passengers, Rail_Tokens and XP come only
// from completed Delivery_Tasks (railDispatch, task 3.2).
import { duplicateAction, spendCurrency, withIdempotencyKey } from "./engine"
import { findRailLines } from "./rail"
import {
  MAX_CARS_PER_TRAIN,
  TRAIN_CARS,
  TRAIN_SHOP_TRAIN,
  type TrainCarDef,
  type TrainCurrencyId,
  type UnlockCondition,
} from "./trains.catalogue"
import { TRAINS } from "./tuning"
import type { ActionResult, CityState, PlacementError, RailState, TrainConfig, TrainState } from "./types"
export type { TrainConfig }
export { TRAIN_CARS }
export const TRAIN_CARS_BY_ID: ReadonlyMap<string, TrainCarDef> = new Map(TRAIN_CARS.map((c) => [c.id, c]))
const CURRENCY_LABEL: Record<TrainCurrencyId, string> = { simoleons: "Simoleons", cityCash: "City Cash", railTokens: "Rail_Tokens" }
const EMPTY_MASS_TRANSIT = { rankProgress: 0, rank: 1, railTokens: 0, passProgress: 0, passClaims: [] as readonly number[] }
function fail(code: PlacementError["code"], message: string): ActionResult {
  return { ok: false, error: { code, message } }
}
export type TrainConfigValidation = { ok: true } | { ok: false; rule: string }
/**
 * Check a Train_Config against the shop rules: at least one car, at most
 * `maxCars` cars, and every car id must be a known Train_Car.
 */
export function validateTrainConfig(config: TrainConfig, carsById: ReadonlyMap<string, TrainCarDef>, maxCars: number): TrainConfigValidation {
  if (config.carIds.length < 1) return { ok: false, rule: "min_cars" }
  if (config.carIds.length > maxCars) return { ok: false, rule: "max_cars" }
  for (const id of config.carIds) if (!carsById.has(id)) return { ok: false, rule: "unknown_car" }
  return { ok: true }
}
/** True when the player's Mass_Transit_Rank (default 1) meets the unlock condition. */
export function isUnlocked(city: CityState, unlock: UnlockCondition): boolean {
  return (city.massTransit?.rank ?? EMPTY_MASS_TRANSIT.rank) >= unlock.rank
}
function withRail(city: CityState, rail: RailState): CityState {
  return { ...city, rail }
}
interface Priced {
  price: number
  currencyId: TrainCurrencyId
  unlock: UnlockCondition
}
/** Gate and debit one shop item atomically; returns the debited state or an error. */
function charge(
  city: CityState,
  item: Priced,
  reason: string,
  now: number,
  key?: string,
): { ok: true; state: CityState } | { ok: false; error: PlacementError } {
  if (!isUnlocked(city, item.unlock)) {
    return { ok: false, error: { code: "locked", message: `Requires Mass Transit rank ${item.unlock.rank}.` } }
  }
  if (item.currencyId === "railTokens") {
    const mt = city.massTransit ?? EMPTY_MASS_TRANSIT
    if (mt.railTokens < item.price) return { ok: false, error: { code: "unaffordable", message: "Not enough Rail_Tokens." } }
    return { ok: true, state: { ...city, massTransit: { ...mt, railTokens: mt.railTokens - item.price } } }
  }
  const paid = spendCurrency(city, item.currencyId, item.price, "construction_cost", reason, now, key)
  return paid.ok ? { ok: true, state: paid.state } : { ok: false, error: paid.error }
}
/** Buy a Train for a Rail_Line; it starts with an empty Train_Config (cars are assembled with `setTrainConfig`). */
export function buyTrain(city: CityState, lineId: string, now = Date.now(), idempotencyKey?: string): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  if (!findRailLines(city.buildings).some((l) => l.id === lineId)) return fail("not_found", "Rail line not found.")
  const existing = city.rail?.lines[lineId]
  const trains = existing?.trains ?? []
  if (trains.length >= TRAINS.maxTrains) return fail("limit_reached", "That rail line already has the maximum number of trains.")
  const paid = charge(city, TRAIN_SHOP_TRAIN, `Buy train on ${lineId}`, now, idempotencyKey)
  if (!paid.ok) return paid
  let n = trains.length + 1
  while (trains.some((t) => t.id === `${lineId}-train-${n}`)) n++
  const id = `${lineId}-train-${n}`
  const train: TrainState = { id, lineId, level: 1, config: { trainId: id, carIds: [] } }
  const rail: RailState = {
    lines: {
      ...(city.rail?.lines ?? {}),
      [lineId]: { trains: [...trains, train], pendingRailCurrency: existing?.pendingRailCurrency ?? 0 },
    },
  }
  return { ok: true, state: withIdempotencyKey(withRail(paid.state, rail), idempotencyKey) }
}
/** Buy one Train_Car with its listed currency (Simoleons, City Cash or Rail_Tokens); adds one to the car inventory. */
export function purchaseTrainCar(city: CityState, carId: string, now = Date.now(), idempotencyKey?: string): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  const car = TRAIN_CARS_BY_ID.get(carId)
  if (!car) return fail("not_found", "Train car not found.")
  const paid = charge(city, car, `Buy train car ${carId}`, now, idempotencyKey)
  if (!paid.ok) {
    if (paid.error.code === "unaffordable") paid.error.message = `Not enough ${CURRENCY_LABEL[car.currencyId]}.`
    return paid
  }
  const inventory = { ...(paid.state.trainCarInventory ?? {}), [carId]: (paid.state.trainCarInventory?.[carId] ?? 0) + 1 }
  return { ok: true, state: withIdempotencyKey({ ...paid.state, trainCarInventory: inventory }, idempotencyKey) }
}
/**
 * Assemble a Train_Config (front-to-rear) for an owned Train. Rejects with
 * `rule_violation` naming the rule when the config breaks a shop rule or uses
 * more cars of a kind than the player owns (cars in other trains count as used).
 */
export function setTrainConfig(
  city: CityState,
  lineId: string,
  trainId: string,
  carIds: readonly string[],
  _now = Date.now(),
  idempotencyKey?: string,
): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  const line = city.rail?.lines[lineId]
  if (!line || !line.trains.some((t) => t.id === trainId)) return fail("not_found", "Train not found.")
  const config: TrainConfig = { trainId, carIds: [...carIds] }
  const valid = validateTrainConfig(config, TRAIN_CARS_BY_ID, MAX_CARS_PER_TRAIN)
  if (!valid.ok) return fail("rule_violation", `Train configuration breaks rule: ${valid.rule}.`)
  const used: Record<string, number> = {}
  for (const l of Object.values(city.rail?.lines ?? {})) {
    for (const t of l.trains) {
      if (t.id === trainId) continue
      for (const id of t.config?.carIds ?? []) used[id] = (used[id] ?? 0) + 1
    }
  }
  for (const id of config.carIds) used[id] = (used[id] ?? 0) + 1
  for (const [id, n] of Object.entries(used)) {
    if (n > (city.trainCarInventory?.[id] ?? 0)) return fail("rule_violation", "Train configuration breaks rule: car_not_owned.")
  }
  const rail: RailState = {
    lines: {
      ...(city.rail as RailState).lines,
      [lineId]: { ...line, trains: line.trains.map((t) => (t.id === trainId ? { ...t, config } : t)) },
    },
  }
  return { ok: true, state: withIdempotencyKey(withRail(city, rail), idempotencyKey) }
}
