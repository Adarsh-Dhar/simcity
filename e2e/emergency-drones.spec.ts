import { test, expect } from "./fixtures"
import { e2eDatabaseUrl, withE2eDb } from "./db"
import { api, idemKey, type Session } from "./helpers"

// Emergency_Drones in normal play (buildit-parity-audit-remediation Req 6.2 to 6.7, 6.12).
// The test never calls the Drone_Dispatcher. It seeds a city, then reads `GET /api/city`, which
// settles the city to Server_Time; `settle` raises the Service_Events and dispatches the drones.
// A City cannot reach OMEGA (Capital level 30) in a few clicks, so the city is seeded directly
// in the disposable database, which needs E2E_DATABASE_URL or the URL file written by
// scripts/e2e-server.mjs.
const NEEDS_DB = "Needs the disposable e2e database to seed the city."

interface Drone {
  id: string
  busyUntil?: number
  targetEventId?: string
}
interface ServiceEvent {
  id: string
  kind: string
  buildingId: string
  startedAt: number
  handledAt?: number
  droneId?: string
}
interface CityBody {
  city: { buildings: { id: string }[]; serviceEvents?: ServiceEvent[]; omega?: { drones: Drone[] } }
  cityVersion: number
  serverTime: number
}

function building(id: string, type: string, x: number, y: number) {
  return { id, type, x, y, rotation: 0, level: 1, status: "active", endsAt: null, buffer: 0, connected: true, jobs: [] }
}

/**
 * City Hall (20,20) powers a Control Hub (24,20) whose ControlNet range is 20 tiles. Housing at
 * (20,24) is inside that range; housing at (40,40) is outside it. Neither has fire, police or
 * clinic coverage, so `settle` raises Service_Events for both. One idle drone is in the fleet.
 */
async function seedCity(s: Session, withCoveredHome: boolean) {
  const buildings = [
    building("e2e-hall", "city_hall", 20, 20),
    building("e2e-hub", "control_hub", 24, 20),
    ...(withCoveredHome ? [building("e2e-covered", "cottage", 20, 24)] : []),
    building("e2e-uncovered", "cottage", 40, 40),
  ]
  const omega = { buildings: {}, neoSimoleons: 0, neoBankAccrual: 0, skyBridges: [], drones: [{ id: "drone-1" }] }
  await withE2eDb((q) =>
    q("UPDATE cities SET state = state || jsonb_build_object('buildings', $2::jsonb, 'omega', $3::jsonb), version = version + 1 WHERE account_id = $1", [
      s.accountId,
      JSON.stringify(buildings),
      JSON.stringify(omega),
    ]),
  )
}

async function getCity(s: Session) {
  const r = await api<CityBody>(s, "GET", "/api/city")
  expect(r.status).toBe(200)
  return r.body
}

const eventFor = (body: CityBody, buildingId: string) => (body.city.serviceEvents ?? []).find((e) => e.buildingId === buildingId)

test.describe("Emergency drones", () => {
  test.beforeEach(() => {
    test.skip(!e2eDatabaseUrl(), NEEDS_DB)
  })

  test("an uncovered building event is not served by a drone", async ({ accounts }) => {
    const a = accounts.a
    await seedCity(a, false)

    const body = await getCity(a)
    const event = eventFor(body, "e2e-uncovered")
    expect(event, "settle raised a Service_Event for the uncovered building").toBeTruthy()
    expect(event!.droneId).toBeUndefined()
    expect(event!.handledAt).toBeUndefined()
    // The idle drone stays idle: no response is recorded for any event.
    const drones = body.city.omega?.drones ?? []
    expect(drones.length).toBeGreaterThan(0)
    for (const d of drones) {
      expect(d.targetEventId).toBeUndefined()
      expect(d.busyUntil ?? 0).toBeLessThanOrEqual(body.serverTime)
    }
  })

  test("a covered building with an idle drone is served, then the drone is idle again", async ({ accounts }) => {
    const a = accounts.a
    await seedCity(a, true)

    // Settling raises the event for the covered building and dispatches the idle drone.
    const first = await getCity(a)
    const event = eventFor(first, "e2e-covered")
    expect(event, "settle raised a Service_Event for the covered building").toBeTruthy()
    expect(event!.droneId).toBe("drone-1")
    const busy = first.city.omega!.drones.find((d) => d.id === "drone-1")!
    expect(busy.targetEventId).toBe(event!.id)
    expect(busy.busyUntil!).toBeGreaterThan(first.serverTime)
    // The uncovered building's event gets no drone.
    expect(eventFor(first, "e2e-uncovered")?.droneId).toBeUndefined()

    // A GET does not persist the settlement. Any Action does, so run a harmless one.
    const act = await api<{ ok: boolean; city: CityBody["city"]; cityVersion: number; serverTime: number }>(a, "POST", "/api/city/action", {
      kind: "setDisastersEnabled",
      payload: { enabled: false },
      cityVersion: first.cityVersion,
      idempotencyKey: idemKey(),
    })
    expect(act.status).toBe(200)
    expect(act.body.ok, JSON.stringify({ ...act.body, city: undefined })).toBe(true)
    const persisted = act.body.city.omega!.drones.find((d) => d.id === "drone-1")!
    expect(persisted.targetEventId).toBe(event!.id)
    expect(persisted.busyUntil!).toBeGreaterThan(act.body.serverTime)

    // Let the response duration pass by moving the stored drone's end time into the past.
    await withE2eDb(async (q) => {
      const r = await q("SELECT state FROM cities WHERE account_id = $1", [a.accountId])
      const state = r.rows[0].state as { omega: { drones: Drone[] } }
      state.omega.drones = state.omega.drones.map((d) => (d.id === "drone-1" ? { ...d, busyUntil: Date.now() - 1000 } : d))
      await q("UPDATE cities SET state = $2::jsonb, version = version + 1 WHERE account_id = $1", [a.accountId, JSON.stringify(state)])
    })

    const after = await getCity(a)
    const drone = after.city.omega!.drones.find((d) => d.id === "drone-1")!
    expect(drone.busyUntil ?? 0).toBeLessThanOrEqual(after.serverTime)
    const handled = (after.city.serviceEvents ?? []).find((e) => e.id === event!.id)
    expect(handled?.handledAt).toBeDefined()
    expect(handled!.handledAt!).toBeLessThanOrEqual(after.serverTime)
  })
})
