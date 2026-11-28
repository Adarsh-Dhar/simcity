import { describe, expect, it } from "vitest"
import { createInitialCity } from "./engine"
import { DRONE_RESPONSE_SECONDS } from "./omega.catalogue"
import { SERVICE_EVENT_SLOT_MS, raiseServiceEvent, settleServiceEvents } from "./serviceEvents"
import { BASE_TIME } from "./test-utils"
import type { Building, CityState, EmergencyDroneState } from "./types"

function active(id: string, type: string, x: number, y: number): Building {
  return { id, type, x, y, rotation: 0, level: 1, status: "active", endsAt: null, buffer: 0, connected: true, jobs: [] } as Building
}

const RESPONSE_MS = DRONE_RESPONSE_SECONDS * 1000
const HOME = active("home", "cottage", 52, 46)
const POWER = active("plant", "power_plant", 44, 50)
const HUB = active("hub", "control_hub", 50, 50)
const POD = active("pod", "omega_pod", 5, 5)

function city(buildings: Building[], drones: EmergencyDroneState[] = []): CityState {
  return {
    ...createInitialCity("svc-unit", BASE_TIME),
    buildings,
    serviceEvents: [],
    omega: { buildings: {}, neoSimoleons: 0, neoBankAccrual: 0, skyBridges: [], drones },
  } as CityState
}

describe("Service_Events", () => {
  it("raises an event for an uncovered home and leaves every drone untouched (Req 6.6)", () => {
    const before = city([POWER, HOME], [{ id: "d1" }])
    const after = settleServiceEvents(before, BASE_TIME)
    const events = after.serviceEvents ?? []
    expect(events.map((e) => e.kind).sort()).toEqual(["crime", "fire", "health"])
    expect(events.every((e) => e.droneId === undefined)).toBe(true)
    expect(after.omega).toEqual(before.omega)
    // standard handling: handled once the slot ends
    const end = settleServiceEvents(after, BASE_TIME + SERVICE_EVENT_SLOT_MS)
    const first = (end.serviceEvents ?? []).filter((e) => e.startedAt === BASE_TIME)
    expect(first).toHaveLength(3)
    for (const e of first) expect(e.handledAt).toBe(BASE_TIME + SERVICE_EVENT_SLOT_MS)
  })

  it("dispatches one idle drone to a covered home and frees it when the response ends (Req 6.2)", () => {
    const before = city([POWER, HUB, HOME], [{ id: "d1" }])
    const raised = raiseServiceEvent(before, "fire", "home", BASE_TIME)
    expect(raised.serviceEvents).toHaveLength(1)
    expect(raised.omega?.drones).toEqual([{ id: "d1" }])

    const after = settleServiceEvents(before, BASE_TIME)
    const dispatched = (after.omega?.drones ?? []).filter((d) => d.targetEventId)
    expect(dispatched).toHaveLength(1)
    expect(dispatched[0]).toMatchObject({ id: "d1", dispatchedAt: BASE_TIME, busyUntil: BASE_TIME + RESPONSE_MS })
    const handledEvent = after.serviceEvents?.find((e) => e.id === dispatched[0].targetEventId)
    expect(handledEvent?.droneId).toBe("d1")

    const done = settleServiceEvents(after, BASE_TIME + RESPONSE_MS)
    expect(done.serviceEvents?.find((e) => e.id === handledEvent?.id)?.handledAt).toBe(BASE_TIME + RESPONSE_MS)
  })

  it("leaves the event on standard handling when every drone is busy (Req 6.6)", () => {
    const busy = [{ id: "d1", busyUntil: BASE_TIME + RESPONSE_MS }, { id: "d2", busyUntil: BASE_TIME + 2 * RESPONSE_MS }]
    const before = city([POWER, HUB, HOME], busy)
    const after = settleServiceEvents(before, BASE_TIME)
    expect(after.serviceEvents).toHaveLength(3)
    expect(after.serviceEvents?.every((e) => e.droneId === undefined)).toBe(true)
    expect(after.omega?.drones).toEqual(busy)
  })

  it("treats a home as covered for events raised after a Sky_Bridge is placed (Req 6.7)", () => {
    const FAR_HOME = active("far", "cottage", 90, 90)
    const pod2 = active("pod2", "omega_pod", 88, 88)
    const bridge = { id: "skybridge-pod-pod2", fromBuildingId: "pod", toBuildingId: "pod2", createdAt: BASE_TIME + SERVICE_EVENT_SLOT_MS }
    const drones = [{ id: "d1" }, { id: "d2" }, { id: "d3" }, { id: "d4" }]
    const buildings = [POWER, HUB, POD, pod2, FAR_HOME]

    // before placement: out of range, no dispatch
    const before = settleServiceEvents(city(buildings, drones), BASE_TIME)
    expect(before.serviceEvents?.length).toBeGreaterThan(0)
    expect(before.omega?.drones.some((d) => d.targetEventId)).toBe(false)

    // from the placement tick onward: covered, so a drone is dispatched
    const withBridge: CityState = { ...before, omega: { ...before.omega!, skyBridges: [bridge] } }
    const later = settleServiceEvents(withBridge, BASE_TIME + SERVICE_EVENT_SLOT_MS)
    expect(later.omega?.drones.some((d) => d.targetEventId && later.serviceEvents?.find((e) => e.id === d.targetEventId)?.buildingId === "far")).toBe(true)
  })
})
