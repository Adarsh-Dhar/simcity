// Service_Events (buildit-parity-audit-remediation Req 6.1, 6.10, 6.11).
//
// A Service_Event is a fire, crime or health incident raised for a residential
// building that lacks the matching service coverage. Raising is a pure function
// of the City, the building and the time slot: the same inputs always give the
// same event id. Dispatching a drone to the event is done by the engine
// (`dispatchDroneIfAvailable`), not here.

import { computeCoverage, type Coverage } from "./coverage"
import { defFor } from "./engine"
import { centreOf, dispatchDroneIfAvailable } from "./omegaServices"
import { rngFor } from "./rng"
import type { CityState, ServiceEventState } from "./types"

export type ServiceEventKind = ServiceEventState["kind"]

/** Length of one Service_Event time slot. An uncovered building raises at most one event of a kind per slot. */
export const SERVICE_EVENT_SLOT_MS = 5 * 60 * 1000

/** Coverage network that protects against each kind of Service_Event (same mapping as the no_fire/no_police/no_health Complaints). */
const NET_FOR_KIND: Record<ServiceEventKind, "fire" | "police" | "clinic"> = {
  fire: "fire",
  crime: "police",
  health: "clinic",
}

export function serviceEventSlot(at: number): number {
  return Math.floor(at / SERVICE_EVENT_SLOT_MS)
}

/** True when the building is a finished residential building that the matching service does not cover. */
export function lacksServiceCoverage(cov: Coverage, city: Pick<CityState, "buildings">, kind: ServiceEventKind, buildingId: string): boolean {
  const b = city.buildings.find((x) => x.id === buildingId)
  if (!b || b.status !== "active" || defFor(b)?.category !== "housing") return false
  return !cov.served[NET_FOR_KIND[kind]].has(buildingId)
}

/**
 * Raises a Service_Event of `kind` for `buildingId` at Server_Time `now` when the
 * building lacks that coverage. Returns the same object when the building is
 * missing, covered, or already has an event of this kind that is unhandled or
 * was raised in the same slot. Pure and deterministic.
 */
export function raiseServiceEvent(city: CityState, kind: ServiceEventKind, buildingId: string, now: number, cov?: Coverage): CityState {
  if (!lacksServiceCoverage(cov ?? computeCoverage(city.buildings), city, kind, buildingId)) return city
  const slot = serviceEventSlot(now)
  const events = city.serviceEvents ?? []
  if (events.some((e) => e.kind === kind && e.buildingId === buildingId && (e.handledAt === undefined || serviceEventSlot(e.startedAt) === slot))) return city
  const rng = rngFor(`service-event|${city.id}|${kind}|${buildingId}|${slot}`)
  const id = `service-${kind}-${slot}-${buildingId}-${Math.floor(rng() * 0xffff).toString(16)}`
  const event: ServiceEventState = { id, kind, buildingId, startedAt: now }
  return { ...city, serviceEvents: [...events, event] }
}

const SERVICE_EVENT_KINDS: readonly ServiceEventKind[] = ["fire", "crime", "health"]
/** Handled events kept for the same-slot de-duplication in `raiseServiceEvent`. */
const HANDLED_EVENTS_KEPT = 100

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
export function settleServiceEvents(city: CityState, now: number): CityState {
  let state = city

  const open = (state.serviceEvents ?? []).filter((e) => e.handledAt === undefined)
  if (open.length > 0) {
    const drones = state.omega?.drones ?? []
    let changed = false
    const next = (state.serviceEvents ?? []).map((e) => {
      if (e.handledAt !== undefined) return e
      if (e.droneId) {
        const d = drones.find((x) => x.id === e.droneId)
        if (d && d.targetEventId === e.id) {
          if ((d.busyUntil ?? 0) > now) return e
          changed = true
          return { ...e, handledAt: d.busyUntil ?? now }
        }
        changed = true
        return { ...e, handledAt: now }
      }
      if (now - e.startedAt < SERVICE_EVENT_SLOT_MS) return e
      changed = true
      return { ...e, handledAt: e.startedAt + SERVICE_EVENT_SLOT_MS }
    })
    if (changed) state = { ...state, serviceEvents: next }
  }

  const known = new Set((state.serviceEvents ?? []).map((e) => e.id))
  const cov = computeCoverage(state.buildings)
  for (const b of state.buildings) {
    for (const kind of SERVICE_EVENT_KINDS) {
      if (lacksServiceCoverage(cov, state, kind, b.id)) state = raiseServiceEvent(state, kind, b.id, now, cov)
    }
  }

  for (const e of state.serviceEvents ?? []) {
    if (known.has(e.id)) continue
    const b = state.buildings.find((x) => x.id === e.buildingId)
    if (!b) continue
    const dispatched = dispatchDroneIfAvailable(state, e.id, centreOf(b), now, cov)
    if (dispatched === state) continue
    const drone = dispatched.omega?.drones.find((d) => d.targetEventId === e.id)
    state = {
      ...dispatched,
      serviceEvents: (dispatched.serviceEvents ?? []).map((x) => (x.id === e.id && drone ? { ...x, droneId: drone.id } : x)),
    }
  }

  const events = state.serviceEvents
  if (events && events.filter((e) => e.handledAt !== undefined).length > HANDLED_EVENTS_KEPT) {
    let excess = events.filter((e) => e.handledAt !== undefined).length - HANDLED_EVENTS_KEPT
    state = { ...state, serviceEvents: events.filter((e) => e.handledAt === undefined || excess-- <= 0) }
  }
  return state
}
