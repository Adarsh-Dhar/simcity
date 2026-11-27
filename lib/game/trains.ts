// Trains: buy, upgrade, settle and collect (buildit-parity-gap-closure Req 6).
//
// Trains run on Rail_Lines found by rail.ts. settleRail is called from the
// engine's settle pass and accrues Rail_Currency as pending; collectRail moves
// the pending amount into the spendable railCurrency balance.
import { HOUR_MS, SIMULATION } from "./config"
import { duplicateAction, spendCurrency, withIdempotencyKey } from "./engine"
import { findRailLines } from "./rail"
import { TRAINS } from "./tuning"
import type { ActionResult, CityState, PlacementError, RailState, TrainState } from "./types"

function fail(code: PlacementError["code"], message: string): ActionResult {
  return { ok: false, error: { code, message } }
}

/** Passenger capacity of a train level; levels past the table hold the last value. */
export function trainCapacity(level: number): number {
  const i = Math.min(Math.max(1, Math.floor(level)), TRAINS.capacityByLevel.length) - 1
  return TRAINS.capacityByLevel[i]
}

/** Rail_Currency cost to raise a train from `level` to `level + 1`; the last table entry holds past it. */
export function trainUpgradeCost(level: number): number {
  const i = Math.min(Math.max(1, Math.floor(level)), TRAINS.upgradeCostByLevel.length) - 1
  return TRAINS.upgradeCostByLevel[i]
}

function pendingTotal(rail: RailState): number {
  let total = 0
  for (const l of Object.values(rail.lines)) total += Math.max(0, l.pendingRailCurrency)
  return total
}

function withRail(city: CityState, rail: RailState): CityState {
  return { ...city, rail, railPendingCurrency: pendingTotal(rail) }
}

export function buyTrain(city: CityState, lineId: string, now = Date.now(), idempotencyKey?: string): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  if (!findRailLines(city.buildings).some((l) => l.id === lineId)) return fail("not_found", "Rail line not found.")
  const existing = city.rail?.lines[lineId]
  const trains = existing?.trains ?? []
  if (trains.length >= TRAINS.maxTrains) return fail("limit_reached", "That rail line already has the maximum number of trains.")
  const paid = spendCurrency(city, "simoleons", TRAINS.buyCost, "construction_cost", `Buy train on ${lineId}`, now, idempotencyKey)
  if (!paid.ok) return { ok: false, error: paid.error }
  let n = trains.length + 1
  while (trains.some((t) => t.id === `${lineId}-train-${n}`)) n++
  const train: TrainState = { id: `${lineId}-train-${n}`, lineId, level: 1 }
  const rail: RailState = {
    lines: {
      ...(city.rail?.lines ?? {}),
      [lineId]: { trains: [...trains, train], pendingRailCurrency: existing?.pendingRailCurrency ?? 0 },
    },
  }
  return { ok: true, state: withIdempotencyKey(withRail(paid.state, rail), idempotencyKey) }
}

export function upgradeTrain(city: CityState, lineId: string, trainId: string, now = Date.now(), idempotencyKey?: string): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  const line = city.rail?.lines[lineId]
  const train = line?.trains.find((t) => t.id === trainId)
  if (!line || !train) return fail("not_found", "Train not found.")
  if (train.level >= TRAINS.maxLevel) return fail("invalid_state", "That train is already at the maximum level.")
  const cost = trainUpgradeCost(train.level)
  const balance = city.railCurrency ?? 0
  if (balance < cost) return fail("unaffordable", "Not enough Rail Currency.")
  const rail: RailState = {
    lines: {
      ...(city.rail as RailState).lines,
      [lineId]: { ...line, trains: line.trains.map((t) => (t.id === trainId ? { ...t, level: t.level + 1 } : t)) },
    },
  }
  const state: CityState = { ...withRail(city, rail), railCurrency: balance - cost }
  return { ok: true, state: withIdempotencyKey(state, idempotencyKey) }
}

export function collectRail(city: CityState, now = Date.now(), idempotencyKey?: string): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  const rail = city.rail ?? { lines: {} }
  const pending = pendingTotal(rail)
  const lines: RailState["lines"] = {}
  for (const [id, l] of Object.entries(rail.lines)) lines[id] = { ...l, pendingRailCurrency: 0 }
  const state: CityState = {
    ...city,
    rail: { lines },
    railCurrency: Math.max(0, city.railCurrency ?? 0) + pending,
    railPendingCurrency: 0,
  }
  return { ok: true, state: withIdempotencyKey(state, idempotencyKey) }
}

/**
 * Accrue Rail_Currency for trains running since `since` (default: the city's
 * last settle). The window is capped at SIMULATION.settleCapHours, and total
 * simulated trips per call at TRAINS.tripsPerSettle. Each trip loads
 * min(train capacity, waiting passengers); waiting passengers accrue with
 * population and are capped per station.
 */
export function settleRail(city: CityState, now: number, since: number = city.lastSettledAt): CityState {
  const rail = city.rail
  if (!rail) return city
  const lines = findRailLines(city.buildings)
  const windowMs = Math.min(Math.max(0, now - since), SIMULATION.settleCapHours * HOUR_MS)
  if (windowMs <= 0) return city
  const windowSec = windowMs / 1000
  const ratePerHour = (Math.max(0, city.population) / 1000) * TRAINS.passengersPerThousandResidentsPerHour
  let budget = TRAINS.tripsPerSettle
  const out: RailState["lines"] = { ...rail.lines }
  for (const line of lines) {
    const entry = rail.lines[line.id]
    if (!entry || entry.trains.length === 0 || budget <= 0) continue
    const stations = line.stationIds.length
    const tripSec = (2 * line.length) / TRAINS.speedTilesPerSecond + 2 * stations * TRAINS.dwellSeconds
    if (!(tripSec > 0)) continue
    const tripsPerTrain = Math.floor(windowSec / tripSec)
    if (tripsPerTrain <= 0) continue
    const stationCap = TRAINS.stationCapacity * stations
    const perTripArrivals = (ratePerHour * tripSec) / 3600
    let waiting = 0
    let carried = 0
    for (let i = 0; i < tripsPerTrain && budget > 0; i++) {
      for (const train of entry.trains) {
        if (budget <= 0) break
        waiting = Math.min(stationCap, waiting + perTripArrivals / entry.trains.length)
        const load = Math.min(trainCapacity(train.level), Math.floor(waiting))
        waiting -= load
        carried += load
        budget--
      }
    }
    out[line.id] = { ...entry, pendingRailCurrency: Math.max(0, entry.pendingRailCurrency) + carried * TRAINS.railCurrencyPerPassenger }
  }
  return withRail(city, { lines: out })
}
