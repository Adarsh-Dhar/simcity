// Delivery_Tasks and Train dispatch (buildit-mechanics-parity-rebuild Req 4.1-4.10).
//
// A Delivery_Requirement reuses the shared `{ itemId, quantity }` shape: `itemId` is a
// Train_Car kind ("passenger" | "cargo") and `quantity` is the minimum total capacity of
// that kind the Train_Config must hold. A task therefore has 1 or 2 requirements.
// All DELIVERY numbers are unsourced placeholders; see docs/parity-sources.md.
import { addCurrency, duplicateAction, withIdempotencyKey } from "./engine"
import { creditDelivery } from "./massTransit"
import { findRailLines } from "./rail"
import { randInt, rngFor } from "./rng"
import { TRAIN_CARS_BY_ID } from "./trains"
import type { TrainCarKind } from "./trains.catalogue"
import { TRAINS } from "./tuning"
import type { ActionResult, CityState, DeliveryRequirement, DeliveryTask, PlacementError, RailState, TrainState } from "./types"

export const DELIVERY = {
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
  minTimeLimitSeconds: 1_800,
  maxTimeLimitSeconds: 14_400,
  /** Simoleons per unit of required capacity, plus a flat per-rank bonus. */
  rewardPerCapacity: 5,
  rewardPerRank: 50,
  /** Trip duration bounds in seconds (Req 4.2: 1..86,400). */
  minTripSeconds: 1,
  maxTripSeconds: 86_400,
} as const

/** Dispatch record kept on the task in its slot while the Train is away. */
export interface DispatchRecord {
  trainId: string
  dispatchedAt: number
  returnsAt: number
}
/** A Delivery_Task as stored in a slot; `dispatch` is present only while a Train carries it. */
export type SlotTask = DeliveryTask & { dispatch?: DispatchRecord }

const KINDS: readonly TrainCarKind[] = ["passenger", "cargo"]

function fail(code: PlacementError["code"], message: string, details?: Record<string, number>): ActionResult {
  return { ok: false, error: details ? { code, message, details } : { code, message } }
}

/** Number of Delivery_Slots a Rail_Line offers at a Mass_Transit_Rank. */
export function deliverySlotCount(rank: number): number {
  const extra = Math.floor((Math.max(1, rank) - 1) / DELIVERY.ranksPerExtraSlot)
  return Math.min(DELIVERY.maxSlots, DELIVERY.minSlots + extra)
}

/**
 * Pure and deterministic in (slotIndex, rank, seed, now): identical inputs give identical
 * requirements, time limit and reward (Req 4.10). `now` only offsets `expiresAt`.
 */
export function generateDeliveryTask(slotIndex: number, rank: number, seed: string, now = 0): DeliveryTask {
  const rng = rngFor(`delivery:${slotIndex}:${rank}:${seed}`)
  const r = Math.max(1, Math.floor(rank))
  const count = r >= DELIVERY.secondRequirementRank && rng() < 0.5 ? 2 : 1
  const first = randInt(rng, 0, KINDS.length - 1)
  const requirements: DeliveryRequirement[] = []
  for (let i = 0; i < count; i++) {
    const lo = DELIVERY.baseCapacity + DELIVERY.capacityPerRank * r
    const hi = lo + DELIVERY.spreadBase + DELIVERY.spreadPerRank * r
    const quantity = Math.min(DELIVERY.maxCapacity, randInt(rng, lo, hi))
    requirements.push({ itemId: KINDS[(first + i) % KINDS.length], quantity })
  }
  const timeLimitMs = randInt(rng, DELIVERY.minTimeLimitSeconds, DELIVERY.maxTimeLimitSeconds) * 1000
  const total = requirements.reduce((s, q) => s + q.quantity, 0)
  const reward = Math.max(1, total * DELIVERY.rewardPerCapacity + r * DELIVERY.rewardPerRank)
  return { slotIndex, requirements, timeLimitMs, reward, expiresAt: now + timeLimitMs, seed }
}

/** Total capacity of one car kind held by a Train_Config. */
function capacityOfKind(carIds: readonly string[], kind: string): number {
  let total = 0
  for (const id of carIds) {
    const car = TRAIN_CARS_BY_ID.get(id)
    if (car && car.kind === kind) total += car.capacity
  }
  return total
}

/** The first requirement (in task order) the config does not meet, or null when all are met. */
export function firstUnmetRequirement(
  carIds: readonly string[],
  requirements: readonly DeliveryRequirement[],
): { index: number; requirement: DeliveryRequirement; have: number } | null {
  for (let i = 0; i < requirements.length; i++) {
    const have = capacityOfKind(carIds, requirements[i].itemId)
    if (have < requirements[i].quantity) return { index: i, requirement: requirements[i], have }
  }
  return null
}

function rankOf(city: CityState): number {
  return city.massTransit?.rank ?? 1
}
function baseSeed(city: CityState, lineId: string, slotIndex: number): string {
  return `${city.id}:${lineId}:${slotIndex}`
}
function generationOf(seed: string): number {
  const n = Number(seed.slice(seed.lastIndexOf("#") + 1))
  return seed.includes("#") && Number.isInteger(n) ? n : 0
}
function taskFor(city: CityState, lineId: string, slotIndex: number, generation: number, now: number): SlotTask {
  return generateDeliveryTask(slotIndex, rankOf(city), `${baseSeed(city, lineId, slotIndex)}#${generation}`, now)
}

/** Trip duration in whole seconds: out and back along the line plus a dwell at each station. */
function tripSeconds(length: number, stations: number): number {
  const s = Math.ceil((2 * length) / TRAINS.speedTilesPerSecond + stations * TRAINS.dwellSeconds)
  return Math.min(DELIVERY.maxTripSeconds, Math.max(DELIVERY.minTripSeconds, s))
}

/**
 * Send an available Train on a Delivery_Task. Checks in order: Train exists and is not away
 * (4.8), Rail_Line connected (4.9), Train_Config meets every requirement (4.3), task still
 * present and unexpired (4.7). Every rejection leaves the city unchanged.
 */
export function dispatchTrain(
  city: CityState,
  lineId: string,
  trainId: string,
  slotIndex: number,
  now = Date.now(),
  idempotencyKey?: string,
): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  const line = city.rail?.lines[lineId]
  const train = line?.trains.find((t) => t.id === trainId)
  if (!line || !train) return fail("not_found", "Train not found.")
  if (train.awayUntil !== undefined && train.awayUntil > now) {
    return fail("invalid_state", "That Train is away.", { remainingSeconds: Math.ceil((train.awayUntil - now) / 1000) })
  }
  const railLine = findRailLines(city.buildings).find((l) => l.id === lineId)
  if (!railLine) return fail("no_rail", "No connected Rail_Line.")
  const slots = (city.deliverySlots?.[lineId] ?? []) as SlotTask[]
  const task = slots.find((t) => t.slotIndex === slotIndex)
  const carIds = train.config?.carIds ?? []
  // The task is checked for existence after requirements only when it exists to be checked against.
  if (task) {
    const unmet = firstUnmetRequirement(carIds, task.requirements)
    if (unmet) {
      return fail("rule_violation", `Train does not meet requirement ${unmet.index + 1}: ${unmet.requirement.quantity} ${unmet.requirement.itemId} capacity (has ${unmet.have}).`, {
        requirementIndex: unmet.index,
        required: unmet.requirement.quantity,
        have: unmet.have,
      })
    }
  }
  if (!task || task.dispatch || task.expiresAt <= now) return fail("task_unavailable", "That Delivery_Task is no longer available.")
  const seconds = tripSeconds(railLine.length, railLine.stationIds.length)
  const returnsAt = now + seconds * 1000
  const dispatched: SlotTask = { ...task, dispatch: { trainId, dispatchedAt: now, returnsAt } }
  const rail: RailState = {
    lines: {
      ...(city.rail as RailState).lines,
      [lineId]: { ...line, trains: line.trains.map((t): TrainState => (t.id === trainId ? { ...t, awayUntil: returnsAt } : t)) },
    },
  }
  const next: CityState = {
    ...city,
    rail,
    deliverySlots: { ...(city.deliverySlots ?? {}), [lineId]: slots.map((t) => (t === task ? dispatched : t)) },
  }
  return { ok: true, state: withIdempotencyKey(next, idempotencyKey) }
}

/**
 * Settle Trains: credit each returned Train's task reward once and mark it available, replace
 * that task, replace undispatched expired tasks, and fill missing slots on connected Rail_Lines.
 * Mints nothing else (Req 3.9). Returns the same object when nothing changed.
 */
export function settleTrains(city: CityState, now: number): CityState {
  let state = city
  let rail = city.rail
  const slotsByLine: Record<string, SlotTask[]> = { ...(city.deliverySlots ?? {}) }
  let changed = false

  for (const [lineId, line] of Object.entries(city.rail?.lines ?? {})) {
    const returned = line.trains.filter((t) => t.awayUntil !== undefined && t.awayUntil <= now)
    if (returned.length === 0) continue
    changed = true
    let slots = [...(slotsByLine[lineId] ?? [])]
    for (const train of returned) {
      const i = slots.findIndex((t) => t.dispatch?.trainId === train.id)
      if (i >= 0) {
        const done = slots[i]
        const credited = addCurrency(state, "simoleons", done.reward, `Delivery reward ${lineId}#${done.slotIndex}`, now)
        state = creditDelivery(credited.state, done)
        slots[i] = taskFor(city, lineId, done.slotIndex, generationOf(done.seed) + 1, now)
      }
    }
    slotsByLine[lineId] = slots
    rail = {
      lines: {
        ...(rail as RailState).lines,
        [lineId]: { ...line, trains: line.trains.map((t): TrainState => (returned.includes(t) ? { ...t, awayUntil: undefined } : t)) },
      },
    }
  }

  const count = deliverySlotCount(rankOf(city))
  const lineIds = new Set([...findRailLines(city.buildings).map((l) => l.id), ...Object.keys(city.rail?.lines ?? {})])
  const connected = new Set(findRailLines(city.buildings).map((l) => l.id))
  for (const lineId of lineIds) {
    const before = slotsByLine[lineId] ?? []
    let slots = before
    // Expired, undispatched tasks are replaced (Req 4.6).
    slots = slots.map((t) => (!t.dispatch && t.expiresAt <= now ? taskFor(city, lineId, t.slotIndex, generationOf(t.seed) + 1, now) : t))
    // Missing slots are filled on connected lines.
    if (connected.has(lineId)) {
      for (let i = 0; i < count; i++) if (!slots.some((t) => t.slotIndex === i)) slots = [...slots, taskFor(city, lineId, i, 0, now)]
      slots = [...slots].sort((a, b) => a.slotIndex - b.slotIndex)
    }
    if (slots !== before && (slots.length !== before.length || slots.some((t, i) => t !== before[i]))) {
      slotsByLine[lineId] = slots
      changed = true
    }
  }

  if (!changed) return city
  return { ...state, ...(rail ? { rail } : {}), deliverySlots: slotsByLine }
}
